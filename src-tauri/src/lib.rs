mod stability;
/* P-02 工作区全文检索：Rust 侧索引，磁盘持久化。 */
mod search;
/* P-04 双链：纯文件扫描 `[[...]]`，反链 / 出链 / 关系图。 */
mod links;
/* P-05 模板系统：普通 .md 存应用配置目录，可导入导出。 */
mod templates;
/* F-30：工作区本地检索，返回文件路径 + 行号。 */
mod rag;
/* CR-62：S-06 崩溃恢复草稿区与渲染进程崩溃守卫。 */
mod drafts;
#[cfg(windows)]
mod crashguard;
/* CR-114：WebView2 内置能力开关（拼写检查、默认右键菜单）。 */
#[cfg(windows)]
mod web_settings;
/* CR-61：S-06 恢复时延 spike，仅 debug 构建编译，release 零字节。 */
#[cfg(debug_assertions)]
mod spike;

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::AtomicUsize;
use std::sync::Mutex;
use tauri::Emitter;
use tauri::Manager;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, MenuItemKind, PredefinedMenuItem, Submenu};

/* CR-58：启动自检结果（5.1）。前端启动后取一次用于提示，不新增面板。 */
struct RecoveryState(Mutex<stability::RecoveryReport>);

/* CR-77：多窗口。菜单是应用级共享的，事件必须定向投递到当前聚焦窗口，
   否则一次「新建」会在所有窗口里同时执行。 */
static WINDOW_SEQ: AtomicUsize = AtomicUsize::new(1);

fn emit_to_focused<R: tauri::Runtime, S: serde::Serialize + Clone>(
    app: &tauri::AppHandle<R>,
    event: &str,
    payload: S,
) {
    let target = app
        .webview_windows()
        .into_iter()
        .find(|(_, w)| w.is_focused().unwrap_or(false))
        .map(|(label, _)| label);
    match target {
        Some(label) => {
            let _ = app.emit_to(label, event, payload);
        }
        // 拿不到聚焦窗口（极端时序）时退回广播，至少不让命令丢失。
        None => {
            let _ = app.emit(event, payload);
        }
    }
}

/* CR-77：新建窗口。语境靠窗口 label 承载（help-* / win-*），不用 URL query——
   WebviewUrl::App 只在路径恰好是 "index.html" 时直接用 app_url，带 query 会走
   url.join() 分支，在 dev 下拿不到正确地址（实测新窗口停在 about:blank）。
   带 help-* / win-* 的窗口不做崩溃草稿恢复：草稿归属原窗口，误恢复会覆盖别人内容。 */
fn open_window<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    kind: &str,
) -> tauri::Result<()> {
    let seq = WINDOW_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let prefix = if kind == "help" { "help" } else { "win" };
    let label = format!("{prefix}-{seq}");
    tauri::WebviewWindowBuilder::new(app, &label, tauri::WebviewUrl::App("index.html".into()))
        .title("xinfeimd")
        .inner_size(1200.0, 800.0)
        .min_inner_size(800.0, 600.0)
        // 逐个错开 24px，避免新窗口完全盖住旧窗口。
        .position(120.0 + (seq as f64) * 24.0, 120.0 + (seq as f64) * 24.0)
        .build()?;
    Ok(())
}

/* CR-77：窗口创建对前的唯一入口。菜单项仍以原始 id 转发给前端（与既有架构一致），
   由前端 dispatchMenu 调这个命令，避免 Rust 与前端各写一套分支。 */
#[tauri::command]
fn open_new_window(app: tauri::AppHandle, kind: String) -> Result<(), String> {
    open_window(&app, &kind).map_err(|e| e.to_string())
}

/* CR-81：Menu::get 只查一层（直接子项），文件/视图/主题都在子菜单里，
   必须递归找。菜单状态同步与「无 Pandoc 禁用导入」共用这一条查找。 */
fn find_menu_item<R: tauri::Runtime>(menu: &Menu<R>, id: &str) -> Option<MenuItemKind<R>> {
    fn walk<R: tauri::Runtime>(
        items: Vec<MenuItemKind<R>>,
        id: &str,
    ) -> Option<MenuItemKind<R>> {
        for item in items {
            if item.id() == id {
                return Some(item);
            }
            if let MenuItemKind::Submenu(sub) = &item {
                if let Ok(children) = sub.items() {
                    if let Some(found) = walk(children, id) {
                        return Some(found);
                    }
                }
            }
        }
        None
    }
    walk(menu.items().ok()?, id)
}

/* CR-81 / P0：原生菜单勾选态同步。勾选归属只在前端状态（视图/主题/侧栏），
   Rust 不自行推断，避免两套真值。非 Check 项（普通动作项）静默忽略。 */
#[tauri::command]
fn set_menu_checked(app: tauri::AppHandle, id: String, checked: bool) -> Result<(), String> {
    let menu = app.menu().ok_or_else(|| "菜单尚未初始化".to_string())?;
    match find_menu_item(&menu, id.as_str()) {
        Some(MenuItemKind::Check(item)) => item
            .set_checked(checked)
            .map_err(|error| format!("同步菜单勾选失败({id}): {error}")),
        Some(_) => Ok(()),
        None => Err(format!("菜单项不存在: {id}")),
    }
}

/* CR-81：菜单项可用性同步。Tauri 在 setup 阶段写入的 MF_DISABLED 位会被窗口装挂
   菜单时丢失（实测 setup 内 is_enabled=false，但原生 fState 仍为 0），因此由前端在
   挂载后按真实探测结果（Pandoc 是否存在）补一次，菜单重建后同样再补。 */
#[tauri::command]
fn set_menu_enabled(app: tauri::AppHandle, id: String, enabled: bool) -> Result<(), String> {
    let menu = app.menu().ok_or_else(|| "菜单尚未初始化".to_string())?;
    match find_menu_item(&menu, id.as_str()) {
        Some(MenuItemKind::MenuItem(item)) => item
            .set_enabled(enabled)
            .map_err(|error| format!("同步菜单可用性失败({id}): {error}")),
        Some(MenuItemKind::Check(item)) => item
            .set_enabled(enabled)
            .map_err(|error| format!("同步菜单可用性失败({id}): {error}")),
        Some(_) => Ok(()),
        None => Err(format!("菜单项不存在: {id}")),
    }
}

/* CR-62：应用数据目录的唯一取法。演练用 XINFEIMD_DRILL_APP_DATA 显式覆盖，
   避免把草稿与恢复日志写进真实用户目录（CR-58 踩过 APPDATA 对 dirs 无效的坑）。 */
fn app_data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Some(dir) = std::env::var_os("XINFEIMD_DRILL_APP_DATA") {
        return Ok(PathBuf::from(dir));
    }
    app.path()
        .app_data_dir()
        .map_err(|error| format!("取应用数据目录失败: {error}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            open_folder_tree,
            quick_open_scan,
            search::workspace_search,
            search::rebuild_workspace_index,
            links::workspace_links,
            templates::list_templates,
            templates::save_template,
            templates::import_template,
            templates::export_template,
            rag::rag_search,
            rescan_folder_tree,
            create_file_entry,
            rename_file_entry,
            trash_file_entry,
            read_text_file,
            path_exists,
            git_clone_remote,
            open_folder_tree_at,
            read_image_data_url,
            open_external,
            save_image_file,
            upload_image,
            git_head_text,
            git_status,
            git_stage,
            git_commit,
            git_pull,
            git_push,
            pick_file_path,
            import_theme_css,
            pick_save_path,
            pick_export_path,
            save_text_file,
            pick_directory,
            reveal_path,
            pandoc_available,
            pandoc_import,
            pick_import_path,
            sync_custom_exports,
            run_custom_export,
            recovery_report,
            save_draft,
            list_drafts,
            read_draft,
            discard_draft,
            draft_disk_changed,
            open_new_window,
            set_menu_checked,
            set_menu_enabled,
            #[cfg(debug_assertions)]
            spike::spike_boot,
            #[cfg(debug_assertions)]
            spike::spike_log,
            #[cfg(debug_assertions)]
            spike::spike_heartbeat,
            #[cfg(debug_assertions)]
            spike::spike_pause_heartbeat,
            #[cfg(debug_assertions)]
            spike::spike_force_reload
        ])
        .menu(build_menu)
        .setup(|app| {
            /* CR-58 / D-16：启动自检（5.1 的 1/2/3/8 步）在菜单构建前跑完，
               残留事务在该窗口任何写盘动作之前前滚或清账。
               演练需完全隔离真实应用数据：XINFEIMD_DRILL_APP_DATA 仅演练时设置，
               正常启动走系统 app_data_dir。 */
            let app_data = std::env::var_os("XINFEIMD_DRILL_APP_DATA")
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    app.path()
                        .app_data_dir()
                        .unwrap_or_else(|_| std::env::temp_dir())
                });
            let report = stability::recover(&app_data);
            app.manage(RecoveryState(Mutex::new(report)));
            app.manage(search::SearchState::default());
            /* 注入演练入口：不设环境变量时立即返回，正常运行零影响。 */
            stability::run_drill(&app_data);
            /* CR-62 / D-34：过期草稿清理（7 天）在崩溃守卫之前跑完，
               避免把即将被清理的草稿展示给用户。 */
            let swept = drafts::sweep(&app_data);
            if swept > 0 {
                stability::log_event(&app_data, "INFO", &format!("draft sweep removed={swept}"));
            }
            /* CR-62 / S-06：注册 WebView2 ProcessFailed（渲染进程崩溃 → 主动重载）。
               CR-61 spike 已证明 runtime 不会自己重载页面。 */
            #[cfg(windows)]
            crashguard::install(app.handle().clone(), app_data.clone());
            /* CR-114：关闭 WebView2 默认右键菜单（与自定义菜单重入）。 */
            #[cfg(windows)]
            web_settings::apply(app.handle());
            /* CR-61：S-06 时延 spike（仅 debug；不设 XINFEIMD_SPIKE_WATCHDOG 时零执行）。 */
            #[cfg(debug_assertions)]
            spike::start_watchdog(app.handle().clone());
            /* CR-81：导入项可用性由前端挂载后调用 set_menu_enabled 落地。setup 阶段
               窗口还没装挂菜单，此时写 MF_DISABLED 会被装挂过程丢掉（实测原生 fState
               仍为 0），所以这里不再做一次无效写入。 */
            Ok(())
        })
        .on_menu_event(|app, event| {
            // UI-K03 / UI-W01：菜单保持 Tauri 原生实现，Rust 侧只转发事件，
            // 不在网页内重建菜单或工具条。主题由 useTheme 处理，侧边栏由
            // useSidebar 处理，文件操作由 useDocument 处理。
            match event.id().as_ref() {
                "theme-light" => {
                    emit_to_focused(app, "theme-changed", "light");
                }
                "theme-dark" => {
                    emit_to_focused(app, "theme-changed", "dark");
                }
                "view-sidebar" => {
                    emit_to_focused(app, "sidebar-command", "view-sidebar");
                }
                "view-outline" => {
                    emit_to_focused(app, "sidebar-command", "view-outline");
                }
                "view-files" => {
                    emit_to_focused(app, "sidebar-command", "view-files");
                }
                // CR-44：Git diff 视图（无原生加速器，Ctrl+Shift+G 由前端接管，D-27）
                "view-git-diff" => {
                    emit_to_focused(app, "sidebar-command", "view-git-diff");
                }
                "file-new" => {
                    emit_to_focused(app, "file-command", "new");
                }
                "file-open" => {
                    emit_to_focused(app, "file-command", "open");
                }
                "file-save" => {
                    emit_to_focused(app, "file-command", "save");
                }
                "file-save-as" => {
                    emit_to_focused(app, "file-command", "save-as");
                }
                // 其余菜单项统一以原始 id 转发到前端，由前端按 id 分发到
                // 编辑器命令、视图模式或文档操作；后续新增菜单项无需再改 Rust。
                other => {
                    emit_to_focused(app, "menu-command", other);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/* ============ 文件树与文件读取命令 ============ */

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileNode {
    name: String,
    path: String,
    is_dir: bool,
    children: Vec<FileNode>,
}

/* 默认隐藏点开头项与典型无关目录，过滤名单后续在设置中开放配置。 */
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

/* 递归深度保护，避免异常目录结构导致无限递归。 */
const MAX_DEPTH: usize = 30;

fn is_ignored(name: &str) -> bool {
    name.starts_with('.') || IGNORED_NAMES.contains(&name)
}

fn scan_dir(path: &Path, depth: usize) -> Vec<FileNode> {
    let mut nodes = Vec::new();
    let entries = match fs::read_dir(path) {
        Ok(entries) => entries,
        Err(_) => return nodes,
    };

    for entry in entries.flatten() {
        let child_path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if is_ignored(&name) {
            continue;
        }
        let is_dir = child_path.is_dir();
        let children = if is_dir && depth < MAX_DEPTH {
            scan_dir(&child_path, depth + 1)
        } else {
            Vec::new()
        };
        nodes.push(FileNode {
            name,
            path: child_path.to_string_lossy().to_string(),
            is_dir,
            children,
        });
    }

    // 文件夹优先，同类按名称（不区分大小写）排序。
    nodes.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    nodes
}

/* 弹出原生目录选择器并递归扫描；用户取消时返回 None。 */
#[tauri::command]
fn open_folder_tree() -> Result<Option<FileNode>, String> {
    let picked: Option<PathBuf> = rfd::FileDialog::new()
        .set_title("选择文件夹")
        .pick_folder();

    let Some(root) = picked else {
        return Ok(None);
    };

    let name = root
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default();
    let children = scan_dir(&root, 1);

    Ok(Some(FileNode {
        name,
        path: root.to_string_lossy().to_string(),
        is_dir: true,
        children,
    }))
}

/* 读取文本文件内容；非 UTF-8 或读取失败返回错误信息。 */
#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|error| error.to_string())
}

/* P-08：每日笔记先确认磁盘现状，已存在则只读打开，绝不覆盖当天内容。 */
#[tauri::command]
fn path_exists(path: String) -> bool {
    std::path::Path::new(path.trim()).is_file()
}

/* P-11：只读克隆公开/私有仓库。鉴权完全交给系统 Git 凭据管理器，
   应用不接收、不保存任何 token；不提供 push。 */
#[derive(serde::Serialize)]
struct GitCloneReport {
    path: String,
    name: String,
    head: String,
}

fn repo_name_from_url(url: &str) -> Result<String, String> {
    let text = url.trim().trim_end_matches('/');
    let tail = text.rsplit(['/', ':']).next().unwrap_or("");
    let name = tail.trim_end_matches(".git");
    if name.is_empty() || name == "." || name == ".." || name.contains('\\') || name.contains('/') {
        return Err("无法从 URL 解析仓库名".into());
    }
    Ok(name.to_string())
}

fn validate_clone_url(url: &str) -> Result<(), String> {
    let text = url.trim();
    if text.is_empty() || text.len() > 500 {
        return Err("仓库地址为空或过长".into());
    }
    /* 拒绝把账号密码写进 URL；私有仓库走系统凭据管理器。 */
    if let Some(scheme_end) = text.find("://") {
        let authority = &text[scheme_end + 3..];
        let host_end = authority.find('/').unwrap_or(authority.len());
        if authority[..host_end].contains('@') {
            return Err("地址不能包含账号密码，请使用系统 Git 凭据".into());
        }
    }
    let allowed = text.starts_with("https://")
        || text.starts_with("http://")
        || text.starts_with("ssh://")
        || text.starts_with("git@");
    if !allowed {
        return Err("仅支持 https/http/ssh 或 git@ 地址".into());
    }
    Ok(())
}

#[tauri::command]
fn git_clone_remote(url: String, dest_dir: String) -> Result<GitCloneReport, String> {
    validate_clone_url(&url)?;
    let parent = std::path::Path::new(dest_dir.trim());
    if !parent.is_dir() {
        return Err("目标目录不存在".into());
    }
    let name = repo_name_from_url(&url)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err(format!("目标已存在：{}", target.to_string_lossy()));
    }

    let mut command = std::process::Command::new("git");
    command
        .arg("clone")
        .arg("--depth")
        .arg("1")
        .arg("--single-branch")
        .arg("--")
        .arg(url.trim())
        .arg(&target)
        .env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let output = command.output().map_err(|error| format!("启动 git 失败: {}", error))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        return Err(format!("克隆失败：{}{}", stdout.trim(), stderr.trim()));
    }
    let head = std::process::Command::new("git")
        .arg("-C")
        .arg(&target)
        .arg("rev-parse")
        .arg("--short")
        .arg("HEAD")
        .output()
        .ok()
        .filter(|value| value.status.success())
        .map(|value| String::from_utf8_lossy(&value.stdout).trim().to_string())
        .unwrap_or_default();
    Ok(GitCloneReport {
        path: target.to_string_lossy().to_string(),
        name,
        head,
    })
}

/* P-11：克隆完成后直接以该目录建立文件树，无需再弹目录选择。 */
#[tauri::command]
fn open_folder_tree_at(path: String) -> Result<Option<FileNode>, String> {
    let root = std::path::Path::new(path.trim());
    if !root.is_dir() {
        return Err("目录不存在".into());
    }
    let name = root
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default();
    Ok(Some(FileNode {
        name,
        path: root.to_string_lossy().to_string(),
        is_dir: true,
        children: scan_dir(root, 1),
    }))
}

/* CR-93：导出 HTML 时把本地图片内联为 data URL，换目录仍可见。
   仅位图/矢量图片扩展；单文件 20MB 上限；不做目录越界限制（路径来自当前文档）。 */
#[tauri::command]
fn read_image_data_url(path: String) -> Result<String, String> {
    let target = std::path::Path::new(path.trim());
    let ext = target
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        _ => return Err("不支持的图片格式".into()),
    };
    let meta = fs::metadata(target).map_err(|error| error.to_string())?;
    if meta.len() > 20 * 1024 * 1024 {
        return Err("图片超过 20MB，未内联".into());
    }
    let bytes = fs::read(target).map_err(|error| error.to_string())?;
    Ok(format!("data:{};base64,{}", mime, base64_encode(&bytes)))
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = chunk.get(1).copied().unwrap_or(0) as u32;
        let b2 = chunk.get(2).copied().unwrap_or(0) as u32;
        let value = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((value >> 18) & 63) as usize] as char);
        out.push(TABLE[((value >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((value >> 6) & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(value & 63) as usize] as char } else { '=' });
    }
    out
}

/* T-056（CR-42）：只读模式下单击链接，经系统默认程序打开。
   仅允许 http/https， explorer.exe 以独立参数打开（无 shell 解释，防注入）。 */
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("仅支持 http/https 链接".into());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(trimmed)
            .spawn()
            .map_err(|error| error.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("当前平台暂不支持外部打开".into())
    }
}

/* CR-43（T 竞争力批次·MarkText/VNote 双源印证）：粘贴图片落盘。
   保存到「文档同目录 / assets / file_name」，返回相对链接 assets/<file_name>。
   file_name 白名单校验（字母数字-_ 与扩展名），目录不存在则创建。 */
#[tauri::command]
fn save_image_file(bytes: Vec<u8>, doc_dir: String, file_name: String, image_root: Option<String>) -> Result<String, String> {
    let name = file_name.trim();
    if name.is_empty() || name.len() > 80 {
        return Err("文件名非法".into());
    }
    if !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.') {
        return Err("文件名仅允许字母数字-_ 与扩展名".into());
    }
    if name.contains("..") || name.starts_with('.') {
        return Err("文件名非法".into());
    }
    if doc_dir.trim().is_empty() {
        return Err("请先保存文档后再粘贴图片".into());
    }
    /* CR-51 / T-069：图片根目录可配置（默认 assets）。防穿越：拒绝绝对/盘符/
       UNC/含 `..` 的路径，白名单字符，长度上限；最终目录仍在文档目录下。 */
    let root = image_root
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("assets");
    if root.len() > 120
        || root.starts_with('/')
        || root.starts_with('\\')
        || (root.len() >= 3 && root.as_bytes()[1] == b':' && (root.as_bytes()[2] == b'\\' || root.as_bytes()[2] == b'/'))
        || root.contains("..")
        || !root.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '/' || c == '\\')
    {
        return Err("图片根目录仅允许文档目录下的相对路径".into());
    }
    let dir = PathBuf::from(doc_dir.trim()).join(root);
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let path = dir.join(name);
    fs::write(&path, bytes).map_err(|error| error.to_string())?;
    Ok(format!("{}/{}", root.replace('\\', "/"), name))
}

/* ============ 图床上传（CR-52 / T-071） ============
   前置条件：图片已经由 save_image_file 落到本地，上传失败时前端保留该本地引用。
   安全硬规则：① 只接受 picgo / custom 两个 provider；② 自定义命令只作可执行文件路径，
   参数以独立 argv 传递，不经过 shell；③ 命令与参数禁控制字符/shell 元字符；
   ④ 文件路径必须仍在文档目录内（canonicalize 防符号链接越界）；⑤ 20 秒超时 kill；
   ⑥ 只从 stdout 提取 http(s) URL，非 URL 一律按失败处理。 */
fn is_safe_uploader_command(value: &str) -> bool {
    let value = value.trim();
    if value.is_empty() || value.len() > 260 || value.contains("..") {
        return false;
    }
    if value.chars().any(|c| {
        c.is_control() || matches!(c, '&' | '|' | ';' | '<' | '>' | '$' | '`' | '"' | '\'')
    }) {
        return false;
    }
    let bytes = value.as_bytes();
    let absolute = value.starts_with('/')
        || value.starts_with('\\')
        || (bytes.len() >= 3 && bytes[1] == b':' && (bytes[2] == b'\\' || bytes[2] == b'/'));
    absolute
        || value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

fn is_safe_relative_file(value: &str) -> bool {
    let value = value.trim();
    if value.is_empty() || value.len() > 240 || value.contains("..") {
        return false;
    }
    let bytes = value.as_bytes();
    if value.starts_with('/')
        || value.starts_with('\\')
        || (bytes.len() >= 3 && bytes[1] == b':' && (bytes[2] == b'\\' || bytes[2] == b'/'))
    {
        return false;
    }
    value
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' || c == '/' || c == '\\')
}

fn extract_upload_url(text: &str) -> Option<String> {
    for line in text.lines().rev() {
        for marker in ["https://", "http://"] {
            let Some(index) = line.find(marker) else { continue };
            let rest = &line[index..];
            let end = rest
                .find(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | ')' | ']' | ',' | '}'))
                .unwrap_or(rest.len());
            let url = rest[..end]
                .trim_end_matches(|c: char| matches!(c, '.' | ';' | ')' | ']' | ','));
            if url.len() <= 2048 && !url.chars().any(char::is_control) {
                return Some(url.to_string());
            }
        }
    }
    None
}

#[tauri::command]
fn upload_image(
    doc_dir: String,
    relative_path: String,
    provider: String,
    command: Option<String>,
    args: Vec<String>,
) -> Result<String, String> {
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    if doc_dir.trim().is_empty() {
        return Err("请先保存文档后再上传图片".into());
    }
    if !is_safe_relative_file(&relative_path) {
        return Err("图片相对路径非法".into());
    }
    let base = fs::canonicalize(Path::new(doc_dir.trim()))
        .map_err(|_| "文档目录不存在".to_string())?;
    let file = base.join(relative_path.trim());
    let target = fs::canonicalize(&file).map_err(|_| "本地图片不存在".to_string())?;
    if !target.starts_with(&base) {
        return Err("图片路径越界".into());
    }
    /* Windows canonicalize 返回 \\?\ 前缀，PicGo/PicList 等 CLI 不认；
       前缀校验仍用 canonical 结果，传给上传器时还原为普通绝对路径。 */
    let target_text = target.to_string_lossy();
    let file_arg = target_text
        .strip_prefix("\\\\?\\")
        .unwrap_or(&target_text)
        .to_string();

    let (program, final_args): (String, Vec<String>) = match provider.as_str() {
        /* PicList Core 安装的 CLI 名仍是 picgo（官方文档口径）。 */
        "picgo" => ("picgo".into(), vec!["upload".into(), file_arg]),
        "custom" => {
            let custom = command.unwrap_or_default();
            if !is_safe_uploader_command(&custom) {
                return Err("自定义上传命令非法".into());
            }
            if args.len() > 12 || args.iter().any(|a| a.len() > 300 || a.chars().any(char::is_control)) {
                return Err("自定义上传参数非法".into());
            }
            let mut resolved: Vec<String> = args
                .into_iter()
                .map(|a| a.replace("{file}", &file_arg))
                .collect();
            if !resolved.iter().any(|a| a == &file_arg) {
                resolved.push(file_arg);
            }
            (custom.trim().to_string(), resolved)
        }
        _ => return Err("未知图床上传器".into()),
    };

    let mut child = Command::new(&program)
        .args(&final_args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("无法启动上传器：{}", e))?;

    let deadline = Instant::now() + Duration::from_secs(20);
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    return Err("上传器超时".into());
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            Err(e) => return Err(format!("上传器状态读取失败：{}", e)),
        }
    };

    let mut stdout = String::new();
    if let Some(mut pipe) = child.stdout.take() {
        pipe.read_to_string(&mut stdout)
            .map_err(|_| "上传器输出非 UTF-8".to_string())?;
    }
    if !status.success() {
        return Err(format!("上传器退出码 {}", status.code().unwrap_or(-1)));
    }
    extract_upload_url(&stdout).ok_or_else(|| "上传器未返回 http(s) 链接".into())
}

/* ============ CR-53 / T-011：Pandoc 导入 ============
   安全口径：仅在检测到本机 Pandoc 时前端启用菜单；Rust 侧格式白名单、
   独立 argv（不经 shell）、路径 canonicalize 防越界、20 秒超时 kill、
   输出限长 16MB 且仅 UTF-8。导入结果作为新文档文本返回，不直接覆盖源文件。 */
const PANDOC_FORMATS: &[&str] = &[
    "docx", "latex", "tex", "ltx", "rst", "org", "wiki", "dokuwiki", "textile", "opml", "epub",
];

fn run_external_capture(program: &str, args: &[&str], timeout_secs: u64) -> Result<String, String> {
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("无法启动外部程序：{}", e))?;
    let deadline = Instant::now() + Duration::from_secs(timeout_secs);
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    return Err("外部程序超时".into());
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            Err(e) => return Err(format!("外部程序状态读取失败：{}", e)),
        }
    };
    const MAX: usize = 16 * 1024 * 1024;
    let mut buf = Vec::with_capacity(4096);
    if let Some(mut pipe) = child.stdout.take() {
        let mut chunk = [0u8; 8192];
        loop {
            let n = pipe.read(&mut chunk).map_err(|_| "外部程序输出读取失败".to_string())?;
            if n == 0 { break; }
            if buf.len() + n > MAX { return Err("外部程序输出超过 16MB 上限".into()); }
            buf.extend_from_slice(&chunk[..n]);
        }
    }
    if !status.success() {
        return Err(format!("外部程序退出码 {}", status.code().unwrap_or(-1)));
    }
    String::from_utf8(buf).map_err(|_| "外部程序输出非 UTF-8".to_string())
}

/* pandoc_bin 仅供自动化夹具注入（走与上传命令同款白名单），生产前端不传，默认 PATH 中的 pandoc。 */
fn resolve_pandoc_bin(pandoc_bin: Option<String>) -> Result<String, String> {
    match pandoc_bin {
        None => Ok("pandoc".to_string()),
        Some(bin) if is_safe_uploader_command(&bin) => Ok(bin.trim().to_string()),
        Some(_) => Err("Pandoc 可执行路径非法".into()),
    }
}

#[tauri::command]
fn pandoc_available(pandoc_bin: Option<String>) -> bool {
    use std::process::{Command, Stdio};
    let Ok(program) = resolve_pandoc_bin(pandoc_bin) else { return false };
    Command::new(&program)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

#[tauri::command]
fn pandoc_import(path: String, format: String, pandoc_bin: Option<String>) -> Result<String, String> {
    if !PANDOC_FORMATS.contains(&format.as_str()) {
        return Err("不支持的导入格式".into());
    }
    let program = resolve_pandoc_bin(pandoc_bin)?;
    let source = Path::new(path.trim());
    let target = fs::canonicalize(source).map_err(|_| "导入文件不存在".to_string())?;
    if !target.is_file() { return Err("导入路径不是文件".into()); }
    let input = target.to_string_lossy();
    let input = input.strip_prefix("\\\\?\\").unwrap_or(&input).to_string();
    let markdown = run_external_capture(
        &program,
        &["-f", &format, "-t", "markdown", "--wrap=none", &input],
        20,
    )?;
    if markdown.trim().is_empty() { return Err("Pandoc 转换结果为空".into()); }
    Ok(markdown)
}

/* CDP 无法点原生文件对话框，验证/生产共用原生选择器：
   导入按扩展名过滤；仅返回绝对路径，前端再走 pandoc_import。 */
#[tauri::command]
fn pick_import_path() -> Result<Option<String>, String> {
    let picked = rfd::FileDialog::new()
        .set_title("导入文档（Pandoc）")
        .add_filter(
            "支持的文档",
            &["docx", "latex", "tex", "ltx", "rst", "org", "wiki", "dokuwiki", "textile", "opml", "epub"],
        )
        .add_filter("所有文件", &["*"])
        .pick_file();
    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

/* ============ CR-53 / T-015：自定义导出条目 ============
   条目存前端 localStorage，执行时以 argv 传入；命令白名单 + 独立参数无 shell，
   占位符 {file}=当前 md 绝对路径、{out}=目标输出绝对路径，20 秒超时。 */
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CustomExportEntry {
    id: String,
    name: String,
    command: String,
    args: Vec<String>,
    out_name: String,
    enabled: bool,
}

/* 运行时重建「文件 → 导出 → 自定义导出」子菜单：由前端在偏好变更时调用，
   muda 菜单不可跨进程热更文本，故按条目 id 重建并用 app.set_menu 整体替换。 */
static CUSTOM_EXPORTS: Mutex<Vec<CustomExportEntry>> = Mutex::new(Vec::new());

fn custom_export_snapshot() -> Vec<CustomExportEntry> {
    CUSTOM_EXPORTS.lock().map(|v| v.clone()).unwrap_or_default()
}

#[tauri::command]
fn sync_custom_exports(app: tauri::AppHandle, entries: Vec<CustomExportEntry>) -> Result<String, String> {
    if entries.len() > 20 {
        return Err("自定义导出条目最多 20 条".into());
    }
    for item in &entries {
        if item.id.is_empty() || item.id.len() > 64 || item.name.is_empty() || item.name.len() > 60 {
            return Err("自定义导出条目 id/名称非法".into());
        }
        if !item.id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
            return Err("自定义导出条目 id 仅允许字母数字/-/_".into());
        }
        if !is_safe_uploader_command(&item.command) {
            return Err("自定义导出命令非法".into());
        }
        if item.args.len() > 12 || item.args.iter().any(|a| a.len() > 300 || a.chars().any(char::is_control)) {
            return Err("自定义导出参数非法".into());
        }
        if item.out_name.is_empty() || item.out_name.len() > 120 || !is_safe_relative_file(&item.out_name) {
            return Err("自定义导出文件名非法".into());
        }
    }
    let count = entries.len();
    {
        let mut guard = CUSTOM_EXPORTS.lock().map_err(|_| "导出条目状态锁失败".to_string())?;
        *guard = entries;
    }
    let menu = build_menu(&app).map_err(|e| format!("构建菜单失败：{}", e))?;
    /* CR-81：菜单重建会丢掉可用性/勾选态，由前端 set_menu_enabled + syncMenuChecks
       在命令返回后统一补写，Rust 侧不再写一次会被覆盖的状态。 */
    let _ = app.set_menu(menu).map_err(|e| format!("刷新菜单失败：{}", e))?;
    Ok(format!("OK:{}", count))
}

#[tauri::command]
fn run_custom_export(
    entry: CustomExportEntry,
    file_path: String,
) -> Result<String, String> {
    if !entry.enabled { return Err("导出条目已禁用".into()); }
    if !is_safe_uploader_command(&entry.command) { return Err("自定义导出命令非法".into()); }
    if entry.args.len() > 12 || entry.args.iter().any(|a| a.len() > 300 || a.chars().any(char::is_control)) {
        return Err("自定义导出参数非法".into());
    }
    if entry.out_name.is_empty() || !is_safe_relative_file(&entry.out_name) {
        return Err("自定义导出文件名非法".into());
    }
    let source = fs::canonicalize(Path::new(file_path.trim()))
        .map_err(|_| "当前文档尚未保存到磁盘".to_string())?;
    let src = source.to_string_lossy();
    let src = src.strip_prefix("\\\\?\\").unwrap_or(&src).to_string();
    /* 输出固定在当前文档同目录，文件名白名单防越界；不经前端拼接绝对路径。
       父目录取自剥离 \\?\ 前缀后的路径，避免把 canonicalize 前缀回传给 UI。 */
    let out = Path::new(&src)
        .parent()
        .ok_or("当前文档缺少父目录")?
        .join(&entry.out_name);
    let out_text = out.to_string_lossy().to_string();
    let resolved: Vec<String> = entry.args
        .iter()
        .map(|a| a.replace("{file}", &src).replace("{out}", &out_text))
        .collect();
    let mut refs: Vec<&str> = resolved.iter().map(|s| s.as_str()).collect();
    if !refs.iter().any(|a| a.contains(&src)) { refs.push(&src); }
    let _ = run_external_capture(&entry.command, &refs, 20)?;
    if !out.is_file() { return Err("导出命令未生成目标文件".into()); }
    Ok(out_text)
}

/* ============ 文件打开 / 保存命令 ============ */

/* CR-44 Git diff 视图：只读执行一条 git 子命令（设计硬规则：仅允许 rev-parse /
   show 两条只读子命令，零写操作；不触碰 .git 目录，一切经 git 子命令）。
   - 显式 -c core.quotepath=false（预验证实测：默认行为因环境而异，中文路径会被八进制转义）；
   - 3 秒超时（预验证口径），超时 kill 进程；
   - stdout 只按 UTF-8 文本返回，非 UTF-8（二进制）按 binary 错误分类。 */
fn run_git(dir: &Path, args: &[&str]) -> Result<String, String> {
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    let mut child = Command::new("git")
        .arg("-c")
        .arg("core.quotepath=false")
        .arg("-C")
        .arg(dir)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "no-git".to_string())?;

    let deadline = Instant::now() + Duration::from_millis(3000);
    let status;
    loop {
        match child.try_wait() {
            Ok(Some(s)) => {
                status = Some(s);
                break;
            }
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    return Err("timeout".into());
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            Err(_) => return Err("spawn-failed".into()),
        }
    }
    let status = status.expect("loop exits only with status");
    let mut stdout = String::new();
    if let Some(mut pipe) = child.stdout.take() {
        pipe.read_to_string(&mut stdout).map_err(|_| "binary".to_string())?;
    }
    if !status.success() {
        return Err(format!("exit-{}", status.code().unwrap_or(-1)));
    }
    Ok(stdout)
}

/* CR-44：当前文档 vs 最近一次提交（HEAD）的旧文本。
   分类错误（no-git / not-repo / not-in-repo / binary / timeout / invoke-failed）
   均以结构化结果返回，前端据此呈现空态，不报错、不 panic。 */
#[derive(Serialize)]
struct GitHeadResult {
    repo_root: Option<String>,
    tracked: bool,
    text: Option<String>,
    error: Option<String>,
}

#[tauri::command]
fn git_head_text(doc_path: String) -> Result<GitHeadResult, String> {
    let failed = |error: &str| GitHeadResult {
        repo_root: None,
        tracked: false,
        text: None,
        error: Some(error.to_string()),
    };
    let path = PathBuf::from(doc_path.trim());
    if doc_path.trim().is_empty() || !path.is_file() {
        return Ok(failed("not-file"));
    }
    let doc_dir = match path.parent() {
        Some(dir) => dir.to_path_buf(),
        None => return Ok(failed("not-file")),
    };

    /* 1. 是否在 Git 仓库内 */
    let root_output = match run_git(&doc_dir, &["rev-parse", "--show-toplevel"]) {
        Ok(output) => output,
        Err(e) if e == "no-git" || e == "timeout" || e == "binary" => return Ok(failed(&e)),
        Err(_) => return Ok(failed("not-repo")), /* exit-128 = not a git repository */
    };
    let root = PathBuf::from(root_output.trim());
    let canonical_doc = match path.canonicalize() {
        Ok(p) => p,
        Err(_) => return Ok(failed("not-file")),
    };
    let canonical_root = match root.canonicalize() {
        Ok(p) => p,
        Err(_) => return Ok(failed("not-repo")),
    };

    /* 2. relpath 计算并做前缀校验（防路径穿越：必须仍在 repo_root 内） */
    let rel = match canonical_doc.strip_prefix(&canonical_root) {
        Ok(rel) => rel,
        Err(_) => return Ok(failed("not-in-repo")),
    };
    let relpath = rel
        .components()
        .map(|c| c.as_os_str().to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join("/");
    if relpath.is_empty() || relpath.contains("..") {
        return Ok(failed("not-in-repo"));
    }

    /* 3. 取 HEAD 版本文本；未跟踪或仓库无 HEAD → tracked=false（旧文本视为空） */
    match run_git(&canonical_root, &["show", &format!("HEAD:{relpath}")]) {
        Ok(text) => Ok(GitHeadResult {
            repo_root: Some(canonical_root.to_string_lossy().to_string()),
            tracked: true,
            text: Some(text),
            error: None,
        }),
        Err(e) if e.starts_with("exit-") => Ok(GitHeadResult {
            repo_root: Some(canonical_root.to_string_lossy().to_string()),
            tracked: false,
            text: None,
            error: None,
        }),
        Err(e) => Ok(failed(&e)),
    }
}


/* ============ P-03 Git 面板：status / stage / commit / pull / push ============
   安全口径：
   - 一切经 git 子命令，不直接读写 .git，不拼接 shell；
   - 写操作超时 30s，超时 kill；路径先做仓库根校验与相对路径穿越校验；
   - commit 只提交已暂存内容，不自动 stage；pull 固定 --ff-only，冲突/分叉时
     明确失败，不静默覆盖工作区；
   - 不修改任何未跟踪文件内容。 */

#[derive(Serialize)]
struct GitStatusEntry {
    path: String,
    code: String,
    staged: bool,
    untracked: bool,
}

#[derive(Serialize)]
struct GitRepoStatus {
    repo_root: Option<String>,
    branch: Option<String>,
    upstream: Option<String>,
    ahead: u32,
    behind: u32,
    entries: Vec<GitStatusEntry>,
    staged_count: u32,
    error: Option<String>,
}

impl GitRepoStatus {
    fn failed(error: &str) -> Self {
        Self {
            repo_root: None,
            branch: None,
            upstream: None,
            ahead: 0,
            behind: 0,
            entries: Vec::new(),
            staged_count: 0,
            error: Some(error.to_string()),
        }
    }
}

fn git_repo_root(doc_path: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(doc_path.trim());
    if doc_path.trim().is_empty() || !path.is_file() {
        return Err("not-file".into());
    }
    let doc_dir = path.parent().ok_or_else(|| "not-file".to_string())?;
    let root = run_git(doc_dir, &["rev-parse", "--show-toplevel"])
        .map_err(|error| match error.as_str() {
            "no-git" | "timeout" | "binary" => error,
            _ => "not-repo".into(),
        })?;
    PathBuf::from(root.trim())
        .canonicalize()
        .map_err(|_| "not-repo".to_string())
}

fn git_repo_from_arg(repo_root: &str) -> Result<PathBuf, String> {
    let root = PathBuf::from(repo_root.trim());
    if repo_root.trim().is_empty() || !root.is_dir() {
        return Err("not-repo".into());
    }
    root.canonicalize().map_err(|_| "not-repo".to_string())
}

fn valid_repo_relative(path: &str) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("empty-path".into());
    }
    let candidate = Path::new(path);
    if candidate.is_absolute() {
        return Err("absolute-path".into());
    }
    for component in candidate.components() {
        match component {
            Component::Normal(_) | Component::CurDir => {}
            _ => return Err("path-escape".into()),
        }
    }
    Ok(())
}

fn run_git_action(dir: &Path, args: &[&str]) -> Result<String, String> {
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    let mut child = Command::new("git")
        .env("GIT_TERMINAL_PROMPT", "0")
        .arg("-c")
        .arg("core.quotepath=false")
        .arg("-C")
        .arg(dir)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| "no-git".to_string())?;

    let deadline = Instant::now() + Duration::from_secs(30);
    let status;
    loop {
        match child.try_wait() {
            Ok(Some(s)) => {
                status = Some(s);
                break;
            }
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    return Err("timeout".into());
                }
                std::thread::sleep(Duration::from_millis(30));
            }
            Err(_) => return Err("spawn-failed".into()),
        }
    }
    let status = status.expect("loop exits only with status");
    let mut stdout = String::new();
    let mut stderr = String::new();
    if let Some(mut pipe) = child.stdout.take() {
        pipe.read_to_string(&mut stdout).map_err(|_| "binary".to_string())?;
    }
    if let Some(mut pipe) = child.stderr.take() {
        pipe.read_to_string(&mut stderr).map_err(|_| "binary".to_string())?;
    }
    let message = stderr.trim();
    if !status.success() {
        return Err(if message.is_empty() {
            format!("git-exit-{}", status.code().unwrap_or(-1))
        } else {
            message.to_string()
        });
    }
    if stdout.trim().is_empty() {
        Ok(message.to_string())
    } else {
        Ok(stdout.trim().to_string())
    }
}

#[tauri::command]
fn git_status(doc_path: String) -> Result<GitRepoStatus, String> {
    let root = match git_repo_root(&doc_path) {
        Ok(root) => root,
        Err(error) => return Ok(GitRepoStatus::failed(&error)),
    };
    let branch = run_git(&root, &["rev-parse", "--abbrev-ref", "HEAD"])
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());
    let upstream = run_git(&root, &["rev-parse", "--abbrev-ref", "@{upstream}"])
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());
    let (ahead, behind) = if upstream.is_some() {
        run_git(
            &root,
            &["rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
        )
        .ok()
        .and_then(|value| {
            let parts: Vec<&str> = value.split_whitespace().collect();
            if parts.len() == 2 {
                Some((
                    parts[0].parse::<u32>().unwrap_or(0),
                    parts[1].parse::<u32>().unwrap_or(0),
                ))
            } else {
                None
            }
        })
        .unwrap_or((0, 0))
    } else {
        (0, 0)
    };
    let status_text = match run_git(&root, &["status", "--porcelain"]) {
        Ok(value) => value,
        Err(error) => return Ok(GitRepoStatus::failed(&error)),
    };
    let mut entries = Vec::new();
    for line in status_text.lines().filter(|line| !line.trim().is_empty()) {
        let code: String = line.chars().take(2).collect();
        let path: String = line.chars().skip(3).collect();
        if path.trim().is_empty() {
            continue;
        }
        let untracked = code.starts_with("??");
        let staged = code
            .chars()
            .next()
            .map(|ch| ch != ' ' && ch != '?')
            .unwrap_or(false);
        entries.push(GitStatusEntry {
            path,
            code,
            staged,
            untracked,
        });
    }
    let staged_count = entries.iter().filter(|entry| entry.staged).count() as u32;
    Ok(GitRepoStatus {
        repo_root: Some(root.to_string_lossy().to_string()),
        branch,
        upstream,
        ahead,
        behind,
        entries,
        staged_count,
        error: None,
    })
}

#[tauri::command]
fn git_stage(repo_root: String, paths: Vec<String>) -> Result<String, String> {
    if paths.is_empty() {
        return Err("empty-path".into());
    }
    let root = git_repo_from_arg(&repo_root)?;
    let mut git_args = vec!["add".to_string(), "-A".to_string(), "--".to_string()];
    for path in &paths {
        valid_repo_relative(path)?;
        git_args.push(path.clone());
    }
    let args: Vec<&str> = git_args.iter().map(String::as_str).collect();
    run_git_action(&root, &args)
}

#[tauri::command]
fn git_commit(repo_root: String, message: String) -> Result<String, String> {
    let text = message.trim();
    if text.is_empty() {
        return Err("empty-message".into());
    }
    let root = git_repo_from_arg(&repo_root)?;
    let message_arg = format!("--message={text}");
    run_git_action(&root, &["commit", &message_arg])
}

#[tauri::command]
fn git_pull(repo_root: String) -> Result<String, String> {
    let root = git_repo_from_arg(&repo_root)?;
    run_git_action(&root, &["pull", "--ff-only"])
}

#[tauri::command]
fn git_push(repo_root: String) -> Result<String, String> {
    let root = git_repo_from_arg(&repo_root)?;
    run_git_action(&root, &["push"])
}


/* 弹出原生文件选择器（仅 .md），用户取消时返回 None。 */
#[tauri::command]
fn pick_file_path() -> Result<Option<String>, String> {
    let picked: Option<PathBuf> = rfd::FileDialog::new()
        .set_title("打开文件")
        .add_filter("Markdown", &["md", "markdown"])
        .pick_file();

    Ok(picked.map(|path| path.to_string_lossy().to_string()))
}

/* F-15 / CR-95：导入用户自备 Typora 主题 CSS。
   传入 path 时直接读取（自动化 / CLI 复用），否则弹原生文件选择器；
   仅 .css、单文件 1MB，路径由用户选择，不做静默网络加载。 */
#[derive(Serialize)]
struct ImportedTheme {
    path: String,
    name: String,
    css: String,
}

#[tauri::command]
fn import_theme_css(path: Option<String>) -> Result<Option<ImportedTheme>, String> {
    let picked = match path {
        Some(value) if !value.trim().is_empty() => PathBuf::from(value),
        _ => {
            let chosen = rfd::FileDialog::new()
                .set_title("导入主题 CSS")
                .add_filter("CSS 主题", &["css"])
                .pick_file();
            match chosen {
                Some(value) => value,
                None => return Ok(None),
            }
        }
    };
    let ext = picked
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext != "css" {
        return Err("只支持 .css 主题文件".into());
    }
    let meta = fs::metadata(&picked).map_err(|error| error.to_string())?;
    if meta.len() > 1_000_000 {
        return Err("主题 CSS 超过 1MB".into());
    }
    let css = fs::read_to_string(&picked).map_err(|error| error.to_string())?;
    let name = picked
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("用户主题")
        .to_string();
    Ok(Some(ImportedTheme {
        path: picked.to_string_lossy().to_string(),
        name,
        css,
    }))
}


/* 弹出原生保存对话框（默认文件名 untitled.md），用户取消时返回 None。 */#[tauri::command]
fn pick_save_path() -> Result<Option<String>, String> {
    let picked: Option<PathBuf> = rfd::FileDialog::new()
        .set_title("保存文件")
        .add_filter("Markdown", &["md", "markdown"])
        .set_file_name("untitled.md")
        .pick_file();

    Ok(picked.map(|path| path.to_string_lossy().to_string()))
}

/* CR-37 导出对话框：起始目录由默认导出目录偏好决定（同文档目录/上次目录），
   过滤器固定 HTML，默认文件名与文档同名；目录不存在则忽略。取消返回 None。 */
#[tauri::command]
fn pick_export_path(default_dir: Option<String>, file_name: String) -> Result<Option<String>, String> {
    let mut dialog = rfd::FileDialog::new()
        .set_title("导出 HTML")
        .add_filter("HTML", &["html"]);
    if let Some(dir) = default_dir {
        let dir_path = PathBuf::from(&dir);
        if dir_path.is_dir() {
            dialog = dialog.set_directory(dir_path);
        }
    }
    let picked = dialog.set_file_name(&file_name).pick_file();
    Ok(picked.map(|path| path.to_string_lossy().to_string()))
}

/* CR-51 / T-017：自定义导出目录——原生目录选择器，取消返回 None。 */
#[tauri::command]
fn pick_directory() -> Result<Option<String>, String> {
    let picked: Option<PathBuf> = rfd::FileDialog::new()
        .set_title("选择默认导出目录")
        .pick_folder();
    Ok(picked.map(|path| path.to_string_lossy().to_string()))
}

/* CR-51 / T-017：导出后打开——reveal=true 在文件管理器中选中，false 用默认程序打开。
   安全：仅接受存在的绝对路径，explorer.exe 以独立参数调用（无 shell 解释）；
   不允许 http/https 或其他协议，防止借本命令绕过 open_external 的白名单。 */
#[tauri::command]
fn reveal_path(path: String, reveal: bool) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("路径为空".into());
    }
    let target = PathBuf::from(trimmed);
    if !target.is_absolute() || !target.exists() {
        return Err("仅支持存在的绝对路径".into());
    }
    #[cfg(target_os = "windows")]
    {
        let mut command = std::process::Command::new("explorer.exe");
        if reveal {
            command.arg("/select,").arg(trimmed);
        } else {
            command.arg(trimmed);
        }
        command.spawn().map_err(|error| error.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("当前平台暂不支持打开所在目录".into())
    }
}

/*
 * 唯一写盘出口（C-10 / D-16）：状机在 stability::write_atomic——
 * 写 tmp → fsync 文件 → journal 落盘 → .bak 备份旧版 → rename → 目录 fsync → 清 journal。
 * 任一步中断，启动自检按 W1～W6 前滚或清账，磁盘上始终是「旧完整版」或「新完整版」。
 */
#[tauri::command]
fn save_text_file(
    app: tauri::AppHandle,
    path: String,
    content: String,
) -> Result<stability::SaveReport, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("取应用数据目录失败: {}", error))?;
    stability::write_atomic(&app_data, Path::new(&path), &content)
}

/* CR-58：前端启动后取一次自检结果（前滚 / 清账 / 孤儿 tmp 条数与告警）。 */
#[tauri::command]
fn recovery_report(state: tauri::State<RecoveryState>) -> stability::RecoveryReport {
    state
        .0
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default()
}

/* ============ CR-62 / S-06：崩溃恢复草稿 ============ */

#[tauri::command]
fn save_draft(
    app: tauri::AppHandle,
    path: String,
    content: String,
) -> Result<drafts::DraftMeta, String> {
    let dir = app_data_dir(&app)?;
    drafts::save(&dir, &path, &content)
}

#[tauri::command]
fn list_drafts(app: tauri::AppHandle) -> Vec<drafts::DraftMeta> {
    app_data_dir(&app)
        .map(|dir| drafts::list(&dir))
        .unwrap_or_default()
}

#[tauri::command]
fn read_draft(app: tauri::AppHandle, doc_id: String) -> Result<drafts::Draft, String> {
    let dir = app_data_dir(&app)?;
    drafts::read(&dir, &doc_id)
}

#[tauri::command]
fn discard_draft(app: tauri::AppHandle, doc_id: String) -> Result<(), String> {
    let dir = app_data_dir(&app)?;
    drafts::discard(&dir, &doc_id)
}

#[tauri::command]
fn draft_disk_changed(app: tauri::AppHandle, doc_id: String) -> bool {
    app_data_dir(&app)
        .map(|dir| drafts::disk_changed(&dir, &doc_id))
        .unwrap_or(true)
}

/* ============ 文件列表（平铺）命令 ============ */

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileListItem {
    name: String,
    path: String,
    summary: String,
}

/* 与 Typora conf maxFetchCountOnFileList 对齐，避免超大目录拖慢。 */
const MAX_FILE_LIST: usize = 500;
/* 摘要只读取文件开头有限字节，避免大文件全量读取。 */
const SUMMARY_BYTES: u64 = 1024;
const SUMMARY_CHARS: usize = 120;

/* 读取文件开头并提取前 3 行非空文本作为摘要（保留原始 markdown 文本）。 */
fn extract_summary(path: &Path) -> String {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(_) => return String::new(),
    };
    let mut buffer = Vec::new();
    if file.take(SUMMARY_BYTES).read_to_end(&mut buffer).is_err() {
        return String::new();
    }
    let text = String::from_utf8_lossy(&buffer);
    let joined = text
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .take(3)
        .collect::<Vec<_>>()
        .join(" ");
    // 按字符截断（中文安全），避免切片落在 UTF-8 边界外。
    let mut result = String::new();
    for (index, ch) in joined.chars().enumerate() {
        if index >= SUMMARY_CHARS {
            break;
        }
        result.push(ch);
    }
    result
}

/* 递归收集所有 .md 文件（平铺，不保留目录层级）。 */
fn collect_md_files(path: &Path, depth: usize, out: &mut Vec<FileListItem>) {
    if out.len() >= MAX_FILE_LIST {
        return;
    }
    let entries = match fs::read_dir(path) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        if out.len() >= MAX_FILE_LIST {
            return;
        }
        let child_path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if is_ignored(&name) {
            continue;
        }
        if child_path.is_dir() {
            if depth < MAX_DEPTH {
                collect_md_files(&child_path, depth + 1, out);
            }
        } else if name.to_lowercase().ends_with(".md") {
            out.push(FileListItem {
                name,
                path: child_path.to_string_lossy().to_string(),
                summary: extract_summary(&child_path),
            });
        }
    }
}

/* ============ 快速打开（Ctrl+P）命令 ============ */

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct QuickOpenResult {
    root: String,
    files: Vec<FileListItem>,
}

/* T-004 快速打开：传入已记住的根目录时直接扫描，不再弹选择器；
   传 None 时弹原生目录选择器，取消返回 None，由前端给出提示。
   与文件列表面板共用 collect_md_files，保证两处的文件集合与过滤口径一致。 */
#[tauri::command]
fn quick_open_scan(root: Option<String>) -> Result<Option<QuickOpenResult>, String> {
    let picked: PathBuf = match root {
        Some(dir) if !dir.is_empty() => PathBuf::from(dir),
        _ => match rfd::FileDialog::new()
            .set_title("选择文件夹")
            .pick_folder()
        {
            Some(dir) => dir,
            None => return Ok(None),
        },
    };

    if !picked.is_dir() {
        return Err(format!("目录不存在或不可访问: {}", picked.display()));
    }

    let mut files = Vec::new();
    collect_md_files(&picked, 1, &mut files);
    files.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    Ok(Some(QuickOpenResult {
        root: picked.to_string_lossy().to_string(),
        files,
    }))
}

/* ============ CR-30 文件树操作命令 ============
 * 所有命令均带路径白名单校验：目标必须落在已打开根目录内（F-05 安全约束），
 * 删除统一走系统回收站（F-05：可找回，禁止永久删除）。
 */

/* 校验 child 是否位于 root 之内（含 root 本身）；路径一律规范化后比较。 */
fn is_within(root: &str, child: &Path) -> Result<(), String> {
    let root_path = Path::new(root);
    let root_canon = root_path
        .canonicalize()
        .map_err(|error| format!("根目录不可访问: {}", error))?;
    let child_canon = child
        .canonicalize()
        .unwrap_or_else(|_| child.to_path_buf());
    if child_canon.starts_with(&root_canon) {
        Ok(())
    } else {
        Err("目标路径不在当前文件夹内".to_string())
    }
}

/* 重扫根目录，返回整棵树；文件树右键操作成功后统一调用，保证磁盘与视图一致。 */
#[tauri::command]
fn rescan_folder_tree(root: String) -> Result<FileNode, String> {
    let root_path = Path::new(&root);
    if !root_path.is_dir() {
        return Err(format!("目录不存在或不可访问: {}", root));
    }
    let name = root_path
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_else(|| root.clone());
    let children = scan_dir(root_path, 1);
    Ok(FileNode {
        name,
        path: root,
        is_dir: true,
        children,
    })
}

/* 新建文件或文件夹；parent 必须落在根目录内，name 不含路径分隔符。 */
#[tauri::command]
fn create_file_entry(root: String, parent: String, name: String, is_dir: bool) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.contains('/') || trimmed.contains('\\') {
        return Err("名称不能为空且不能包含路径分隔符".to_string());
    }
    let parent_path = Path::new(&parent);
    is_within(&root, parent_path)?;
    if !parent_path.is_dir() {
        return Err("目标文件夹不存在".to_string());
    }
    let target = parent_path.join(trimmed);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    if is_dir {
        fs::create_dir(&target).map_err(|error| format!("新建文件夹失败: {}", error))?;
    } else {
        let content = format!("# {}\n", trimmed.trim_end_matches(".md"));
        fs::write(&target, content).map_err(|error| format!("新建文件失败: {}", error))?;
    }
    Ok(target.to_string_lossy().to_string())
}

/* 重命名；old_path 与目标的父目录都必须落在根目录内。 */
#[tauri::command]
fn rename_file_entry(root: String, old_path: String, new_name: String) -> Result<String, String> {
    let trimmed = new_name.trim();
    if trimmed.is_empty() || trimmed.contains('/') || trimmed.contains('\\') {
        return Err("名称不能为空且不能包含路径分隔符".to_string());
    }
    let old = Path::new(&old_path);
    is_within(&root, old)?;
    let parent = old.parent().ok_or_else(|| "无效路径：无父目录".to_string())?;
    let target = parent.join(trimmed);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::rename(old, &target).map_err(|error| format!("重命名失败: {}", error))?;
    Ok(target.to_string_lossy().to_string())
}

/* 删除到系统回收站（F-05：禁止永久删除）。 */
#[tauri::command]
fn trash_file_entry(root: String, path: String) -> Result<(), String> {
    let target = Path::new(&path);
    is_within(&root, target)?;
    trash::delete(target).map_err(|error| format!("删除到回收站失败: {}", error))
}

fn build_menu<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> tauri::Result<Menu<R>> {
    /* ============ 文件(&F) ============ */
    let f_new = MenuItem::with_id(app, "file-new", "新建(&N)", true, Some("CmdOrCtrl+N"))?;
    let f_open = MenuItem::with_id(app, "file-open", "打开(&O)…", true, Some("CmdOrCtrl+O"))?;
    /* CR-33：「打开文件夹」唯一入口放在文件菜单（Typora 同款），
       侧栏头部不再放图标，面板空状态的文字按钮保留。 */
    let f_open_folder = MenuItem::with_id(
        app,
        "file-open-folder",
        "打开文件夹(&F)…",
        true,
        Some("CmdOrCtrl+Shift+O"),
    )?;
    /* P-11：只读克隆远程仓库，鉴权走系统 Git 凭据。
       CR-115：与「打开文件夹」同类，收进「打开(&O)」子菜单，文件菜单顶层不再占两项。 */
    let f_clone = MenuItem::with_id(
        app,
        "file-clone-remote",
        "从远程仓库拉取…",
        true,
        None::<&str>,
    )?;
    let open_items: Vec<&dyn tauri::menu::IsMenuItem<R>> =
        vec![&f_open, &f_open_folder, &f_clone];
    let open_menu = Submenu::with_items(app, "打开(&O)", true, &open_items)?;
    let f_quick = MenuItem::with_id(
        app,
        "file-quick-open",
        "快速打开(&Q)",
        true,
        Some("CmdOrCtrl+P"),
    )?;
    /* CR-81 / T-005：重新打开已关闭文件。此前只有前端 Ctrl+Shift+T 兜底，
       菜单里没有入口；补进文件菜单，加速器归原生菜单（D-27 单一归属）。 */
    let f_reopen = MenuItem::with_id(
        app,
        "file-reopen",
        "重新打开已关闭文件(&R)",
        true,
        Some("CmdOrCtrl+Shift+T"),
    )?;
    /* CR-53 / T-011：Pandoc 导入（初始 enabled，前端检测到无 Pandoc 时经事件禁用并给指引）。 */
    let f_import = MenuItem::with_id(app, "file-import", "导入(&I)…", true, None::<&str>)?;
    let f_save = MenuItem::with_id(app, "file-save", "保存(&S)", true, Some("CmdOrCtrl+S"))?;
    let f_save_as = MenuItem::with_id(
        app,
        "file-save-as",
        "另存为(&A)…",
        true,
        Some("CmdOrCtrl+Shift+S"),
    )?;
    let f_pref = MenuItem::with_id(
        app,
        "file-preferences",
        "偏好设置(&E)",
        true,
        Some("CmdOrCtrl+,"),
    )?;
    /* CR-50 / T-016：打印 / 打印预览（Ctrl+P 已被快速打开占用，故无加速器）。 */
    let f_print = MenuItem::with_id(app, "file-print", "打印(&R)…", true, None::<&str>)?;
    /* CR-37 导出子菜单：T-014 覆盖上次导出 / 基础 HTML 导出。
       CR-53 / T-015：末尾追加运行时同步的「自定义导出」子菜单。 */
    let x_html = MenuItem::with_id(app, "file-export-html", "导出为 HTML(&H)…", true, None::<&str>)?;
    let x_overwrite = MenuItem::with_id(app, "file-export-overwrite", "用上次设置覆盖导出(&P)", true, None::<&str>)?;
    let custom_items = custom_export_snapshot();
    let mut custom_menus: Vec<MenuItem<R>> = Vec::new();
    for item in custom_items.iter().filter(|i| i.enabled) {
        let id = format!("file-export-custom-{}", item.id);
        custom_menus.push(MenuItem::with_id(app, &id, &item.name, true, None::<&str>)?);
    }
    let custom_refs: Vec<&dyn tauri::menu::IsMenuItem<R>> = custom_menus
        .iter()
        .map(|m| m as &dyn tauri::menu::IsMenuItem<R>)
        .collect();
    let x_custom = Submenu::with_items(app, "自定义导出(&Z)", !custom_refs.is_empty(), &custom_refs)?;
    let export_items: Vec<&dyn tauri::menu::IsMenuItem<R>> = vec![&x_html, &x_overwrite, &x_custom];
    let export_menu = Submenu::with_items(app, "导出(&X)", true, &export_items)?;
    /* CR-77：系统预置项必须显式给中文文案。传 None 时 muda 用内置英文默认值
       （Close Window / Quit / About），不随系统语言本地化，中文界面会出现英文菜单项。 */
    let f_close = PredefinedMenuItem::close_window(app, Some("关闭窗口(&C)"))?;
    let f_quit = PredefinedMenuItem::quit(app, Some("退出(&U)"))?;
    let f_daily = MenuItem::with_id(
        app,
        "file-daily-note",
        "每日笔记(&D)",
        true,
        Some("CmdOrCtrl+Shift+D"),
    )?;
    let f_stats = MenuItem::with_id(
        app,
        "file-writing-stats",
        "写作统计(&S)…",
        true,
        None::<&str>,
    )?;
    /* P-11：只读克隆远程仓库，鉴权走系统 Git 凭据（CR-115 起挂在「打开」子菜单下）。 */
    let file = Submenu::with_items(
        app,
        "文件(&F)",
        true,
        &[
            &f_new,
            &open_menu,
            &f_quick,
            &f_reopen,
            &f_import,
            &PredefinedMenuItem::separator(app)?,
            &f_save,
            &f_save_as,
            &f_daily,
            &f_stats,
            &PredefinedMenuItem::separator(app)?,
            &export_menu,
            &f_print,
            &PredefinedMenuItem::separator(app)?,
            &f_pref,
            &PredefinedMenuItem::separator(app)?,
            &f_close,
            &f_quit,
        ],
    )?;

    /* ============ 编辑(&E) ============ */
    let e_undo = MenuItem::with_id(app, "edit-undo", "撤销(&U)", true, Some("CmdOrCtrl+Z"))?;
    let e_redo = MenuItem::with_id(app, "edit-redo", "重做(&Y)", true, Some("CmdOrCtrl+Y"))?;
    let e_cut = MenuItem::with_id(app, "edit-cut", "剪切(&T)", true, Some("CmdOrCtrl+X"))?;
    let e_copy = MenuItem::with_id(app, "edit-copy", "复制(&C)", true, Some("CmdOrCtrl+C"))?;
    let e_paste = MenuItem::with_id(app, "edit-paste", "粘贴(&P)", true, Some("CmdOrCtrl+V"))?;
    let e_del = MenuItem::with_id(app, "edit-delete", "删除(&D)", true, None::<&str>)?;
    let e_all = MenuItem::with_id(
        app,
        "edit-select-all",
        "全选(&A)",
        true,
        Some("CmdOrCtrl+A"),
    )?;
    /* T-028：文档内查找 / 替换。F3 / Shift+F3 由前端键盘监听处理，
       不占用菜单加速器，避免一次按键触发两次跳转。 */
    let e_find = MenuItem::with_id(app, "edit-find", "查找(&F)…", true, Some("CmdOrCtrl+F"))?;
    let e_replace = MenuItem::with_id(
        app,
        "edit-replace",
        "替换(&R)…",
        true,
        Some("CmdOrCtrl+H"),
    )?;
    /* CR-27 / T-022/T-023/T-026/T-027：剪贴板变体与选区命令。
       不设原生加速器：对应快捷键由前端全局键盘监听处理（Ctrl+Shift+V / Ctrl+L/D/E / Ctrl+Home/End），
       避免一次按键触发「原生加速器 + 前端监听」两次。菜单项保留为鼠标可达入口。 */
    let e_paste_plain = MenuItem::with_id(app, "edit-paste-plain", "粘贴为纯文本", true, None::<&str>)?;
    let e_copy_md = MenuItem::with_id(app, "edit-copy-markdown", "复制为 Markdown", true, None::<&str>)?;
    let e_copy_html = MenuItem::with_id(app, "edit-copy-html", "复制为 HTML", true, None::<&str>)?;
    let e_template = MenuItem::with_id(app, "edit-insert-template", "插入模板…", true, None::<&str>)?;
    let e_sel_line = MenuItem::with_id(app, "edit-select-line", "选择当前行", true, None::<&str>)?;
    let e_sel_word = MenuItem::with_id(app, "edit-select-word", "选择当前词", true, None::<&str>)?;
    let e_sel_mark = MenuItem::with_id(app, "edit-select-mark-range", "选择样式范围", true, None::<&str>)?;
    let e_del_word = MenuItem::with_id(app, "edit-delete-word", "删除当前词", true, None::<&str>)?;
    let e_sel_para = MenuItem::with_id(app, "edit-select-paragraph", "选择当前段落", true, None::<&str>)?;
    let e_goto_start = MenuItem::with_id(app, "edit-goto-start", "跳到文档开头", true, None::<&str>)?;
    let e_goto_end = MenuItem::with_id(app, "edit-goto-end", "跳到文档末尾", true, None::<&str>)?;
    /* T-027：跳到选区（Ctrl+J 由前端监听处理，无原生加速器）。 */
    let e_jump_sel = MenuItem::with_id(app, "edit-jump-selection", "跳到选区", true, None::<&str>)?;
    /* CR-115：选择 / 跳转类 8 项收进「选择(&S)」子菜单，编辑菜单顶层从 26 项降到 18 项。
       子项 id 不变，前端处理逻辑不动。 */
    let sel_sep = PredefinedMenuItem::separator(app)?;
    let sel_items: Vec<&dyn tauri::menu::IsMenuItem<R>> = vec![
        &e_sel_line,
        &e_sel_word,
        &e_sel_para,
        &e_sel_mark,
        &e_del_word,
        &sel_sep,
        &e_goto_start,
        &e_goto_end,
        &e_jump_sel,
    ];
    let sel_menu = Submenu::with_items(app, "选择(&S)", true, &sel_items)?;
    let edit = Submenu::with_items(
        app,
        "编辑(&E)",
        true,
        &[
            &e_undo,
            &e_redo,
            &PredefinedMenuItem::separator(app)?,
            &e_cut,
            &e_copy,
            &e_paste,
            &e_paste_plain,
            &e_copy_md,
            &e_copy_html,
            &PredefinedMenuItem::separator(app)?,
            &e_template,
            &e_del,
            &PredefinedMenuItem::separator(app)?,
            &e_all,
            &sel_menu,
            &PredefinedMenuItem::separator(app)?,
            &e_find,
            &e_replace,
        ],
    )?;

    /* ============ 段落(&P) ============ */
    let p_text = MenuItem::with_id(app, "para-text", "正文(&T)", true, Some("CmdOrCtrl+0"))?;
    let p_h1 = MenuItem::with_id(app, "para-h1", "标题 1(&1)", true, Some("CmdOrCtrl+1"))?;
    let p_h2 = MenuItem::with_id(app, "para-h2", "标题 2(&2)", true, Some("CmdOrCtrl+2"))?;
    let p_h3 = MenuItem::with_id(app, "para-h3", "标题 3(&3)", true, Some("CmdOrCtrl+3"))?;
    let p_h4 = MenuItem::with_id(app, "para-h4", "标题 4(&4)", true, Some("CmdOrCtrl+4"))?;
    let p_h5 = MenuItem::with_id(app, "para-h5", "标题 5(&5)", true, Some("CmdOrCtrl+5"))?;
    let p_h6 = MenuItem::with_id(app, "para-h6", "标题 6(&6)", true, Some("CmdOrCtrl+6"))?;
    let p_quote = MenuItem::with_id(app, "para-blockquote", "引用(&Q)", true, None::<&str>)?;
    /* T-037 GitHub Alert：五型转换（无加速器，D-27）。 */
    let p_alert_note = MenuItem::with_id(app, "para-alert-note", "告警块：Note", true, None::<&str>)?;
    let p_alert_tip = MenuItem::with_id(app, "para-alert-tip", "告警块：Tip", true, None::<&str>)?;
    let p_alert_important = MenuItem::with_id(app, "para-alert-important", "告警块：Important", true, None::<&str>)?;
    let p_alert_warning = MenuItem::with_id(app, "para-alert-warning", "告警块：Warning", true, None::<&str>)?;
    let p_alert_caution = MenuItem::with_id(app, "para-alert-caution", "告警块：Caution", true, None::<&str>)?;
    let p_code = MenuItem::with_id(app, "para-code", "代码块(&C)", true, None::<&str>)?;
    let p_math = MenuItem::with_id(app, "para-math", "公式块(&M)", true, None::<&str>)?;
    /* P-09：一键插入 Mermaid mindmap 模板（CR-115 起不再占段落菜单顶层，
       该模板本质是一段标准 fenced code，与「代码块」同源，保留 id 供右键菜单复用）。 */
    let p_mindmap = MenuItem::with_id(app, "para-mindmap", "思维导图(&D)", true, None::<&str>)?;
    let p_ul = MenuItem::with_id(app, "para-ul", "无序列表(&U)", true, None::<&str>)?;
    let p_ol = MenuItem::with_id(app, "para-ol", "有序列表(&O)", true, None::<&str>)?;
    let p_task = MenuItem::with_id(app, "para-task", "任务列表(&K)", true, None::<&str>)?;
    let p_indent = MenuItem::with_id(app, "para-indent", "增加缩进(&I)", true, None::<&str>)?;
    let p_outdent = MenuItem::with_id(app, "para-outdent", "减少缩进(&D)", true, None::<&str>)?;
    /* CR-115：五种 GitHub Alert 收进「告警块(&A)」子菜单，段落菜单顶层少 4 项。 */
    let alert_items: Vec<&dyn tauri::menu::IsMenuItem<R>> = vec![
        &p_alert_note,
        &p_alert_tip,
        &p_alert_important,
        &p_alert_warning,
        &p_alert_caution,
    ];
    let alert_menu = Submenu::with_items(app, "告警块(&A)", true, &alert_items)?;
    let para = Submenu::with_items(
        app,
        "段落(&P)",
        true,
        &[
            &p_text,
            &p_h1,
            &p_h2,
            &p_h3,
            &p_h4,
            &p_h5,
            &p_h6,
            &PredefinedMenuItem::separator(app)?,
            &p_quote,
            &alert_menu,
            &p_code,
            &p_math,
            &p_mindmap,
            &PredefinedMenuItem::separator(app)?,
            &p_ul,
            &p_ol,
            &p_task,
            &PredefinedMenuItem::separator(app)?,
            &p_indent,
            &p_outdent,
        ],
    )?;

    /* ============ 格式(&O) ============ */
    let o_bold = MenuItem::with_id(app, "fmt-bold", "粗体(&B)", true, Some("CmdOrCtrl+B"))?;
    let o_italic = MenuItem::with_id(app, "fmt-italic", "斜体(&I)", true, Some("CmdOrCtrl+I"))?;
    let o_under = MenuItem::with_id(app, "fmt-underline", "下划线(&U)", true, Some("CmdOrCtrl+U"))?;
    let o_code = MenuItem::with_id(
        app,
        "fmt-code",
        "行内代码(&C)",
        true,
        Some("CmdOrCtrl+Shift+`"),
    )?;
    let o_strike = MenuItem::with_id(app, "fmt-strike", "删除线(&S)", true, None::<&str>)?;
    let o_mark = MenuItem::with_id(app, "fmt-mark", "高亮(&H)", true, None::<&str>)?;
    let o_link = MenuItem::with_id(app, "fmt-link", "超链接(&L)…", true, Some("CmdOrCtrl+K"))?;
    let format = Submenu::with_items(
        app,
        "格式(&O)",
        true,
        &[
            &o_bold,
            &o_italic,
            &o_under,
            &o_code,
            &o_strike,
            &o_mark,
            &PredefinedMenuItem::separator(app)?,
            &o_link,
        ],
    )?;

    /* ============ 视图(&V) ============ */
    /* CR-81 / P0：视图类开关改为 CheckMenuItem，勾选态由前端经 set_menu_checked
       同步；初始 false，前端挂载后一次对齐（localStorage 是唯一持久源）。 */
    let v_sidebar = CheckMenuItem::with_id(
        app,
        "view-sidebar",
        "侧边栏(&S)",
        true,
        false,
        Some("CmdOrCtrl+Shift+L"),
    )?;
    /* T-046（CR-42）：大纲 Ctrl+Shift+1 / 文件树 Ctrl+Shift+3（Typora 同位；
       Ctrl+Shift+2 Articles 面板不存在——CR-31 减法后文件视图即树，标注不适用）。 */
    let v_outline = CheckMenuItem::with_id(app, "view-outline", "大纲(&O)", true, false, Some("CmdOrCtrl+Shift+1"))?;
    let v_files = CheckMenuItem::with_id(app, "view-files", "文件树(&T)", true, false, Some("CmdOrCtrl+Shift+3"))?;
    /* CR-108：链接关系与看板移出侧栏顶部标签，改为「视图」菜单打开的独立弹窗。 */
    let v_links = MenuItem::with_id(app, "view-links", "链接关系(&L)…", true, None::<&str>)?;
    let v_kanban = MenuItem::with_id(app, "view-kanban", "看板(&K)…", true, None::<&str>)?;
    /* CR-44：Git Diff（无加速器，快捷键 Ctrl+Shift+G 由前端接管——D-27 单一归属）。 */
    let v_git = CheckMenuItem::with_id(app, "view-git-diff", "Git 变更对比(&D)", true, false, None::<&str>)?;
    let v_focus = CheckMenuItem::with_id(app, "view-focus", "专注模式(&F)", true, false, Some("F8"))?;
    let v_type = CheckMenuItem::with_id(app, "view-typewriter", "打字机模式(&P)", true, false, Some("F9"))?;
    let v_full = CheckMenuItem::with_id(app, "view-fullscreen", "全屏(&G)", true, false, Some("F11"))?;
    let v_source = CheckMenuItem::with_id(
        app,
        "view-source",
        "源代码模式(&M)",
        true,
        false,
        Some("CmdOrCtrl+/"),
    )?;
    /* T-054：缩放键位由前端全局监听处理（D-27 单一归属，避免双触发）；
       原生菜单只放无加速器入口供鼠标可达。CR-115：三项收进「缩放(&Z)」子菜单。 */
    let v_in = MenuItem::with_id(app, "view-zoom-in", "放大", true, None::<&str>)?;
    let v_out = MenuItem::with_id(app, "view-zoom-out", "缩小", true, None::<&str>)?;
    let v_reset = MenuItem::with_id(app, "view-zoom-reset", "实际大小", true, None::<&str>)?;
    let zoom_items: Vec<&dyn tauri::menu::IsMenuItem<R>> = vec![&v_in, &v_out, &v_reset];
    let zoom_menu = Submenu::with_items(app, "缩放(&Z)", true, &zoom_items)?;
    let view = Submenu::with_items(
        app,
        "视图(&V)",
        true,
        &[
            &v_sidebar,
            &v_outline,
            &v_files,
            &v_links,
            &v_kanban,
            &v_git,
            &PredefinedMenuItem::separator(app)?,
            &v_focus,
            &v_type,
            &v_full,
            &PredefinedMenuItem::separator(app)?,
            &v_source,
            &PredefinedMenuItem::separator(app)?,
            &zoom_menu,
        ],
    )?;

    /* ============ 主题(&T) ============ */
    // 主题列表后续从用户主题目录动态生成；先放两个自研占位项。
    // CR-81 / P0：两项改为互斥勾选项，当前主题由前端同步勾选。
    let t_light = CheckMenuItem::with_id(app, "theme-light", "浅色(&L)", true, false, None::<&str>)?;
    let t_dark = CheckMenuItem::with_id(app, "theme-dark", "深色(&D)", true, false, None::<&str>)?;
    let theme = Submenu::with_items(app, "主题(&T)", true, &[&t_light, &t_dark])?;

    /* ============ 帮助(&H) ============ */
    /* CR-77：不用系统预定义 about——metadata 为空时 Windows 上点击无反应，
       填 metadata 后弹框标题与字段名是 muda 写死的英文（About {name} / Version:）。
       改为自定义项，由前端弹自研中文关于对话框。 */
    let h_about = MenuItem::with_id(app, "help-about", "关于 xinfeimd", true, None::<&str>)?;
    let h_docs = MenuItem::with_id(app, "help-docs", "使用文档(&D)", true, Some("F1"))?;
    let help = Submenu::with_items(app, "帮助(&H)", true, &[&h_about, &h_docs])?;

    Menu::with_items(
        app,
        &[&file, &edit, &para, &format, &view, &theme, &help],
    )
}
