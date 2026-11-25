/**
 * F-25 插件沙箱 Worker。
 *
 * 安全边界（PRD 4.10 / 16 章）：
 * - 本 Worker 内没有 window / document / localStorage / Tauri invoke，插件无法直访 DOM 或文件。
 * - 插件只能拿到宿主注入的受限 `api`（全部经 postMessage），权限由主线程网关裁定。
 * - 插件模块通过 `registerPlugin` 自注册；入口名必须匹配 manifest.entry，否则拒绝激活。
 * - watchdog 由主线程发 ping，本 Worker 回 pong；任何同步死循环都会让 pong 停发，
 *   主线程据此 terminate 本 Worker——编辑区在独立渲染上下文，不受影响。
 */

import type {
  HostToPlugin,
  PluginToHost,
  PluginManifest,
  Permission,
} from "./protocol";

type PluginContext = {
  manifest: PluginManifest;
  /** 已授权权限（只读快照；实际裁定仍在主线程）。 */
  granted: readonly Permission[];
};

type PluginModule = {
  activate: (api: PluginApi, context: PluginContext) => void | Promise<void>;
  deactivate?: () => void | Promise<void>;
  onCommand?: (commandId: string, args?: Record<string, unknown>) => void | Promise<void>;
};

/** 注入给插件的受限 API：每个方法都是一条消息，宿主可拒。 */
class PluginApi {
  constructor(private readonly post: (m: PluginToHost) => void) {}

  setStatusBar(text: string): void {
    this.post({ type: "contribute-statusbar", text: String(text).slice(0, 200) });
  }

  registerCommand(commandId: string, label: string): void {
    this.post({ type: "contribute-command", commandId: String(commandId).slice(0, 64), label: String(label).slice(0, 80) });
  }

  /** 插件请求使用某权限点做某事；宿主网关决定是否真正执行。 */
  request(permission: Permission, op: string, detail?: string): void {
    this.post({ type: "request", permission, op, detail });
  }

  log(level: "info" | "warn" | "error", message: string): void {
    this.post({ type: "log", level, message: String(message).slice(0, 500) });
  }
}

const registry = new Map<string, PluginModule>();

/** 插件模块在 Worker 顶层调用此函数自注册。 */
function registerPlugin(entry: string, mod: PluginModule): void {
  if (!entry || registry.has(entry)) return;
  registry.set(entry, mod);
}

const post = (m: PluginToHost): void => {
  (self as unknown as Worker).postMessage(m);
};

let active: { entry: string; mod: PluginModule; api: PluginApi } | null = null;

async function activate(manifest: PluginManifest, granted: Permission[]): Promise<void> {
  try {
    const mod = registry.get(manifest.entry);
    if (!mod) {
      post({ type: "error", message: `未找到插件入口模块：${manifest.entry}` });
      return;
    }
    const api = new PluginApi(post);
    active = { entry: manifest.entry, mod, api };
    await mod.activate(api, { manifest, granted });
    post({ type: "log", level: "info", message: `插件 ${manifest.id} 已激活` });
  } catch (error) {
    post({ type: "error", message: `插件 ${manifest.id} 激活失败：${String(error)}` });
  }
}

async function deactivate(): Promise<void> {
  if (!active?.mod.deactivate) {
    active = null;
    return;
  }
  try {
    await active.mod.deactivate();
  } catch (error) {
    post({ type: "error", message: `插件停用失败：${String(error)}` });
  }
  active = null;
}

self.onmessage = (event: MessageEvent<HostToPlugin>) => {
  const msg = event.data;
  switch (msg.type) {
    case "activate":
      void activate(msg.manifest, msg.granted);
      break;
    case "deactivate":
      void deactivate();
      break;
    case "invoke-command":
      void active?.mod.onCommand?.(msg.commandId, msg.args);
      break;
    case "ping":
      post({ type: "pong", seq: msg.seq });
      break;
  }
};

/* ---------------------------------------------------------------------------
 * 内置样例插件（仅用于 F-25 验收：正常 / 权限拒绝 / 崩溃隔离）。
 * 真实第三方插件在 F-27（V1.1 签名市场）才引入，本批不加载任何远程代码。
 * ------------------------------------------------------------------------- */

/** 样例 1：只读状态栏插件——需 statusbar 权限，激活后贡献一行文本。 */
registerPlugin("sample-statusbar", {
  activate(api, ctx) {
    if (!ctx.granted.includes("statusbar")) {
      api.log("warn", "sample-statusbar 未获 statusbar 权限，未贡献文本");
      return;
    }
    api.setStatusBar(`插件 ${ctx.manifest.name} 已就绪`);
  },
});

/** 样例 2：注册命令插件——需 command 权限，贡献一条菜单命令；执行时请求 notice。 */
registerPlugin("sample-command", {
  activate(api, ctx) {
    if (!ctx.granted.includes("command")) {
      api.log("warn", "sample-command 未获 command 权限，未注册命令");
      return;
    }
    api.registerCommand("greet", "插件问候");
  },
  onCommand(commandId) {
    if (commandId === "greet") {
      active?.api.request("statusbar", "notice", "插件命令已执行：问候");
    }
  },
});

/** 样例 3：需文件写权限插件——默认未授予时应被网关拒绝，验证拒绝路径。 */
registerPlugin("sample-write", {
  activate(api, ctx) {
    if (!ctx.granted.includes("filesystem.write")) {
      api.log("warn", "sample-write 无 filesystem.write 权限，写入请求将被网关拒绝");
      // 故意发一条越权请求，宿主网关必须拒绝并记审计。
      api.request("filesystem.write", "write", "unauthorized-demo.md");
      return;
    }
    api.log("info", "sample-write 已获 filesystem.write 权限（实际写入仍走宿主原子写）");
  },
});

/** 样例 4：死循环插件——激活后忙等，pong 停发，供主线程 watchdog 隔离。 */
registerPlugin("sample-loop", {
  activate() {
    const end = Date.now() + 4000;
    while (Date.now() < end) {
      /* busy wait — 模拟插件死循环；Worker 为此独占线程，主线程不受影响 */
    }
  },
});

export {};
