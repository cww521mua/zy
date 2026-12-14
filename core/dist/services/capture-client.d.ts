export {};
/**
 * QQ 自动抓包服务客户端：面板只跟本服务的 /api/capture 通信，
 * 由服务端转发到 qq-capture 网关，避免把网关地址暴露给浏览器。
 */
interface CaptureClientOptions {
    baseUrl?: string;
    fetch?: typeof fetch;
    timeoutMs?: number;
}
interface CaptureRequestOptions {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
}
export declare function normalizeCaptureSession(payload?: any): any;
declare class CaptureClient {
    private baseUrl;
    private fetchImpl;
    private timeoutMs;
    constructor(options?: CaptureClientOptions);
    private assertConfigured;
    request(path: string, options?: CaptureRequestOptions): Promise<any>;
    requestBinary(path: string, options?: CaptureRequestOptions): Promise<{
        buffer: Buffer;
        contentType: string;
    }>;
    startSession(input?: Record<string, unknown>): Promise<any>;
    pollSession(sessionId: string): Promise<any>;
    cancelSession(sessionId: string): Promise<any>;
    getCert(): Promise<{
        buffer: Buffer;
        contentType: string;
    }>;
}
export { CaptureClient };
//# sourceMappingURL=capture-client.d.ts.map