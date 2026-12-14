"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeVarint = writeVarint;
exports.tag = tag;
exports.pbVarint = pbVarint;
exports.pbBytes = pbBytes;
exports.pbMessage = pbMessage;
exports.decode = decode;
exports.readInt32 = readInt32;
function writeVarint(value) {
    let v = BigInt(value);
    if (v < 0n)
        v = BigInt.asUintN(64, v);
    const out = [];
    do {
        let byte = Number(v & 0x7fn);
        v >>= 7n;
        if (v)
            byte |= 0x80;
        out.push(byte);
    } while (v);
    return Buffer.from(out);
}
function tag(field, wire) {
    return writeVarint(field * 8 + wire);
}
function pbVarint(field, value) {
    return Buffer.concat([tag(field, 0), writeVarint(value)]);
}
function pbBytes(field, value) {
    const data = Buffer.isBuffer(value) ? value : Buffer.from(value, 'utf8');
    return Buffer.concat([tag(field, 2), writeVarint(data.length), data]);
}
function pbMessage(field, parts) {
    return pbBytes(field, Buffer.concat(parts));
}
function readVarint(raw, offset) {
    let result = 0n;
    let shift = 0n;
    for (let i = offset; i < raw.length; i++) {
        const byte = raw[i];
        result |= BigInt(byte & 0x7f) << shift;
        if (!(byte & 0x80))
            return [result, i + 1];
        shift += 7n;
        if (shift > 63n)
            break;
    }
    throw new Error('truncated protobuf varint');
}
function decode(raw) {
    const map = new Map();
    let offset = 0;
    while (offset < raw.length) {
        const [key, next] = readVarint(raw, offset);
        offset = next;
        const field = Number(key >> 3n);
        const wire = Number(key & 7n);
        if (field <= 0)
            throw new Error('invalid protobuf field');
        if (map.has(field))
            throw new Error(`duplicate protobuf field ${field}`);
        if (wire === 0) {
            const [value, end] = readVarint(raw, offset);
            offset = end;
            map.set(field, { wire: 0, n: value });
        }
        else if (wire === 2) {
            const [length, start] = readVarint(raw, offset);
            offset = start;
            const size = Number(length);
            if (!Number.isSafeInteger(size) || size < 0 || start + size > raw.length) {
                throw new Error('truncated protobuf bytes');
            }
            map.set(field, { wire: 2, b: raw.subarray(start, start + size) });
            offset = start + size;
        }
        else if (wire === 5) {
            if (offset + 4 > raw.length)
                throw new Error('truncated protobuf fixed32');
            map.set(field, { wire: 0, n: BigInt(raw.readUInt32LE(offset)) });
            offset += 4;
        }
        else if (wire === 1) {
            if (offset + 8 > raw.length)
                throw new Error('truncated protobuf fixed64');
            map.set(field, { wire: 0, n: raw.readBigUInt64LE(offset) });
            offset += 8;
        }
        else {
            throw new Error(`unsupported protobuf wire type ${wire}`);
        }
    }
    return {
        get: field => map.get(field),
        has: field => map.has(field),
        bytes(field) {
            const v = map.get(field);
            return v && v.wire === 2 ? v.b : undefined;
        },
        int(field) {
            const v = map.get(field);
            return v && v.wire === 0 && v.n !== undefined ? Number(v.n) : undefined;
        },
    };
}
/** 读取 varint 字段并转换为有符号 32 位，用于上游错误码。 */
function readInt32(fields, field) {
    const value = fields.get(field);
    if (!value || value.wire !== 0 || value.n === undefined)
        return null;
    return Number(BigInt.asIntN(32, value.n));
}
//# sourceMappingURL=pb.js.map