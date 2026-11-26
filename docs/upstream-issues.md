# 上游 issue 草稿（flyfish-dev/file-viewer）

> 提交前注意：**逐条分开提**（不打包）；目标包 `@file-viewer/renderer-cad` 3.3.6 /
> `@file-viewer/core` 3.3.6 / `@flyfish-dev/cad-viewer` 0.8.4。
> 下游：GeWu plugin-dwg-viewer（Blob 环境加载，无 http 静态资源）。

---

## Issue 1（最小可合并 PR，建议先做）：CAD 渲染器样式硬编码色值改为消费 CSS 变量

**标题**：renderer-cad 内置样式的装饰色值支持 CSS 变量覆盖（带原值回退）

**背景**：嵌入宿主（桌面应用）的 viewer 需要与宿主设计语言对齐。当前 `.cad-*`
样式全部硬编码，嵌入方只能运行时向 Shadow DOM 注入同特异性覆盖——
依赖样式元素顺序，宿主升级 renderer 后随时可能回退（已真机复现）。

**现状（3.3.6 cad.js 内置样式锚点）**：

| 规则 | 硬编码值 |
|------|----------|
| `.cad-shell` | `background:#f5f7fb; color:#142335` |
| `.cad-toolbar` | `border-bottom: rgba(15,23,42,.08); background:#fff` |
| `.cad-tools button` | `border-radius:8px; background:rgba(15,23,42,.06); color:#25344c` |
| `.cad-tools button:hover` | `background:rgba(31,150,110,.14); color:#0f8f62`（绿色系 hover） |
| `.cad-color-mode[aria-pressed='true']` | `background:#0f172a; color:#fff`（黑实底激活态） |
| `.cad-zoom, .cad-meta span` | `color:#64748b` |
| `.cad-meta span` | `background:rgba(15,23,42,.06)` |
| dark 主题组 | `#111827 / #1f2937 / #cbd5e1 / #e5edf6 / #94a3b8` |

**建议**：装饰色值改为 `var(--fv-*, <原值>)` 形式，例如：

```css
.cad-tools button {
  border-radius: var(--fv-button-radius, 8px);
  background: var(--fv-button-bg, rgba(15,23,42,.06));
  color: var(--fv-button-fg, #25344c);
}
.cad-tools button:hover {
  background: var(--fv-button-hover-bg, rgba(31,150,110,.14));
  color: var(--fv-button-hover-fg, #0f8f62);
}
.cad-tools button.cad-color-mode[aria-pressed='true'] {
  background: var(--fv-button-active-bg, #0f172a);
  color: var(--fv-button-active-fg, #fff);
}
```

变量最小集（约 12 个）：shell bg/fg、toolbar border/bg、button
radius/bg/fg/hover-bg/hover-fg/active-bg/active-fg、meta fg、zoom fg。
布局尺寸（min-height/间距）**不在本 issue 范围**（保持上游节奏感）。
dark 主题组可用同一组变量在 `[data-viewer-theme='dark']` 下给不同回退即可。

**兼容性**：不设变量 = 现状零变化；CSS 自定义属性可穿透 Shadow DOM 继承，
宿主在 :root 注入即全局生效，无需触碰 renderer 内部。

**下游验收**：GeWu 注入 12 个令牌后，CAD 工具栏与宿主工具栏视觉一致；
不注入时与 3.3.6 像素级一致。

---

## Issue 4：色彩模式（colorMode）缺运行时 API，宿主无法自建工具栏接管

**标题**：controller/renderer 上下文暴露 colorMode 读写 API（get/set + 状态订阅）

**背景**：`FileViewerCadOptions.colorMode` 仅支持**初始值**；色彩模式按钮是
renderer 内部实现（cad.js colorModeButton），controller API
（`fitToView / zoomIn / zoomOut / getZoomState / subscribe`）无色彩模式读写。
宿主若自建工具栏（`toolbar:false` + 宿主按钮），适配/缩放均有 API 可接管，
**唯独色彩模式不可达**——被迫保留渲染器工具栏或做 DOM 驱动（脆弱）。

**建议**（二选一，倾向 A）：
- A. controller/public API 增 `getColorMode(): FileViewerCadColorMode` /
  `setColorMode(mode)`，并纳入 `subscribe` 状态（与 zoomState 同范式）；
- B. `FileViewerCadOptions.hooks` 增 `onColorModeChange` + 允许通过
  `setOptions` 更新 `colorMode`（弱一些，无读取语义）。

**联动**：此 API 落地后，下游即可走 `toolbar:false` + 宿主工具栏
（ui-guidelines §3.1 原生优先），删除下游全部 CSS 覆盖过渡层
（CONTRACT 三层治理中 L1/L3 的最终到期条件）。

---

## Issue 2（短稿）：容器查询已存在但未覆盖侧栏面板

**标题**：`@container file-viewer-cad` 建议覆盖 `.cad-layers/.cad-inspector` 收放

**现状**：3.3.6 的容器查询只处理工具栏（`.cad-meta` 隐藏、按钮放大）；
面板收起挂在视口 `@media (max-width:860px)`——嵌入式布局（分屏/面板宽 500px
而视口 1080px）下面板永不收起，画布被挤占。根因是**容器 ≠ 视口**。

**建议**：容器查询阈值内增加面板收起语义（与 toolbar 同阈值即可），
并明确收起形态 = 默认收起、可展开（收起 ≠ 删除）。

## Issue 3（短稿）：面板显隐配置键

**标题**：`FileViewerCadOptions` 增 `panels?: 'default' | 'collapsed'` /
`showLayers?: boolean` / `showInspector?: boolean`

**说明**：作为 Issue 2（自动收放）之上的显式覆盖兜底；语义需明确
collapsed = 默认收起可展开（非删除），警告通道（`.cad-warning`）不参与隐藏。

---

## 提交顺序

1 → 2 → 3 → 4（4 依赖 1 的讨论建立的信任面；也可并行）。
slot/toolbar 定制 API 暂不提（仅在 1/4 落地后仍不满足时再评估）。
