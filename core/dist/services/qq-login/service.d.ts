export { reinitializeLoginCore, };
declare const QQ_MINIAPP_APP_ID = "1112386029";
declare global {
    var _qqLoginTask: {
        id: string;
        owner: string;
        status: QqLoginTaskStatus;
        qrImage: string;
        expiresAt: number;
        user?: any;
        result?: {
            code: string;
            uin: string;
            nickname: string;
        };
        cleanupPromise?: Promise<void>;
    } | undefined;
}
export type QqLoginTaskStatus = 'waiting_scan' | 'scanned' | 'confirmed' | 'cancelled' | 'expired' | 'failed' | 'cleaning' | 'cleanup_failed';
export interface QqLoginTask {
    taskId: string;
    status: QqLoginTaskStatus;
    qrImage: string;
    expiresAt: number;
}
declare function createLoginTask(): Promise<QqLoginTask>;
declare function queryLoginStatus(taskId: string): Promise<QqLoginTask>;
declare function getMiniappCode(taskId: string): Promise<{
    code: string;
    nickname: string;
}>;
/**
 * 手动初始化扫码内核：网页端「初始化扫码」按钮。
 * 内核已登录 → 直接返回就绪，前端立刻重取码；未登录/卡死 → 异步重启 NapCat（约 20s），
 * 前端按 retryAfterMs 倒计时后自动重取二维码。
 */
declare function reinitializeLoginCore(): Promise<any>;
declare function cancelLoginTask(taskId: string): Promise<void>;
export { cancelLoginTask, createLoginTask, getMiniappCode, QQ_MINIAPP_APP_ID, queryLoginStatus, };
//# sourceMappingURL=service.d.ts.map