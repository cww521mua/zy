"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TARGET_APP_ID = void 0;
exports.isWxPlatform = isWxPlatform;
exports.TARGET_APP_ID = 'wx5306c5978fdb76e4';
function isWxPlatform(platform) {
    const value = String(platform || '').trim().toLowerCase();
    return value === 'wx' || value === 'wechat';
}
//# sourceMappingURL=constants.js.map