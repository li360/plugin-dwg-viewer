/**
 * CAD shell 界面对齐 —— GeWu 设计语言覆盖 + 面板收起
 *
 * 背景（docs/renderer-evaluation.md §UI + REQUIREMENTS §10）：
 * - renderer-cad 内置样式与 GeWu 语言脱节（重质感按钮/黑色激活态/面板常驻）；
 * - 上游已有 `@container file-viewer-cad` 基建但只覆盖工具栏，面板收起挂在
 *   视口 `@media (max-width:860px)`（根因：容器查询未覆盖面板）。
 *
 * 方案（CSS 注入过渡层，约束见 REQUIREMENTS §10）：
 * - 样式仅引用 GeWu design-tokens 变量（:root 定义，穿透 Shadow DOM 继承），
 *   选择器锚定上游类名（.cad-tools/.cad-body/.cad-layers/.cad-inspector），
 *   上游升级失效时表现为"退回上游原生样式"，无功能性破坏；
 * - 面板默认收起（画布占满），工具栏注入「图层/结构」开关（GeWu 按钮语言），
 *   展开/收起纯前端状态；窄容器（≤600px，沿用上游容器查询阈值）强制收起；
 * - 解析警告 .cad-warning 不参与隐藏（REQUIREMENTS §10 铁律）：
 *   inspector 收起时警告经 toast 通道兜底（loader onStateChange 已上报）。
 */

/**
 * 特异性策略（重要）：不依赖注入顺序。真机发现上游会在实例生命周期内重新插入
 * <style>（同特异性时"后出现者胜"，我们的覆盖整体失效——真机截图复现：
 * 「黑白」激活态回退为上游黑色实底）。故所有规则以 `.cad-shell .cad-shell` 双前缀
 * 提升特异性（0-3-x > 上游最高 0-2-1），无论样式元素顺序如何均稳定生效。
 * （`.cad-shell.cad-shell` 为同一元素双类名写法，特异性翻倍的经典技巧）
 */
const S = ".cad-shell.cad-shell"

/** GeWu 对齐覆盖 + 面板收起规则（仅令牌与上游类名锚点） */
const CAD_UI_CSS = `
/* ===== 工具栏 → GeWu 基线（CONTRACT §5 验收基线表） ===== */
${S} .cad-toolbar {
  min-height: 30px;
  padding: 0 10px;
  gap: 10px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-bg-primary);
}
${S} .cad-tools { gap: 6px; padding: 3px 0; }
/* 幽灵款（toolbar.md §9：宿主工具栏自带 hover，禁整排 buttonStyle 边框） */
${S} .cad-tools button {
  min-width: 0;
  min-height: 23px;
  height: 23px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-primary);
  font-weight: 400;
  font-size: var(--font-size-xs);
  letter-spacing: 0;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}
${S} .cad-tools button:hover {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
}
${S} .cad-tools button:disabled { cursor: not-allowed; opacity: 0.4; }
${S} .cad-tools button.cad-color-mode { min-width: 0; }
/* 激活态 = primary-bg 底 + primary 文字（非主色实底） */
${S} .cad-tools button.cad-color-mode[aria-pressed='true'] {
  background: var(--color-primary-bg);
  border-color: transparent;
  color: var(--color-primary);
}
${S} .cad-zoom {
  color: var(--color-text-secondary);
  font-weight: 400;
  font-size: var(--font-size-xs);
  min-width: 44px;
  text-align: center;
}
${S} .cad-meta span {
  background: transparent;
  padding: 0;
  color: var(--color-text-disabled);
  font-weight: 400;
  font-size: var(--font-size-xs);
}
/* 面板开关（本模块注入）——激活态与色彩模式按钮同范式 */
${S} .cad-tools button.gv-panel-toggle[aria-pressed='true'] {
  background: var(--color-primary-bg);
  border-color: transparent;
  color: var(--color-primary);
}
${S} .cad-tools button.gv-panel-toggle:hover[aria-pressed='true'] {
  background: var(--color-primary-bg);
  color: var(--color-primary);
}

/* ===== 画布区：卡片化 = 产品风格决策（CONTRACT §5 已声明，非上游对齐项） ===== */
${S} .cad-body { background: var(--color-bg-secondary); }
${S} .cad-canvas-wrap {
  margin: 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  background: var(--color-bg-primary);
}
${S} .cad-state {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  background: var(--color-bg-primary);
  font-weight: 400;
  font-size: var(--font-size-sm);
}

/* ===== 侧栏 → GeWu 面板语言 ===== */
${S} .cad-layers, ${S} .cad-inspector {
  background: var(--color-bg-primary);
  border-color: var(--color-border);
}
${S} .cad-layers-head { color: var(--color-text-primary); }
${S} .cad-layers button { border-radius: var(--radius-sm); font-weight: 600; }
${S} .cad-inspector dl div {
  border-radius: var(--radius-sm);
  background: var(--color-bg-secondary);
}

/* ===== 面板收起（默认收起，开关展开；REQUIREMENTS §10 组合方案） ===== */
${S}.gv-hide-layers .cad-layers { display: none; }
${S}.gv-hide-inspector .cad-inspector { display: none; }
${S}.gv-hide-layers.gv-hide-inspector .cad-body { grid-template-columns: minmax(0, 1fr); }
${S}.gv-hide-inspector:not(.gv-hide-layers) .cad-body {
  grid-template-columns: minmax(176px, 236px) minmax(0, 1fr);
}
${S}.gv-hide-layers:not(.gv-hide-inspector) .cad-body {
  grid-template-columns: minmax(0, 1fr) minmax(142px, 176px);
}
/* 窄容器行为（ui-guidelines §3.1）：默认态即收起（画布占满）；用户显式展开优先——
   不做容器查询强制禁用（真机反馈：约 500px 容器下开关被判死按钮，"图层/结构无效"）。
   窄容器下展开面板由用户自担（画布收窄），与桌面 CAD 通用行为一致 */

/* ===== 暗色主题：画布底色走 var(--color-bg-primary)（主题令牌自动切换），无硬编码 ===== */

/* ===== DWF native（dwf-viewer）GeWu 对齐（M9） =====
   renderer-cad 内联样式硬编码 system-ui/#fff/#05070d；只动 chrome（顶栏/结构树/状态），
   画布底色不动（DWF 深底是引擎的画布语义）。上游令牌化后本节删除（同 L3 到期条件） */
${S} .cad-viewer-native-host .dwfv-root {
  font-family: var(--font-family-ui);
  color: var(--color-text-primary);
}
${S} .cad-viewer-native-host .dwfv-toolbar {
  background: var(--color-bg-panel);
  border-bottom: 1px solid var(--color-border);
  flex-wrap: nowrap;
}
${S} .cad-viewer-native-host .dwfv-toolbar button,
${S} .cad-viewer-native-host .dwfv-toolbar select {
  color: var(--color-text-secondary);
  background: var(--color-bg-input);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: var(--font-size-xs);
  font-weight: 400;
}
${S} .cad-viewer-native-host .dwfv-toolbar button:hover,
${S} .cad-viewer-native-host .dwfv-toolbar select:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-hover);
}
${S} .cad-viewer-native-host .dwfv-status {
  color: var(--color-text-secondary);
  font-size: var(--font-size-xs);
}
${S} .cad-viewer-native-host .dwfv-tree {
  background: var(--color-bg-panel);
  border-right: 1px solid var(--color-border);
  color: var(--color-text-primary);
  font-size: var(--font-size-xs);
}
${S} .cad-viewer-native-host .dwfv-tree-stats,
${S} .cad-viewer-native-host .dwfv-tree-meta {
  color: var(--color-text-secondary);
}

/* ===== DWF 双工具栏收敛（真机反馈 2026-11-27：cad-toolbar + dwfv-toolbar 重复） =====
   dwfv-toolbar 的 −/+/适配 与 cad-toolbar 完全重复；qps 状态与状态栏冗余。
   保留页选择器（select，DwfLoader 无页切换 API，仅此入口）；按钮/状态隐藏 */
${S} .cad-viewer-native-host .dwfv-toolbar button,
${S} .cad-viewer-native-host .dwfv-status {
  display: none;
}

/* ===== classic DWF 无结构树 → workspace 恒定两列留 220-300px 空列，画布不满 ===== */
${S} .cad-viewer-native-host .dwfv-workspace:not(:has(.dwfv-tree)) {
  grid-template-columns: minmax(0, 1fr);
}

/* ===== cad-toolbar 窄容器溢出保护（真机反馈：图层/结构按钮被挤出不可见） ===== */
${S} .cad-toolbar {
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
}
`

/** 面板开关注入（幂等；默认双收起）。
 *  layers 为 null 时不注入图层开关（DWF 引擎无图层数据，面板空壳——真机反馈 2026-11-27） */
function installPanelToggles(shell: Element, labels: { layers: string | null; inspector: string }): void {
  const tools = shell.querySelector(".cad-tools")
  if (!tools || tools.querySelector(".gv-panel-toggle")) return
  shell.classList.add("gv-hide-layers", "gv-hide-inspector")

  const makeToggle = (cls: string, hideCls: string, label: string): HTMLButtonElement => {
    const btn = shell.ownerDocument.createElement("button")
    btn.type = "button"
    btn.className = `gv-panel-toggle ${cls}`
    btn.textContent = label
    btn.setAttribute("aria-pressed", "false")
    btn.title = label
    btn.addEventListener("click", () => {
      const hidden = shell.classList.toggle(hideCls)
      btn.setAttribute("aria-pressed", hidden ? "false" : "true")
    })
    return btn
  }

  if (labels.layers !== null) {
    tools.append(makeToggle("gv-toggle-layers", "gv-hide-layers", labels.layers))
  }
  tools.append(makeToggle("gv-toggle-inspector", "gv-hide-inspector", labels.inspector))
}

/**
 * 安装 CAD shell 界面对齐（onLoadComplete 后调用；幂等）
 * @param root viewer ShadowRoot（findShadowHost 取得）
 */
export function installCadShellUi(
  root: ShadowRoot,
  labels: { layers: string | null; inspector: string },
): void {
  const doc = root.ownerDocument ?? document
  if (!root.querySelector("style[data-gv-cad-ui]")) {
    const style = doc.createElement("style")
    style.setAttribute("data-gv-cad-ui", "")
    style.textContent = CAD_UI_CSS
    root.appendChild(style)
  }
  const shell = root.querySelector(".cad-shell")
  if (shell) installPanelToggles(shell, labels)
}
