use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

const MAX_FILES: usize = 2000;
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
/* 单个工作区索引的原文预算：避免 2000 个 2 MB 文件把内存打满。 */
const MAX_TOTAL_BYTES: u64 = 64 * 1024 * 1024;
const CHUNK_LINES: usize = 20;
const CHUNK_OVERLAP: usize = 5;
const EMBED_DIMS: usize = 128;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "snake_case")]
pub struct RagHit {
    pub path: String,
    pub start_line: usize,
    pub end_line: usize,
    pub score: f64,
    pub snippet: String,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "snake_case")]
pub struct RagSearchResult {
    pub root: String,
    pub files: usize,
    pub chunks: usize,
    pub truncated: bool,
    pub hits: Vec<RagHit>,
}

struct Chunk {
    path: String,
    start_line: usize,
    end_line: usize,
    text: String,
    tokens: Vec<String>,
    embedding: Vec<f32>,
}

struct CacheEntry {
    signature: Vec<(PathBuf, u64, u128)>,
    chunks: Arc<Vec<Chunk>>,
}

fn chunk_cache() -> &'static Mutex<HashMap<PathBuf, CacheEntry>> {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, CacheEntry>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn is_stop_token(token: &str) -> bool {
    matches!(
        token,
        "的" | "了" | "是" | "在" | "和" | "与" | "及" | "等" | "这" | "那" | "有" | "无"
            | "不" | "为" | "对" | "就" | "都" | "而" | "也" | "还" | "把" | "被" | "着"
            | "过" | "吗" | "呢" | "吧" | "啊"
    )
}

fn query_terms(input: &str) -> Vec<String> {
    let mut tokens = tokenize(input);
    tokens.retain(|token| !is_stop_token(token));
    let mut seen = std::collections::HashSet::new();
    tokens.retain(|token| seen.insert(token.clone()));
    tokens
}

fn is_cjk(c: char) -> bool {
    matches!(c as u32, 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF)
}

fn tokenize(input: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut ascii = String::new();
    let mut cjk = String::new();
    let flush_ascii = |buf: &mut String, out: &mut Vec<String>| {
        if buf.len() >= 2 {
            out.push(buf.to_lowercase());
        } else if buf.len() == 1 && buf.chars().all(|c| c.is_ascii_digit()) {
            out.push(buf.clone());
        }
        buf.clear();
    };
    let flush_cjk = |buf: &mut String, out: &mut Vec<String>| {
        let chars: Vec<char> = buf.chars().collect();
        if chars.len() == 1 {
            out.push(chars[0].to_string());
        } else {
            for pair in chars.windows(2) {
                out.push(format!("{}{}", pair[0], pair[1]));
            }
        }
        buf.clear();
    };
    for c in input.chars() {
        if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
            flush_cjk(&mut cjk, &mut tokens);
            ascii.push(c);
        } else if is_cjk(c) {
            flush_ascii(&mut ascii, &mut tokens);
            cjk.push(c);
        } else {
            flush_ascii(&mut ascii, &mut tokens);
            flush_cjk(&mut cjk, &mut tokens);
        }
    }
    flush_ascii(&mut ascii, &mut tokens);
    flush_cjk(&mut cjk, &mut tokens);
    tokens
}

fn fnv1a(token: &str) -> u64 {
    let mut hash = 0xcbf29ce484222325u64;
    for byte in token.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

/* 本地哈希 embedding：不下载模型/不联网，把 token 哈希到固定维度并 L2 归一。
   语义能力有限，只作为词面 BM25 的补充信号，报告中如实标注。 */
fn embed(tokens: &[String]) -> Vec<f32> {
    let mut vector = vec![0f32; EMBED_DIMS];
    for token in tokens {
        let hash = fnv1a(token);
        let index = (hash as usize) % EMBED_DIMS;
        vector[index] += if hash & 1 == 0 { 1.0 } else { -1.0 };
    }
    let norm = vector.iter().map(|v| v * v).sum::<f32>().sqrt();
    if norm > 0.0 {
        for value in &mut vector {
            *value /= norm;
        }
    }
    vector
}

fn cosine(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b.iter()).map(|(x, y)| x * y).sum()
}

fn skip_dir(name: &str) -> bool {
    name.starts_with('.')
        || matches!(
            name,
            "node_modules" | "target" | "dist" | "build" | "vendor" | "coverage"
        )
}

fn collect_markdown(
    root: &Path,
    dir: &Path,
    depth: usize,
    out: &mut Vec<PathBuf>,
    total_bytes: &mut u64,
    budget: u64,
) -> bool {
    if depth > 8 || out.len() >= MAX_FILES {
        return false;
    }
    let Ok(entries) = fs::read_dir(dir) else { return false };
    for entry in entries.flatten() {
        if out.len() >= MAX_FILES {
            return false;
        }
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else { continue };
        /* 不跟随符号链接，避免把授权根之外的文件读进索引。 */
        if file_type.is_symlink() {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        if file_type.is_dir() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !skip_dir(&name)
                && collect_markdown(root, &path, depth + 1, out, total_bytes, budget)
            {
                return true;
            }
        } else if file_type.is_file() && meta.len() <= MAX_FILE_BYTES {
            let ext = path
                .extension()
                .and_then(|value| value.to_str())
                .unwrap_or("")
                .to_lowercase();
            if ext == "md" || ext == "markdown" {
                if *total_bytes + meta.len() > budget {
                    return true;
                }
                *total_bytes += meta.len();
                out.push(path);
            }
        }
    }
    false
}

fn make_chunks(path: &Path, root: &Path) -> Vec<Chunk> {
    let Ok(text) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let lines: Vec<&str> = text.lines().collect();
    if lines.is_empty() {
        return Vec::new();
    }
    let relative = path
        .strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/");
    let mut chunks = Vec::new();
    let mut start = 0usize;
    while start < lines.len() {
        let end = (start + CHUNK_LINES).min(lines.len());
        let body = lines[start..end].join("\n");
        if body.trim().chars().count() >= 12 {
            let tokens = tokenize(&body);
            if !tokens.is_empty() {
                chunks.push(Chunk {
                    path: relative.clone(),
                    start_line: start + 1,
                    end_line: end,
                    text: body,
                    embedding: embed(&tokens),
                    tokens,
                });
            }
        }
        if end >= lines.len() {
            break;
        }
        start = end.saturating_sub(CHUNK_OVERLAP);
    }
    chunks
}

fn best_line(text: &str, start_line: usize, query: &str, query_tokens: &[String]) -> (usize, String) {
    let needle = query.trim().to_lowercase();
    let mut best_index = 0usize;
    let mut best_score = 0usize;
    let mut best_text = String::new();
    for (index, line) in text.lines().enumerate() {
        let lower = line.to_lowercase();
        let mut score = 0usize;
        if needle.len() > 2 && lower.contains(&needle) {
            score += 10;
        }
        for token in query_tokens {
            if lower.contains(token) {
                score += 1;
            }
        }
        if score > best_score {
            best_score = score;
            best_index = index;
            best_text = line.to_string();
        }
    }
    let from = best_index.saturating_sub(1);
    let to = (best_index + 2).min(text.lines().count());
    let snippet = text
        .lines()
        .skip(from)
        .take(to - from)
        .collect::<Vec<_>>()
        .join("\n")
        .chars()
        .take(1200)
        .collect::<String>();
    let line = start_line + if best_text.is_empty() { 0 } else { best_index };
    (line, snippet)
}

fn search_documents(root: &Path, query: &str, limit: usize) -> Result<RagSearchResult, String> {
    let root = root
        .canonicalize()
        .map_err(|error| format!("工作区路径无效：{error}"))?;
    if !root.is_dir() {
        return Err("工作区根必须是文件夹".into());
    }
    let query = query.trim();
    if query.is_empty() {
        return Err("问题为空".into());
    }
    let limit = limit.clamp(1, 10);
    let mut paths = Vec::new();
    let mut total_bytes = 0u64;
    let truncated = collect_markdown(&root, &root, 0, &mut paths, &mut total_bytes, MAX_TOTAL_BYTES);
    paths.sort();
    let signature: Vec<(PathBuf, u64, u128)> = paths
        .iter()
        .map(|path| {
            let meta = fs::metadata(path).ok();
            let size = meta.as_ref().map(|item| item.len()).unwrap_or(0);
            let modified = meta
                .and_then(|item| item.modified().ok())
                .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|duration| duration.as_nanos())
                .unwrap_or(0);
            (path.clone(), size, modified)
        })
        .collect();
    let chunks: Arc<Vec<Chunk>> = {
        let mut cache = chunk_cache().lock().map_err(|_| "索引缓存不可用".to_string())?;
        let hit = cache
            .get(&root)
            .filter(|entry| entry.signature == signature)
            .map(|entry| entry.chunks.clone());
        if let Some(value) = hit {
            value
        } else {
            let built = Arc::new(
                paths
                    .iter()
                    .flat_map(|path| make_chunks(path, &root))
                    .collect::<Vec<_>>(),
            );
            if cache.len() >= 8 {
                if let Some(key) = cache.keys().find(|key| **key != root).cloned() {
                    cache.remove(&key);
                }
            }
            cache.insert(
                root.clone(),
                CacheEntry {
                    signature: signature.clone(),
                    chunks: built.clone(),
                },
            );
            built
        }
    };
    let files = paths.len();
    let total_chunks = chunks.len();
    if chunks.is_empty() {
        return Ok(RagSearchResult {
            root: root.to_string_lossy().to_string(),
            files,
            chunks: total_chunks,
            truncated,
            hits: Vec::new(),
        });
    }
    let query_tokens = query_terms(query);
    if query_tokens.is_empty() {
        return Ok(RagSearchResult {
            root: root.to_string_lossy().to_string(),
            files,
            chunks: total_chunks,
            truncated,
            hits: Vec::new(),
        });
    }
    let mut df: HashMap<&str, usize> = HashMap::new();
    for token in &query_tokens {
        let count = chunks
            .iter()
            .filter(|chunk| chunk.tokens.iter().any(|item| item == token))
            .count();
        df.insert(token.as_str(), count);
    }
    let query_embedding = embed(&query_tokens);
    let average_len = chunks
        .iter()
        .map(|chunk| chunk.tokens.len())
        .sum::<usize>() as f64
        / chunks.len() as f64;
    let n = chunks.len() as f64;
    let lower_query = query.to_lowercase();
    let mut scored: Vec<(f64, usize)> = chunks
        .iter()
        .enumerate()
        .map(|(index, chunk)| {
            let length = chunk.tokens.len() as f64;
            let mut bm25 = 0.0f64;
            for token in &query_tokens {
                let count = chunk.tokens.iter().filter(|item| item == &token).count() as f64;
                if count == 0.0 {
                    continue;
                }
                let df_value = *df.get(token.as_str()).unwrap_or(&0) as f64;
                let idf = ((n - df_value + 0.5) / (df_value + 0.5) + 1.0).ln();
                let tf = count * 2.2 / (count + 1.2 * (0.4 + 0.6 * length / average_len.max(1.0)));
                bm25 += idf * tf;
            }
            let lexical = (bm25 / 12.0).min(1.0);
            let global = cosine(&query_embedding, &chunk.embedding).max(0.0) as f64;
            let phrase = if lower_query.chars().count() > 3
                && chunk.text.to_lowercase().contains(&lower_query)
            {
                0.15
            } else {
                0.0
            };
            /* 哈希 embedding 只做补充：没有任何词面命中时直接判 0，
               避免哈希碰撞把无关段落当作“依据”。 */
            if bm25 <= 0.0 && phrase == 0.0 {
                (0.0, index)
            } else {
                (lexical * 0.65 + global * 0.2 + phrase, index)
            }
        })
        .collect();
    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    let mut hits = Vec::new();
    for (score, index) in scored.into_iter().take(limit) {
        if score <= 0.0 {
            break;
        }
        let chunk = &chunks[index];
        let (line, snippet) = best_line(&chunk.text, chunk.start_line, query, &query_tokens);
        hits.push(RagHit {
            path: chunk.path.clone(),
            start_line: line,
            end_line: (line + 2).min(chunk.end_line),
            score: (score * 1000.0).round() / 1000.0,
            snippet,
        });
    }
    Ok(RagSearchResult {
        root: root.to_string_lossy().to_string(),
        files,
        chunks: total_chunks,
        truncated,
        hits,
    })
}

#[tauri::command]
pub fn rag_search(root: String, query: String, limit: Option<usize>) -> Result<RagSearchResult, String> {
    search_documents(Path::new(&root), &query, limit.unwrap_or(5))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn retrieval_hits_at_least_95_percent_over_200_queries() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("xinfeimd-rag-{stamp}"));
        fs::create_dir_all(&root).unwrap();
        let mut expected = Vec::new();
        for index in 0..200 {
            let code = format!("ALPHA-{index:04}");
            let path = root.join(format!("doc-{index:04}.md"));
            let body = format!(
                "# 项目 {code}\n\n第 1 段：这是用于检索的虚构项目记录。\n\n第 2 段：代号 {code} 的负责人与交付时间记录。\n\n第 3 段：编号 {code} 的复核结论为通过。\n"
            );
            fs::write(&path, body).unwrap();
            expected.push((format!("doc-{index:04}.md"), 7usize));
        }
        let mut hit = 0usize;
        for (index, (file, line)) in expected.iter().enumerate() {
            let code = format!("ALPHA-{index:04}");
            let result = search_documents(&root, &format!("{code} 复核结论"), 5).unwrap();
            if result
                .hits
                .iter()
                .any(|item| item.path == file.as_str() && item.start_line <= *line && item.end_line >= *line)
            {
                hit += 1;
            }
        }
        let rate = hit as f64 / 200.0;
        eprintln!("RAG retrieval hit: {hit}/200 = {:.1}%", rate * 100.0);
        let _ = fs::remove_dir_all(&root);
        assert!(rate >= 0.95, "引用检索命中率 {:.1}% < 95%", rate * 100.0);
    }

    #[test]
    fn stopword_only_query_has_no_evidence() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("xinfeimd-rag-stop-{stamp}"));
        fs::create_dir_all(&root).unwrap();
        fs::write(
            root.join("note.md"),
            "# 记录\n\n这是一个包含常见虚词的普通段落。\n",
        )
        .unwrap();
        let result = search_documents(&root, "的 是 了", 3).unwrap();
        assert!(result.hits.is_empty(), "停用词不应产生依据");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn collect_markdown_stops_at_total_budget() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("xinfeimd-rag-budget-{stamp}"));
        fs::create_dir_all(&root).unwrap();
        let body = "x".repeat(120);
        fs::write(root.join("a.md"), &body).unwrap();
        fs::write(root.join("b.md"), &body).unwrap();
        let mut paths = Vec::new();
        let mut total = 0u64;
        let truncated = collect_markdown(&root, &root, 0, &mut paths, &mut total, 130);
        assert!(truncated, "超出预算应标记截断");
        assert_eq!(paths.len(), 1, "预算只允许一个文件进入索引");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn cache_invalidates_after_file_change() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("xinfeimd-rag-cache-{stamp}"));
        fs::create_dir_all(&root).unwrap();
        let file = root.join("note.md");
        fs::write(&file, "# 记录\n\nALPHA-CACHE 的旧结论是甲。\n").unwrap();
        let first = search_documents(&root, "ALPHA-CACHE 旧结论", 3).unwrap();
        assert_eq!(first.hits.len(), 1);
        fs::write(&file, "# 记录\n\nBETA-CACHE 的新结论是乙。\n").unwrap();
        let second = search_documents(&root, "BETA-CACHE 新结论", 3).unwrap();
        assert_eq!(second.hits.len(), 1);
        assert!(second.hits[0].snippet.contains("BETA-CACHE"));
        let stale = search_documents(&root, "ALPHA-CACHE 旧结论", 3).unwrap();
        assert!(
            stale.hits.iter().all(|hit| !hit.snippet.contains("ALPHA-CACHE")),
            "旧缓存未失效"
        );
        let _ = fs::remove_dir_all(&root);
    }
}
