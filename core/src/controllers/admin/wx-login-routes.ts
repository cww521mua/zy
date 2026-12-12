import crypto from 'node:crypto';
import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
import { WxLoginService } from '../../services/wx-login/service';
import type { ScanStatus, WxLoginSession } from '../../services/wx-login/service';
import type { WxCredentialSnapshot } from '../../services/wx-login/types';

export { };

const { getClientIp } = require('./middleware');
const store = require('../../models/store');
const { TARGET_APP_ID } = require('../../services/wx-login/constants');
const { wxCredentialHandoff } = require('../../services/wx-login/credential-handoff');
const { getChannel, listChannels, isChannelAvailable } = require('../../services/wx-login/channels/registry');

const TASK_TTL_MS = 110_000;
const MAX_TASKS = 64;
// 登录凭证有效期与任务一致：task 销毁后凭证立即失效
const CODE_TTL_MS = TASK_TTL_MS;
const LOGIN_OK_MESSAGE = 'login:ok';
type Status = ScanStatus | 'ready_for_code' | 'failed' | 'completed';

interface Task {
    id: string;
    createdAt: number;
    status: Status;
    session: WxLoginSession;
    qr: Buffer;
    code?: string;
    codeResult?: any;
    pollPending?: Promise<void>;
    confirmPending?: Promise<void>;
    codePending?: Promise<any>;
}

const tasks = new Map<string, Task>();
// 已签发的登录凭证：code -> openid，登录接口用它校验凭证归属
const issuedCodes = new Map<string, { openid: string; createdAt: number }>();
const wxLogin = new WxLoginService();

function clearSession(task: Task): void {
    wxLogin.destroy(task.session);
    task.code = undefined;
}

function destroy(task: Task): void {
    clearSession(task);
    tasks.delete(task.id);
}

function publicTask(task: Task) {
    const channel = getChannel(task.session.channel);
    return {
        task_id: task.id,
        app_id: TARGET_APP_ID,
        status: task.status,
        channel: channel.id,
        channel_label: channel.label,
        can_refresh: channel.canRefresh,
        expires_at: Math.floor((task.createdAt + TASK_TTL_MS) / 1000),
    };
}

function cleanupTasks(): void {
    const current = Date.now();
    for (const [id, task] of tasks) {
        if (current - task.createdAt > TASK_TTL_MS) {
            clearSession(task);
            tasks.delete(id);
        }
    }
    while (tasks.size > MAX_TASKS) {
        const oldest = tasks.keys().next().value;
        if (oldest === undefined) break;
        const task = tasks.get(oldest);
        if (task) clearSession(task);
        tasks.delete(oldest);
        console.warn(`[wx-login] 扫码任务数超过 ${MAX_TASKS}，已清理最旧任务`);
    }
}

function findTask(req: Request, res: Response): Task | null {
    cleanupTasks();
    const task = tasks.get(String(req.params.taskId || ''));
    if (!task) {
        res.status(404).json({ ok: false, error: 'Login task not found or expired' });
        return null;
    }
    return task;
}

async function createTask(channelId?: unknown): Promise<Task> {
    // cleanupTasks 允许 size 恰好等于 MAX_TASKS，新建前需要再腾出一个位置。
    cleanupTasks();
    if (tasks.size >= MAX_TASKS) {
        const oldest = tasks.values().next().value;
        if (oldest) destroy(oldest);
    }
    const { session, qr } = await wxLogin.createQrSession(typeof channelId === 'string' ? channelId : undefined);
    const task: Task = { id: crypto.randomBytes(32).toString('hex'), createdAt: Date.now(), status: 'waiting', session, qr };
    tasks.set(task.id, task);
    return task;
}

async function poll(task: Task): Promise<void> {
    if (task.status === 'authorized' || task.status === 'ready_for_code' || task.status === 'completed') return;
    task.status = await wxLogin.poll(task.session);
}

async function confirm(task: Task): Promise<void> {
    if (task.status !== 'authorized') throw new Error('Waiting for scan authorization');
    await wxLogin.confirm(task.session);
    task.status = 'ready_for_code';
}

async function consumeCode(task: Task): Promise<void> {
    if (task.status !== 'ready_for_code') throw new Error('Login code is not ready');
    task.code = await wxLogin.issueCode(task.session, TARGET_APP_ID);
}

async function ensurePolled(task: Task): Promise<void> {
    if (!task.pollPending) {
        task.pollPending = poll(task).finally(() => { task.pollPending = undefined; });
    }
    await task.pollPending;
}

async function ensureConfirmed(task: Task): Promise<void> {
    // 不重复调用 ensurePolled：调用方已保证 poll 至少完成一次，
    // 避免 pollPending 被 .finally 清空后再发起第二次 poll 请求。
    if (task.status !== 'authorized') return;
    if (!task.confirmPending) {
        task.confirmPending = confirm(task).finally(() => { task.confirmPending = undefined; });
    }
    await task.confirmPending;
}

/** 把 li 会话（snake_case 字段）转成凭据快照（camelCase），供免扫码续期链路使用。 */
function buildCredentialSnapshot(task: Task): WxCredentialSnapshot {
    const s = task.session;
    return {
        openid: String(s.openid || ''),
        loginBuffer: String(s.loginBuffer || ''),
        refreshToken: String(s.refreshtoken || ''),
        accessToken: String(s.accesstoken || ''),
        loginType: String(s.loginType || 'WX'),
        expiresAt: Number(s.expires_at) || 0,
        expiresIn: Number(s.expires_in) || 0,
        observedAt: Date.now(),
        provider: s.channel,
        hostAppId: s.hostAppId || '',
        providerData: s.providerData,
    };
}

function mountWxLoginRoutes(app: Application, ctx: AdminContext): void {
    // 微信扫码登录面向未登录的登录页，整组放行公开访问；
    // task 使用 64 位随机 ID 且 110 秒过期，凭证受 task 链路保护。
    app.use('/api/wx-login', (_req: Request, _res: Response, next: any) => next());

    // 渠道列表由注册表下发：顺序、展示名、失效标记都在后端一处维护。
    app.get('/api/wx-login/channels', (_req, res) => {
        res.json({ ok: true, data: { channels: listChannels(), default_channel: getChannel().id } });
    });

    app.post('/api/wx-login/tasks', async (req, res) => {
        if (req.body?.app_id && req.body.app_id !== TARGET_APP_ID) return res.status(400).json({ ok: false, error: 'Unsupported app_id' });
        const requested = req.body?.channel;
        if (requested !== undefined && typeof requested !== 'string') return res.status(400).json({ ok: false, error: 'Unsupported channel' });
        if (typeof requested === 'string' && requested && !listChannels().some((item: any) => item.id === requested)) {
            return res.status(400).json({ ok: false, error: 'Unsupported channel' });
        }
        // 失效渠道在界面上已置灰，这里再挡一次，避免绕过前端拿到必然失败的二维码。
        if (typeof requested === 'string' && requested && !isChannelAvailable(requested)) {
            return res.status(400).json({ ok: false, error: '该扫码渠道已停用，请改用腾讯手游助手或雷电模拟器' });
        }
        try {
            const task = await createTask(typeof requested === 'string' ? requested : undefined);
            res.json({ ok: true, data: { ...publicTask(task), qr_url: `/api/wx-login/tasks/${task.id}/qr` } });
        } catch (error: any) {
            res.status(502).json({ ok: false, error: error.message });
        }
    });
    app.get('/api/wx-login/tasks/:taskId/qr', (req, res) => { const task = findTask(req, res); if (task) res.type('jpeg').send(task.qr); });
    app.delete('/api/wx-login/tasks/:taskId', (req, res) => {
        const task = tasks.get(String(req.params.taskId || ''));
        if (!task) return res.status(404).json({ ok: false, error: 'Login task not found or expired' });
        destroy(task);
        return res.json({ ok: true });
    });
    app.get('/api/wx-login/tasks/:taskId/status', async (req, res) => {
        const task = findTask(req, res);
        if (!task) return;
        try {
            await ensurePolled(task);
            const data = publicTask(task);
            if (task.status === 'cancelled' || task.status === 'expired') destroy(task);
            res.json({ ok: true, data });
        } catch (error: any) {
            task.status = 'failed';
            destroy(task);
            res.status(502).json({ ok: false, error: error.message });
        }
    });
    app.post('/api/wx-login/tasks/:taskId/confirm', async (req, res) => {
        const task = findTask(req, res);
        if (!task) return;
        try {
            await ensurePolled(task);
            await ensureConfirmed(task);
            res.json({ ok: true, data: publicTask(task) });
        } catch (error: any) {
            task.status = 'failed';
            destroy(task);
            res.status(502).json({ ok: false, error: error.message });
        }
    });
    app.post('/api/wx-login/tasks/:taskId/code', async (req, res) => {
        const task = findTask(req, res);
        if (!task) return;
        try {
            if (task.codeResult) return res.json({ ok: true, data: task.codeResult });
            if (!task.codePending) {
                task.codePending = (async () => {
                    await ensurePolled(task);
                    if (task.confirmPending) await task.confirmPending;
                    if (task.status !== 'ready_for_code') await ensureConfirmed(task);
                    if (task.status !== 'ready_for_code') throw new Error('Login code is not ready');
                    if (!task.code) await consumeCode(task);
                    issuedCodes.set(task.code!, { openid: task.session.openid || '', createdAt: Date.now() });
                    // 续期凭据随 Code 一起下发：前端在新增/重新登录账号时一并提交，之后就能免扫码续期。
                    const channel = getChannel(task.session.channel);
                    const credential = {
                        wxid: task.session.openid || '',
                        refreshtoken: task.session.refreshtoken || '',
                        accesstoken: task.session.accesstoken || '',
                        loginBuffer: task.session.loginBuffer || '',
                        expires_in: Number(task.session.expires_in) || 0,
                        expires_at: Number(task.session.expires_at) || 0,
                        wxCredentialRefreshedAt: Number(task.session.expires_at) ? Date.now() : 0,
                        // 渠道随凭据一起落库：续期端点按渠道分派，一次性票据渠道跳过自动连回。
                        wxLoginProvider: channel.id,
                        canRefresh: channel.canRefresh,
                        hostAppId: task.session.hostAppId || '',
                        // 应用宝渠道的注册 guid 随凭据落库（审计与风控留痕），旧渠道为空串。
                        wxLoginGuid: String(task.session.providerData?.guid || ''),
                    };
                    // 免扫码自动连回交接：凭据快照登记给 wx-keepalive，被踢下线后自动重连。
                    let autoReloginReady = false;
                    try {
                        autoReloginReady = wxCredentialHandoff.register(task.code, buildCredentialSnapshot(task));
                    } catch (error) {
                        console.warn(`[wx-login] 凭据交接登记失败：${(error as Error)?.message || error}`);
                    }
                    const body: any = (req.body && typeof req.body === 'object') ? req.body : {};
                    const accountId = String(body.account_id || body.accountId || '').trim();
                    // 只要拿到长效凭证就写回：部分环境不回传 refreshtoken，
                    // 但 loginBuffer 仍可直接换 Code，不能因为缺 refreshtoken 就丢掉整套凭据。
                    let credentialSaveError = '';
                    let codeSavedToAccount = false;
                    if (accountId && (credential.refreshtoken || credential.loginBuffer)) {
                        // 编辑重扫场景：直接把新凭据写回账号，避免只更新 Code 导致下次续期用旧 token。
                        try {
                            store.addOrUpdateAccount({
                                id: accountId,
                                code: task.code,
                                wxid: credential.wxid,
                                refreshtoken: credential.refreshtoken,
                                accesstoken: credential.accesstoken,
                                loginBuffer: credential.loginBuffer,
                                wxLoginProvider: credential.wxLoginProvider,
                                wxLoginGuid: credential.wxLoginGuid,
                                expires_in: credential.expires_in,
                                expires_at: credential.expires_at,
                                wxCredentialRefreshedAt: credential.wxCredentialRefreshedAt,
                                wxCredentialLastAttemptAt: Date.now(),
                                wxCredentialRefreshError: '',
                            });
                            codeSavedToAccount = true;
                        } catch (error: any) {
                            // 账号不存在时 addOrUpdateAccount 是静默跳过（不抛错），能走到这里
                            // 说明是写盘失败：长效凭据没落盘，重启后必然丢，不能回报成功让前端
                            // 以为免扫码续期已经生效。同时把原因落日志，别只靠前端 toast。
                            credentialSaveError = String((error && error.message) || error);
                            console.error(`[微信登录] 账号 ${accountId} 长效凭据保存失败：${credentialSaveError}`);
                        }
                    }
                    const data = {
                        openid: task.session.openid,
                        app_id: TARGET_APP_ID,
                        code: task.code,
                        nickname: task.session.nickname || '',
                        credential,
                        auto_relogin_ready: autoReloginReady,
                        code_saved: codeSavedToAccount,
                        err_msg: LOGIN_OK_MESSAGE,
                    };
                    // 保留任务与一次性响应快照，供并发/重复请求复用；凭据 session 先销毁。
                    task.codeResult = data;
                    task.status = 'completed';
                    clearSession(task);
                    if (credentialSaveError) task.codeResult = { ok: false, saveError: credentialSaveError };
                    return data;
                })().finally(() => { task.codePending = undefined; });
            }
            const data = await task.codePending;
            if ((data as any)?.saveError) {
                return res.status(500).json({ ok: false, error: `凭据保存失败，请重试：${(data as any).saveError}` });
            }
            res.json({ ok: true, data });
        } catch (error: any) {
            task.status = 'failed';
            destroy(task);
            res.status(502).json({ ok: false, error: error.message });
        }
    });

    // 微信扫码登录：用一次性 code 直接登录或建号，返回会话 token。
    // code 由 /code 接口签发，仅存在于内存映射中，消费即失效，防止重放。
    app.post('/api/wx-login/login', (req, res) => {
        const body = (req.body && typeof req.body === 'object') ? req.body : {};
        const code = String(body.code || '').trim();
        const openid = String(body.openid || '').trim();
        if (!code || !openid) return res.status(400).json({ ok: false, error: '缺少登录凭证' });

        const issued = issuedCodes.get(code);
        if (!issued || Date.now() - issued.createdAt > CODE_TTL_MS || issued.openid !== openid) {
            return res.status(401).json({ ok: false, error: '登录凭证无效或已过期', errorType: 'invalid_credentials' });
        }
        issuedCodes.delete(code);

        const userStore = require('../../models/user-store');
        const loginAudit = require('../../services/login-audit');
        const ip = getClientIp(req);
        const userAgent = String(req.headers['user-agent'] || '');

        try {
            // 已有微信用户直接登录，没有则建号（默认 1 天，与免费领取一致）
            const existing = userStore.findByWxOpenid(openid);
            let user;
            if (existing) {
                user = existing;
                if (!user.enabled) return res.status(403).json({ ok: false, error: '账号已被禁用', errorType: 'disabled' });
                if (user.expiresAt && user.expiresAt <= Date.now()) return res.status(401).json({ ok: false, error: '账号已到期，请续费后登录', errorType: 'expired' });
            } else {
                const created = userStore.createWxUser({ openid, nickname: String(body.nickname || '').trim(), days: 1 });
                if (!created.ok) return res.status(400).json({ ok: false, error: created.error });
                user = created.user;
            }

            user.lastLoginAt = Date.now();
            const session = userStore.createSession({
                userId: user.id,
                username: user.username,
                role: 'user',
                ip,
            });
            ctx.tokens.add(session.token);

            loginAudit.recordLoginAudit({
                username: user.username,
                role: 'user',
                ip,
                action: 'login',
                result: 'success',
                reason: 'wx_qr',
                userAgent,
            });

            res.json({
                ok: true,
                data: {
                    token: session.token,
                    role: 'user',
                    user: userStore.publicUser(user),
                    expiresAt: user.expiresAt,
                    mustChangePassword: false,
                },
            });
        }
        catch (error: any) {
            loginAudit.recordLoginAudit({
                username: openid,
                role: 'user',
                ip,
                action: 'login',
                result: 'failure',
                reason: String(error?.message || 'wx_login_error'),
                userAgent,
            });
            res.status(500).json({ ok: false, error: error.message });
        }
    });
}

module.exports = { mountWxLoginRoutes };
