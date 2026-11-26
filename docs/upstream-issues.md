# 上游 issue 草稿（flyfish-dev/file-viewer）

> 提交前注意：**逐条分开提**（不打包）；目标包 `@file-viewer/renderer-cad` 3.3.6 /
> `@file-viewer/core` 3.3.6 / `@flyfish-dev/cad-viewer` 0.8.4。
> 下游：GeWu plugin-dwg-viewer（Blob 环境加载，无 http 静态资源）。

---

## Issue 0（新增，2026-11-26 上游要求先补）：core 无法关闭 renderer 工具栏，宿主无法全接管

**标题**：renderer-cad 工具栏提供关闭开关（`showToolbar?: boolean` 或 `chrome.toolbar:false`）

**背景**：宿主希望用自己的 Toolbar 组件全接管查看器工具栏（ui-guidelines §3.1 原生优先：
宿主组件自带 hover/焦点/tooltip 语义）。controller 已有 `fitToView/zoomIn/zoomOut/
getZoomState/subscribe` 可接管适配/缩放；但 `.cad-toolbar` 无法通过配置关闭
（`FileViewerCadOptions` 无 toolbar/chrome 键），宿主被迫 CSS 隐藏——属于过渡层 hack。

**建议**：`FileViewerCadOptions` 增 `showToolbar?: boolean`（默认 true）；
false 时渲染器不创建 `.cad-toolbar`（色彩模式按钮同样不渲染，配合 colorMode API
另提 issue）。这是「宿主 Toolbar 全接管」路线的最低门槛。

---

## Issue 1（最小可合并 PR）：CAD 渲染器样式硬编码色值改为消费 CSS 变量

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
  border-radius: var(--file-viewer-cad-button-radius, 8px);
  background: var(--file-viewer-cad-button-bg, rgba(15,23,42,.06));
  color: var(--file-viewer-cad-button-fg, #25344c);
}
.cad-tools button:hover {
  background: var(--file-viewer-cad-button-hover-bg, rgba(31,150,110,.14));
  color: var(--file-viewer-cad-button-hover-fg, #0f8f62);
}
.cad-tools button.cad-color-mode[aria-pressed='true'] {
  background: var(--file-viewer-cad-button-active-bg, #0f172a);
  color: var(--file-viewer-cad-button-active-fg, #fff);
}
```

**命名空间**：复用宿主既有 `--file-viewer-*` 桥接命名空间（GeWu host-theme.ts
已建立 design-tokens → `--file-viewer-*` 映射），不新开 `--fv-*`——同一桥接层
覆盖 core 与 renderer 两级样式，宿主注入点唯一。

变量最小集（约 12 个）：shell bg/fg、toolbar border/bg、button
radius/bg/fg/hover-bg/hover-fg/active-bg/active-fg、meta fg、zoom fg。
布局尺寸（min-height/间距）**不在本 issue 范围**（保持上游节奏感）。
dark 主题组可用同一组变量在 `[data-viewer-theme='dark']` 下给不同回退即可。

**兼容性**：不设变量 = 现状零变化；CSS 自定义属性可穿透 Shadow DOM 继承，
宿主在 :root 注入即全局生效，无需触碰 renderer 内部。

**验收（2026-11-26 上游修订）**：下游删除 CONTRACT §5 L1 覆盖层后，
注入令牌的 CAD 工具栏与宿主工具栏**像素一致**（以 CONTRACT §5 基线表为准）；
不注入令牌时与 3.3.6 现状像素一致。

---

## Issue 4：色彩模式（colorMode）缺运行时 API，宿主无法自建工具栏接管

**标题**：controller/renderer 上下文暴露 colorMode 读写 API（get/set + 状态订阅）

**背景**：`FileViewerCadOptions.colorMode` 仅支持**初始值**；色彩模式按钮是
renderer 内部实现（cad.js colorModeButton）。
**读路径现状（2026-11-26 上游补充）**：`getViewState().extra.colorMode` **可读**；
缺的是 **set**（运行时切换）与**订阅**（宿主按钮态与渲染器状态同步）。
宿主若自建工具栏（Issue 0 的 `showToolbar:false` + 宿主按钮），适配/缩放均有
API 可接管，色彩模式读写断链——被迫保留渲染器工具栏或做 DOM 驱动（脆弱）。

**建议**（二选一，倾向 A）：
- A. 在 view-state/subscribe 体系内补齐：`setColorMode(mode)` +
  `getViewState().extra.colorMode` 纳入订阅推送（与 zoomState 同范式，
  读路径零新增）；
- B. `FileViewerCadOptions.hooks` 增 `onColorModeChange` + 允许通过
  `setOptions` 更新 `colorMode`（弱一些）。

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

**0 → 1 → 2 → 3 → 4**（0 为宿主全接管路线的门槛，上游要求先补；4 依赖 0 的语境）。
slot/toolbar 定制 API 暂不提（仅在 0/1/4 落地后仍不满足时再评估）。
上游长期建议已采纳：本表 + CONTRACT §5 基线表作为后续验收对照；
**office 插件同类问题**（搜索胶囊/81% 红底）待与上游确认是共用同一份
token/handoff issue 覆盖 office renderers，还是各自按同一张表验收。
