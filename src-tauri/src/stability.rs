/* ============================================================================
   CR-58：数据不丢内核（对齐 `docs/稳定性与内存优化方案.md` 第 4 章 / 5.1，D-16）

   原子写入状态机（4.2）：
     写 tmp（半截可控注入点） → fsync 文件 → journal(pending) → fsync journal
     → .bak 备份旧版 → rename → 目录 fsync → 删除 journal

   崩溃窗口 W1～W6（4.3）逐一可注入：环境变量 XINFEIMD_CRASH_AT=W1..W6 命中即 abort，
   仅用于注入演练（S-01），正常运行路径完全不读该变量。

   启动自检（5.1 的 1/2/3/8 步，第 4～7 步属恢复面板与草稿范畴，见 CR 卡说明）：
     扫 journal → 按 W 窗口前滚或清账 → 清孤儿 tmp → 全程写 recovery.log。

   记录文件集中在应用数据目录，不污染用户文档目录：
     <appData>/journal/<txn>.json、<appData>/recent-dirs.json、<appData>/recovery.log
============================================================================ */

use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const RECENT_DIRS_MAX: usize = 20;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct JournalEntry {
    pub txn_id: String,
    pub target: String,
    pub tmp: String,
    pub bak: String,
    pub phase: String,
    pub created_at: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SaveReport {
    pub txn_id: String,
    pub bak_written: bool,
    pub dir_fsync: bool,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryReport {
    pub scanned: u64,
    pub rolled_forward: u64,
    pub cleaned_journal: u64,
    pub cleaned_orphan_tmp: u64,
    pub issues: Vec<String>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn journal_dir(app_data: &Path) -> PathBuf {
    app_data.join("journal")
}

fn recent_dirs_path(app_data: &Path) -> PathBuf {
    app_data.join("recent-dirs.json")
}

pub fn recovery_log_path(app_data: &Path) -> PathBuf {
    app_data.join("recovery.log")
}

/* 全程写 recovery.log（5.1 第 8 步）。append-only，失败不阻断主流程。 */
fn append_log(app_data: &Path, level: &str, message: &str) {
    let _ = fs::create_dir_all(app_data);
    if let Ok(mut f) = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(recovery_log_path(app_data))
    {
        let _ = writeln!(f, "{} [{}] {}", now_ms(), level, message);
    }
}

/* CR-62：崩溃守卫与草稿区共用同一份 recovery.log（5.1 第 8 步的单一事件流），
   不另开日志文件；调用方拿不到 app_data 时传空目录会静默失败，不阻断主流程。 */
pub fn log_event(app_data: &Path, level: &str, message: &str) {
    append_log(app_data, level, message);
}

/* 注入钩子：仅当环境变量与窗口名相同时才掉进程，正常路径零影响。 */
fn crash_point(tag: &str) {
    if let Ok(v) = std::env::var("XINFEIMD_CRASH_AT") {
        if v == tag {
            std::process::abort();
        }
    }
}

/* Windows 无 std 层的目录 fsync（需 FILE_FLAG_BACKUP_SEMANTICS），如实反馈 false，
   由证据与 G-13 口径记录该平台限制，不假装已持久化。 */
#[cfg(unix)]
fn fsync_dir(dir: &Path) -> bool {
    File::open(dir).and_then(|f| f.sync_all()).is_ok()
}

#[cfg(not(unix))]
fn fsync_dir(_dir: &Path) -> bool {
    false
}

fn read_recent_dirs(app_data: &Path) -> Vec<String> {
    fs::read_to_string(recent_dirs_path(app_data))
        .ok()
        .and_then(|t| serde_json::from_str::<Vec<String>>(&t).ok())
        .unwrap_or_default()
}

fn remember_dir(app_data: &Path, dir: &Path) {
    let dir_str = dir.to_string_lossy().to_string();
    let mut dirs = read_recent_dirs(app_data);
    dirs.retain(|d| d != &dir_str);
    dirs.insert(0, dir_str);
    dirs.truncate(RECENT_DIRS_MAX);
    if let Ok(json) = serde_json::to_string(&dirs) {
        let _ = fs::create_dir_all(app_data);
        if let Ok(mut f) = File::create(recent_dirs_path(app_data)) {
            let _ = f.write_all(json.as_bytes());
            let _ = f.sync_all();
        }
    }
}

fn write_journal(app_data: &Path, entry: &JournalEntry) -> Result<(), String> {
    let dir = journal_dir(app_data);
    fs::create_dir_all(&dir).map_err(|e| format!("创建 journal 目录失败: {e}"))?;
    let path = dir.join(format!("{}.json", entry.txn_id));
    let json = serde_json::to_string(entry).map_err(|e| format!("journal 序列化失败: {e}"))?;
    let mut f = File::create(&path).map_err(|e| format!("写 journal 失败: {e}"))?;
    f.write_all(json.as_bytes())
        .map_err(|e| format!("写 journal 失败: {e}"))?;
    f.sync_all().map_err(|e| format!("fsync journal 失败: {e}"))?;
    Ok(())
}

/* 4.2 原子写入状态机。返回实际执行情况，供日志与验证核对。 */
pub fn write_atomic(app_data: &Path, target: &Path, content: &str) -> Result<SaveReport, String> {
    write_atomic_inner(app_data, target, content, true)
}

/* CR-62：草稿每 30 s 一次，走同一套状态机但**不写 recovery.log**，
   否则日志被草稿事务刷满，真正的恢复事件反而被淹。 */
pub fn write_atomic_quiet(
    app_data: &Path,
    target: &Path,
    content: &str,
) -> Result<SaveReport, String> {
    write_atomic_inner(app_data, target, content, false)
}

fn write_atomic_inner(
    app_data: &Path,
    target: &Path,
    content: &str,
    log: bool,
) -> Result<SaveReport, String> {
    let dir = target
        .parent()
        .ok_or_else(|| "无效路径：无父目录".to_string())?;
    let name = target
        .file_name()
        .ok_or_else(|| "无效路径：无文件名".to_string())?
        .to_string_lossy()
        .to_string();
    let tmp = dir.join(format!(".{}.tmp", name));
    let bak = dir.join(format!(".{}.bak", name));
    let txn_id = format!("{}-{}", now_ms(), std::process::id());

    /* 0：先把目标目录登记进 recent-dirs，再动 tmp。
       W1/W2 窗口崩在 journal 落盘之前，只有这份登记能让下次启动定位到孤儿 tmp；
       若崩在登记之前，则 tmp 尚未创建，本就不留残留。 */
    remember_dir(app_data, dir);

    /* 1～2：写 tmp。中途按字符边界切分，W1 注入点落在「tmp 不完整」的真实状态上。 */
    let bytes = content.as_bytes();
    let mut mid = bytes.len() / 2;
    while mid > 0 && !content.is_char_boundary(mid) {
        mid -= 1;
    }
    {
        let mut f = File::create(&tmp).map_err(|e| format!("写入临时文件失败: {e}"))?;
        f.write_all(&bytes[..mid])
            .map_err(|e| format!("写入临时文件失败: {e}"))?;
        crash_point("W1");
        f.write_all(&bytes[mid..])
            .map_err(|e| format!("写入临时文件失败: {e}"))?;
        /* 3：fsync 文件，确保内容先于 rename 落盘 */
        f.sync_all()
            .map_err(|e| format!("fsync 临时文件失败: {e}"))?;
    }
    crash_point("W2");

    /* 4～5：journal pending + fsync */
    let entry = JournalEntry {
        txn_id: txn_id.clone(),
        target: target.to_string_lossy().to_string(),
        tmp: tmp.to_string_lossy().to_string(),
        bak: bak.to_string_lossy().to_string(),
        phase: "tmp-ready".into(),
        created_at: now_ms(),
    };
    write_journal(app_data, &entry)?;
    crash_point("W3");

    /* 6：旧版备份为 .bak（仅目标已存在时） */
    let mut bak_written = false;
    if target.exists() {
        fs::copy(target, &bak).map_err(|e| format!("备份 .bak 失败: {e}"))?;
        bak_written = true;
    }

    /* 7：rename 原子替换 */
    fs::rename(&tmp, target).map_err(|e| format!("替换目标文件失败: {e}"))?;
    crash_point("W4");

    /* 8：目录 fsync（Windows 不支持，如实记录 false） */
    let dir_fsync = fsync_dir(dir);
    crash_point("W5");

    /* 9～10：清 journal + 记录本次成功（目录已在前置步登记） */
    crash_point("W6");
    let _ = fs::remove_file(journal_dir(app_data).join(format!("{}.json", txn_id)));
    if log {
        append_log(
            app_data,
            "INFO",
            &format!("saved txn={} target={} bak={} dirFsync={}", txn_id, target.display(), bak_written, dir_fsync),
        );
    }

    Ok(SaveReport {
        txn_id,
        bak_written,
        dir_fsync,
    })
}

/* 5.1 启动自检：扫 journal、按窗口前滚/清账、清孤儿 tmp、写 recovery.log。 */
pub fn recover(app_data: &Path) -> RecoveryReport {
    let mut report = RecoveryReport::default();
    let jdir = journal_dir(app_data);

    if let Ok(entries) = fs::read_dir(&jdir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            report.scanned += 1;
            let parsed = fs::read_to_string(&path)
                .ok()
                .and_then(|t| serde_json::from_str::<JournalEntry>(&t).ok());
            let Some(j) = parsed else {
                let _ = fs::remove_file(&path);
                report.cleaned_journal += 1;
                report.issues.push(format!("journal 损坏已清除: {}", path.display()));
                append_log(app_data, "WARN", &format!("corrupt journal removed {}", path.display()));
                continue;
            };

            let target = PathBuf::from(&j.target);
            let tmp = PathBuf::from(&j.tmp);
            let tmp_alive = tmp.exists();
            let target_alive = target.exists();

            if tmp_alive && j.phase == "tmp-ready" {
                /* W3：journal 已落、rename 未执行 → 前滚，保留用户最新内容 */
                if fs::rename(&tmp, &target).is_ok() {
                    report.rolled_forward += 1;
                    append_log(
                        app_data,
                        "WARN",
                        &format!("roll-forward txn={} target={} (W3/W5)", j.txn_id, j.target),
                    );
                } else {
                    let _ = fs::remove_file(&tmp);
                    report.cleaned_orphan_tmp += 1;
                    append_log(
                        app_data,
                        "ERROR",
                        &format!("roll-forward failed txn={} tmp removed", j.txn_id),
                    );
                }
            } else if !tmp_alive && target_alive {
                /* W6：rename 已成、journal 未清 → 校验通过后清账 */
                report.cleaned_journal += 1;
                append_log(app_data, "INFO", &format!("wal cleaned txn={} (W6)", j.txn_id));
            } else {
                /* 两边都不存在：无内容可恢复，清账 */
                report.cleaned_journal += 1;
                append_log(
                    app_data,
                    "WARN",
                    &format!("txn dropped (no target/tmp) txn={}", j.txn_id),
                );
            }
            let _ = fs::remove_file(&path);
        }
    }

    /* 第 3 步：清孤儿 tmp。W1/W2 时 journal 尚未落盘，只能靠「最近保存目录」回溯。 */
    for dir in read_recent_dirs(app_data) {
        let p = Path::new(&dir);
        let Ok(items) = fs::read_dir(p) else { continue };
        for item in items.flatten() {
            let name = item.file_name().to_string_lossy().to_string();
            if name.starts_with('.') && name.ends_with(".tmp") {
                if fs::remove_file(item.path()).is_ok() {
                    report.cleaned_orphan_tmp += 1;
                    append_log(app_data, "WARN", &format!("orphan tmp removed {}/{}", dir, name));
                }
            }
        }
    }

    if report.scanned > 0 || report.cleaned_orphan_tmp > 0 {
        append_log(
            app_data,
            "INFO",
            &format!(
                "self-check scanned={} forward={} walCleaned={} orphanCleaned={} issues={}",
                report.scanned,
                report.rolled_forward,
                report.cleaned_journal,
                report.cleaned_orphan_tmp,
                report.issues.len()
            ),
        );
    }
    report
}

/* ===== 注入演练入口（仅供 S-01 / S-03 使用）=====
   方案 4.3 要求 W1～W6 各有可注入点，否则「保存过程强杀」无法判定。
   正常启动（不设下列环境变量）时本函数一行有效代码都不执行，
   不存在用户可触达的入口，也不进入任何生产交互路径：

     XINFEIMD_DRILL_SAVE=<path>     启动即对该路径执行一次 write_atomic
     XINFEIMD_DRILL_CONTENT=<text>  写入内容
     XINFEIMD_DRILL_READ=<path>     启动即读一次文本，结果写 recovery.log（S-03 编码场景）
     XINFEIMD_DRILL_EXIT=1          动作结束后退出，不创建窗口
     XINFEIMD_DRILL_RECOVER_ONLY=1  只跑启动自检后退出（验证清理结果）

   XINFEIMD_CRASH_AT=W1..W6 才是真正的注入点，见 crash_point()。 */
pub fn run_drill(app_data: &Path) {
    if std::env::var("XINFEIMD_DRILL_RECOVER_ONLY").is_ok() {
        std::process::exit(0);
    }
    let mut acted = false;
    if let Ok(target) = std::env::var("XINFEIMD_DRILL_SAVE") {
        acted = true;
        let content =
            std::env::var("XINFEIMD_DRILL_CONTENT").unwrap_or_else(|_| "drill-v1".to_string());
        match write_atomic(app_data, Path::new(&target), &content) {
            Ok(r) => append_log(
                app_data,
                "INFO",
                &format!(
                    "drill save ok txn={} bak={} dirFsync={}",
                    r.txn_id, r.bak_written, r.dir_fsync
                ),
            ),
            Err(e) => append_log(
                app_data,
                "ERROR",
                &format!("drill save err target={} err={}", target, e),
            ),
        }
    }
    if let Ok(target) = std::env::var("XINFEIMD_DRILL_READ") {
        acted = true;
        match fs::read_to_string(&target) {
            Ok(t) => append_log(
                app_data,
                "INFO",
                &format!("drill read ok bytes={} target={}", t.len(), target),
            ),
            Err(e) => append_log(
                app_data,
                "ERROR",
                &format!("drill read err target={} err={}", target, e),
            ),
        }
    }
    if acted && std::env::var("XINFEIMD_DRILL_EXIT").is_ok() {
        std::process::exit(0);
    }
}
