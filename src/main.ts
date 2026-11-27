import { createApp } from "vue";
import App from "./App.vue";
/* CR-81 / P0：KaTeX 基础排版与字体（公式渲染）；主题覆盖在 styles.css 之后。 */
import "katex/dist/katex.min.css";
import "./styles.css";

createApp(App).mount("#app");

/* CR-61：S-06 恢复时延探针（仅 dev；生产构建内整块被移除）。
   只做三件事：上报本次装载、500 ms 心跳、编辑区就绪时刻。 */
if (import.meta.env.DEV) {
  void (async () => {
    const { invoke } = await import("@tauri-apps/api/core");
    const send = (event: string, detail = "") =>
      invoke("spike_log", { event, detail }).catch(() => {});

    invoke("spike_boot", { perfMs: performance.now() }).catch(() => {});
    window.setInterval(() => {
      invoke("spike_heartbeat").catch(() => {});
    }, 500);

    /* 编辑区就绪 = .ProseMirror 已挂载（ST-05「可输入」侧的观测点）。 */
    const started = performance.now();
    const timer = window.setInterval(() => {
      if (document.querySelector(".ProseMirror")) {
        window.clearInterval(timer);
        void send("editor_ready", `perf_ms=${Math.round(performance.now())}`);
      } else if (performance.now() - started > 8000) {
        window.clearInterval(timer);
      }
    }, 16);
  })();
}
