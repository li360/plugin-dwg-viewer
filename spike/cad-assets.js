/**
 * M2 spike：CAD 渲染资产加载与 Blob 注入
 *
 * cad-viewer 0.8.4 的 worker（dwg-worker.js）以「目录」语义消费 wasmPath：
 *   - wasm：new URL("libredwg-web.wasm", dir(wasmPath)) → fetch
 *   - glue：动态 import(dir(wasmPath) + "libredwg-web.js")
 * blob: URL 无目录语义，因此注入前需对 worker 文本做 3 处确定性 patch，
 * 把两处 URL 推导替换为注入的全局常量（自包含 worker，无其他网络加载）。
 */

/** 拉取运行时资产（phase 1 期间由本服务器提供；正式构建时内联进 bundle） */
export async function loadCadAssets(baseUrl) {
  const [workerSrc, glueSrc, wasmBuf, dwfWasmBuf] = await Promise.all([
    fetch(`${baseUrl}dwg-worker.js`).then((r) => r.text()),
    fetch(`${baseUrl}libredwg-web.js`).then((r) => r.text()),
    fetch(`${baseUrl}libredwg-web.wasm`).then((r) => r.arrayBuffer()),
    fetch(`${baseUrl}dwfv-render.wasm`).then((r) => r.arrayBuffer()),
  ])
  return { workerSrc, glueSrc, wasmBuf, dwfWasmBuf }
}

/** worker 文本 patch 锚点（与 cad-viewer 0.8.4 的 minified 输出逐字节对应；升级依赖必须重新核对） */
const PATCH_NEEDLES = [
  [
    'function Ce(t){return new URL("libredwg-web.wasm",Oe(t)).href}',
    'function Ce(t){return self.__CAD_WASM_URL__}',
  ],
  ["locateFile:E=>new URL(E,Oe(n)).href", "locateFile:E=>self.__CAD_GLUE_URL__"],
  ["await ae({locateFile:e=>`${n}/${e}`})", "await ae({locateFile:e=>self.__CAD_GLUE_URL__})"],
]

/** 构造 blob 注入资产：patched worker blob + wasm blob（+ dwf 渲染 wasm） */
export function makeBlobAssets({ workerSrc, glueSrc, wasmBuf, dwfWasmBuf }) {
  const glueUrl = URL.createObjectURL(new Blob([glueSrc], { type: "text/javascript" }))
  const wasmUrl = URL.createObjectURL(new Blob([wasmBuf], { type: "application/wasm" }))
  const dwfWasmUrl = URL.createObjectURL(new Blob([dwfWasmBuf], { type: "application/wasm" }))

  let patched = workerSrc
  for (const [needle, replacement] of PATCH_NEEDLES) {
    const count = patched.split(needle).length - 1
    if (count !== 1) throw new Error(`worker patch 锚点命中 ${count} 次（期望 1）：${needle.slice(0, 60)}`)
    patched = patched.replace(needle, replacement)
  }
  const prelude = `self.__CAD_GLUE_URL__=${JSON.stringify(glueUrl)};self.__CAD_WASM_URL__=${JSON.stringify(wasmUrl)};`
  const workerUrl = URL.createObjectURL(new Blob([prelude + patched], { type: "text/javascript" }))
  return { workerUrl, wasmPath: wasmUrl, dwfWasmUrl }
}
