export {};
import type { ScanChannel } from './types';
export interface PcmgrCredential {
    accountId: number;
    loginKey: string;
    clientGuid: string;
    unionId: string;
    nickname: string;
    avatar: string;
    renewedAt: number;
    renewInterval: number;
}
export declare const pcmgrChannel: ScanChannel;
//# sourceMappingURL=pcmgr.d.ts.map