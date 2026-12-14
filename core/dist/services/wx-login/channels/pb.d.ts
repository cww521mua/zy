export {};
/**
 * 极简 protobuf 编解码。渠道兑换接口的字段都很浅，不需要引入完整 runtime；
 * 这里只支持 varint / length-delimited，并对重复字段、截断和越界做严格校验，
 * 避免把上游的异常回包当成有效数据。
 */
export type PbValue = {
    wire: 0 | 2;
    n?: bigint;
    b?: Buffer;
};
export declare function writeVarint(value: number | bigint): Buffer;
export declare function tag(field: number, wire: 0 | 2): Buffer;
export declare function pbVarint(field: number, value: number | bigint): Buffer;
export declare function pbBytes(field: number, value: Buffer | string): Buffer;
export declare function pbMessage(field: number, parts: Buffer[]): Buffer;
export interface PbFields {
    get(field: number): PbValue | undefined;
    has(field: number): boolean;
    bytes(field: number): Buffer | undefined;
    int(field: number): number | undefined;
}
export declare function decode(raw: Buffer): PbFields;
/** 读取 varint 字段并转换为有符号 32 位，用于上游错误码。 */
export declare function readInt32(fields: PbFields, field: number): number | null;
//# sourceMappingURL=pb.d.ts.map