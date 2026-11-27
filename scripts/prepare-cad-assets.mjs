// 构建前置：从 node_modules 提取 CAD 运行时资产，生成可内联的 TS 模块
// - dwg-worker.js / libredwg-web.js → 源文本字符串（worker 文本在运行时做 3 锚点 patch 后转 Blob URL）
// - libredwg-web.wasm → gzip + base64（运行时 DecompressionStream 解压 → Blob URL）
// 锚点与 cad-viewer 0.8.4 minified 输出逐字节对应；升级依赖必须重新核对（docs/renderer-evaluation.md §2）
import { createHash } from "node:crypto"
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync } from "node:fs"
import { createGzip } from "node:zlib"
import { pipeline } from "node:stream/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { writeFileSync } from "node:fs"

const here = dirname(fileURLToPath(import.meta.url))
const wasmDir = resolve(here, "../node_modules/@flyfish-dev/cad-viewer/dist/wasm")
const outDir = resolve(here, "../src/assets/generated")
mkdirSync(outDir, { recursive: true })

const PATCH_NEEDLES = [
  'function Ce(t){return new URL("libredwg-web.wasm",Oe(t)).href}',
  "locateFile:E=>new URL(E,Oe(n)).href",
  "await ae({locateFile:e=>`${n}/${e}`})",
]

const workerSrc = readFileSync(resolve(wasmDir, "dwg-worker.js"), "utf8")
const glueSrc = readFileSync(resolve(wasmDir, "libredwg-web.js"), "utf8")
for (const needle of PATCH_NEEDLES) {
  const count = workerSrc.split(needle).length - 1
  if (count !== 1) throw new Error(`worker patch 锚点命中 ${count} 次（期望 1）——cad-viewer 版本变更，须重新核对 docs/renderer-evaluation.md §2：${needle.slice(0, 60)}`)
}

const wasmPath = resolve(wasmDir, "libredwg-web.wasm")
const gzPath = resolve(outDir, "libredwg-web.wasm.gz")
await pipeline(createReadStream(wasmPath), createGzip({ level: 9 }), createWriteStream(gzPath))
const gz = readFileSync(gzPath)
const wasmB64 = gz.toString("base64")

// DWF 渲染 wasm（dwf-viewer 引擎，M9）：同 gzip+base64 内联
const dwfWasmPath = resolve(wasmDir, "dwfv-render.wasm")
const dwfGzPath = resolve(outDir, "dwfv-render.wasm.gz")
await pipeline(createReadStream(dwfWasmPath), createGzip({ level: 9 }), createWriteStream(dwfGzPath))
const dwfGz = readFileSync(dwfGzPath)
const dwfWasmB64 = dwfGz.toString("base64")

const header = (name) =>
  `// 自动生成：scripts/prepare-cad-assets.mjs（勿手改）。来源 @flyfish-dev/cad-viewer dist/wasm，sha256 见 prepare-cad-assets.mjs 运行输出\n`

writeFileSync(resolve(outDir, "cad-worker.ts"), header() + `export const CAD_WORKER_SRC = ${JSON.stringify(workerSrc)}\n`)
writeFileSync(resolve(outDir, "cad-glue.ts"), header() + `export const CAD_GLUE_SRC = ${JSON.stringify(glueSrc)}\n`)
writeFileSync(resolve(outDir, "cad-wasm.ts"), header() + `export const CAD_WASM_GZIP_BASE64 = ${JSON.stringify(wasmB64)}\n`)
writeFileSync(
  resolve(outDir, "cad-dwf-wasm.ts"),
  header() + `export const CAD_DWF_WASM_GZIP_BASE64 = ${JSON.stringify(dwfWasmB64)}\n`,
)

for (const f of ["dwg-worker.js", "libredwg-web.js"]) {
  const buf = readFileSync(resolve(wasmDir, f))
  console.log(`${f}: sha256=${createHash("sha256").update(buf).digest("hex").slice(0, 16)}… ${(buf.length / 1024).toFixed(0)}KB`)
}
console.log(`libredwg-web.wasm: sha256=${createHash("sha256").update(readFileSync(wasmPath)).digest("hex").slice(0, 16)}… ${(readFileSync(wasmPath).length / 1e6).toFixed(1)}MB → gzip ${(gz.length / 1e6).toFixed(2)}MB`)
console.log(`dwfv-render.wasm: sha256=${createHash("sha256").update(readFileSync(dwfWasmPath)).digest("hex").slice(0, 16)}… ${(readFileSync(dwfWasmPath).length / 1024).toFixed(0)}KB → gzip ${(dwfGz.length / 1024).toFixed(0)}KB`)
console.log("✅ CAD 资产已生成到 src/assets/generated/")
