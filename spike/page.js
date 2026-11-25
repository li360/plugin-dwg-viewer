// M2 runtime smoke：CAD 渲染管线两阶段验证
// Phase 1（http 基线）：默认资产路径由本服务器提供 → 验证渲染管线本身可用
// Phase 2（blob 注入）：worker/wasm/glue 全部经 blob URL 注入 + worker patch → 模拟插件 Blob 环境
import { mountViewer } from "@file-viewer/core/browser"
import { cadRenderer } from "@file-viewer/renderer-cad"
import { loadCadAssets, makeBlobAssets } from "./cad-assets.js"

const statusEl = document.getElementById("status")

function report(msg, ok) {
  const line = document.createElement("div")
  line.textContent = (ok ? "OK " : "ERR ") + msg
  line.style.color = ok ? "#0a0" : "#c00"
  statusEl.appendChild(line)
  console.log((ok ? "[OK] " : "[ERR] ") + msg)
}

window.__errors = []
window.addEventListener("error", (e) => window.__errors.push(String(e.error ?? e.message)))
window.addEventListener("unhandledrejection", (e) => window.__errors.push("rej:" + String(e.reason)))

// 调试入口：供 playwright eval 直接挂载检查
window.__m2mount = (container, buffer, filename, cadOpts) => mountInto(container, buffer, filename, cadOpts)

function mountInto(containerOrId, buffer, filename, cadOpts) {
  const container = typeof containerOrId === "string" ? document.getElementById(containerOrId) : containerOrId
  const controller = mountViewer(
    container,
    {
      buffer,
      filename,
      onEvent: (e) => console.log("[EV]", filename, (e && e.type) || typeof e, JSON.stringify(e)?.slice(0, 150)),
      onDiagnostic: (d) => console.log("[DIAG]", filename, d?.level, d?.code, String(d?.message).slice(0, 120)),
      options: {
        rendererMode: "replace",
        builtinRenderers: "none",
        renderers: [cadRenderer],
        theme: "light",
        ...(cadOpts ? { cad: cadOpts } : {}),
      },
    },
    { onError: (err) => report(`${filename} onError: ${String(err).slice(0, 200)}`, false) },
  )
  console.log("[CTRL]", filename, "keys:", Object.keys(controller ?? {}).join(","))
  controller.subscribe?.((state) => {
    if (state?.error) report(`${filename} state.error: ${String(state.error).slice(0, 200)}`, false)
    else console.log("[STATE]", filename, JSON.stringify(state)?.slice(0, 140))
  })
  return controller
}

function probe(tag, containerId) {
  const c = document.getElementById(containerId)
  const canvas = c.querySelectorAll("canvas").length
  const shell = c.querySelectorAll(".cad-shell,.file-viewer-web-shell").length
  const text = (c.textContent ?? "").slice(0, 120).replace(/\s+/g, " ")
  report(`[${tag}] canvas=${canvas} shell=${shell} text="${text}"`, canvas > 0 && shell > 0)
}

async function fetchBuffer(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`fetch ${url} -> ${res.status}`)
  return res.arrayBuffer()
}

async function runPhase(tag, containerId, filename, url, cadOpts) {
  try {
    const buffer = await fetchBuffer(url)
    report(`[${tag}] ${filename} ${(buffer.byteLength / 1024).toFixed(0)}KB`, true)
    const started = performance.now()
    mountInto(containerId, buffer, filename, cadOpts)
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, cadOpts ? 2000 : 2000))
      const c = document.getElementById(containerId)
      console.log("[DOM]", tag, `t+${(i + 1) * 2}s`, "children=" + c.children.length, "html=" + c.innerHTML.length)
    }
    probe(tag, containerId)
    report(`[${tag}] 耗时约 ${Math.round(performance.now() - started)}ms`, true)
  } catch (err) {
    report(`[${tag}] 异常：${String(err).slice(0, 200)}`, false)
  }
}

// ---- Phase 1：http 基线（默认资产路径，服务器提供 /wasm/cad/0.8.4/*）----
await runPhase("P1-dwg", "phase1", "sample.dwg", "/samples/sample.dwg", undefined)
await runPhase("P1-dxf", "phase1", "drawing.dxf", "/samples/drawing.dxf", undefined)

// ---- Phase 2：blob 注入（模拟插件 Blob 环境）----
try {
  const assets = await loadCadAssets("/wasm/cad/0.8.4/")
  const { workerUrl, wasmPath } = makeBlobAssets(assets)
  report(`P2 资产就绪：worker ${Math.round(assets.workerSrc.length / 1024)}KB、glue ${Math.round(assets.glueSrc.length / 1024)}KB、wasm ${(assets.wasmBuf.byteLength / 1e6).toFixed(1)}MB`, true)

  // blob 模块导入可行性（插件环境核心约束之一）
  const blobModule = await import(URL.createObjectURL(new Blob(["export const ok=42"], { type: "text/javascript" })))
  report(`P2 blob 模块 import 可行（ok=${blobModule.ok}）`, blobModule.ok === 42)

  await runPhase("P2-dwg", "phase2", "sample.dwg", "/samples/sample.dwg", { workerUrl, wasmPath })
  await runPhase("P2-dxf", "phase2", "drawing.dxf", "/samples/drawing.dxf", { workerUrl, wasmPath })
} catch (err) {
  report(`P2 资产准备异常：${String(err).slice(0, 220)}`, false)
}

setTimeout(() => {
  report(`页面错误数：${window.__errors.length}`, window.__errors.length === 0)
  window.__smokeDone = true
}, 500)
