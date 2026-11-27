/**
 * 格式识别与约束（纯函数，无渲染库依赖）
 *
 * 路由依据是扩展名（宿主按 preferredExtensions 路由），插件内做二次校验：
 * 1. 扩展名 → 格式族映射
 * 2. 文件大小上限（DWG 100MB / DXF 50MB——DXF 逐行文本内存放大率高，从严；DWF 50MB）
 * 3. 魔数校验（防止"改名的错误文件"被硬渲染）
 */

/** 格式族 */
export type CadFormatFamily = "dwg" | "dxf" | "dwf"

/** 扩展名 → 格式族。键必须小写、带点 */
const FORMAT_BY_EXT: Readonly<Record<string, CadFormatFamily>> = {
  ".dwg": "dwg",
  ".dxf": "dxf",
  ".dwf": "dwf",
  ".dwfx": "dwf",
}

/** 宿主路由声明用扩展名清单（旧契约 preferredExtensions） */
export const PREFERRED_EXTENSIONS: string[] = Object.keys(FORMAT_BY_EXT)

/** 文件大小上限（字节）——与 manifest documentTypes.maxFileSize 保持一致 */
export const MAX_FILE_SIZE: Readonly<Record<CadFormatFamily, number>> = {
  dwg: 100_000_000,
  dxf: 50_000_000,
  dwf: 50_000_000,
}

/**
 * DWG 版本头：文件前 6 字节为 ASCII 版本码（"AC10xx"）。
 * LibreDWG 支持范围（M0 决策记录）：R13(AC1012) 起至 2018+(AC1032)。
 * 更早版本（R11/12 及以下）不在支持范围，明确拒绝。
 */
const DWG_VERSIONS: readonly string[] = [
  "AC1012", // R13
  "AC1014", // R14
  "AC1015", // R2000
  "AC1018", // R2004
  "AC1021", // R2006
  "AC1024", // R2007
  "AC1027", // R2010
  "AC1032", // R2013 及以后（2018 与 2013 同版号）
]

/** 二进制 DXF 哨兵（文本形态前面） */
const BINARY_DXF_SENTINEL = "AutoCAD Binary DXF\r\n\u001a\u0000"

/** 魔数校验结果 */
export type MagicCheckResult =
  | { ok: true; container: "dwg" | "dxf" | "dwf"; version?: string }
  | { ok: false; reason: "unknown" | "too-short" | "mismatch" | "unsupported-version" }

function asciiPrefix(bytes: Uint8Array, n: number): string {
  let s = ""
  for (let i = 0; i < n && i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return s
}

/** DXF 文本形态：首行应为组码 0，次行为 SECTION（允许行首空格与 CRLF/LF） */
function looksLikeTextDxf(bytes: Uint8Array): boolean {
  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.slice(0, 128))
    .trimStart()
  return /^0\s*[\r\n]+\s*SECTION/.test(head)
}

/** DWF 头签名（W3C WHIP 提案格式；DWF 6.x 起后面紧跟 ZIP 容器） */
const DWF_SIGNATURE = "(DWF V"
/** ZIP 魔数：DWFx（OPC/XPS 容器）或部分 DWF 6.x */
const DWF_ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const

function isZipMagic(bytes: Uint8Array): boolean {
  return bytes[0] === DWF_ZIP_MAGIC[0] && bytes[1] === DWF_ZIP_MAGIC[1] && bytes[2] === DWF_ZIP_MAGIC[2] && bytes[3] === DWF_ZIP_MAGIC[3]
}

/**
 * 校验文件魔数。
 * .dwg：前 6 字节必须是已知 AC10xx 版本码；
 * .dxf：二进制 DXF 哨兵，或文本形态 "0\nSECTION"；
 * .dwf/.dwfx：`(DWF V` 头签名（DWF 全版本），或 ZIP 容器（DWFx/DWF 6.x OPC）。
 */
export function checkMagic(family: CadFormatFamily, bytes: Uint8Array): MagicCheckResult {
  if (bytes.length < 16) return { ok: false, reason: "too-short" }
  const version = asciiPrefix(bytes, 6)

  if (family === "dwg") {
    if (!version.startsWith("AC10")) {
      // DXF 改名成 .dwg 或完全无关文件
      return { ok: false, reason: looksLikeTextDxf(bytes) ? "mismatch" : "unknown" }
    }
    if (!DWG_VERSIONS.includes(version)) return { ok: false, reason: "unsupported-version" }
    return { ok: true, container: "dwg", version }
  }

  if (family === "dwf") {
    const sig = asciiPrefix(bytes, 6)
    if (sig === DWF_SIGNATURE) return { ok: true, container: "dwf", version: asciiPrefix(bytes, 12) }
    if (isZipMagic(bytes)) return { ok: true, container: "dwf", version: "dwfx-opc" }
    return { ok: false, reason: "unknown" }
  }

  // family === "dxf"
  if (asciiPrefix(bytes, 22) === BINARY_DXF_SENTINEL) return { ok: true, container: "dxf", version: "binary" }
  if (version.startsWith("AC10")) {
    // DWG 改名成 .dxf
    return { ok: false, reason: "mismatch" }
  }
  if (looksLikeTextDxf(bytes)) return { ok: true, container: "dxf" }
  return { ok: false, reason: "unknown" }
}

/** 扩展名 → 格式族；不支持返回 null */
export function formatForExt(ext: string): CadFormatFamily | null {
  return FORMAT_BY_EXT[ext.toLowerCase()] ?? null
}

/** 扩展名是否受支持 */
export function isSupportedExt(ext: string): boolean {
  return formatForExt(ext) !== null
}

/** 从路径提取小写扩展名（含点），无扩展名返回 "" */
export function extOf(path: string): string {
  const i = path.lastIndexOf(".")
  return i < 0 ? "" : path.slice(i).toLowerCase()
}

/** 文件大小是否超限 */
export function isOversize(family: CadFormatFamily, sizeBytes: number): boolean {
  return sizeBytes > MAX_FILE_SIZE[family]
}

/** 字节数的人类可读表示（错误提示用） */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** file:open 载荷中预载内容的形态 */
export type OpenPayloadContent = string | Uint8Array | undefined

/** 判定预载内容是否为可用的二进制（本插件唯一可接受的形态） */
export function isUsableBinary(content: OpenPayloadContent): content is Uint8Array {
  return content instanceof Uint8Array
}
