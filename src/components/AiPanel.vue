<script setup lang="ts">
/*
 * AI 侧栏面板（CR-83，离线骨架）：
 * 模型接入对应 PRD F-28 基础能力 / F-29 模型接入与隐私，属阶段 3（L3），当前未开始。
 * 本组件为纯本地只读骨架：不发任何网络请求、不读取或保存密钥，仅呈现离线状态、
 * 规划中的能力清单、隐私口径与预留配置位，待阶段 3 落地后再填充交互。
 */
interface Capability {
  key: string;
  label: string;
  desc: string;
}

const capabilities: Capability[] = [
  { key: "continue", label: "续写", desc: "在光标处补全后续内容" },
  { key: "rewrite", label: "改写", desc: "调整语气与表达，保持原意" },
  { key: "translate", label: "翻译", desc: "在语言之间转换" },
  { key: "summarize", label: "摘要", desc: "提炼要点与结论" },
  { key: "outline", label: "大纲", desc: "生成章节结构" },
  { key: "explain", label: "解释", desc: "说明概念与代码含义" },
];
</script>

<template>
  <div class="ai-panel">
    <div class="ai-status" role="status">
      <span class="ai-status-dot" aria-hidden="true"></span>
      <span class="ai-status-text">离线 · 未发起网络请求</span>
    </div>

    <section class="ai-section">
      <h3 class="ai-section-title">规划能力</h3>
      <ul class="ai-cap-list">
        <li v-for="cap in capabilities" :key="cap.key" class="ai-cap">
          <div class="ai-cap-main">
            <span class="ai-cap-label">{{ cap.label }}</span>
            <span class="ai-cap-desc">{{ cap.desc }}</span>
          </div>
          <span class="ai-cap-tag">待接入</span>
        </li>
      </ul>
    </section>

    <section class="ai-section">
      <h3 class="ai-section-title">隐私与边界</h3>
      <ul class="ai-note-list">
        <li class="ai-note-item">默认本地离线，不主动上传文档内容。</li>
        <li class="ai-note-item">接入模型后按范围授权，未授权不发起请求。</li>
        <li class="ai-note-item">密钥存入系统凭据库，不明文落盘。</li>
        <li class="ai-note-item">修改以建议形式呈现，不自动写盘，可撤销。</li>
      </ul>
    </section>

    <section class="ai-section">
      <h3 class="ai-section-title">模型配置</h3>
      <fieldset class="ai-config" disabled>
        <label class="ai-config-row">
          <span class="ai-config-label">提供商</span>
          <input class="ai-config-input" type="text" placeholder="预留，阶段 3 开放" disabled />
        </label>
        <label class="ai-config-row">
          <span class="ai-config-label">端点</span>
          <input class="ai-config-input" type="text" placeholder="OpenAI 兼容接口 / 本地模型" disabled />
        </label>
        <label class="ai-config-row">
          <span class="ai-config-label">密钥</span>
          <input class="ai-config-input" type="password" placeholder="存入系统凭据库" disabled />
        </label>
      </fieldset>
    </section>
  </div>
</template>

<style scoped>
.ai-panel {
  height: 100%;
  overflow-y: auto;
  padding: var(--sp-panel-pad-y) 8px var(--sp-btn-pad-x);
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
}

.ai-status {
  display: flex;
  align-items: center;
  gap: var(--sp-btn-gap);
  padding: var(--sp-row-pad-y) 8px;
  font-size: var(--fs-sidebar);
  color: var(--fg-secondary);
}

.ai-status-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--fg-muted);
}

.ai-status-text {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ai-section {
  display: flex;
  flex-direction: column;
  gap: var(--sp-row-pad-y);
}

.ai-section-title {
  margin: 0;
  padding: 0 8px;
  font-family: var(--font-ui);
  font-size: var(--fs-statusbar);
  font-weight: var(--fw-semibold);
  color: var(--fg-muted);
}

.ai-cap-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
}

.ai-cap {
  display: flex;
  align-items: center;
  gap: var(--sp-btn-gap);
  min-height: var(--ui-sidebar-row-h);
  padding: var(--sp-row-pad-y) 8px;
  border-radius: var(--radius-content);
}

.ai-cap-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.ai-cap-label {
  font-size: var(--fs-sidebar);
  line-height: var(--lh-sidebar);
  color: var(--fg-primary);
}

.ai-cap-desc {
  font-size: var(--fs-statusbar);
  line-height: var(--lh-sidebar);
  color: var(--fg-muted);
}

.ai-cap-tag {
  flex: 0 0 auto;
  font-size: var(--fs-statusbar);
  color: var(--fg-muted);
}

.ai-note-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--sp-row-pad-y);
}

.ai-note-item {
  padding: 0 8px;
  font-size: var(--fs-statusbar);
  line-height: var(--lh-sidebar);
  color: var(--fg-secondary);
}

.ai-config {
  margin: 0;
  padding: 8px;
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-control);
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
}

.ai-config-row {
  display: flex;
  align-items: center;
  gap: var(--sp-btn-gap);
}

.ai-config-label {
  flex: 0 0 44px;
  font-size: var(--fs-statusbar);
  color: var(--fg-muted);
}

.ai-config-input {
  flex: 1;
  min-width: 0;
  height: var(--ui-control-h);
  padding: 0 var(--sp-actions-pad-x);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-control);
  background: var(--bg-chrome);
  color: var(--fg-muted);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
}

.ai-config-input::placeholder {
  color: var(--fg-muted);
  opacity: 0.7;
}

.ai-panel::-webkit-scrollbar {
  width: 8px;
}
.ai-panel::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: var(--radius-float);
}
.ai-panel::-webkit-scrollbar-track {
  background: transparent;
}
</style>
