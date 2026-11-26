// spike 构建脚本：把 page.js（含 renderer-cad/cad-viewer 主线程侧）打包为单文件 ESM，
// 并把 node_modules 的 CAD 运行时资产复制到 public/wasm/cad/<version>/（phase 1 基线用）
import { build } from "esbuild"
import { cpSync, mkdirSync, existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const nodeModules = resolve(here, "../node_modules")
const cadDist = resolve(nodeModules, "@flyfish-dev/cad-viewer/dist")
const wasmDir = resolve(here, "wasm/cad/0.8.4")

mkdirSync(wasmDir, { recursive: true })
for (const f of ["dwg-worker.js", "libredwg-web.js", "libredwg-web.wasm", "dwfv-render.wasm"]) {
  const src = resolve(cadDist, "wasm", f)
  if (existsSync(src)) cpSync(src, resolve(wasmDir, f))
}

await build({
  entryPoints: [resolve(here, "page.js"), resolve(here, "matrix.js")],
  bundle: true,
  format: "esm",
  outdir: resolve(here, "out"),
  nodePaths: [nodeModules],
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "info",
})
console.log("✅ spike/page.js + matrix.js 已打包（out/）")
