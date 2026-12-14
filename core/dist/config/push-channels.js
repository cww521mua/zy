"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QQ_BOT_TARGET_PATTERN = exports.PUSHOO_CHANNELS = void 0;
exports.normalizePushChannel = normalizePushChannel;
exports.parseQQBotTarget = parseQQBotTarget;
exports.isPushChannelConfigured = isPushChannelConfigured;
exports.readPushChannels = readPushChannels;
exports.singlePushChannel = singlePushChannel;
exports.PUSHOO_CHANNELS = new Set([
    // 邮箱：endpoint 存接收邮箱，发件方走全局 SMTP 配置（见 config/email.ts）。
    'email',
    'webhook', 'qmsg', 'serverchan', 'pushplus', 'pushplushxtrip',
    'dingtalk', 'wecom', 'bark', 'gocqhttp', 'onebot', 'atri',
    'pushdeer', 'igot', 'telegram', 'feishu', 'ifttt', 'wecombot',
    'discord', 'wxpusher', 'meow', 'qqbot',
]);
function normalizePushChannel(input) {
    const channel = String(input.channel ?? '').trim().toLowerCase();
    let endpoint = String(input.endpoint ?? '').trim();
    let token = String(input.token ?? '').trim();
    const secret = String(input.secret ?? '').trim();
    if (channel === 'dingtalk' && token) {
        endpoint ||= /^https?:\/\//i.test(token) ? token : `https://oapi.dingtalk.com/robot/send?access_token=${encodeURIComponent(token)}`;
        token = '';
    }
    return { channel, endpoint, token, secret, enabled: input.enabled === true };
}
/**
 * QQ 官方机器人目标格式：<type>:<id>，type 支持 c2c / group / channel。
 * 需要沙箱环境时在前面加 sandbox@，例如 sandbox@group:GROUP_OPENID。
 */
exports.QQ_BOT_TARGET_PATTERN = /^(?:sandbox@)?(c2c|group|channel):([A-Za-z0-9_\-+=/.]{6,128})$/;
function parseQQBotTarget(input) {
    const text = String(input ?? '').trim();
    const matched = exports.QQ_BOT_TARGET_PATTERN.exec(text);
    if (!matched)
        return null;
    return {
        type: matched[1],
        target: matched[2],
        sandbox: text.startsWith('sandbox@'),
    };
}
function isPushChannelConfigured(entry) {
    // 邮箱渠道没有 token，接收地址存在 endpoint 里。
    if (entry.channel === 'email')
        return Boolean(entry.endpoint);
    if (entry.channel === 'qqbot') {
        return Boolean(parseQQBotTarget(entry.endpoint) && entry.token && entry.secret);
    }
    return Boolean(entry.channel === 'webhook' || entry.channel === 'dingtalk' ? entry.endpoint : entry.token);
}
function readPushChannels(config) {
    // 早期配置把渠道名存放在 endpoint，钉钉则可能只保存了 access token。
    const oldName = String(config.endpoint ?? '').trim().toLowerCase();
    const namedEndpoint = !config.channel && exports.PUSHOO_CHANNELS.has(oldName);
    const entries = Array.isArray(config.channels) ? config.channels : [{
            ...config, channel: config.channel || (namedEndpoint ? oldName : 'webhook'),
            endpoint: namedEndpoint ? '' : config.endpoint, enabled: true,
        }];
    const channels = new Map();
    for (const raw of entries) {
        if (!raw || typeof raw !== 'object')
            continue;
        const entry = normalizePushChannel(raw);
        if (!exports.PUSHOO_CHANNELS.has(entry.channel) || !(entry.endpoint || entry.token || entry.secret))
            continue;
        entry.enabled &&= isPushChannelConfigured(entry);
        channels.set(entry.channel, entry);
    }
    return [...channels.values()];
}
function singlePushChannel(saved, update) {
    const channel = String(update.channel ?? saved.channel).trim().toLowerCase();
    const existing = saved.channels.find(entry => entry.channel === channel);
    return normalizePushChannel({ ...existing, ...update, channel, enabled: update.enabled ?? true });
}
//# sourceMappingURL=push-channels.js.map