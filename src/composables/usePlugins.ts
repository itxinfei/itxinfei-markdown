/*
 * CR-66 / F-25：插件运行时装配层。
 * - 单例 PluginRuntime，避免多处 new 导致 Worker 与台账重复。
 * - 状态栏文本 / 命令列表 / 日志为 Vue ref，随 runtime.onChange 刷新。
 * - dev 构建挂 window.__xinfeiPlugins 受控入口，供真实窗口 CDP 验收；
 *   生产构建 0 入口（import.meta.env.DEV 为 false 时整块被移除）。
 */
import { ref, type Ref } from "vue";
import { PluginRuntime, type PluginCommand, type PluginLogEntry } from "../core/plugins/runtime";
import { PLUGIN_CMD_PREFIX, type Permission } from "../core/plugins/protocol";

export interface PluginsModel {
  statusText: Ref<string>;
  commands: Ref<PluginCommand[]>;
  logs: Ref<PluginLogEntry[]>;
  runtime: PluginRuntime;
  isPluginCommand: (id: string) => boolean;
  runCommand: (id: string) => boolean;
}

let model: PluginsModel | null = null;

export function usePlugins(): PluginsModel {
  if (model) return model;

  const statusText = ref("");
  const commands = ref<PluginCommand[]>([]);
  const logs = ref<PluginLogEntry[]>([]);

  const refresh = () => {
    statusText.value = runtime.statusText();
    commands.value = runtime.commandsList();
    logs.value = runtime.state().logs;
  };
  const runtime = new PluginRuntime(refresh);
  refresh();

  model = {
    statusText,
    commands,
    logs,
    runtime,
    isPluginCommand: (id: string) => id.startsWith(PLUGIN_CMD_PREFIX),
    runCommand: (id: string) => runtime.runCommand(id),
  };

  /* 开发构建暴露受控验收入口：只读 state + 显式动作，不暴露任意代码执行。 */
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__xinfeiPlugins = {
      state: () => runtime.state(),
      activate: (id: string) => runtime.activate(id),
      deactivate: (id: string) => runtime.deactivate(id),
      grant: (id: string, p: Permission) => runtime.grant(id, p),
      revoke: (id: string, p: Permission) => runtime.revoke(id, p),
      runCommand: (id: string) => runtime.runCommand(id),
      start: () => runtime.start(),
      stop: () => runtime.stop(),
      activeWorkerCount: () => runtime.activeWorkerCount(),
    };
  }

  return model;
}

export type { Permission };
