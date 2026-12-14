"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * 面板安全策略（落盘到 core/data/security.json）。
 *
 * 为什么单独放一个文件：
 * - store.json 走业务设置接口，任何一次「保存设置」都会整体重写，容易把安全项覆盖掉；
 * - 安全策略变更频率极低，独立文件便于备份与审计；
 * - 文件不存在时使用下面的默认值，升级不需要迁移脚本。
 */
const fs = require('node:fs');
const { getDataFile, ensureDataDir } = require('../config/runtime-paths');
const netIp = require('./net-ip');
const POLICY_FILE = getDataFile('security.json');
const MAX_RULES = 200;
const DEFAULT_POLICY = {
    adminIpAllowlist: [],
    adminIpBinding: true,
    trustedProxies: ['127.0.0.1', '::1'],
    flagNewAdminIp: true,
};
let cache = null;
function sanitizeRules(input) {
    if (!Array.isArray(input))
        return [];
    const seen = new Set();
    const out = [];
    for (const item of input) {
        const rule = String(item == null ? '' : item).trim();
        if (!rule || !netIp.isValidRule(rule))
            continue;
        const key = rule.toLowerCase();
        if (seen.has(key))
            continue;
        seen.add(key);
        out.push(rule);
        if (out.length >= MAX_RULES)
            break;
    }
    return out;
}
function normalizePolicy(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    return {
        adminIpAllowlist: sanitizeRules(input.adminIpAllowlist),
        adminIpBinding: input.adminIpBinding === undefined
            ? DEFAULT_POLICY.adminIpBinding
            : input.adminIpBinding === true,
        trustedProxies: sanitizeRules(input.trustedProxies).length
            ? sanitizeRules(input.trustedProxies)
            : [...DEFAULT_POLICY.trustedProxies],
        flagNewAdminIp: input.flagNewAdminIp === undefined
            ? DEFAULT_POLICY.flagNewAdminIp
            : input.flagNewAdminIp === true,
    };
}
function getPolicy() {
    try {
        const stat = fs.statSync(POLICY_FILE);
        if (cache && cache.mtimeMs === stat.mtimeMs)
            return cache.policy;
        const raw = JSON.parse(fs.readFileSync(POLICY_FILE, 'utf8'));
        const policy = normalizePolicy(raw);
        cache = { mtimeMs: stat.mtimeMs, policy };
        return policy;
    }
    catch {
        // 文件缺失或损坏一律回落到默认策略，不能让安全校验把面板锁死
        cache = null;
        return { ...DEFAULT_POLICY };
    }
}
function savePolicy(patch) {
    const next = normalizePolicy({ ...getPolicy(), ...(patch || {}) });
    ensureDataDir();
    const tmp = `${POLICY_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, POLICY_FILE);
    cache = null;
    return next;
}
/** 管理员登录是否允许来自该 IP；白名单为空表示放行。 */
function isAdminIpAllowed(ip) {
    const policy = getPolicy();
    if (!policy.adminIpAllowlist.length)
        return true;
    return netIp.matchAnyRule(ip, policy.adminIpAllowlist);
}
function isAdminIpBindingEnabled() {
    return getPolicy().adminIpBinding;
}
/** 只有来自可信代理的连接才采信转发头，避免 X-Forwarded-For 伪造来源。 */
function isTrustedProxy(ip) {
    const target = netIp.normalizeIp(ip);
    if (!target)
        return false;
    const policy = getPolicy();
    if (netIp.isLoopback(target))
        return true;
    return netIp.matchAnyRule(target, policy.trustedProxies);
}
module.exports = {
    POLICY_FILE,
    MAX_RULES,
    DEFAULT_POLICY,
    getPolicy,
    savePolicy,
    isAdminIpAllowed,
    isAdminIpBindingEnabled,
    isTrustedProxy,
};
//# sourceMappingURL=security-policy.js.map