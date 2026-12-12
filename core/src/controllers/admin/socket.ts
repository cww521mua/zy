/**
 * Socket.IO setup and realtime emit functions.
 */
import type { AdminContext } from './context';
export {};

const fs = require('node:fs');
const path = require('node:path');
const { Server } = require('socket.io');
const SocketIOServer = Server;
const { getRuntimePaths } = require('../../config/runtime-paths');
const { getActiveWebBuildId } = require('./web-version');
const { createRealtimeLogBatcher } = require('../../services/realtime-log-batcher');

/** 日志合并窗口：单条日志最多晚这么久到达面板，换取广播次数下降一个量级。 */
const LOG_BATCH_INTERVAL_MS = 300;
/** 单账号单批次上限：离线/断连期间不让缓冲无限涨。 */
const LOG_BATCH_MAX_PER_ACCOUNT = 200;

const realtimeLogBatcher = createRealtimeLogBatcher({
    intervalMs: LOG_BATCH_INTERVAL_MS,
    maxPerAccount: LOG_BATCH_MAX_PER_ACCOUNT,
});

const {
    resolveAccId,
    getAccountList,
} = require('./middleware');
const userStore = require('../../models/user-store');

function applySocketSubscription(ctx: AdminContext, socket: any, accountRef: string = ''): void {
    const incoming = String(accountRef || '').trim();
    let resolved = incoming && incoming !== 'all' ? resolveAccId(ctx, incoming) : '';

    // 普通用户只允许订阅自己名下的账号，避免房间串数据。
    const auth = socket.data.auth || null;
    if (resolved && auth && auth.role !== 'admin') {
        const target = getAccountList(ctx).find((account: any) => String(account.id) === resolved);
        if (!target || String(target.ownerId || '') !== auth.userId) resolved = '';
    }

    for (const room of socket.rooms) {
        if (room.startsWith('account:')) socket.leave(room);
    }
    if (resolved) {
        socket.join(`account:${resolved}`);
        socket.data.accountId = resolved;
    } else {
        socket.join('account:all');
        socket.data.accountId = '';
    }
    socket.emit('subscribed', { accountId: socket.data.accountId || 'all' });

    try {
        const targetId = socket.data.accountId || '';
        const isAdminSocket = !auth || auth.role === 'admin';
        const ownedIds = new Set<string>(getAccountList(ctx)
            .filter((account: any) => isAdminSocket || String(account.ownerId || '') === auth.userId)
            .map((account: any) => String(account.id)));
        if (targetId && ctx.provider && typeof ctx.provider.getStatus === 'function') {
            const currentStatus = ctx.provider.getStatus(targetId);
            socket.emit('status:update', { accountId: targetId, status: currentStatus });
        }
        if (ctx.provider && typeof ctx.provider.getLogs === 'function') {
            // 冗余缓存：逐块务农日志密集，前端要先聚合再截断，快照给足原始行
            let currentLogs: any[] = ctx.provider.getLogs(targetId, { limit: 500 });
            if (!Array.isArray(currentLogs)) currentLogs = [];
            if (!isAdminSocket) currentLogs = currentLogs.filter((entry: any) => ownedIds.has(String(entry?.accountId || '')));

            socket.emit('logs:snapshot', {
                accountId: targetId || 'all',
                logs: currentLogs,
            });
        }
        if (ctx.provider && typeof ctx.provider.getAccountLogs === 'function') {
            let currentAccountLogs: any[] = ctx.provider.getAccountLogs(100);
            if (!Array.isArray(currentAccountLogs)) currentAccountLogs = [];
            if (!isAdminSocket) currentAccountLogs = currentAccountLogs.filter((entry: any) => ownedIds.has(String(entry?.accountId || '')));

            socket.emit('account-logs:snapshot', {
                logs: currentAccountLogs,
            });
        }
    } catch {
        // ignore snapshot push errors
    }
}

function setupSocketIO(ctx: AdminContext): void {
    ctx.io = new SocketIOServer(ctx.server as any, {
        path: '/socket.io',
        cors: {
            origin: '*',
            methods: ['GET', 'POST'],
            allowedHeaders: ['x-admin-token', 'x-account-id'],
        },
    });

    ctx.io.use((socket: any, next: (err?: Error) => void) => {
        const authToken = socket.handshake.auth && socket.handshake.auth.token
            ? String(socket.handshake.auth.token)
            : '';
        const headerToken = socket.handshake.headers && socket.handshake.headers['x-admin-token']
            ? String(socket.handshake.headers['x-admin-token'])
            : '';
        const token = authToken || headerToken;
        const session = token ? userStore.getSession(token) : null;
        // 只认 sessions.json 里的会话，避免被作废的 token 通过旧兼容分支继续连上 socket
        if (!token || !session) {
            return next(new Error('Unauthorized'));
        }
        socket.data.auth = { userId: session.userId, role: session.role, username: session.username };
        socket.data.adminToken = token;
        return next();
    });

    let lastNotifiedBuildId = getActiveWebBuildId();
    let webWatchTimer: ReturnType<typeof setTimeout> | null = null;
    let webWatcher: any = null;

    const notifyIfWebChanged = () => {
        const nextBuildId = getActiveWebBuildId();
        if (nextBuildId && nextBuildId !== lastNotifiedBuildId) {
            lastNotifiedBuildId = nextBuildId;
            ctx.io?.emit('panel:version', { webBuildId: nextBuildId, ts: Date.now() });
        }
    };

    try {
        const pointerFile = getRuntimePaths().webRootPointerFile;
        const pointerDir = path.dirname(pointerFile);
        const pointerName = path.basename(pointerFile);
        if (fs.existsSync(pointerDir)) {
            webWatcher = fs.watch(pointerDir, (_eventType: string, filename: string | Buffer | null) => {
                if (filename && String(filename) !== pointerName) return;
                if (webWatchTimer) clearTimeout(webWatchTimer);
                webWatchTimer = setTimeout(notifyIfWebChanged, 150);
                webWatchTimer.unref?.();
            });
            webWatcher.unref?.();
            webWatcher.on?.('error', () => {
                // ignore watcher errors on ephemeral filesystems
            });
        }
    } catch {
        // ignore fs.watch unsupported environments
    }

    ctx.server?.once('close', () => {
        // 面板关掉时丢掉未发出的日志批次，别留一个定时器吊住进程。
        realtimeLogBatcher.reset();
        if (webWatchTimer) {
            clearTimeout(webWatchTimer);
            webWatchTimer = null;
        }
        try {
            webWatcher?.close?.();
        } catch {
            // ignore close error
        }
        webWatcher = null;
    });

    ctx.io.on('connection', (socket: any) => {
        const initialAccountRef = (socket.handshake.auth && socket.handshake.auth.accountId)
            || (socket.handshake.query && socket.handshake.query.accountId)
            || '';
        applySocketSubscription(ctx, socket, initialAccountRef);
        socket.emit('ready', { ok: true, ts: Date.now(), webBuildId: getActiveWebBuildId() });

        socket.on('subscribe', (payload: any) => {
            const body = (payload && typeof payload === 'object') ? payload : {};
            applySocketSubscription(ctx, socket, body.accountId || '');
        });
    });
}

function emitRealtimeStatus(ctx: AdminContext, accountId: string, status: any): void {
    if (!ctx.io) return;
    const id = String(accountId || '').trim();
    if (!id) return;

    // 推送到特定账号房间（只有订阅了该账号的用户能收到）
    ctx.io.to(`account:${id}`).emit('status:update', { accountId: id, status });
}

function emitRealtimeLog(ctx: AdminContext, entry: any): void {
    if (!ctx.io) return;
    const payload = (entry && typeof entry === 'object') ? entry : {};
    const id = String(payload.accountId || '').trim();

    // 如果没有指定账号ID，不推送给任何人（防止数据泄露）
    if (!id) return;

    // 逐条 emit 会在日志密集时把主线程占满（每条日志 = socket 序列化 + 广播全部
    // 订阅者）。这里按账号分桶，300ms 内合并成一条 log:batch 再发；前端同时兼容
    // 旧的 log:new，面板会自动按帧合并渲染。
    const io = ctx.io;
    realtimeLogBatcher.setEmitter((accountId: string, logs: any[]) => {
        io.to(`account:${accountId}`).emit('log:batch', { accountId, logs });
    });
    realtimeLogBatcher.push(id, payload);
}

function emitRealtimeAccountLog(ctx: AdminContext, entry: any): void {
    if (!ctx.io) return;
    const payload = (entry && typeof entry === 'object') ? entry : {};
    const id = String(payload.accountId || '').trim();

    // 如果没有指定账号ID，不推送给任何人（防止数据泄露）
    if (!id) return;

    // 推送到特定账号房间（只有订阅了该账号的用户能收到）
    ctx.io.to(`account:${id}`).emit('account-log:new', payload);
}

module.exports = {
    setupSocketIO,
    emitRealtimeStatus,
    emitRealtimeLog,
    emitRealtimeAccountLog,
};
