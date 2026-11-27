/**
 * 渲染适配器 —— @file-viewer/renderer-cad 封装
 *
 * 职责（REQUIREMENTS §5.4）：
 * - mountViewer 挂载（rendererMode: replace，仅注入 CAD 渲染器）
 * - 初始主题跟随宿主；30s 挂载超时；错误信息 → 降级类别
 * - setTheme（宿主主题联动，免重挂载）/ dispose（卸载清理）
 */
import { mountViewer } from "@file-viewer/core/browser"
import { cadRenderer } from "@file-viewer/renderer-cad"

import type { FileViewerOptions } from "@file-viewer/core"
import type { KmgrApi } from "kmgr-api"
import { getHostTheme, applyViewerThemeBridge } from "../host-theme"
import { t, getViewerLocale } from "../strings"
import { extOf, type CadFormatFamily } from "../format"
import { acquireCadBlobAssets, type CadBlobAssets } from "./cad-assets"
import { installCadShellUi } from "./cad-css"

const RENDERERS = [
  // renderer-cad 的 FileRenderHandler 收窄为 HTMLDivElement，与 core 的
  // FileViewerRendererPluginInput<...HTMLElement> 存在方差问题（TS 只读协变限制）；
  // 运行时行为等价（宿主容器即 div），经 unknown 收敛类型。
  cadRenderer,
] as unknown as FileViewerOptions["renderers"]

/** 导出接线上下文（REQUIREMENTS §10：PNG/JPEG → GeWu exports/ 导出整合） */
export interface CadExportContext {
  /** 当前打开文件的 kmgr 路径（exports 目录推导基准，沿用 plugin-export 惯例） */
  path: string
  kmgr: KmgrApi
  /** 事件发射（toast 反馈） */
  emit: (event: string, payload?: unknown) => void
}

export interface RenderRequest {
  family: CadFormatFamily
  bytes: Uint8Array
  fileName: string
  container: HTMLElement
  /** 导出接线（缺省或宿主无 writeFileBytes 时隐藏导出按钮，避免死按钮） */
  export?: CadExportContext
}

export interface RenderSummary {
  statusText?: string
}

export type RenderFailure = { level: "error"; kind: "corrupt" | "internal" | "not-supported" | "old-version" }

/** 挂载超时（毫秒） */
const MOUNT_TIMEOUT_MS = 30_000

/** 从 viewer 错误信息推断降级类别（导出供单测；分类规则见 REQUIREMENTS §5.4） */
export function classifyError(err: unknown): RenderFailure {
  const msg = String(err)
  if (/unsupported|not[- ]supported/i.test(msg)) return { level: "error", kind: "not-supported" }
  if (/version|AC10/i.test(msg)) return { level: "error", kind: "old-version" }
  if (/password|encrypt|corrupt|invalid|parse|bad|malformed/i.test(msg)) {
    return { level: "error", kind: "corrupt" }
  }
  return { level: "error", kind: "internal" }
}

/** 当前挂载的控制器（null = 未渲染） */
type ViewerController = { destroy(): void } | null

// ======================== 导出接线（REQUIREMENTS §10） ========================

/**
 * 在 viewer Shadow DOM 捕获阶段截获上游的 blob 锚点下载，改写为 GeWu 导出。
 *
 * 上游 PNG/JPEG 流程：点击 → 画布快照 → 点击 `a[download]`（blob: href）触发浏览器
 * 下载——在 GeWu 中静默失效。本拦截不依赖上游内部 API（captureFileViewerCadCanvas
 * 的 viewer 闭包不可达），锚点为公开 DOM 契约，随上游版本演进的风险最低；
 * CSS 过渡级约束（版本守卫/CONTRACT 记录）见 REQUIREMENTS §10。
 */
function wireExportInterceptor(container: HTMLElement, exp: CadExportContext, fileName: string): void {
  const host = findShadowHost(container)
  const root = host?.shadowRoot
  if (!root) return
  const onClick = (evt: Event) => {
    // ShadowRoot 的 addEventListener 事件映射为 Event，此处运行时必为点击事件
    const e = evt as MouseEvent
    const anchor = (e.target as Element | null)?.closest?.("a[href][download]") as HTMLAnchorElement | null
    if (!anchor || !anchor.href.startsWith("blob:")) return
    e.preventDefault()
    e.stopImmediatePropagation()
    void exportAnchorBlob(anchor, exp, fileName)
  }
  root.addEventListener("click", onClick, true)
}

/** 定位 mountViewer 生成的 Shadow 宿主（替换传入容器元素，成为其父级的子节点） */
function findShadowHost(container: HTMLElement): HTMLElement | null {
  const parent = container.parentElement
  if (!parent) return null
  for (const el of Array.from(parent.children)) {
    const he = el as HTMLElement
    if (he.shadowRoot?.querySelector?.(".cad-shell")) return he
  }
  return null
}

/** 锚点 blob → GeWu 导出惯例落盘 + toast 反馈 */
async function exportAnchorBlob(anchor: HTMLAnchorElement, exp: CadExportContext, fileName: string): Promise<void> {
  try {
    const blob = await (await fetch(anchor.href)).blob()
    const ext = exportExt(anchor.download, blob.type)
    if (!ext) throw new Error(`unsupported ${blob.type || "unknown"}`)
    const suggested = anchor.download || fileName
    const base = stripExt(baseName(suggested)) || baseName(fileName)
    const dir = await resolveExportsDir(exp)
    await exp.kmgr.createDirectory(dir)
    const out = `${dir}/${base}.${ext}`
    await exp.kmgr.writeFileBytes(out, await blobToBase64(blob))
    exp.emit("toast:show", { type: "success", message: t("dwg-viewer.export.done", { name: `${base}.${ext}` }) })
  } catch (err) {
    exp.emit("toast:show", { type: "error", message: t("dwg-viewer.export.failed", { reason: String(err).slice(0, 60) }) })
  }
}

/** exports 目录推导——沿用 plugin-export/resolveExportPath.ts 惯例：
 *  .pack 内文件 → <pkgAbs>/exports/；独立文件 → 同级 exports/
 *  （导出供单测：GeWu 导出目录惯例是导出链路的核心纯逻辑） */
export async function resolveExportsDir(exp: CadExportContext): Promise<string> {
  try {
    const resolved = await exp.kmgr.resolveFilePackage(exp.path)
    const uuid = resolved?.package?.uuid
    if (uuid) {
      const pkgAbs = await exp.kmgr.getPackageAbsPath(uuid)
      if (pkgAbs) return `${pkgAbs.replace(/\\/g, "/")}/exports`
    }
  } catch {
    /* 非 .pack 成员或解析失败 → 走独立文件路径 */
  }
  return `${dirname(exp.path).replace(/\\/g, "/")}/exports`
}

/** 导出格式判定（导出供单测）：锚点名优先，MIME 兜底；jpg 归一为 jpeg */
export function exportExt(downloadName: string, mime: string): string | null {
  const m = /\.([a-z0-9]+)$/i.exec(downloadName)?.[1]?.toLowerCase()
  if (m === "png" || m === "jpg" || m === "jpeg") return m === "jpg" ? "jpeg" : m
  if (mime === "image/png") return "png"
  if (mime === "image/jpeg") return "jpeg"
  return null
}

function dirname(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"))
  return i > 0 ? p.slice(0, i) : p
}

function baseName(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"))
  return i >= 0 ? p.slice(i + 1) : p
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, "")
}

/** Blob → 纯 base64（write_file_bytes 期望，无 data: 前缀） */
/** Blob → 纯 base64（write_file_bytes 期望，无 data: 前缀；导出供单测） */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const s = String(reader.result)
      resolve(s.slice(s.indexOf(",") + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error("read-failed"))
    reader.readAsDataURL(blob)
  })
}

/** 渲染适配器 —— 每次调用 render 创建一个 viewer 实例；调用方保证串行使用 */
export interface RenderAdapter {
  /** 渲染到容器。resolve 表示渲染完成；reject RenderFailure */
  render(req: RenderRequest): Promise<RenderSummary>
  /** 实时切换 viewer 主题（宿主主题联动；渲染完成后调用） */
  setTheme(theme: "light" | "dark"): void
  /** 销毁 viewer 实例、清空容器 DOM（切换文件/卸载时调用） */
  dispose(): void
}

const adapters = new Map<CadFormatFamily, RenderAdapter>()

/** 获取格式族对应的适配器（每族一个实例；调用方保证串行使用） */
export function getAdapter(family: CadFormatFamily): RenderAdapter {
  const existing = adapters.get(family)
  if (existing) return existing

  let controller: ViewerController = null
  let container: HTMLElement | null = null
  let assets: CadBlobAssets | null = null

  const adapter: RenderAdapter = {
    async render(req: RenderRequest): Promise<RenderSummary> {
      container = req.container
      // 运行时资产注入（worker/wasm/glue → Blob URL；首次含 wasm 解压，多实例共享缓存）
      try {
        assets = await acquireCadBlobAssets()
      } catch {
        throw { level: "error", kind: "internal" } satisfies RenderFailure
      }
      const cadAssets = assets
      const theme = getHostTheme()
      // 导出能力探测：宿主 kmgr-api 无 writeFileBytes 时隐藏 PNG/JPEG（老版本宿主点了没反应）
      const canExport = typeof req.export?.kmgr?.writeFileBytes === "function"
      return new Promise<RenderSummary>((resolve, reject) => {
        let settled = false
        const finish = (fn: () => void) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          fn()
        }

        const timer = setTimeout(() => {
          finish(() => {
            adapter.dispose()
            reject({ level: "error", kind: "internal" } satisfies RenderFailure)
          })
        }, MOUNT_TIMEOUT_MS)

        try {
          const bytes = req.bytes
          const buf = new ArrayBuffer(bytes.byteLength)
          new Uint8Array(buf).set(bytes)
          controller = mountViewer(
            req.container,
            {
              buffer: buf,
              filename: req.fileName,
              onStateChange: (state: { error?: unknown }) => {
                if (state?.error) {
                  const fail = classifyError(state.error)
                  finish(() => {
                    adapter.dispose()
                    reject(fail)
                  })
                }
              },
              options: {
                rendererMode: "replace",
                builtinRenderers: "none",
                renderers: RENDERERS,
                locale: getViewerLocale(),
                // ui-guidelines.md §3：复杂查看器工具栏须对齐宿主紧凑工具栏
                ui: { density: "compact" },
                // 工具栏裁剪（M0 决策 + UI 评估 P0）：v0.1 只读预览
                // - download/exportHtml：GeWu 桌面场景无消费路径（导出语义由本插件接管）
                // - theme：已与宿主主题联动，双入口会导致状态不同步
                // - print：M0 明确 v0.1 不做打印；zoom：与 cad 工具栏缩放重复（core 头部胶囊裁掉）
                toolbar: { download: false, exportHtml: false, theme: false, print: false, zoom: false },
                // 初始主题跟随宿主（<html data-theme>）；运行时联动走 setTheme
                // （CAD 渲染器自带 [data-viewer-theme='dark'] 暗色样式，theme 选项直接生效）
                theme,
                // 运行时资产 Blob 注入（发布 ZIP 只含单文件，见 cad-assets.ts）
                cad: {
                  workerUrl: cadAssets.workerUrl,
                  wasmPath: cadAssets.wasmPath,
                  // DWF 渲染 wasm（M9；dwf/dwfx 时 renderer 内部路由 DwfLoader 消费）
                  dwfWasmUrl: cadAssets.dwfWasmUrl,
                  // 初始色彩模式跟随宿主主题（UI 评估 P2：浅色宿主配黑画布视觉断裂）
                  // 浅色→黑白（白底线稿），深色→彩色（'source'，黑底）；用户仍可经工具栏切换。
                  // 3D 族默认彩色（用户确认 2026-11-27）：DWFx（OPC 容器，.dwfx）
                  // 的 w3d-model 在黑白模式下呈纯黑实体，故默认 source；
                  // classic DWF（.dwf）保持黑白线稿语义
                  colorMode:
                    theme === "dark" || (req.family === "dwf" && extOf(req.fileName) === ".dwfx")
                      ? "source"
                      : "monochrome",
                  ...(canExport ? {} : { showImageExport: false }),
                },
                hooks: {
                  onLoadComplete: (ctx: { duration?: number }) => {
                    // shell 已挂载 → 应用宿主主题令牌桥接（CAD 渲染器为空操作，office 系渲染器受益）
                    applyViewerThemeBridge(req.container)
                    // GeWu 界面对齐：样式覆盖 + 面板默认收起（REQUIREMENTS §10 UI 评估）
                    const host = findShadowHost(req.container)
                    if (host?.shadowRoot) {
                      installCadShellUi(host.shadowRoot, {
                        // DWF 引擎无图层数据 → 不注入图层开关（面板空壳）
                        layers: req.family === "dwf" ? null : t("dwg-viewer.panel.layers"),
                        inspector: t("dwg-viewer.panel.inspector"),
                      })
                    }
                    // PNG/JPEG 按钮点击 → 上游走 blob 锚点下载（GeWu 中静默失效）
                    // → 在 Shadow DOM 捕获阶段截获，改写为 GeWu exports/ 导出
                    if (canExport && req.export) {
                      wireExportInterceptor(req.container, req.export, req.fileName)
                    }
                    const ms = typeof ctx?.duration === "number" ? Math.round(ctx.duration) : undefined
                    finish(() =>
                      resolve({
                        statusText:
                          ms !== undefined
                            ? t("dwg-viewer.status.openedMs", { ms })
                            : t("dwg-viewer.status.opened"),
                      }),
                    )
                  },
                },
              },
            },
            { onError: (err: unknown) => finish(() => reject(classifyError(err))) },
          )
        } catch (err) {
          finish(() => reject(classifyError(err)))
        }
      })
    },
    setTheme(theme: "light" | "dark"): void {
      if (!controller) return
      try {
        // mountViewer 返回 ViewerController，getApi() 即 FileViewerInstance
        const api = (controller as unknown as {
          getApi(): { updateOptions?: (o: Partial<FileViewerOptions>) => void } | null
        }).getApi()
        api?.updateOptions?.({ theme })
        // updateOptions 可能重建 shell → 重新应用令牌桥接
        if (container) applyViewerThemeBridge(container)
      } catch {
        /* 主题联动失败不致命，保留当前主题 */
      }
    },
    dispose(): void {
      if (controller) {
        try {
          controller.destroy()
        } catch {
          /* destroy 失败不致命：文件切换场景必须继续 */
        }
        controller = null
      }
      if (container) {
        // mountViewer 会替换容器元素（宿主 div 出现在父级），此处的 replaceChildren
        // 仅作兜底；真实清理依赖 destroy() + React 侧重挂载
        container.replaceChildren()
        container = null
      }
      if (assets) {
        try {
          assets.dispose()
        } catch {
          /* 资产释放失败不致命 */
        }
        assets = null
      }
    },
  }

  adapters.set(family, adapter)
  return adapter
}
