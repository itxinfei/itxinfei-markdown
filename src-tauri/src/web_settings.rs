/* ============================================================================
   CR-114：WebView2 内置能力开关

   1) 关闭 WebView2 默认右键菜单——应用已有原生右键菜单（CR-86 已度量），
      默认菜单会在链接/图片上叠加一层英文项，与自定义菜单重入。

   注意：正文里的红色拼写波浪线**不是** WebView2 拼写检查，而是应用自绘的
   `spell-error` 装饰（src/plugins/spellcheckRender.ts）。WebView2 在
   ICoreWebView2Settings 系列里没有拼写检查接口（Settings1～9 均无该项），
   DOM 的 spellcheck 属性对本环境也不生效，相关默认值改在前端偏好里收敛。

   失败只忽略，不影响启动。
============================================================================ */

#[cfg(windows)]
pub fn apply(app: &tauri::AppHandle) {
    use tauri::Manager;

    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let _ = window.with_webview(|platform| {
        // SAFETY: 回调在 UI 线程执行；settings 对象由 WebView2 持有，调用即返回。
        unsafe {
            let controller = platform.controller();
            let Ok(core) = controller.CoreWebView2() else {
                return;
            };
            let Ok(settings) = core.Settings() else {
                return;
            };
            let _ = settings.SetAreDefaultContextMenusEnabled(false);
        }
    });
}
