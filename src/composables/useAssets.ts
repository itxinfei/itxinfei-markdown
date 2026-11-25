/*
 * 图片资源（T-068 / T-042）：菜单插入、粘贴、拖拽共用同一条路径。
 * 桌面窗口优先把图片写入文档同目录 assets/ 并插入相对路径（磁盘保持干净的标准 md）；
 * 浏览器预览无法读取本地相对路径，改用内嵌 data URL。落盘失败会回退内嵌，不静默丢图。
 */
import { saveImageAsset } from "./platform";

export interface ImageAsset {
  src: string;
  alt: string;
  /** 是否落盘为相对路径；false 表示内嵌 data URL。 */
  saved: boolean;
}

/** 弹出图片选择器；取消返回 null。 */
export function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/gif,image/webp,image/svg+xml,image/bmp";
    input.style.display = "none";
    let settled = false;
    const finish = (file: File | null): void => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };
    input.addEventListener("change", () => finish(input.files?.[0] ?? null));
    document.body.appendChild(input);
    input.click();
    window.addEventListener("focus", () => window.setTimeout(() => finish(null), 400), {
      once: true,
    });
  });
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/");
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

/**
 * 解析可插入的 src。
 * docPath 为空（未保存文档）或非桌面环境时必然走内嵌；
 * preferAssets=false 时用户可强制内嵌。
 */
export async function resolveImageSource(
  file: File,
  docPath: string,
  preferAssets: boolean
): Promise<ImageAsset> {
  const dataUrl = await readAsDataUrl(file);
  const alt = file.name.replace(/\.[^.]+$/, "") || "图片";
  if (preferAssets && docPath) {
    const relative = await saveImageAsset(docPath, file.name, dataUrl);
    if (relative) return { src: relative, alt, saved: true };
  }
  return { src: dataUrl, alt, saved: false };
}
