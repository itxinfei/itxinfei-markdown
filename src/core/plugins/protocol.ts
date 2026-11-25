/**
 * F-25 插件运行时：主线程 <-> Worker 的消息协议与 Manifest 契约。
 *
 * 设计约束（PRD 4.10 / F-25）：
 * - Manifest 明文可读，安装前展示；id/version/兼容范围/入口/权限声明/贡献点。
 * - 默认零权限；权限逐项授权、可撤销、可限定当前工作区。
 * - 插件无 DOM 直访，仅经消息 API 与宿主通信。
 * - 本文件被主线程与 Worker 同时引用，故只含纯类型与纯函数，不得引入 DOM。
 */

/** 权限点。默认一律未授予；`workspace:<path>` 表示限定到某工作区。 */
export type Permission =
  | "statusbar"        // 贡献状态栏文本
  | "command"          // 注册并执行命名命令
  | "filesystem.read"  // 读取文档文本
  | "filesystem.write" // 写入文档（必须仍走 F-03 原子写，由宿主保证）
  | "clipboard"        // 读写剪贴板
  | "network";         // 网络访问

export const ALL_PERMISSIONS: Permission[] = [
  "statusbar",
  "command",
  "filesystem.read",
  "filesystem.write",
  "clipboard",
  "network",
];

/** 插件声明的贡献点。本批实现 statusbar / command 两类。 */
export type ContributionKind = "statusbar" | "command";

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  /** 兼容的宿主版本区间，如 ">=0.1.0 <1.0.0"。本批仅展示与校验格式。 */
  compat: string;
  /** Worker 入口模块名（样例插件为内置模块名，非远程 URL）。 */
  entry: string;
  /** 插件声明所需权限（默认全部未授予，须宿主逐项授权）。 */
  permissions: Permission[];
  /** 声明的贡献点，安装前明示。 */
  contributions: ContributionKind[];
  description: string;
}

/** 合法 id：小写字母/数字/连字符，3~48 位。防止前缀注入与路径穿越。 */
const ID_RE = /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/;
const SEMVER_RE = /^\d+\.\d+\.\d(-[0-9A-Za-z.-]+)?$/;

/** Manifest 校验：返回错误数组，空数组表示合法。不抛异常，便于安装前展示。 */
export function validateManifest(m: unknown): string[] {
  const errors: string[] = [];
  if (!m || typeof m !== "object") return ["manifest 必须是对象"];
  const x = m as Record<string, unknown>;
  if (typeof x.id !== "string" || !ID_RE.test(x.id)) errors.push("id 非法（须 3~48 位小写字母/数字/连字符）");
  if (typeof x.name !== "string" || !x.name.trim()) errors.push("name 不能为空");
  if (typeof x.version !== "string" || !SEMVER_RE.test(x.version)) errors.push("version 须为 semver");
  if (typeof x.compat !== "string" || x.compat.length > 64) errors.push("compat 缺失或过长");
  if (typeof x.entry !== "string" || !ID_RE.test(x.entry)) errors.push("entry 非法");
  if (!Array.isArray(x.permissions) || x.permissions.some((p) => !ALL_PERMISSIONS.includes(p as Permission)))
    errors.push("permissions 含未知权限点");
  if (!Array.isArray(x.contributions) || x.contributions.some((c) => c !== "statusbar" && c !== "command"))
    errors.push("contributions 含未知贡献点");
  if (typeof x.description !== "string" || x.description.length > 500) errors.push("description 缺失或过长");
  return errors;
}

/* ---------------- 消息协议 ---------------- */

/** 主线程 -> Worker。 */
export type HostToPlugin =
  | { type: "activate"; manifest: PluginManifest; granted: Permission[] }
  | { type: "deactivate" }
  | { type: "invoke-command"; commandId: string; args?: Record<string, unknown> }
  /** watchdog 心跳：Worker 必须回 pong；连续超时即判定死循环。 */
  | { type: "ping"; seq: number };

/** Worker -> 主线程，全部是「请求」，权限由主线程网关裁定。 */
export type PluginToHost =
  | { type: "ready"; entry: string }
  | { type: "pong"; seq: number }
  | { type: "contribute-statusbar"; text: string }
  | { type: "contribute-command"; commandId: string; label: string }
  | { type: "request"; permission: Permission; op: string; detail?: string }
  | { type: "log"; level: "info" | "warn" | "error"; message: string }
  | { type: "error"; message: string };

/** 命令 id 前缀：原生菜单兜底转发与 dispatchMenu 都靠它识别插件命令。 */
export const PLUGIN_CMD_PREFIX = "plugin-cmd-";

/** 生成插件命令的完整 id（含插件命名空间，防冲突）。 */
export function pluginCommandId(pluginId: string, commandId: string): string {
  return `${PLUGIN_CMD_PREFIX}${pluginId}.${commandId}`;
}
