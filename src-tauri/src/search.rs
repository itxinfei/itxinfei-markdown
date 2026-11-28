/*
 * P-02 工作区全文检索。
 *
 * 设计边界（与 PRD P-02 对齐）：
 * - 索引在 Rust 侧构建，只在磁盘持久化，前端只拿命中结果，不把全文塞进 WebView；
 * - 按根目录分文件保存，文件 mtime/size 变化时只重算变化文件；
 * - 查询走倒排表，中文用二元组，避免引入分词器依赖；
 * - 索引损坏或首次使用自动重建，搜索失败不阻塞编辑器。
 */
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, State};

const INDEX_VERSION: u32 = 1;
const MAX_DEPTH: usize = 30;
const MAX_QUERY_RESULTS: usize = 200;
const MAX_CANDIDATES: usize = 400;
const SNIPPET_CHARS: usize = 180;

const IGNORED_NAMES: &[&str] = &[
    "node_modules",
    ".git",
    ".svn",
    ".hg",
    "dist",
    "build",
    "target",
    "__pycache__",
];

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SearchFile {
    path: String,
    mtime_ms: u64,
    size: u64,
    terms: Vec<String>,
    preview: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SearchIndex {
    version: u32,
    root: String,
    files: Vec<SearchFile>,
    postings: HashMap<String, Vec<(u32, u32)>>,
}

impl SearchIndex {
    fn new(root: &str) -> Self {
        Self {
            version: INDEX_VERSION,
            root: root.to_string(),
            files: Vec::new(),
            postings: HashMap::new(),
        }
    }
}

pub struct SearchState(Mutex<Option<CachedIndex>>);

impl Default for SearchState {
    fn default() -> Self {
        Self(Mutex::new(None))
    }
}

struct CachedIndex {
    root: String,
    index: SearchIndex,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchStats {
    indexed: usize,
    changed: usize,
    removed: usize,
    took_ms: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    path: String,
    name: String,
    line: usize,
    column: usize,
    snippet: String,
    score: f32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResponse {
    indexed: usize,
    changed: usize,
    removed: usize,
    took_ms: u64,
    results: Vec<SearchHit>,
}

fn is_ignored(name: &str) -> bool {
    name.starts_with('.') || IGNORED_NAMES.contains(&name)
}

fn is_cjk(ch: char) -> bool {
    matches!(ch as u32,
        0x3400..=0x4DBF
        | 0x4E00..=0x9FFF
        | 0xF900..=0xFAFF
        | 0x3040..=0x30FF
        | 0xAC00..=0xD7AF)
}

/*
 * 中文二元组 + 英文/数字词。二元组足以命中常见中文短语，索引体积也远小于单字全集。
 * 单字中文查询在 query() 中走一次受限线性回退，不把单字全部塞进倒排表。
 */
fn tokens(text: &str) -> Vec<String> {
    let lower = text.to_lowercase();
    let mut out = Vec::new();
    let mut ascii = String::new();
    let mut cjk: Vec<char> = Vec::new();

    let flush_ascii = |buf: &mut String, out: &mut Vec<String>| {
        if buf.len() >= 2 {
            out.push(buf.clone());
        }
        buf.clear();
    };
    let flush_cjk = |buf: &mut Vec<char>, out: &mut Vec<String>| {
        if buf.len() == 1 {
            out.push(buf[0].to_string());
        } else if buf.len() >= 2 {
            for pair in buf.windows(2) {
                out.push(format!("{}{}", pair[0], pair[1]));
            }
        }
        buf.clear();
    };

    for ch in lower.chars() {
        if ch.is_ascii_alphanumeric() {
            flush_cjk(&mut cjk, &mut out);
            ascii.push(ch);
        } else if is_cjk(ch) {
            flush_ascii(&mut ascii, &mut out);
            cjk.push(ch);
        } else {
            flush_ascii(&mut ascii, &mut out);
            flush_cjk(&mut cjk, &mut out);
        }
    }
    flush_ascii(&mut ascii, &mut out);
    flush_cjk(&mut cjk, &mut out);
    out
}

fn mtime_ms(metadata: &fs::Metadata) -> u64 {
    metadata
        .modified()
        .ok()
        .and_then(|value| value.duration_since(UNIX_EPOCH).ok())
        .map(|value| value.as_millis() as u64)
        .unwrap_or(0)
}

fn collect_md(path: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    let entries = match fs::read_dir(path) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if is_ignored(&name) {
            continue;
        }
        let child = entry.path();
        if child.is_dir() {
            if depth < MAX_DEPTH {
                collect_md(&child, depth + 1, out);
            }
        } else if name.to_lowercase().ends_with(".md") {
            out.push(child);
        }
    }
}

fn preview_of(text: &str) -> String {
    let joined = text
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .take(2)
        .collect::<Vec<_>>()
        .join(" ");
    joined.chars().take(120).collect()
}

fn remove_postings(index: &mut SearchIndex, id: u32) {
    let terms: HashSet<String> = index
        .files
        .get(id as usize)
        .map(|file| file.terms.iter().cloned().collect())
        .unwrap_or_default();
    for term in terms {
        if let Some(list) = index.postings.get_mut(&term) {
            list.retain(|(file_id, _)| *file_id != id);
            if list.is_empty() {
                index.postings.remove(&term);
            }
        }
    }
}

fn add_postings(index: &mut SearchIndex, id: u32, terms: &[String]) {
    let mut counts: HashMap<&str, u32> = HashMap::new();
    for term in terms {
        *counts.entry(term.as_str()).or_insert(0) += 1;
    }
    for (term, count) in counts {
        index
            .postings
            .entry(term.to_string())
            .or_default()
            .push((id, count));
    }
}

/* 全量重建：清空后按 mtime/size 重新写入。首次打开或索引损坏时使用。 */
fn rebuild(index: &mut SearchIndex, root: &Path) -> Result<SearchStats, String> {
    let started = std::time::Instant::now();
    let mut paths = Vec::new();
    collect_md(root, 1, &mut paths);
    paths.sort_by(|a, b| a.to_string_lossy().cmp(&b.to_string_lossy()));

    index.files.clear();
    index.postings.clear();
    index.version = INDEX_VERSION;
    index.root = path_key(root);

    let mut changed = 0usize;
    for path in paths {
        let metadata = match fs::metadata(&path) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let content = match fs::read_to_string(&path) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let path_text = path.to_string_lossy().to_string();
        let mut all_terms = tokens(&content);
        all_terms.extend(tokens(&path_text));
        let id = index.files.len() as u32;
        let entry = SearchFile {
            path: path_text,
            mtime_ms: mtime_ms(&metadata),
            size: metadata.len(),
            terms: all_terms.clone(),
            preview: preview_of(&content),
        };
        index.files.push(entry);
        add_postings(index, id, &all_terms);
        changed += 1;
    }

    Ok(SearchStats {
        indexed: index.files.iter().filter(|file| !file.path.is_empty()).count(),
        changed,
        removed: 0,
        took_ms: started.elapsed().as_millis() as u64,
    })
}

/* 增量刷新：只重读 mtime/size 变化的文件，删除的文件从倒排表摘除。 */
fn refresh(index: &mut SearchIndex, root: &Path) -> Result<SearchStats, String> {
    let started = std::time::Instant::now();
    let mut paths = Vec::new();
    collect_md(root, 1, &mut paths);
    paths.sort_by(|a, b| a.to_string_lossy().cmp(&b.to_string_lossy()));

    let mut current: HashSet<String> = paths
        .iter()
        .map(|path| path.to_string_lossy().to_string())
        .collect();
    let mut by_path: HashMap<String, u32> = index
        .files
        .iter()
        .enumerate()
        .filter(|(_, file)| !file.path.is_empty())
        .map(|(id, file)| (file.path.clone(), id as u32))
        .collect();

    let mut removed_ids = Vec::new();
    for (id, file) in index.files.iter_mut().enumerate() {
        if !file.path.is_empty() && !current.remove(&file.path) {
            removed_ids.push(id as u32);
        }
    }
    let removed = removed_ids.len();
    for id in removed_ids {
        remove_postings(index, id);
        if let Some(file) = index.files.get_mut(id as usize) {
            file.path.clear();
            file.terms.clear();
        }
    }

    let mut changed = 0usize;
    for path in paths {
        let path_text = path.to_string_lossy().to_string();
        let metadata = match fs::metadata(&path) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let size = metadata.len();
        let mtime = mtime_ms(&metadata);
        if let Some(id) = by_path.get(&path_text).copied() {
            let same = index
                .files
                .get(id as usize)
                .map(|file| file.mtime_ms == mtime && file.size == size)
                .unwrap_or(false);
            if same {
                continue;
            }
            remove_postings(index, id);
        }
        let content = match fs::read_to_string(&path) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let mut all_terms = tokens(&content);
        all_terms.extend(tokens(&path_text));
        let entry = SearchFile {
            path: path_text.clone(),
            mtime_ms: mtime,
            size,
            terms: all_terms.clone(),
            preview: preview_of(&content),
        };
        let id = match by_path.get(&path_text).copied() {
            Some(existing) => {
                index.files[existing as usize] = entry;
                existing
            }
            None => {
                let new_id = index.files.len() as u32;
                index.files.push(entry);
                by_path.insert(path_text, new_id);
                new_id
            }
        };
        add_postings(index, id, &all_terms);
        changed += 1;
    }

    Ok(SearchStats {
        indexed: index.files.iter().filter(|file| !file.path.is_empty()).count(),
        changed,
        removed,
        took_ms: started.elapsed().as_millis() as u64,
    })
}

fn path_key(root: &Path) -> String {
    let canonical = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    canonical.to_string_lossy().to_string()
}

fn index_file(app: &AppHandle, root: &str) -> Result<PathBuf, String> {
    let base = crate::app_data_dir(app)?;
    let dir = base.join("search-index");
    fs::create_dir_all(&dir).map_err(|error| format!("创建索引目录失败: {error}"))?;
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    root.hash(&mut hasher);
    Ok(dir.join(format!("{:016x}.json", hasher.finish())))
}

fn save_index(path: &Path, index: &SearchIndex) -> Result<(), String> {
    let data = serde_json::to_vec(index).map_err(|error| format!("序列化索引失败: {error}"))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, data).map_err(|error| format!("写索引临时文件失败: {error}"))?;
    if path.exists() {
        fs::remove_file(path).map_err(|error| format!("替换旧索引失败: {error}"))?;
    }
    fs::rename(&tmp, path).map_err(|error| format!("保存索引失败: {error}"))?;
    Ok(())
}

fn load_index(path: &Path) -> Option<SearchIndex> {
    let data = fs::read(path).ok()?;
    let index: SearchIndex = serde_json::from_slice(&data).ok()?;
    if index.version == INDEX_VERSION {
        Some(index)
    } else {
        None
    }
}

fn snippet_for(content: &str, needle: &str) -> Option<(String, usize, usize)> {
    let lower_content = content.to_lowercase();
    let lower_needle = needle.to_lowercase();
    let byte = lower_content.find(&lower_needle)?;
    let prefix = &content[..byte];
    let line = prefix.matches('\n').count() + 1;
    let column = prefix.rsplit('\n').next().unwrap_or("").chars().count() + 1;

    let chars: Vec<char> = content.chars().collect();
    let line_start = content[..byte].rfind('\n').map(|index| index + 1).unwrap_or(0);
    let start = content[..line_start].chars().count();
    let end = (start + SNIPPET_CHARS).min(chars.len());
    let raw: String = chars[start..end].iter().collect();
    let collapsed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    Some((collapsed, line, column))
}

fn hit_for(file: &SearchFile, needle: &str, score: f32) -> Option<SearchHit> {
    let content = fs::read_to_string(&file.path).ok()?;
    let (snippet, line, column) = snippet_for(&content, needle)
        .or_else(|| snippet_for(&content, file.preview.split_whitespace().next().unwrap_or("")))?;
    Some(SearchHit {
        path: file.path.clone(),
        name: Path::new(&file.path)
            .file_name()
            .map(|value| value.to_string_lossy().to_string())
            .unwrap_or_else(|| file.path.clone()),
        line,
        column,
        snippet,
        score,
    })
}

fn search(index: &SearchIndex, query: &str, limit: usize) -> Vec<SearchHit> {
    let query = query.trim();
    if query.is_empty() {
        return Vec::new();
    }
    let q_lower = query.to_lowercase();
    let terms = tokens(query);
    let unique: Vec<String> = {
        let mut seen = HashSet::new();
        terms
            .into_iter()
            .filter(|term| seen.insert(term.clone()))
            .collect()
    };

    /* 单字中文没有二元组可命中，退化为一次线性扫描；只在用户输入单字时发生。 */
    if unique.is_empty() {
        let mut hits = Vec::new();
        for file in &index.files {
            if file.path.is_empty() {
                continue;
            }
            if let Some(hit) = hit_for(file, query, 1.0) {
                hits.push(hit);
                if hits.len() >= limit {
                    break;
                }
            }
        }
        return hits;
    }

    let mut candidates: HashMap<u32, f32> = HashMap::new();
    let mut ordered = unique.clone();
    ordered.sort_by_key(|term| index.postings.get(term).map(Vec::len).unwrap_or(0));
    for term in &ordered {
        let list = match index.postings.get(term) {
            Some(list) if !list.is_empty() => list,
            _ => return Vec::new(),
        };
        if candidates.is_empty() {
            for (id, count) in list {
                candidates.insert(*id, *count as f32);
            }
            continue;
        }
        let mut next = HashMap::new();
        for (id, count) in list {
            if let Some(score) = candidates.get(id) {
                next.insert(*id, score + *count as f32);
            }
        }
        candidates = next;
        if candidates.is_empty() {
            return Vec::new();
        }
    }

    let mut ranked: Vec<(u32, f32)> = candidates.into_iter().collect();
    for (id, score) in ranked.iter_mut() {
        if let Some(file) = index.files.get(*id as usize) {
            if file.path.to_lowercase().contains(&q_lower) {
                *score += 80.0;
            }
        }
    }
    ranked.sort_by(|a, b| b.1.total_cmp(&a.1));
    ranked.truncate(MAX_CANDIDATES);

    let mut hits = Vec::new();
    for (id, score) in ranked {
        let file = match index.files.get(id as usize) {
            Some(file) if !file.path.is_empty() => file,
            _ => continue,
        };
        if let Some(hit) = hit_for(file, query, score) {
            hits.push(hit);
            if hits.len() >= limit {
                break;
            }
        }
    }
    hits
}

fn ensure_index(
    app: &AppHandle,
    state: &SearchState,
    root: &str,
    force: bool,
) -> Result<(SearchIndex, SearchStats, PathBuf), String> {
    let root_path = Path::new(root);
    if !root_path.is_dir() {
        return Err(format!("目录不存在或不可访问: {root}"));
    }
    let canonical = path_key(root_path);
    let index_path = index_file(app, &canonical)?;
    let mut guard = state
        .0
        .lock()
        .map_err(|_| "搜索索引状态锁失败".to_string())?;

    let mut cache = guard.take();
    let mut index = match cache.take() {
        Some(cached) if cached.root == canonical => cached.index,
        _ => load_index(&index_path).unwrap_or_else(|| SearchIndex::new(&canonical)),
    };
    if index.root != canonical {
        index = SearchIndex::new(&canonical);
    }

    let stats = if force || index.files.is_empty() {
        rebuild(&mut index, root_path)?
    } else {
        refresh(&mut index, root_path)?
    };
    save_index(&index_path, &index)?;
    *guard = Some(CachedIndex {
        root: canonical,
        index: index.clone(),
    });
    Ok((index, stats, index_path))
}

#[tauri::command]
pub fn workspace_search(
    app: AppHandle,
    state: State<'_, SearchState>,
    root: String,
    query: String,
    limit: Option<usize>,
) -> Result<SearchResponse, String> {
    let (index, stats, _) = ensure_index(&app, &state, &root, false)?;
    let limit = limit.unwrap_or(50).min(MAX_QUERY_RESULTS);
    let results = search(&index, &query, limit);
    Ok(SearchResponse {
        indexed: stats.indexed,
        changed: stats.changed,
        removed: stats.removed,
        took_ms: stats.took_ms,
        results,
    })
}

#[tauri::command]
pub fn rebuild_workspace_index(
    app: AppHandle,
    state: State<'_, SearchState>,
    root: String,
) -> Result<SearchResponse, String> {
    let (_index, stats, _) = ensure_index(&app, &state, &root, true)?;
    Ok(SearchResponse {
        indexed: stats.indexed,
        changed: stats.changed,
        removed: stats.removed,
        took_ms: stats.took_ms,
        results: Vec::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::SystemTime;

    fn temp_dir(name: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("xinfeimd-search-{name}-{stamp}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn cjk_bigrams_and_ascii_words() {
        let list = tokens("工作区全文检索 search");
        assert!(list.contains(&"工作".to_string()));
        assert!(list.contains(&"作区".to_string()));
        assert!(list.contains(&"search".to_string()));
    }

    #[test]
    fn builds_and_searches_index() {
        let dir = temp_dir("basic");
        fs::write(dir.join("a.md"), "# 工作区全文检索\n正文内容").unwrap();
        fs::write(dir.join("b.md"), "# 其他文档\n没有关键词").unwrap();
        let mut index = SearchIndex::new(&dir.to_string_lossy());
        rebuild(&mut index, &dir).unwrap();
        let hits = search(&index, "全文检索", 10);
        assert_eq!(hits.len(), 1);
        assert!(hits[0].path.ends_with("a.md"));
        assert_eq!(hits[0].line, 1);
    }

    #[test]
    fn refreshes_only_changed_files() {
        let dir = temp_dir("incremental");
        let file = dir.join("a.md");
        let other = dir.join("b.md");
        fs::write(&file, "第一版内容").unwrap();
        fs::write(&other, "不相关").unwrap();
        let mut index = SearchIndex::new(&dir.to_string_lossy());
        let first = rebuild(&mut index, &dir).unwrap();
        assert_eq!(first.indexed, 2);

        std::thread::sleep(std::time::Duration::from_millis(20));
        fs::write(&file, "第二版全文检索").unwrap();
        let second = refresh(&mut index, &dir).unwrap();
        assert_eq!(second.changed, 1);
        assert_eq!(search(&index, "全文检索", 10).len(), 1);
        assert_eq!(search(&index, "第一版", 10).len(), 0);
    }

    #[test]
    fn removes_deleted_files() {
        let dir = temp_dir("remove");
        let file = dir.join("a.md");
        fs::write(&file, "待删除内容").unwrap();
        let mut index = SearchIndex::new(&dir.to_string_lossy());
        rebuild(&mut index, &dir).unwrap();
        fs::remove_file(&file).unwrap();
        let stats = refresh(&mut index, &dir).unwrap();
        assert_eq!(stats.removed, 1);
        assert!(search(&index, "待删除", 10).is_empty());
    }
}
