/**
 * UI 文案（中英双语键值；v1 以中文为准）
 * 键命名参考宿主 i18n 规范：插件前缀 + 语义段
 */

export const zh = {
  "dwg-viewer.title": "CAD 图纸查看器",
  "dwg-viewer.loading": "正在解析图纸…",
  "dwg-viewer.fidelity.dwg": "结构化预览（LibreDWG）：复杂块 / XREF / 字体可能有差异",
  "dwg-viewer.fidelity.dxf": "结构化预览（DXF）：显示效果可能与 AutoCAD 有差异",
  "dwg-viewer.fidelity.dwf": "结构化预览（DWF/DWFx）：显示效果可能与 Autodesk Design Review 有差异",
  "dwg-viewer.fidelity.dismiss": "不再显示",
  "dwg-viewer.export.done": "已导出：{name}（可在导出管理面板查看）",
  "dwg-viewer.export.failed": "导出失败：{reason}",
  "dwg-viewer.panel.layers": "图层",
  "dwg-viewer.panel.inspector": "结构",
  "dwg-viewer.error.title": "无法预览此文件",
  "dwg-viewer.error.mismatch": "文件内容与扩展名不符：这是伪装成 CAD 图纸的其他文件。",
  "dwg-viewer.error.corrupt": "文件结构损坏或不受支持，无法解析。建议在 AutoCAD 中确认可打开后另存。",
  "dwg-viewer.error.unknown": "文件不是有效的 DWG/DXF 图纸格式。",
  "dwg-viewer.error.old-version": "DWG 版本过旧（R12 及更早），当前解析器不支持。请在 AutoCAD 中另存为新版本。",
  "dwg-viewer.error.oversize": "文件超过预览上限（{limit}），已停止解析。实际大小：{size}。",
  "dwg-viewer.error.not-supported": "该格式暂不支持预览。",
  "dwg-viewer.error.content-type": "未获取到文件二进制内容（预载缺失且读取失败）。",
  "dwg-viewer.error.internal": "解析过程中发生内部错误，已记录日志。",
  "dwg-viewer.status.idle": "-",
  "dwg-viewer.status.opened": "已打开",
  "dwg-viewer.status.openedMs": "已打开 · {ms}ms",
} as const

export type StringKey = keyof typeof zh
export type Strings = Record<StringKey, string>

export const en: Strings = {
  "dwg-viewer.title": "CAD Drawing Viewer",
  "dwg-viewer.loading": "Parsing drawing…",
  "dwg-viewer.fidelity.dwg": "Structured preview via LibreDWG: complex blocks, external references (XREF) and custom fonts may differ from AutoCAD.",
  "dwg-viewer.fidelity.dxf": "Structured preview via DXF exchange format; rendering may differ from AutoCAD.",
  "dwg-viewer.fidelity.dwf": "Structured preview via DWF/DWFx; rendering may differ from Autodesk Design Review.",
  "dwg-viewer.fidelity.dismiss": "Don't show again",
  "dwg-viewer.export.done": "Exported: {name} (see the Exports panel)",
  "dwg-viewer.export.failed": "Export failed: {reason}",
  "dwg-viewer.panel.layers": "Layers",
  "dwg-viewer.panel.inspector": "Structure",
  "dwg-viewer.error.title": "Cannot preview this file",
  "dwg-viewer.error.mismatch": "Content does not match the extension: this is another file disguised as a CAD drawing.",
  "dwg-viewer.error.corrupt": "The file is corrupt or unsupported and cannot be parsed. Verify it opens in AutoCAD and re-save.",
  "dwg-viewer.error.unknown": "The file is not a valid DWG/DXF drawing.",
  "dwg-viewer.error.old-version": "DWG version is too old (R12 or earlier); the parser does not support it. Re-save in a newer AutoCAD version.",
  "dwg-viewer.error.oversize": "File exceeds the preview limit ({limit}); parsing stopped. Actual size: {size}.",
  "dwg-viewer.error.not-supported": "This format is not supported for preview.",
  "dwg-viewer.error.content-type": "No binary content available (preload missing and read failed).",
  "dwg-viewer.error.internal": "An internal error occurred during parsing; it has been logged.",
  "dwg-viewer.status.idle": "-",
  "dwg-viewer.status.opened": "Opened",
  "dwg-viewer.status.openedMs": "Opened · {ms}ms",
}

const TABLES: Record<string, Strings> = { zh, en }

/**
 * 宿主语言检测（ui-guidelines.md §6）：
 * 优先 <html lang>（宿主 I18nProvider 同步），缺失时回退浏览器语言。
 * 每次调用实时读取——每次 file:open 渲染都会重挂载，天然满足"重开后使用正确语言"。
 */
export function getHostLang(): "zh" | "en" {
  const raw =
    (typeof document !== "undefined" ? document.documentElement.lang : "") ||
    (typeof navigator !== "undefined" ? navigator.language : "") ||
    ""
  return raw.toLowerCase().startsWith("en") ? "en" : "zh"
}

/** viewer 渲染器 locale（同源检测；禁止固定 locale —— ui-guidelines.md §6） */
export function getViewerLocale(): "zh-CN" | "en-US" {
  return getHostLang() === "en" ? "en-US" : "zh-CN"
}

/** 取文案并做 {var} 插值。语言默认跟随宿主（ui-guidelines.md §6） */
export function t(key: StringKey, vars?: Record<string, string | number>, lang = getHostLang()): string {
  const table = TABLES[lang] ?? zh
  let s: string = table[key]
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.replaceAll(`{${k}}`, String(v))
    }
  }
  return s
}
