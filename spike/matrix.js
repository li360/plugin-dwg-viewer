// 截图矩阵驱动页：?theme=<light|dark|colorful|ocean|aurora>&w=<容器宽>&file=<样本>
// 忠实模拟插件环境：blob 资产注入 + cad 选项（toolbar 裁剪/主题色彩默认值）+ cad-css.ts 覆盖
// （直接 import 插件源码，保证矩阵与插件产物同一份样式，零复制漂移）
import { mountViewer } from "@file-viewer/core/browser"
import { cadRenderer } from "@file-viewer/renderer-cad"
import { loadCadAssets, makeBlobAssets } from "./cad-assets.js"
import { installCadShellUi } from "../src/loaders/cad-css.ts"

const q = new URLSearchParams(location.search)
const theme = q.get("theme") ?? "light"
const width = Number(q.get("w") ?? 1200)
const file = q.get("file") ?? "drawing.dxf"

document.documentElement.dataset.theme = theme
document.getElementById("bar").textContent = `theme=${theme} container=${width}px file=${file}`
// 外层留壳（宽度控制 + 就绪检测锚点）；mountViewer 会替换传入元素，故挂载用内层 div
const viewer = document.getElementById("viewer")
viewer.style.width = width + "px"
const mountEl = document.createElement("div")
mountEl.style.cssText = "position:absolute;inset:0"
viewer.appendChild(mountEl)

/** 全文档定位 Shadow 宿主（mount 后原容器引用已脱离文档） */
const findHost = () =>
  [...document.body.querySelectorAll("*")].find((el) => el.shadowRoot?.querySelector?.(".cad-shell")) ?? null

window.__errors = []
window.addEventListener("error", (e) => window.__errors.push(String(e.error ?? e.message)))
window.addEventListener("unhandledrejection", (e) => window.__errors.push("rej:" + String(e.reason)))

const assets = await loadCadAssets("/wasm/cad/0.8.4/")
const { workerUrl, wasmPath, dwfWasmUrl } = makeBlobAssets(assets)
const buffer = await (await fetch("/samples/" + file)).arrayBuffer()

mountViewer(
  mountEl,
  {
    buffer,
    filename: file,
    onEvent: (e) => console.log("[EV]", (e && e.type) || typeof e),
    options: {
      rendererMode: "replace",
      builtinRenderers: "none",
      renderers: [cadRenderer],
      locale: "zh",
      ui: { density: "compact" },
      toolbar: { download: false, exportHtml: false, theme: false, print: false, zoom: false },
      theme,
      // 色彩模式默认跟随宿主主题（与 loader 同逻辑）
      cad: { workerUrl, wasmPath, dwfWasmUrl, colorMode: theme === "dark" ? "source" : "monochrome", showImageExport: false },
      hooks: {
        onLoadComplete: () => {
          // 与 loader 同接线：定位 Shadow 宿主 → 安装 cad-css 覆盖 + 面板开关
          const host = findHost()
          if (host?.shadowRoot) installCadShellUi(host.shadowRoot, { layers: "图层", inspector: "结构" })
        },
      },
    },
  },
  { onError: (err) => console.log("[ERR]", String(err).slice(0, 200)) },
)

// 就绪信号：shell + canvas 就位后再等一拍（样式/首帧稳定）
for (let i = 0; i < 40; i++) {
  await new Promise((r) => setTimeout(r, 500))
  const shell = findHost()?.shadowRoot?.querySelector(".cad-shell")
  if (shell && shell.querySelectorAll("canvas").length > 0) {
    await new Promise((r) => setTimeout(r, 1200))
    window.__matrixReady = true
    break
  }
}
if (!window.__matrixReady) window.__matrixFailed = true
