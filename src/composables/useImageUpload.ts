/*
 * CR-52 / T-071：图床上传统一入口。
 * 图片先按 CR-43/51 链路本地落盘，再按用户显式配置上传；上传成功插入远程 URL，
 * 上传失败（含断网/上传器缺失/非法返回）保留本地引用并经状态栏提示，绝不产生空链接。
 * 默认 provider=off，不发起任何网络或外部进程。
 */
import { invoke } from "@tauri-apps/api/core";
import type { EditorView } from "@milkdown/kit/prose/view";

export type ImageUploadProvider = "off" | "picgo" | "custom";

export const IMAGE_UPLOAD_KEY = "xinfeimd-image-upload";
export const IMAGE_UPLOAD_COMMAND_KEY = "xinfeimd-image-upload-cmd";
export const IMAGE_UPLOAD_ARGS_KEY = "xinfeimd-image-upload-args";
export const IMAGE_UPLOAD_NOTICE_EVENT = "xinfeimd:notice";

export function readImageUploadProvider(): ImageUploadProvider {
  const value = localStorage.getItem(IMAGE_UPLOAD_KEY);
  return value === "picgo" || value === "custom" ? value : "off";
}

function readCustomArgs(): string[] {
  const value = localStorage.getItem(IMAGE_UPLOAD_ARGS_KEY) || "upload {file}";
  return value.trim().split(/\s+/).filter(Boolean);
}

export interface ImageInsertResult {
  src: string;
  fallback: string;
}

/** 本地落盘 → 可选上传 → 插入 image 节点；右键插入与粘贴/拖入共用这一条链路。 */
export async function insertImageBlob(
  view: EditorView,
  blob: Blob,
  mime: string,
  altName: string,
  docDir: string
): Promise<ImageInsertResult> {
  const ext =
    (mime.split("/")[1] || "png").replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "") || "png";
  const fileName = `image-${Date.now()}.${ext}`;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const rel = await invoke<string>("save_image_file", {
    bytes: Array.from(bytes),
    docDir,
    fileName,
    imageRoot: localStorage.getItem("xinfeimd-image-root") || "assets",
  });

  let src = rel;
  let fallback = "";
  const provider = readImageUploadProvider();
  if (provider !== "off") {
    try {
      const uploaded = await invoke<string>("upload_image", {
        docDir,
        relativePath: rel,
        provider,
        command: provider === "custom" ? localStorage.getItem(IMAGE_UPLOAD_COMMAND_KEY) || "" : null,
        args: provider === "custom" ? readCustomArgs() : [],
      });
      if (/^https?:\/\//i.test(uploaded)) src = uploaded;
      else fallback = "上传器未返回有效链接";
    } catch (error) {
      fallback = String(error);
    }
  }

  const width = Number(localStorage.getItem("xinfeimd-image-width") || "0") || 0;
  const imageNode = view.state.schema.nodes.image?.create({
    src,
    alt: altName,
    title: width > 0 && width <= 4096 ? `width=${width}` : "",
  });
  if (!imageNode) return { src, fallback };
  view.dispatch(view.state.tr.replaceSelectionWith(imageNode).scrollIntoView());

  if (fallback) {
    window.dispatchEvent(
      new CustomEvent(IMAGE_UPLOAD_NOTICE_EVENT, {
        detail: `图床上传失败，已回退本地图片：${fallback}`,
      })
    );
  }
  return { src, fallback };
}
