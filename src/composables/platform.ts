/*
 * 平台适配层：把文件操作收敛到一处。
 * 桌面窗口走 Tauri 命令（原子写入 + 原生选择器）；浏览器预览走本地文件
 * 选择与下载，保证预览界面里的「打开 / 保存 / 文件列表 / 快速打开」不是空壳。
 * 浏览器不能原地覆盖磁盘文件，保存以同名下载实现，反馈文案据实说明。
 */
import { invoke } from "@tauri-apps/api/core";

export interface PickedDoc {
  path: string;
  name: string;
  content: string;
  summary: string;
}

export interface FolderResult {
  root: string;
  files: PickedDoc[];
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function baseName(path: string): string {
  if (!path) return "无标题";
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || "无标题";
}

function summaryOf(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 120);
}

/** 浏览器端已读入的文件表：路径为键，供侧栏与快速打开点选时读回内容。 */
const browserDocs = new Map<string, PickedDoc>();

export function registerBrowserDoc(doc: PickedDoc): void {
  browserDocs.set(doc.path, doc);
}

export function listBrowserDocs(): PickedDoc[] {
  return [...browserDocs.values()];
}

/** 用隐藏 input 选文件；取消选择器时靠窗口重新获得焦点兜底结束 Promise。 */
function pickLocalFiles(directory: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.style.display = "none";
    if (directory) {
      input.setAttribute("webkitdirectory", "");
      input.multiple = true;
    } else {
      input.accept = ".md,.markdown,.txt,text/markdown,text/plain";
    }
    let settled = false;
    const finish = (files: File[]): void => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => finish(Array.from(input.files ?? [])));
    document.body.appendChild(input);
    input.click();
    window.addEventListener(
      "focus",
      () => window.setTimeout(() => finish([]), 400),
      { once: true }
    );
  });
}

function download(name: string, content: string, mime = "text/markdown;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 通用文件下载：导出 HTML / 纯文本等复用同一条出口。 */
export function downloadFile(name: string, content: string, mime: string): void {
  download(name, content, mime);
}

/** 打开单个文档；取消返回 null。 */
export async function openDocument(): Promise<PickedDoc | null> {
  if (isTauri()) {
    try {
      const path = await invoke<string | null>("pick_file_path");
      if (!path) return null;
      const content = await invoke<string>("read_text_file", { path });
      const doc: PickedDoc = {
        path,
        name: baseName(path),
        content,
        summary: summaryOf(content),
      };
      registerBrowserDoc(doc);
      return doc;
    } catch (error) {
      console.error("打开文件失败:", error);
      return null;
    }
  }
  const files = await pickLocalFiles(false);
  const file = files[0];
  if (!file) return null;
  const content = await file.text();
  const doc: PickedDoc = {
    path: file.name,
    name: file.name,
    content,
    summary: summaryOf(content),
  };
  registerBrowserDoc(doc);
  return doc;
}

/** 按路径读回内容；浏览器从已读入的文件表取。 */
export async function readDocument(path: string): Promise<string | null> {
  if (!isTauri()) return browserDocs.get(path)?.content ?? null;
  try {
    return await invoke<string>("read_text_file", { path });
  } catch {
    return null;
  }
}

/**
 * 保存文档，返回落盘后的路径。
 * path 为空时：桌面弹「另存为」选择器，浏览器按文件名下载。
 */
export async function saveDocument(
  path: string,
  name: string,
  content: string
): Promise<string | null> {
  if (isTauri()) {
    try {
      let target = path;
      if (!target) {
        const picked = await invoke<string | null>("pick_save_path");
        if (!picked) return null;
        target = picked;
      }
      await invoke("save_text_file", { path: target, content });
      return target;
    } catch (error) {
      console.error("保存文件失败:", error);
      return null;
    }
  }
  const base = name || "无标题";
  download(/\.md$/i.test(base) ? base : `${base}.md`, content);
  registerBrowserDoc({
    path: path || name,
    name: name || "无标题.md",
    content,
    summary: summaryOf(content),
  });
  return path || name;
}

/** 选择文件夹并列出其中的 .md 文件；浏览器用目录选择读取全部内容。 */
export async function pickFolderMd(root?: string): Promise<FolderResult | null> {
  if (isTauri()) {
    try {
      const result = await invoke<{
        root: string;
        files: { name: string; path: string; summary: string }[];
      } | null>("quick_open_scan", { root: root || null });
      if (!result) return null;
      return {
        root: result.root,
        files: result.files.map((file) => ({ ...file, content: "" })),
      };
    } catch (error) {
      console.error("读取文件夹失败:", error);
      return null;
    }
  }
  const files = await pickLocalFiles(true);
  const docs: PickedDoc[] = [];
  for (const file of files.filter((item) => /\.md$/i.test(item.name))) {
    const content = await file.text();
    const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    const doc: PickedDoc = {
      path: relative || file.name,
      name: file.name,
      content,
      summary: summaryOf(content),
    };
    registerBrowserDoc(doc);
    docs.push(doc);
  }
  return { root: files[0]?.webkitRelativePath?.split("/")[0] || "本地文件夹", files: docs };
}

/* ===== 图片落盘 / 导出 / 多窗口（T-068 / T-012 / T-016 / T-001）===== */

/** 桌面窗口把图片写入文档同目录 assets/ 并返回相对路径；浏览器返回 null。 */
export async function saveImageAsset(
  docPath: string,
  name: string,
  dataUrl: string
): Promise<string | null> {
  if (!isTauri() || !docPath) return null;
  try {
    return await invoke<string>("save_image_asset", {
      docPath,
      name,
      dataUrl,
    });
  } catch (error) {
    console.error("图片落盘失败:", error);
    return null;
  }
}

/** 桌面端选导出路径；浏览器返回 null，由调用方直接下载。 */
export async function pickExportPath(
  defaultName: string,
  filterName: string,
  extensions: string[]
): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<string | null>("pick_export_path", {
      defaultName,
      filterName,
      extensions,
    });
  } catch (error) {
    console.error("选择导出路径失败:", error);
    return null;
  }
}

/** 导出内容写盘复用原子写入命令；浏览器端由 downloadFile 处理。 */
export async function writeExportFile(path: string, content: string): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    await invoke("save_text_file", { path, content });
    return true;
  } catch (error) {
    console.error("导出写入失败:", error);
    return false;
  }
}

/** 新建独立窗口：桌面走 Rust 命令，浏览器走普通新标签页。 */
export async function openNewWindow(): Promise<void> {
  if (isTauri()) {
    try {
      await invoke("open_new_window");
      return;
    } catch (error) {
      console.error("新建窗口失败:", error);
      return;
    }
  }
  window.open(window.location.href, "_blank");
}
