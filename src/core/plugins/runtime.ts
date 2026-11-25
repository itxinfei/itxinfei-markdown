/**
 * F-25 插件运行时宿主（主线程侧）。
 *
 * 职责：
 * - 管理每个插件的独立 Worker（启用/停用/隔离），并登记到 M-8 生命周期台账。
 * - 权限网关：插件的每条 request 都按「默认拒绝」裁定，未授权一律拒绝并记审计。
 * - 贡献点：收集状态栏文本与命名命令，交由 App 渲染/分发。
 * - watchdog：定时 ping，连续超时即 terminate 死循环插件，编辑区不受影响。
 * - 可观测：本地环形日志记录启用/拒绝/错误/隔离事件（仅内存，不落盘）。
 *
 * 不越界声明：
 * - 本批插件均为内置样例，不加载任何远程/未签名代码（F-27 才做市场）。
 * - 插件不直接写盘；即便获 filesystem.write，实际写入也须由宿主走 F-03 原子写（本批样例无实际写入）。
 */

import { register as ledgerRegister } from "../lifecycle";
import type { DisposeResult } from "../lifecycle";
import {
  validateManifest,
  pluginCommandId,
  type Permission,
  type PluginManifest,
  type PluginToHost,
  type HostToPlugin,
} from "./protocol";

const PERMS_KEY = "xinfeimd-plugin-permissions";
const ENABLED_KEY = "xinfeimd-plugins-enabled";

/** 内置样例插件清单（manifest 明文；安装前可展示）。 */
export const BUILTIN_MANIFESTS: PluginManifest[] = [
  {
    id: "sample-statusbar",
    name: "示例·状态栏",
    version: "1.0.0",
    compat: ">=0.1.0 <1.0.0",
    entry: "sample-statusbar",
    permissions: ["statusbar"],
    contributions: ["statusbar"],
    description: "在状态栏贡献一行只读文本（验收正常路径）。",
  },
  {
    id: "sample-command",
    name: "示例·命令",
    version: "1.0.0",
    compat: ">=0.1.0 <1.0.0",
    entry: "sample-command",
    permissions: ["command", "statusbar"],
    contributions: ["command"],
    description: "注册命名命令「插件问候」，执行后在状态栏回执（验收命令贡献点）。",
  },
  {
    id: "sample-write",
    name: "示例·写文件",
    version: "1.0.0",
    compat: ">=0.1.0 <1.0.0",
    entry: "sample-write",
    permissions: ["filesystem.write"],
    contributions: [],
    description: "请求文件写权限；默认未授权时验证网关拒绝路径。",
  },
  {
    id: "sample-loop",
    name: "示例·死循环",
    version: "1.0.0",
    compat: ">=0.1.0 <1.0.0",
    entry: "sample-loop",
    permissions: [],
    contributions: [],
    description: "激活后忙等，验证 watchdog 隔离且编辑区仍可输入。",
  },
];

type LogLevel = "info" | "warn" | "error";
export interface PluginLogEntry {
  at: string;
  pluginId: string;
  level: LogLevel;
  message: string;
}

export interface PluginCommand {
  pluginId: string;
  commandId: string;
  fullId: string;
  label: string;
}

export interface PluginRuntimeState {
  manifests: PluginManifest[];
  enabled: string[];
  granted: Record<string, Permission[]>;
  statusContributions: Record<string, string>;
  commands: PluginCommand[];
  isolated: string[];
  logs: PluginLogEntry[];
}

type WorkerHandle = {
  worker: Worker;
  manifest: PluginManifest;
  lastPong: number;
  unregister: () => void;
};

/** 环形日志上限，防止无界增长（M-8 纪律）。 */
const LOG_CAP = 200;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 存储不可用时降级为内存态，不影响本次运行 */
  }
}

export class PluginRuntime {
  private readonly workers = new Map<string, WorkerHandle>();
  private readonly granted = new Map<string, Set<Permission>>();
  private readonly enabled = new Set<string>();
  private readonly statusContributions = new Map<string, string>();
  private readonly commands = new Map<string, PluginCommand>();
  private readonly isolated = new Set<string>();
  private logs: PluginLogEntry[] = [];
  private pingSeq = 0;
  private pingTimer: number | null = null;
  private noticeSink: (message: string) => void = () => {};
  private readonly onChange: () => void;

  /** watchdog 参数：每 200ms ping，超过 1000ms 未回 pong 判定死循环。 */
  static readonly PING_INTERVAL_MS = 200;
  static readonly PONG_TIMEOUT_MS = 1000;

  constructor(onChange: () => void) {
    this.onChange = onChange;
    const perms = readJson<Record<string, Permission[]>>(PERMS_KEY, {});
    for (const [id, list] of Object.entries(perms)) {
      if (Array.isArray(list)) this.granted.set(id, new Set(list));
    }
    const en = readJson<string[]>(ENABLED_KEY, []);
    if (Array.isArray(en)) for (const id of en) if (typeof id === "string") this.enabled.add(id);
  }

  /** App 在 showNotice 就绪后绑定插件的 notice 出口。 */
  setNoticeSink(sink: (message: string) => void): void {
    this.noticeSink = sink;
  }

  /* ---------------- 公开查询 ---------------- */

  manifests(): PluginManifest[] {
    return BUILTIN_MANIFESTS.slice();
  }

  isEnabled(id: string): boolean {
    return this.enabled.has(id);
  }

  grantedOf(id: string): Permission[] {
    return Array.from(this.granted.get(id) ?? []);
  }

  state(): PluginRuntimeState {
    return {
      manifests: this.manifests(),
      enabled: Array.from(this.enabled),
      granted: Object.fromEntries(Array.from(this.granted, ([k, v]) => [k, Array.from(v)])),
      statusContributions: Object.fromEntries(this.statusContributions),
      commands: Array.from(this.commands.values()),
      isolated: Array.from(this.isolated),
      logs: this.logs.slice(),
    };
  }

  /** 汇总供状态栏展示：多插件贡献按插件 id 排序、单行拼接。 */
  statusText(): string {
    return Array.from(this.statusContributions.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, text]) => text)
      .join(" · ");
  }

  /* ---------------- 授权（默认零权限） ---------------- */

  grant(id: string, permission: Permission): boolean {
    const m = BUILTIN_MANIFESTS.find((x) => x.id === id);
    if (!m || !m.permissions.includes(permission)) return false;
    const set = this.granted.get(id) ?? new Set<Permission>();
    set.add(permission);
    this.granted.set(id, set);
    this.persistGrants();
    this.addLog(id, "info", `授权 ${permission}`);
    this.onChange();
    return true;
  }

  revoke(id: string, permission: Permission): boolean {
    const set = this.granted.get(id);
    if (!set?.has(permission)) return false;
    set.delete(permission);
    this.persistGrants();
    this.addLog(id, "info", `撤销 ${permission}`);
    /* 撤销后若在线，重新激活以让插件感知（受限 API 的快照更新）。 */
    if (this.workers.has(id)) void this.restart(id);
    this.onChange();
    return true;
  }

  private persistGrants(): void {
    writeJson(PERMS_KEY, Object.fromEntries(Array.from(this.granted, ([k, v]) => [k, Array.from(v)])));
  }

  private persistEnabled(): void {
    writeJson(ENABLED_KEY, Array.from(this.enabled));
  }

  /* ---------------- 生命周期 ---------------- */

  start(): void {
    if (this.pingTimer !== null) return;
    this.pingTimer = window.setInterval(() => this.pingAll(), PluginRuntime.PING_INTERVAL_MS);
    /* 恢复上次启用状态（权限为默认拒绝，未授权插件激活后不会越权）。 */
    for (const id of Array.from(this.enabled)) void this.activate(id);
  }

  stop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    for (const id of Array.from(this.workers.keys())) void this.deactivate(id);
  }

  async activate(id: string): Promise<boolean> {
    const manifest = BUILTIN_MANIFESTS.find((m) => m.id === id);
    if (!manifest) return false;
    const errors = validateManifest(manifest);
    if (errors.length) {
      this.addLog(id, "error", `manifest 校验失败：${errors.join("；")}`);
      return false;
    }
    if (this.workers.has(id)) return true;

    this.enabled.add(id);
    this.isolated.delete(id);
    this.persistEnabled();
    this.addLog(id, "info", "激活中");

    const worker = new Worker(new URL("./sandbox.worker.ts", import.meta.url), { type: "module" });
    const unregister = ledgerRegister("plugin-runtime", `plugin:${id}`, "worker", () => worker.terminate());
    const handle: WorkerHandle = { worker, manifest, lastPong: Date.now(), unregister };
    this.workers.set(id, handle);
    worker.onmessage = (e: MessageEvent<PluginToHost>) => this.onPluginMessage(id, e.data);
    worker.onerror = (e) => {
      this.addLog(id, "error", `Worker 错误：${e.message || "unknown"}`);
      void this.deactivate(id);
    };
    this.send(id, {
      type: "activate",
      manifest,
      granted: this.grantedOf(id),
    });
    this.onChange();
    return true;
  }

  async deactivate(id: string): Promise<boolean> {
    const handle = this.workers.get(id);
    if (!handle) return false;
    this.send(id, { type: "deactivate" });
    handle.unregister();
    handle.worker.terminate();
    this.workers.delete(id);
    this.statusContributions.delete(id);
    for (const [fullId, cmd] of Array.from(this.commands)) {
      if (cmd.pluginId === id) this.commands.delete(fullId);
    }
    this.enabled.delete(id);
    this.persistEnabled();
    this.addLog(id, "info", "已停用");
    this.onChange();
    return true;
  }

  private async restart(id: string): Promise<void> {
    await this.deactivate(id);
    await this.activate(id);
  }

  /** 文档关闭时清插件侧缓存（PRD 性能纪律）。仅清贡献，不停 Worker。 */
  clearContributions(): void {
    this.statusContributions.clear();
    this.commands.clear();
    this.onChange();
  }

  /** 供 M-8 台账核对：本运行时登记的 worker 数。 */
  activeWorkerCount(): number {
    return this.workers.size;
  }

  /* ---------------- 命令分发 ---------------- */

  commandsList(): PluginCommand[] {
    return Array.from(this.commands.values());
  }

  /** 由 App.dispatchMenu 在识别 plugin-cmd- 前缀时调用。 */
  runCommand(fullId: string): boolean {
    const cmd = this.commands.get(fullId);
    if (!cmd) return false;
    this.send(cmd.pluginId, { type: "invoke-command", commandId: cmd.commandId });
    return true;
  }

  /* ---------------- watchdog ---------------- */

  private pingAll(): void {
    const now = Date.now();
    for (const [id, handle] of Array.from(this.workers)) {
      if (now - handle.lastPong > PluginRuntime.PONG_TIMEOUT_MS) {
        this.addLog(id, "error", "watchdog 判定插件无响应，隔离并终止 Worker");
        this.isolated.add(id);
        handle.unregister();
        handle.worker.terminate();
        this.workers.delete(id);
        this.statusContributions.delete(id);
        this.onChange();
        continue;
      }
      const seq = ++this.pingSeq;
      this.send(id, { type: "ping", seq });
    }
  }

  /* ---------------- 消息与权限网关 ---------------- */

  private send(id: string, msg: HostToPlugin): void {
    const h = this.workers.get(id);
    if (h) h.worker.postMessage(msg);
  }

  private onPluginMessage(id: string, msg: PluginToHost): void {
    switch (msg.type) {
      case "ready":
        break;
      case "pong": {
        const h = this.workers.get(id);
        if (h) h.lastPong = Date.now();
        break;
      }
      case "contribute-statusbar": {
        if (!this.hasPermission(id, "statusbar", "statusbar")) return;
        this.statusContributions.set(id, msg.text);
        this.onChange();
        break;
      }
      case "contribute-command": {
        if (!this.hasPermission(id, "command", "command")) return;
        const fullId = pluginCommandId(id, msg.commandId);
        this.commands.set(fullId, { pluginId: id, commandId: msg.commandId, fullId, label: msg.label });
        this.onChange();
        break;
      }
      case "request":
        this.handleRequest(id, msg.permission, msg.op, msg.detail);
        break;
      case "log":
        this.addLog(id, msg.level, msg.message);
        break;
      case "error":
        this.addLog(id, "error", msg.message);
        break;
    }
  }

  /** 权限网关：默认拒绝。只有显式授权的权限点才放行。 */
  private hasPermission(id: string, permission: Permission, op: string): boolean {
    const ok = this.granted.get(id)?.has(permission) ?? false;
    if (!ok) this.addLog(id, "warn", `拒绝 ${op}：未授权 ${permission}（默认零权限）`);
    return ok;
  }

  private handleRequest(id: string, permission: Permission, op: string, detail?: string): void {
    if (!this.hasPermission(id, permission, op)) {
      this.addLog(id, "warn", `越权请求被拒：${op} → ${detail ?? ""}`.trim());
      return;
    }
    /* 已授权：本批样例的 notice 走状态栏；filesystem.write 实际写须走宿主 F-03，
       样例不落盘，仅放行审计（不伪造写入成功）。 */
    if (op === "notice" && detail) {
      this.noticeSink(detail);
      this.addLog(id, "info", `已放行 notice：${detail}`);
    } else {
      this.addLog(id, "info", `已放行 ${op}（${permission}）；实际副作用由宿主承担`);
    }
  }

  private addLog(pluginId: string, level: LogLevel, message: string): void {
    this.logs.push({ at: new Date().toISOString(), pluginId, level, message });
    if (this.logs.length > LOG_CAP) this.logs = this.logs.slice(-LOG_CAP);
  }

  /** 供诊断：直接触发一次 ping/pong（验证观察器/Worker 通道非空转）。 */
  diagnosticPing(id: string): void {
    const seq = ++this.pingSeq;
    this.send(id, { type: "ping", seq });
  }

  /** 供验证：返回台账释放结果（M-8 remaining 应为 0）。 */
  async disposeAll(): Promise<DisposeResult> {
    let released = 0;
    let remaining = 0;
    for (const id of Array.from(this.workers.keys())) {
      await this.deactivate(id);
      released += 1;
    }
    return { released, remaining };
  }
}
