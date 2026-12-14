import type { OfflineReminder, OfflineReminderChannel } from '../types/config';
export declare const PUSHOO_CHANNELS: Set<string>;
export declare function normalizePushChannel(input: Partial<OfflineReminderChannel>): OfflineReminderChannel;
/**
 * QQ 官方机器人目标格式：<type>:<id>，type 支持 c2c / group / channel。
 * 需要沙箱环境时在前面加 sandbox@，例如 sandbox@group:GROUP_OPENID。
 */
export declare const QQ_BOT_TARGET_PATTERN: RegExp;
export declare function parseQQBotTarget(input: unknown): {
    type: 'c2c' | 'group' | 'channel';
    target: string;
    sandbox: boolean;
} | null;
export declare function isPushChannelConfigured(entry: OfflineReminderChannel): boolean;
export declare function readPushChannels(config: Partial<OfflineReminder>): OfflineReminderChannel[];
export declare function singlePushChannel(saved: OfflineReminder, update: Partial<OfflineReminderChannel>): OfflineReminderChannel;
//# sourceMappingURL=push-channels.d.ts.map