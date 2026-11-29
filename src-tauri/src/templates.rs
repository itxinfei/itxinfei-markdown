/* P-05 模板系统：模板以普通 `.md` 文件存于应用配置目录，插入后仍是标准 Markdown。
 *
 * 存储：<app_config_dir>/templates/<名称>.md
 * - 首次访问时写入 3 个默认模板；
 * - 导入 / 导出均为 Markdown 文件，支持自动化直接传 path（不弹系统对话框）；
 * - 单模板上限 1MB，名称过滤路径分隔符与 Windows 非法字符。
 */
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

const MAX_TEMPLATE_BYTES: u64 = 1024 * 1024;
const DEFAULTS: &[(&str, &str)] = &[
    (
        "会议纪要",
        "# 会议纪要\n\n- 时间：\n- 参会人：\n- 议题：\n\n## 结论\n\n1. \n\n## 待办\n\n- [ ] \n",
    ),
    (
        "周报",
        "# 周报（YYYY-MM-DD）\n\n## 本周完成\n\n- \n\n## 下周计划\n\n- \n\n## 风险 / 需要支持\n\n- \n",
    ),
    (
        "技术方案",
        "# 方案名称\n\n## 背景\n\n## 目标\n\n## 方案\n\n## 风险与回滚\n\n## 验收标准\n\n",
    ),
];

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TemplateEntry {
    pub id: String,
    pub name: String,
    pub body: String,
}

fn templates_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("templates"))
        .map_err(|error| format!("取应用配置目录失败: {}", error))
}

fn safe_file_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("模板名称不能为空".to_string());
    }
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains("..") {
        return Err("模板名称不能包含路径分隔符".to_string());
    }
    if trimmed.chars().any(|c| matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*')) {
        return Err("模板名称包含 Windows 非法字符".to_string());
    }
    let stem = trimmed.trim_end_matches(".md").trim_end_matches(".MD");
    if stem.is_empty() {
        return Err("模板名称不能为空".to_string());
    }
    Ok(format!("{}.md", stem))
}

fn ensure_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = templates_dir(app)?;
    let fresh = !dir.exists();
    fs::create_dir_all(&dir).map_err(|error| format!("创建模板目录失败: {}", error))?;
    if fresh {
        for (name, body) in DEFAULTS {
            let path = dir.join(safe_file_name(name)?);
            fs::write(path, body).map_err(|error| format!("写入默认模板失败: {}", error))?;
        }
    }
    Ok(dir)
}

fn read_entry(path: &Path) -> Option<TemplateEntry> {
    let meta = fs::metadata(path).ok()?;
    if meta.len() > MAX_TEMPLATE_BYTES {
        return None;
    }
    let body = fs::read_to_string(path).ok()?;
    Some(TemplateEntry {
        id: path.file_name()?.to_string_lossy().to_string(),
        name: path.file_stem()?.to_string_lossy().to_string(),
        body,
    })
}

#[tauri::command]
pub fn list_templates(app: tauri::AppHandle) -> Result<Vec<TemplateEntry>, String> {
    let dir = ensure_dir(&app)?;
    let mut entries = fs::read_dir(&dir)
        .map_err(|error| format!("读取模板目录失败: {}", error))?
        .flatten()
        .filter(|entry| entry.file_type().map(|kind| kind.is_file()).unwrap_or(false))
        .filter(|entry| entry.file_name().to_string_lossy().to_lowercase().ends_with(".md"))
        .filter_map(|entry| read_entry(&entry.path()))
        .collect::<Vec<_>>();
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(entries)
}

#[tauri::command]
pub fn save_template(app: tauri::AppHandle, name: String, body: String) -> Result<TemplateEntry, String> {
    if body.len() as u64 > MAX_TEMPLATE_BYTES {
        return Err("模板超过 1MB 上限".to_string());
    }
    let dir = ensure_dir(&app)?;
    let file_name = safe_file_name(&name)?;
    let path = dir.join(&file_name);
    fs::write(&path, &body).map_err(|error| format!("保存模板失败: {}", error))?;
    read_entry(&path).ok_or_else(|| "保存后读取模板失败".to_string())
}

#[tauri::command]
pub fn import_template(app: tauri::AppHandle, path: Option<String>) -> Result<Option<TemplateEntry>, String> {
    let picked = match path {
        Some(value) => Some(PathBuf::from(value)),
        None => rfd::FileDialog::new()
            .add_filter("Markdown 模板", &["md", "markdown"])
            .pick_file(),
    };
    let Some(source) = picked else { return Ok(None) };
    if !source.is_file() {
        return Err("模板文件不存在".to_string());
    }
    if !source
        .extension()
        .map(|ext| ext.to_string_lossy().to_lowercase())
        .map(|ext| ext == "md" || ext == "markdown")
        .unwrap_or(false)
    {
        return Err("只支持 .md / .markdown 模板".to_string());
    }
    let meta = fs::metadata(&source).map_err(|error| format!("读取模板信息失败: {}", error))?;
    if meta.len() > MAX_TEMPLATE_BYTES {
        return Err("模板超过 1MB 上限".to_string());
    }
    let body = fs::read_to_string(&source).map_err(|error| format!("读取模板失败: {}", error))?;
    let name = source
        .file_stem()
        .map(|stem| stem.to_string_lossy().to_string())
        .unwrap_or_else(|| "导入模板".to_string());
    save_template(app, name, body).map(Some)
}

#[tauri::command]
pub fn export_template(
    app: tauri::AppHandle,
    id: String,
    path: Option<String>,
) -> Result<Option<String>, String> {
    let dir = ensure_dir(&app)?;
    let source = dir.join(safe_file_name(&id)?);
    if !source.is_file() {
        return Err("模板不存在".to_string());
    }
    let target = match path {
        Some(value) => PathBuf::from(value),
        None => rfd::FileDialog::new()
            .add_filter("Markdown 模板", &["md"])
            .set_file_name(&id)
            .save_file()
            .map(PathBuf::from)
            .unwrap_or_default(),
    };
    if target.as_os_str().is_empty() {
        return Ok(None);
    }
    let body = fs::read_to_string(&source).map_err(|error| format!("读取模板失败: {}", error))?;
    fs::write(&target, body).map_err(|error| format!("导出模板失败: {}", error))?;
    Ok(Some(target.to_string_lossy().to_string()))
}

#[cfg(test)]
mod tests {
    use super::safe_file_name;

    #[test]
    fn rejects_path_and_invalid_names() {
        assert!(safe_file_name("").is_err());
        assert!(safe_file_name("a/b").is_err());
        assert!(safe_file_name("..\\x").is_err());
        assert!(safe_file_name("a:b").is_err());
        assert!(safe_file_name("a?b").is_err());
    }

    #[test]
    fn appends_markdown_extension_once() {
        assert_eq!(safe_file_name("周报").unwrap(), "周报.md");
        assert_eq!(safe_file_name("周报.md").unwrap(), "周报.md");
        assert_eq!(safe_file_name(" 方案.MD ").unwrap(), "方案.md");
    }
}
