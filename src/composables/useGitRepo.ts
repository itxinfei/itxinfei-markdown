/*
 * P-03 Git 面板数据层：status / stage / commit / pull / push。
 * - 所有写操作显式触发，不自动 stage、不自动 commit；
 * - pull 由后端固定 --ff-only，前端只透传结果，不自行合并；
 * - 失败原因原样展示，不伪造成功；成功后统一 refresh 真实状态。
 */
import { invoke } from "@tauri-apps/api/core";
import { ref } from "vue";

export interface GitEntry {
  path: string;
  code: string;
  staged: boolean;
  untracked: boolean;
}

export interface GitRepoState {
  repo_root: string | null;
  branch: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  entries: GitEntry[];
  staged_count: number;
  error: string | null;
}

const EMPTY: GitRepoState = {
  repo_root: null,
  branch: null,
  upstream: null,
  ahead: 0,
  behind: 0,
  entries: [],
  staged_count: 0,
  error: null,
};

const state = ref<GitRepoState>(EMPTY);
const busy = ref(false);
const message = ref("");
const notice = ref("");
const error = ref("");
const currentDocPath = ref("");

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function friendlyError(raw: string): string {
  if (raw === "not-repo") return "当前文件夹不是 Git 仓库";
  if (raw === "no-git") return "未检测到 Git";
  if (raw === "not-file") return "当前文档尚未保存";
  if (raw === "timeout") return "Git 操作超时，请稍后重试";
  if (raw === "empty-path") return "没有可暂存的文件";
  if (raw === "empty-message") return "请填写提交说明";
  if (raw === "path-escape" || raw === "absolute-path") return "文件路径不在仓库内";
  if (/not possible to fast-forward|would be overwritten/i.test(raw)) {
    return "远端与本地已分叉，无法快进；未覆盖任何文件，请先手动处理";
  }
  if (/no upstream|no tracking information/i.test(raw)) {
    return "当前分支没有设置远端跟踪分支";
  }
  if (/authentication|credential|permission denied|access denied/i.test(raw)) {
    return "Git 鉴权失败，请先在命令行完成登录";
  }
  return raw.split("\n").filter(Boolean).pop() || "Git 操作失败";
}

async function refresh(docPath: string): Promise<void> {
  currentDocPath.value = docPath;
  if (!docPath) {
    state.value = { ...EMPTY, error: "not-file" };
    return;
  }
  if (!isTauri()) {
    state.value = { ...EMPTY, error: "not-repo" };
    return;
  }
  try {
    state.value = await invoke<GitRepoState>("git_status", { docPath });
  } catch (raw) {
    state.value = { ...EMPTY, error: "error" };
    error.value = friendlyError(String(raw));
  }
}

async function runAction(action: () => Promise<string>, success: string): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  notice.value = "";
  error.value = "";
  try {
    await action();
    notice.value = success;
  } catch (raw) {
    error.value = friendlyError(String(raw));
  } finally {
    if (currentDocPath.value) await refresh(currentDocPath.value);
    busy.value = false;
  }
}

async function stage(paths: string[]): Promise<void> {
  const root = state.value.repo_root;
  if (!root) return;
  await runAction(() => invoke<string>("git_stage", { repoRoot: root, paths }), "已暂存");
}

async function stageAll(): Promise<void> {
  await stage(["."]);
}

async function commit(): Promise<void> {
  const root = state.value.repo_root;
  if (!root) return;
  await runAction(
    () => invoke<string>("git_commit", { repoRoot: root, message: message.value }),
    "已提交",
  );
  if (!error.value) message.value = "";
}

async function pull(): Promise<void> {
  const root = state.value.repo_root;
  if (!root) return;
  await runAction(() => invoke<string>("git_pull", { repoRoot: root }), "已快进拉取远端更新");
}

async function push(): Promise<void> {
  const root = state.value.repo_root;
  if (!root) return;
  await runAction(() => invoke<string>("git_push", { repoRoot: root }), "已推送");
}

function reset(): void {
  state.value = EMPTY;
  message.value = "";
  notice.value = "";
  error.value = "";
  busy.value = false;
}

export function useGitRepo() {
  return { state, busy, message, notice, error, refresh, stage, stageAll, commit, pull, push, reset };
}
