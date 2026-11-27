/**
 * CAD 运行时资产 Blob 注入（M2 spike 定稿方案，见 docs/renderer-evaluation.md）
 *
 * 发布 ZIP 只含 index.js + manifest.json，无法携带运行时资产文件；GeWu 的
 * blob: 插件环境也无 HTTP 路径可服务 /wasm/*。因此构建期把 3 个资产内联进
 * bundle（scripts/prepare-cad-assets.mjs），运行时转 Blob URL 注入：
 *
 * - worker：源文本 → 3 锚点 patch（wasmPath 的目录语义在 blob: 下失效）→ Blob URL
 * - glue：源文本 → Blob URL（worker 内动态 import）
 * - wasm：gzip+base64 → DecompressionStream 解压 → Blob URL
 *
 * patch 属于对 AGPL 上游的运行时修改，随完整源码分发（AGPL 义务满足）。
 */
import { CAD_WORKER_SRC } from "../assets/generated/cad-worker"
import { CAD_GLUE_SRC } from "../assets/generated/cad-glue"
import { CAD_WASM_GZIP_BASE64 } from "../assets/generated/cad-wasm"
import { CAD_DWF_WASM_GZIP_BASE64 } from "../assets/generated/cad-dwf-wasm"

/** worker 文本 patch 锚点——与 prepare-cad-assets.mjs 保持一致（构建期已校验命中次数） */
const PATCH_NEEDLES: ReadonlyArray<readonly [string, string]> = [
  [
    'function Ce(t){return new URL("libredwg-web.wasm",Oe(t)).href}',
    "function Ce(t){return self.__CAD_WASM_URL__}",
  ],
  ["locateFile:E=>new URL(E,Oe(n)).href", "locateFile:E=>self.__CAD_GLUE_URL__"],
  ["await ae({locateFile:e=>`${n}/${e}`})", "await ae({locateFile:e=>self.__CAD_GLUE_URL__})"],
]

/** base64 → Uint8Array（无 atob 依赖，供 DecompressionStream 消费） */
function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

/** gzip 解压（Chromium 内建 DecompressionStream；失败即环境异常，抛给降级链） */
async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("gzip")
  const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(ds)
  const buf = await new Response(stream).arrayBuffer()
  return new Uint8Array(buf)
}

export interface CadBlobAssets {
  /** worker Blob URL（已 patch） */
  workerUrl: string
  /** wasm Blob URL（作为 options.cad.wasmPath 传入；patch 后 worker 直接 fetch 它） */
  wasmPath: string
  /** DWF 渲染 wasm Blob URL（options.cad.dwfWasmUrl，M9；dwf/dwfx 打开时由 renderer 内部消费） */
  dwfWasmUrl: string
  /** 释放全部 Blob URL（卸载时调用，避免内存泄漏） */
  dispose(): void
}

/** 已创建的注入资产（模块级缓存：多实例共享同一组 Blob URL，卸载计数管理） */
let cached: CadBlobAssets | null = null
let refCount = 0

/** 创建（或复用）CAD 资产注入组。首次调用涉及 wasm 解压（≈2MB gzip），后续复用 */
export async function acquireCadBlobAssets(): Promise<CadBlobAssets> {
  if (cached) {
    refCount++
    return cached
  }
  const wasmBytes = await gunzip(base64ToBytes(CAD_WASM_GZIP_BASE64))
  const dwfWasmBytes = await gunzip(base64ToBytes(CAD_DWF_WASM_GZIP_BASE64))
  const glueUrl = URL.createObjectURL(new Blob([CAD_GLUE_SRC], { type: "text/javascript" }))
  const wasmUrl = URL.createObjectURL(new Blob([wasmBytes as unknown as BlobPart], { type: "application/wasm" }))
  const dwfWasmUrl = URL.createObjectURL(new Blob([dwfWasmBytes as unknown as BlobPart], { type: "application/wasm" }))

  let patched = CAD_WORKER_SRC
  for (const [needle, replacement] of PATCH_NEEDLES) {
    const count = patched.split(needle).length - 1
    if (count !== 1) throw new Error(`CAD worker patch 锚点异常（命中 ${count} 次）`)
    patched = patched.replace(needle, replacement)
  }
  const prelude = `self.__CAD_GLUE_URL__=${JSON.stringify(glueUrl)};self.__CAD_WASM_URL__=${JSON.stringify(wasmUrl)};`
  const workerUrl = URL.createObjectURL(new Blob([prelude + patched], { type: "text/javascript" }))

  cached = {
    workerUrl,
    wasmPath: wasmUrl,
    dwfWasmUrl,
    dispose() {
      refCount--
      if (refCount > 0 || !cached) return
      URL.revokeObjectURL(workerUrl)
      URL.revokeObjectURL(glueUrl)
      URL.revokeObjectURL(wasmUrl)
      URL.revokeObjectURL(dwfWasmUrl)
      cached = null
    },
  }
  refCount = 1
  return cached
}
