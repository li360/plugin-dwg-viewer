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

/** GeWu 对齐覆盖 + 面板收起规则（仅令牌与上游类名锚点） */
const CAD_UI_CSS = `
/* ===== 工具栏 → GeWu 紧凑按钮语言 ===== */
.cad-toolbar {
  min-height: 40px;
  padding: 0 10px;
  gap: 10px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-bg-primary);
}
.cad-tools { gap: 6px; padding: 4px 0; }
/* 幽灵款（toolbar.md §9：宿主工具栏自带 hover，禁整排 buttonStyle 边框） */
.cad-tools button {
  min-width: 0;
  min-height: 26px;
  height: 26px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-primary);
  font-weight: 600;
  font-size: var(--font-size-sm);
  letter-spacing: 0;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}
.cad-tools button:hover {
  background: var(--color-bg-secondary);
  color: var(--color-primary);
}
.cad-tools button:disabled { cursor: not-allowed; opacity: 0.4; }
.cad-tools button.cad-color-mode { min-width: 0; }
.cad-tools button.cad-color-mode[aria-pressed='true'] {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary);
}
.cad-zoom {
  color: var(--color-text-secondary);
  font-weight: 600;
  min-width: 44px;
  text-align: center;
}
.cad-meta span {
  background: transparent;
  padding: 0;
  color: var(--color-text-disabled);
  font-weight: 600;
}
/* 面板开关（本模块注入）——激活态 = GeWu 主色实底 */
.cad-tools button.gv-panel-toggle[aria-pressed='true'] {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary);
}
.cad-tools button.gv-panel-toggle:hover[aria-pressed='true'] {
  color: var(--color-on-primary);
}

/* ===== 画布区 → GeWu 卡片语言 ===== */
.cad-body { background: var(--color-bg-secondary); }
.cad-canvas-wrap {
  margin: 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  background: #ffffff;
}
.cad-state {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  background: var(--color-bg-primary);
  font-weight: 600;
}

/* ===== 侧栏 → GeWu 面板语言 ===== */
.cad-layers, .cad-inspector {
  background: var(--color-bg-primary);
  border-color: var(--color-border);
}
.cad-layers-head { color: var(--color-text-primary); }
.cad-layers button { border-radius: var(--radius-sm); font-weight: 600; }
.cad-inspector dl div {
  border-radius: var(--radius-sm);
  background: var(--color-bg-secondary);
}

/* ===== 面板收起（默认收起，开关展开；REQUIREMENTS §10 组合方案） ===== */
.cad-shell.gv-hide-layers .cad-layers { display: none; }
.cad-shell.gv-hide-inspector .cad-inspector { display: none; }
.cad-shell.gv-hide-layers.gv-hide-inspector .cad-body { grid-template-columns: minmax(0, 1fr); }
.cad-shell.gv-hide-inspector:not(.gv-hide-layers) .cad-body {
  grid-template-columns: minmax(176px, 236px) minmax(0, 1fr);
}
.cad-shell.gv-hide-layers:not(.gv-hide-inspector) .cad-body {
  grid-template-columns: minmax(0, 1fr) minmax(142px, 176px);
}
/* 窄容器强制收起（沿用上游容器查询阈值；上游只覆盖了工具栏，此处补面板）。
   关键：隐藏面板的同时必须强制单列网格——否则空列轨道占位，画布被挤成窄条
   （真机截图复现：面板"展开"但内容不可见，画布仅 ~200px 宽） */
@container file-viewer-cad (max-width: 600px) {
  .cad-shell .cad-body,
  .cad-shell.without-layers { grid-template-columns: minmax(0, 1fr) !important; }
  .cad-shell .cad-layers,
  .cad-shell .cad-inspector { display: none !important; }
  /* 开关此时无效果（面板被容器查询强制收起），置灰防误导 */
  .cad-shell .cad-tools button.gv-panel-toggle { opacity: 0.4; pointer-events: none; }
  .cad-shell .cad-canvas-wrap { margin: 4px; }
}

/* ===== 暗色主题：上游 [data-viewer-theme='dark'] 已覆盖配色，
   本覆盖仅在暗色下微调画布卡片描边 ===== */
[data-viewer-theme='dark'] .cad-canvas-wrap {
  background: #0b0f16;
}
`

/** 面板开关注入（幂等；默认双收起） */
function installPanelToggles(shell: Element, labels: { layers: string; inspector: string }): void {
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

  tools.append(
    makeToggle("gv-toggle-layers", "gv-hide-layers", labels.layers),
    makeToggle("gv-toggle-inspector", "gv-hide-inspector", labels.inspector),
  )
}

/**
 * 安装 CAD shell 界面对齐（onLoadComplete 后调用；幂等）
 * @param root viewer ShadowRoot（findShadowHost 取得）
 */
export function installCadShellUi(root: ShadowRoot, labels: { layers: string; inspector: string }): void {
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
