/* ============================================================================
   CR-62 / S-06：WebView2 渲染进程崩溃的检测与恢复（FD-02）

   CR-61 的 spike 结论：runtime **不会**在渲染进程死后自行重载页面（60 s 零恢复），
   必须由应用主动 `reload()`。wry 0.57.2 / tauri 2.12.5 都没封装 WebView2 的
   `ProcessFailed`，因此这里经 `with_webview` 取到底层 `ICoreWebView2Controller`，
   直接在 `ICoreWebView2` 上注册事件——比心跳轮询更准（零误报）也更快（即时触发）。

   只处理「渲染进程真的没了」的两类：RENDER_PROCESS_EXITED / FRAME_RENDER_PROCESS_EXITED。
   卡顿类（UNRESPONSIVE）只记日志不重载：长任务阻塞主线程与真卡死无法可靠区分，
   误重载会直接丢掉编辑中的内容。

   重载经独立线程延后 50 ms 发起：COM 回调运行在 UI 线程上，直接 reload 有重入风险。
============================================================================ */

use std::path::PathBuf;
use std::time::Duration;

use tauri::Manager;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_FRAME_RENDER_PROCESS_EXITED,
    COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
};
use webview2_com::ProcessFailedEventHandler;

use crate::stability;

pub fn install(app: tauri::AppHandle, app_data: PathBuf) {
    let Some(window) = app.get_webview_window("main") else {
        stability::log_event(&app_data, "ERROR", "崩溃守卫未安装：找不到 main 窗口");
        return;
    };

    let log_data = app_data.clone();
    let result = window.with_webview(move |platform| {
        let controller = platform.controller();
        // SAFETY: 回调在 UI 线程执行；注册后由 WebView2 持有 handler 引用直到窗口销毁。
        unsafe {
            let core = match controller.CoreWebView2() {
                Ok(core) => core,
                Err(error) => {
                    stability::log_event(
                        &log_data,
                        "ERROR",
                        &format!("崩溃守卫未安装：取 CoreWebView2 失败 {error}"),
                    );
                    return;
                }
            };

            let cb_app = app.clone();
            let cb_data = log_data.clone();
            let handler = ProcessFailedEventHandler::create(Box::new(move |_sender, args| {
                /* ProcessFailedKind 是 out 参数式绑定（webview2-com 0.39 生成），
                   读失败按 -1 记，绝不把未知类型当致命去重载。 */
                let mut kind_raw = COREWEBVIEW2_PROCESS_FAILED_KIND(0);
                let kind = match args.as_ref() {
                    Some(args) => match args.ProcessFailedKind(&mut kind_raw) {
                        Ok(()) => kind_raw.0,
                        Err(_) => -1,
                    },
                    None => -1,
                };
                let fatal = kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED.0
                    || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_FRAME_RENDER_PROCESS_EXITED.0;
                stability::log_event(
                    &cb_data,
                    if fatal { "ERROR" } else { "WARN" },
                    &format!("webview process failed kind={kind} reload={fatal}"),
                );
                if !fatal {
                    return Ok(());
                }
                let app = cb_app.clone();
                let data = cb_data.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(50));
                    match app.get_webview_window("main") {
                        Some(window) => match window.reload() {
                            Ok(()) => {
                                stability::log_event(&data, "INFO", "已发起重载（渲染进程崩溃恢复）")
                            }
                            Err(error) => stability::log_event(
                                &data,
                                "ERROR",
                                &format!("重载失败: {error}"),
                            ),
                        },
                        None => {
                            stability::log_event(&data, "ERROR", "重载失败：main 窗口已不存在")
                        }
                    }
                });
                Ok(())
            }));

            let mut token = 0i64;
            match core.add_ProcessFailed(&handler, &mut token) {
                Ok(()) => stability::log_event(
                    &log_data,
                    "INFO",
                    &format!("崩溃守卫已安装 token={token}"),
                ),
                Err(error) => stability::log_event(
                    &log_data,
                    "ERROR",
                    &format!("崩溃守卫未安装：add_ProcessFailed 失败 {error}"),
                ),
            }
        }
    });

    if let Err(error) = result {
        stability::log_event(
            &app_data,
            "ERROR",
            &format!("崩溃守卫未安装：with_webview 失败 {error}"),
        );
    }
}
