/* ============================================================================
   CR-62 / S-06：崩溃恢复草稿区（D-34 / 方案 5.1 第 4～5 步）

   落盘口径（D-34 六条）：
     - 存**全文 + 元数据**（docId / path / 字数 / 磁盘 mtime / 磁盘内容哈希 / savedAt），不存差异
     - 位置 `<appData>/drafts/<docId>.draft`，**复用 4.2 原子状态机**（唯一写盘出口）
     - 未处理草稿保留 7 天，过期清理并写 recovery.log
     - 恢复或丢弃即删；保存成功后由前端显式 discard

   写入时机由前端控制（30 s 或 500 字增量取先到 + 切文档/失焦/退出补写），
   本模块只负责「怎么落盘、怎么列、怎么读、怎么删」，不含策略。
============================================================================ */

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::stability;

/** 未处理草稿的保留期（D-34 第 5 条）。 */
pub const TTL_MS: u64 = 7 * 24 * 60 * 60 * 1000;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub doc_id: String,
    pub path: String,
    pub chars: usize,
    /** 写草稿时磁盘文件的 mtime（ms）；文件不存在或读不到为 0。 */
    pub disk_mtime: u64,
    /** 写草稿时磁盘文件内容的短哈希，用于判断「磁盘版本后来变过」。 */
    pub disk_hash: String,
    pub saved_at: u64,
    pub text: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DraftMeta {
    pub doc_id: String,
    pub path: String,
    pub file_name: String,
    pub chars: usize,
    pub saved_at: u64,
    pub age_ms: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn drafts_dir(app_data: &Path) -> PathBuf {
    app_data.join("drafts")
}

/** FNV-1a 64：docId 与内容短哈希共用，不引入依赖，也不需要抗碰撞强度。 */
fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in bytes {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    hash
}

/** docId 由路径推导：同一文件重开仍落到同一份草稿。 */
pub fn doc_id_for(path: &str) -> String {
    format!("{:016x}", fnv1a64(path.to_lowercase().as_bytes()))
}

/** 只接受 16 位十六进制，挡住前端传入的路径穿越。 */
fn safe_id(doc_id: &str) -> Result<&str, String> {
    let ok = doc_id.len() == 16 && doc_id.bytes().all(|b| b.is_ascii_hexdigit());
    if ok {
        Ok(doc_id)
    } else {
        Err(format!("非法 docId: {doc_id}"))
    }
}

fn draft_file(app_data: &Path, doc_id: &str) -> Result<PathBuf, String> {
    Ok(drafts_dir(app_data).join(format!("{}.draft", safe_id(doc_id)?)))
}

fn file_name_of(path: &str) -> String {
    path.rsplit(['/', '\\']).next().unwrap_or(path).to_string()
}

fn disk_snapshot(path: &str) -> (u64, String) {
    let content = fs::read_to_string(path).unwrap_or_default();
    let mtime = fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    (mtime, format!("{:016x}", fnv1a64(content.as_bytes())))
}

pub fn save(app_data: &Path, path: &str, content: &str) -> Result<DraftMeta, String> {
    if path.is_empty() {
        return Err("无路径文档不写草稿".into());
    }
    let dir = drafts_dir(app_data);
    fs::create_dir_all(&dir).map_err(|e| format!("创建草稿目录失败: {e}"))?;
    let doc_id = doc_id_for(path);
    let (disk_mtime, disk_hash) = disk_snapshot(path);
    let draft = Draft {
        doc_id: doc_id.clone(),
        path: path.to_string(),
        chars: content.chars().count(),
        disk_mtime,
        disk_hash,
        saved_at: now_ms(),
        text: content.to_string(),
    };
    let json = serde_json::to_string(&draft).map_err(|e| format!("序列化草稿失败: {e}"))?;
    let target = draft_file(app_data, &doc_id)?;
    stability::write_atomic_quiet(app_data, &target, &json)?;
    Ok(DraftMeta {
        doc_id,
        path: draft.path.clone(),
        file_name: file_name_of(path),
        chars: draft.chars,
        saved_at: draft.saved_at,
        age_ms: 0,
    })
}

pub fn read(app_data: &Path, doc_id: &str) -> Result<Draft, String> {
    let file = draft_file(app_data, doc_id)?;
    let raw = fs::read_to_string(&file).map_err(|e| format!("读草稿失败: {e}"))?;
    serde_json::from_str::<Draft>(&raw).map_err(|e| format!("草稿格式错误: {e}"))
}

pub fn discard(app_data: &Path, doc_id: &str) -> Result<(), String> {
    let file = draft_file(app_data, doc_id)?;
    match fs::remove_file(&file) {
        Ok(()) => {
            stability::log_event(app_data, "INFO", &format!("draft discarded id={doc_id}"));
            Ok(())
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("删除草稿失败: {error}")),
    }
}

/** 列全部未处理草稿（新→旧）。过期判断只影响展示层，删除走 sweep。 */
pub fn list(app_data: &Path) -> Vec<DraftMeta> {
    let dir = drafts_dir(app_data);
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let now = now_ms();
    let mut metas: Vec<DraftMeta> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().and_then(|e| e.to_str()) == Some("draft"))
        .filter_map(|path| {
            let raw = fs::read_to_string(&path).ok()?;
            let draft: Draft = serde_json::from_str(&raw).ok()?;
            Some(DraftMeta {
                doc_id: draft.doc_id,
                path: draft.path.clone(),
                file_name: file_name_of(&draft.path),
                chars: draft.chars,
                saved_at: draft.saved_at,
                age_ms: now.saturating_sub(draft.saved_at),
            })
        })
        .collect();
    metas.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
    metas
}

/** 启动清理（D-34 第 5 条）：超过 7 天的未处理草稿删除并记日志，返回删除条数。
    同一目录下 4.2 状态机留下的 `.draft.bak` / `.draft.tmp` 一并按 mtime 清理，
    否则每写一次草稿就多一份等同全文大小的残留。 */
pub fn sweep(app_data: &Path) -> usize {
    let dir = drafts_dir(app_data);
    let Ok(entries) = fs::read_dir(&dir) else {
        return 0;
    };
    let now = now_ms();
    let mut removed = 0usize;
    for path in entries.flatten().map(|entry| entry.path()) {
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_string();
        let is_draft = name.ends_with(".draft");
        let is_residue = name.ends_with(".bak") || name.ends_with(".tmp");
        if !is_draft && !is_residue {
            continue;
        }
        if is_draft {
            let Ok(raw) = fs::read_to_string(&path) else { continue };
            let Ok(draft) = serde_json::from_str::<Draft>(&raw) else { continue };
            if now.saturating_sub(draft.saved_at) <= TTL_MS {
                continue;
            }
            if fs::remove_file(&path).is_ok() {
                removed += 1;
                stability::log_event(
                    app_data,
                    "INFO",
                    &format!(
                        "draft expired id={} path={} savedAt={}",
                        draft.doc_id, draft.path, draft.saved_at
                    ),
                );
            }
            continue;
        }
        /* 残留文件没有 saved_at，按 mtime 判龄。 */
        let age = fs::metadata(&path)
            .and_then(|meta| meta.modified())
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|d| now.saturating_sub(d.as_millis() as u64))
            .unwrap_or(0);
        if age > TTL_MS && fs::remove_file(&path).is_ok() {
            removed += 1;
        }
    }
    removed
}

/** 磁盘版本是否在写草稿之后变过（恢复面板提示用）。 */
pub fn disk_changed(app_data: &Path, doc_id: &str) -> bool {
    let Ok(draft) = read(app_data, doc_id) else {
        return true;
    };
    let (_, hash) = disk_snapshot(&draft.path);
    hash != draft.disk_hash
}
