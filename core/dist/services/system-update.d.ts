import type { ReleasesSummary, RollbackReleaseItem } from './release-manager';
declare const spawn: any;
export interface IncomingCommitInfo {
    hash: string;
    shortHash: string;
    subject: string;
    author: string;
    timestampMs: number;
}
export interface PanelUpdateJobState {
    id: string;
    pid?: number;
    status: 'running' | 'succeeded' | 'failed';
    phase: string;
    detail?: string;
    startedAt: number;
    updatedAt: number;
    finishedAt?: number;
    exitCode?: number | null;
    error?: string;
    fromCommit?: string;
    targetCommit?: string;
    recentLines: string[];
}
export interface SystemUpdateStatus {
    mode: 'source' | 'docker' | 'binary' | 'unknown';
    gitSupported: boolean;
    unsupportedReason: string;
    applySupported: boolean;
    applyUnsupportedReason: string;
    branch: string;
    detached: boolean;
    commit: string;
    shortCommit: string;
    commitSubject: string;
    startupCommit: string;
    needsApply: boolean;
    updateHint: string;
    hostMaintenance: string;
    upstream: string;
    remote: string;
    remoteBranch: string;
    behindCount: number;
    aheadCount: number;
    dirtyFiles: string[];
    incomingCommits: IncomingCommitInfo[];
    canCheck: boolean;
    canPull: boolean;
    canApply: boolean;
    restartSupported: boolean;
    restartManager: 'systemd' | 'control' | 'none';
    restartReason: string;
    deployBusy: boolean;
    lastCheckedAt: number | null;
    lastCheckError: string;
    lastPulledAt: number | null;
    job: PanelUpdateJobState | null;
    releases: RollbackReleaseItem[];
    releasesSummary: ReleasesSummary;
    keepBackups: boolean;
}
export interface SystemUpdateServiceOptions {
    repoRoot?: string | null;
    runtimeDir?: string;
    releasesDir?: string;
    isPackaged?: boolean;
    isDocker?: boolean;
    invocationId?: string;
    controlManaged?: boolean;
    spawnRunner?: typeof spawn;
    execGit?: (cwd: string, args: string[], opts?: {
        timeoutMs?: number;
    }) => Promise<string>;
    now?: () => number;
}
/**
 * 网页内重启依赖进程退出后被自动拉起：systemd 的 Restart=always 或 start.sh 守护。
 * 直接 node 启动时退出就真的停了，必须拒绝，否则点一下按钮就把面板关掉。
 */
export declare function resolveRestartSupport(invocationId: string, controlManaged: boolean): {
    supported: boolean;
    manager: 'systemd' | 'control' | 'none';
    reason: string;
};
/** 镜像尝试时改写 git 参数：fetch 必须带 refspec，否则 remote-tracking 引用不会更新。 */
export declare function buildNetworkGitArgs(args: string[], remote: string | undefined, originUrl: string, mirror: string): string[];
export {};
//# sourceMappingURL=system-update.d.ts.map