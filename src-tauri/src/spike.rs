/* ============================================================================
   CR-61：S-06 恢复时延 spike（ST-05 / SQ-02 前置验证）

   目的：量「渲染进程崩溃 → 编辑区重新可输入」的真实墙钟时间，两条候选路径：
     A 依赖 WebView2 runtime 崩溃后自动重载 —— 实测：20 s 内零恢复，路径不可行
     B 前端心跳 + Rust watchdog 超时 → 主动 reload() —— 本模块提供该实现

   只在 debug 构建编译（lib.rs 中 `#[cfg(debug_assertions)] mod spike;`），
   release 构建零字节、零命令入口。仅当设置 XINFEIMD_SPIKE_LOG 时才写日志：
     XINFEIMD_SPIKE_LOG=<path>        事件日志（ms 相对进程启动）
     XINFEIMD_SPIKE_WATCHDOG=1        开启 watchdog
     XINFEIMD_SPIKE_WATCHDOG_MS=2000  失联判定阈值（默认 2000）
   不设环境变量时本模块除静态变量外零执行。
============================================================================ */

use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tauri::Manager;

static START: OnceLock<Instant> = OnceLock::new();
static LAST_HB: AtomicU64 = AtomicU64::new(0);
static HB_PAUSED: AtomicBool = AtomicBool::new(false);
static FIRES: AtomicU64 = AtomicU64::new(0);
static BOOTS: AtomicU64 = AtomicU64::new(0);

fn now_ms() -> u64 {
    START
        .get_or_init(Instant::now)
        .elapsed()
        .as_millis()
        .try_into()
        .unwrap_or(0)
}

fn epoch_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn log(event: &str, detail: &str) {
    let Some(p) = std::env::var_os("XINFEIMD_SPIKE_LOG").map(PathBuf::from) else {
        return;
    };
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&p) {
        /* 同时记「进程内 ms」与「墙钟 epoch ms」，跨脚本/Rust 时钟对齐用后者。 */
        let _ = f.write_all(
            format!("{}\t{}\t{}\t{}\n", now_ms(), epoch_ms(), event, detail).as_bytes(),
        );
    }
}

/// 前端每次装载（含 reload 后）调一次，`boots` 递增用于区分第几次装载。
#[tauri::command]
pub fn spike_boot(perf_ms: f64) {
    let n = BOOTS.fetch_add(1, Ordering::SeqCst) + 1;
    log("boot", &format!("boots={n} perf_ms={perf_ms:.0}"));
}

#[tauri::command]
pub fn spike_log(event: String, detail: String) {
    log(&event, &detail);
}

#[tauri::command]
pub fn spike_heartbeat() {
    LAST_HB.store(now_ms(), Ordering::Relaxed);
}

/// 模拟「渲染进程失联但不重启」：暂停心跳让 watchdog 超时。
#[tauri::command]
pub fn spike_pause_heartbeat(paused: bool) {
    HB_PAUSED.store(paused, Ordering::Relaxed);
    log("heartbeat_paused", &paused.to_string());
}

/// 直接调 reload()，用于量 B 的机械成本（不含失联判定时间）。
#[tauri::command]
pub fn spike_force_reload(app: tauri::AppHandle) {
    log("force_reload_call", "");
    match app.get_webview_window("main") {
        Some(w) => match w.reload() {
            Ok(()) => log("reload_call_ok", "src=force"),
            Err(e) => log("reload_call_err", &format!("{e}")),
        },
        None => log("no_window", "src=force"),
    }
}

pub fn start_watchdog(app: tauri::AppHandle) {
    if std::env::var("XINFEIMD_SPIKE_WATCHDOG").ok().as_deref() != Some("1") {
        return;
    }
    let timeout_ms: u64 = std::env::var("XINFEIMD_SPIKE_WATCHDOG_MS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(2000);
    /* 武装时机必须绑第一次心跳：LAST_HB=0 表示未武装，否则冷启动时
       （页面还没装载完、心跳未开始）会被判失联并自 reload——spike 首轮真实撞到过。 */
    log("watchdog_start", &format!("timeout_ms={timeout_ms}"));
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(50));
        let now = now_ms();
        if HB_PAUSED.load(Ordering::Relaxed) {
            LAST_HB.store(now, Ordering::Relaxed);
            continue;
        }
        let last = LAST_HB.load(Ordering::Relaxed);
        if last == 0 {
            continue;
        }
        if now.saturating_sub(last) <= timeout_ms {
            continue;
        }
        /* 触发即消费：避免同一次失联反复 reload。 */
        LAST_HB.store(now, Ordering::Relaxed);
        let n = FIRES.fetch_add(1, Ordering::SeqCst) + 1;
        log(
            "watchdog_fire",
            &format!("stale_ms={} fire={n}", now.saturating_sub(last)),
        );
        match app.get_webview_window("main") {
            Some(w) => match w.reload() {
                Ok(()) => log("reload_call_ok", &format!("src=watchdog fire={n}")),
                Err(e) => log("reload_call_err", &format!("{e}")),
            },
            None => log("no_window", "src=watchdog"),
        }
    });
}
