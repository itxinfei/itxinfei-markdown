/* P-04 双链：纯文件扫描 `[[...]]`。
 *
 * 口径：
 * - 只读 .md；磁盘仍保持标准 Markdown，不引入私有语法。
 * - 忽略 fenced code 与行内 code 中的 `[[...]]`。
 * - `[[目标#标题|别名]]` 取「目标」部分解析。
 * - 相对路径优先按工作区相对路径匹配，否则按唯一文件名匹配；
 *   同名文件多于一个时视为歧义，不猜。
 * - 最多扫 2000 篇 / 单篇 1MB，避免拖垮 UI。
 */
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

const MAX_FILES: usize = 2000;
const MAX_FILE_BYTES: u64 = 1024 * 1024;
const MAX_DEPTH: usize = 32;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WikiLink {
    pub source: String,
    pub source_name: String,
    pub target: String,
    pub raw: String,
    pub line: usize,
    pub column: usize,
    pub resolved: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkNode {
    pub id: String,
    pub label: String,
    pub path: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkEdge {
    pub source: String,
    pub target: String,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceLinks {
    pub files: Vec<String>,
    pub links: Vec<WikiLink>,
    pub backlinks: Vec<WikiLink>,
    pub outgoing: Vec<WikiLink>,
    pub unresolved: Vec<WikiLink>,
    pub nodes: Vec<LinkNode>,
    pub edges: Vec<LinkEdge>,
    pub ambiguous: Vec<String>,
}

fn display_path(path: &Path) -> String {
    let value = path.to_string_lossy().to_string();
    value.strip_prefix(r"\\?\").unwrap_or(&value).to_string()
}

fn path_key(path: &Path) -> String {
    display_path(path).replace('\\', "/").trim_start_matches("//?/").to_lowercase()
}

fn relative_key(root: &Path, path: &Path) -> String {
    let rel = path.strip_prefix(root).unwrap_or(path);
    let mut key = rel.to_string_lossy().replace('\\', "/").to_lowercase();
    if key.ends_with(".md") {
        key.truncate(key.len() - 3);
    }
    key.trim_start_matches("./").to_string()
}

fn scan_files(root: &Path) -> Result<Vec<PathBuf>, String> {
    let mut out = Vec::new();
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        if depth > MAX_DEPTH {
            continue;
        }
        let entries = fs::read_dir(&dir).map_err(|error| format!("读取目录失败: {}", error))?;
        for entry in entries.flatten() {
            let path = entry.path();
            let file_type = match entry.file_type() {
                Ok(kind) => kind,
                Err(_) => continue,
            };
            if file_type.is_symlink() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if file_type.is_dir() {
                if matches!(name.as_str(), ".git" | "node_modules" | ".obsidian" | ".trash" | "target") {
                    continue;
                }
                stack.push((path, depth + 1));
            } else if file_type.is_file() && name.to_lowercase().ends_with(".md") {
                if entry.metadata().map(|meta| meta.len() <= MAX_FILE_BYTES).unwrap_or(false) {
                    out.push(path);
                    if out.len() >= MAX_FILES {
                        return Ok(out);
                    }
                }
            }
        }
    }
    out.sort();
    Ok(out)
}

/* 把行内 code 替换为空格，保持字符位置；返回等长 String。 */
fn mask_inline_code(line: &str) -> String {
    let chars: Vec<char> = line.chars().collect();
    let mut out = chars.clone();
    let mut open: Option<usize> = None;
    let mut i = 0usize;
    while i < chars.len() {
        if chars[i] == '`' {
            if let Some(start) = open.take() {
                for slot in out.iter_mut().take(i + 1).skip(start) {
                    *slot = ' ';
                }
            } else {
                open = Some(i);
            }
        }
        i += 1;
    }
    out.into_iter().collect()
}

fn extract_links(source: &Path, text: &str) -> Vec<WikiLink> {
    let source_name = source
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_default();
    let source_text = display_path(source);
    let mut links = Vec::new();
    let mut in_fence = false;
    for (line_index, line) in text.lines().enumerate() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        let masked = mask_inline_code(line);
        let mut cursor = 0usize;
        while let Some(relative_start) = masked[cursor..].find("[[") {
            let start = cursor + relative_start;
            let after = &masked[start + 2..];
            let Some(end) = after.find("]]") else { break };
            let raw: String = after[..end].to_string();
            let target = raw
                .split('|')
                .next()
                .unwrap_or("")
                .split('#')
                .next()
                .unwrap_or("")
                .trim()
                .trim_start_matches("./")
                .to_string();
            if !target.is_empty() {
                let column = line[..start].chars().count() + 1;
                links.push(WikiLink {
                    source: source_text.clone(),
                    source_name: source_name.clone(),
                    target,
                    raw,
                    line: line_index + 1,
                    column,
                    resolved: None,
                });
            }
            cursor = start + 2 + end + 2;
            if cursor >= masked.len() {
                break;
            }
        }
    }
    links
}

pub fn scan(root: &str, doc_path: Option<&str>) -> Result<WorkspaceLinks, String> {    let root_path = Path::new(root);
    if !root_path.is_dir() {
        return Err("工作区根目录不存在".to_string());
    }
    let root_path = fs::canonicalize(root_path).map_err(|error| format!("工作区路径无效: {}", error))?;
    let files = scan_files(&root_path)?;

    let mut relative: HashMap<String, Option<PathBuf>> = HashMap::new();
    let mut by_base: HashMap<String, Vec<PathBuf>> = HashMap::new();
    for file in &files {
        let rel = relative_key(&root_path, file);
        relative.insert(rel, Some(file.clone()));
        if let Some(stem) = file.file_stem() {
            by_base
                .entry(stem.to_string_lossy().to_lowercase())
                .or_default()
                .push(file.clone());
        }
    }

    let mut links = Vec::new();
    for file in &files {
        let Ok(text) = fs::read_to_string(file) else { continue };
        links.extend(extract_links(file, &text));
    }

    let mut ambiguous = Vec::new();
    for link in &mut links {
        let target_key = link.target.replace('\\', "/").trim_start_matches("./").to_string();
        let mut key = target_key.to_lowercase();
        if key.ends_with(".md") {
            key.truncate(key.len() - 3);
        }
        let resolved = if key.contains('/') {
            relative.get(&key).cloned().flatten()
        } else {
            match by_base.get(&key) {
                Some(paths) if paths.len() == 1 => Some(paths[0].clone()),
                Some(paths) if paths.len() > 1 => {
                    ambiguous.push(link.raw.clone());
                    None
                }
                _ => None,
            }
        };
        link.resolved = resolved.map(|path| display_path(&path));
    }

    let doc_key = doc_path.map(|path| path_key(Path::new(path)));
    let backlinks = links
        .iter()
        .filter(|link| {
            doc_key.is_some()
                && link
                    .resolved
                    .as_ref()
                    .map(|resolved| path_key(Path::new(resolved)) == *doc_key.as_ref().unwrap())
                    .unwrap_or(false)
        })
        .cloned()
        .collect::<Vec<_>>();
    let outgoing = links
        .iter()
        .filter(|link| doc_key.as_ref().map(|key| path_key(Path::new(&link.source)) == *key).unwrap_or(false))
        .cloned()
        .collect::<Vec<_>>();
    let unresolved = links.iter().filter(|link| link.resolved.is_none()).cloned().collect::<Vec<_>>();

    let nodes = files
        .iter()
        .map(|file| LinkNode {
            id: display_path(file),
            label: file.file_name().map(|name| name.to_string_lossy().to_string()).unwrap_or_default(),
            path: display_path(file),
        })
        .collect::<Vec<_>>();
    let mut seen = HashSet::new();
    let edges = links
        .iter()
        .filter_map(|link| link.resolved.as_ref().map(|target| (link.source.clone(), target.clone())))
        .filter(|(source, target)| seen.insert((path_key(Path::new(source)), path_key(Path::new(target)))))
        .map(|(source, target)| LinkEdge { source, target })
        .collect::<Vec<_>>();

    Ok(WorkspaceLinks {
        files: files.iter().map(|file| display_path(file)).collect(),
        links,
        backlinks,
        outgoing,
        unresolved,
        nodes,
        edges,
        ambiguous,
    })
}

#[tauri::command]
pub fn workspace_links(root: String, doc_path: Option<String>) -> Result<WorkspaceLinks, String> {
    scan(&root, doc_path.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture(name: &str) -> PathBuf {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("xinfeimd-links-{}-{}", name, stamp));
        fs::create_dir_all(root.join("dir")).unwrap();
        fs::create_dir_all(root.join("other")).unwrap();
        root
    }

    #[test]
    fn extracts_and_ignores_code() {
        let root = fixture("extract");
        fs::write(
            root.join("a.md"),
            "# A\n[[b]] [[b#head|别名]]\n`[[inline]]`\n```\n[[code]]\n```\n[[missing]]\n",
        )
        .unwrap();
        fs::write(root.join("b.md"), "# B\n").unwrap();
        let data = scan(root.to_str().unwrap(), root.join("b.md").to_str()).unwrap();
        assert_eq!(data.links.len(), 3, "links={:?}", data.links);
        assert_eq!(data.backlinks.len(), 2);
        assert_eq!(data.outgoing.len(), 0);
        assert_eq!(data.unresolved.len(), 1);
        assert_eq!(data.links[0].line, 2);
        assert_eq!(data.links[0].column, 1);
        assert!(data.links[0].resolved.as_ref().unwrap().ends_with("b.md"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn duplicate_basename_is_ambiguous() {
        let root = fixture("dup");
        fs::write(root.join("a.md"), "[[dup]] [[dir/only]]\n").unwrap();
        fs::write(root.join("dir").join("dup.md"), "# one\n").unwrap();
        fs::write(root.join("other").join("dup.md"), "# two\n").unwrap();
        fs::write(root.join("dir").join("only.md"), "# only\n").unwrap();
        let data = scan(root.to_str().unwrap(), None).unwrap();
        let dup = data.links.iter().find(|link| link.target == "dup").unwrap();
        let only = data.links.iter().find(|link| link.target == "dir/only").unwrap();
        assert!(dup.resolved.is_none());
        assert!(only.resolved.as_ref().unwrap().ends_with("only.md"));
        assert!(!data.ambiguous.is_empty());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn outgoing_and_backlinks_use_document_path() {
        let root = fixture("rel");
        fs::write(root.join("a.md"), "[[b]]\n").unwrap();
        fs::write(root.join("b.md"), "[[a]]\n").unwrap();
        let a = root.join("a.md");
        let b = root.join("b.md");
        let data = scan(root.to_str().unwrap(), Some(a.to_str().unwrap())).unwrap();
        assert_eq!(data.outgoing.len(), 1);
        assert_eq!(data.backlinks.len(), 1);
        assert!(data.backlinks[0].source.ends_with("b.md"));
        let data_b = scan(root.to_str().unwrap(), Some(b.to_str().unwrap())).unwrap();
        assert_eq!(data_b.outgoing.len(), 1);
        assert_eq!(data_b.backlinks.len(), 1);
        fs::remove_dir_all(root).unwrap();
    }
}
