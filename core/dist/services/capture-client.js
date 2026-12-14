"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CaptureClient = void 0;
exports.normalizeCaptureSession = normalizeCaptureSession;
function normalizeCaptureSession(payload = {}) {
    const session = payload?.session && typeof payload.session === 'object' ? payload.session : payload;
    return {
        ...payload,
        ...session,
        sessionId: String(session?.id || payload?.sessionId || payload?.id || ''),
        statusText: payload?.statusText || payload?.message || session?.status,
        certUrl: payload?.certUrl,
    };
}
class CaptureClient {
    baseUrl;
    fetchImpl;
    timeoutMs;
    constructor(options = {}) {
        this.baseUrl = String(options.baseUrl || '').trim().replace(/\/+$/, '');
        this.fetchImpl = options.fetch || globalThis.fetch;
        this.timeoutMs = Math.max(1000, Number(options.timeoutMs || 30000) || 30000);
    }
    assertConfigured() {
        if (!this.baseUrl)
            throw Object.assign(new Error('QQ 抓包服务地址未配置'), { status: 503 });
    }
    async request(path, options = {}) {
        this.assertConfigured();
        const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
            method: options.method || 'GET',
            headers: { 'content-type': 'application/json', ...(options.headers || {}) },
            body: options.body === undefined ? undefined : JSON.stringify(options.body),
            signal: AbortSignal.timeout(this.timeoutMs),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok || payload?.ok === false) {
            throw Object.assign(new Error(payload?.error || payload?.message || `QQ 抓包服务请求失败: ${response.status}`), { status: response.status });
        }
        return payload?.data !== undefined ? payload.data : payload;
    }
    async requestBinary(path, options = {}) {
        this.assertConfigured();
        const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
            method: options.method || 'GET',
            headers: options.headers || {},
            signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (!response.ok) {
            const payload = await response.json?.().catch(() => null);
            throw Object.assign(new Error(payload?.error || payload?.message || `QQ 抓包服务请求失败: ${response.status}`), { status: response.status });
        }
        const contentType = response.headers?.get ? response.headers.get('content-type') || '' : '';
        return {
            buffer: Buffer.from(await response.arrayBuffer()),
            contentType: contentType || 'application/x-x509-ca-cert',
        };
    }
    async startSession(input = {}) {
        return normalizeCaptureSession(await this.request('/api/session/start', {
            method: 'POST',
            body: { platform: 'qq', ...input },
        }));
    }
    async pollSession(sessionId) {
        return normalizeCaptureSession(await this.request(`/api/session/${encodeURIComponent(String(sessionId))}`));
    }
    async cancelSession(sessionId) {
        return normalizeCaptureSession(await this.request(`/api/session/${encodeURIComponent(String(sessionId))}/stop`, { method: 'POST' }));
    }
    async getCert() {
        return this.requestBinary('/api/cert');
    }
}
exports.CaptureClient = CaptureClient;
//# sourceMappingURL=capture-client.js.map