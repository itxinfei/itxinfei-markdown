/**
 * UI 守卫层 —— 由 ~/.aiglobal/ui-kit/init.ps1 生成
 * 让 DESIGN.md 里的 token 变成"写了就报错"。
 *
 * 分级：新规则一律 severity=warning —— 存量违规不挂构建，只打印成迁移清单。
 *       真正的门禁是 `npm run ui:check`（scripts/ui-style.mjs）：
 *       按「文件+规则+声明文本」生成指纹，基线内放行、新增即失败。
 *       清掉一页才下调一次基线，不要用它洗新违规。
 * 放行：src/style(s) 是 token 定义处，允许字面量。
 */export default {
  plugins: ["stylelint-declaration-strict-value"],
  overrides: [
    { files: ["**/*.vue"], customSyntax: "postcss-html" },
    { files: ["**/*.less"], customSyntax: "postcss-less" },
    { files: ["**/*.scss"], customSyntax: "postcss-scss" }
  ],  rules: {
    "scale-unlimited/declaration-strict-value": [
      [
        "/color$/", "background", "fill", "stroke", "box-shadow", "border-radius", "font-size",
        "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
        "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
        "gap", "row-gap", "column-gap"
      ],
      {
        ignoreValues: ["transparent", "currentColor", "inherit", "none", "auto", "unset", "initial", "0", "0px", "100%", "50%"],
        severity: "warning",
        message: "禁止裸值：颜色 var(--brand)、间距 var(--space-N)、圆角 var(--radius-N)、字号 var(--font-base)"
      }
    ],
    "declaration-no-important": [true, {
      severity: "warning",
      message: "不要用 !important：优先 var(--td-*) / var(--el-*) 覆盖或换用组件插槽"
    }]
  },
  ignoreFiles: ["**/style/**", "**/styles/**", "**/theme/**", "**/tokens.css", "**/uni_modules/**", "node_modules/**", "dist/**", "unpackage/**", "**/*.min.css"]};
