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
import { getHostTheme, applyViewerThemeBridge } from "../host-theme"
import { t, getViewerLocale } from "../strings"
import type { CadFormatFamily } from "../format"
import { acquireCadBlobAssets, type CadBlobAssets } from "./cad-assets"

const RENDERERS = [
  // renderer-cad 的 FileRenderHandler 收窄为 HTMLDivElement，与 core 的
  // FileViewerRendererPluginInput<...HTMLElement> 存在方差问题（TS 只读协变限制）；
  // 运行时行为等价（宿主容器即 div），经 unknown 收敛类型。
  cadRenderer,
] as unknown as FileViewerOptions["renderers"]

export interface RenderRequest {
  family: CadFormatFamily
  bytes: Uint8Array
  fileName: string
  container: HTMLElement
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
                // 工具栏裁剪（M0 决策）：v0.1 只读预览，无打印/下载导出语义
                // - download/exportHtml：GeWu 桌面场景无消费路径
                // - theme：已与宿主主题联动，双入口会导致状态不同步
                toolbar: { download: false, exportHtml: false, theme: false },
                // 初始主题跟随宿主（<html data-theme>）；运行时联动走 setTheme
                // （CAD 渲染器自带 [data-viewer-theme='dark'] 暗色样式，theme 选项直接生效）
                theme: getHostTheme(),
                // 运行时资产 Blob 注入（发布 ZIP 只含单文件，见 cad-assets.ts）
                cad: { workerUrl: cadAssets.workerUrl, wasmPath: cadAssets.wasmPath },
                hooks: {
                  onLoadComplete: (ctx: { duration?: number }) => {
                    // shell 已挂载 → 应用宿主主题令牌桥接（CAD 渲染器为空操作，office 系渲染器受益）
                    applyViewerThemeBridge(req.container)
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
