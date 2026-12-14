export {};
export declare function encodeVarint(value: number | bigint): Buffer;
export interface PbField {
    int?: number;
    bytes?: Buffer;
}
/** 只按需要读取顶层字段，避免引入完整 protobuf 解析。 */
export declare function readTopLevel(raw: Buffer, stage?: string): Map<number, PbField>;
export declare function callPcmgr(command: number, guid: Buffer, request: Buffer, timeoutMs: number): Promise<Buffer>;
//# sourceMappingURL=pcmgr-transport.d.ts.map