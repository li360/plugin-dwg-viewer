/**
 * 渲染封装层（loader）单测 —— REQUIREMENTS §6.1 第 3/4 项 + M4 补齐（对齐 office 插件 27 项基线）：
 * - 降级决策函数（classifyError 各错误类型 → 降级类别）
 * - 渲染库封装层 mock：解析成功 / 抛错 / 状态错误 / 超时 / dispose 清理
 * - CAD 特有：Blob 资产注入失败降级、导出能力探测、色彩模式默认值、
 *   GeWu 导出目录惯例（resolveExportsDir）与导出工具函数
 *
 * 说明：导出拦截（wireExportInterceptor）与面板开关安装依赖真实 Shadow DOM，
 * 由 §6.3 宿主端到端场景覆盖；此处测纯逻辑与封装层契约。
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import { mountViewer } from "@file-viewer/core/browser"

vi.mock("@file-viewer/core/browser", () => ({ mountViewer: vi.fn() }))
vi.mock("@file-viewer/renderer-cad", () => ({ cadRenderer: { id: "cad" } }))
vi.mock("../src/loaders/cad-assets", () => ({
  acquireCadBlobAssets: vi.fn(),
}))
vi.mock("../src/host-theme", () => ({
  getHostTheme: vi.fn(() => "light"),
  applyViewerThemeBridge: vi.fn(),
}))
vi.mock("../src/loaders/cad-css", () => ({ installCadShellUi: vi.fn() }))

import { acquireCadBlobAssets } from "../src/loaders/cad-assets"
import { getHostTheme } from "../src/host-theme"
import { classifyError, getAdapter, exportExt, resolveExportsDir, type CadExportContext, type RenderFailure } from "../src/loaders/loader"
import type { KmgrApi } from "kmgr-api"

const mockedMount = vi.mocked(mountViewer)
const mockedAssets = vi.mocked(acquireCadBlobAssets)
const mockedTheme = vi.mocked(getHostTheme)

/** mountViewer 被调用后捕获到的回调集合（用于模拟 viewer 行为） */
interface CapturedHooks {
  onLoadComplete: (ctx: { duration?: number }) => void
  onStateChange: (state: unknown) => void
  onError: (err: unknown) => void
}

let hooks: CapturedHooks | null
let destroySpy: ReturnType<typeof vi.fn>
let replaceChildrenSpy: ReturnType<typeof vi.fn>

function fakeContainer(): HTMLElement {
  replaceChildrenSpy = vi.fn()
  // node 环境无 DOM；loader 只用到 shadowRoot（可选）与 replaceChildren
  return { shadowRoot: undefined, replaceChildren: replaceChildrenSpy } as unknown as HTMLElement
}

function makeRequest(exportCtx?: CadExportContext) {
  return {
    family: "dwg" as const,
    bytes: new Uint8Array([0x41, 0x43, 0x31, 0x30]),
    fileName: "样例.dwg",
    container: fakeContainer(),
    ...(exportCtx ? { export: exportCtx } : {}),
  }
}

/** 假 Blob 资产（dispose 可断言） */
function fakeAssets() {
  const dispose = vi.fn()
  return { workerUrl: "blob:worker", wasmPath: "blob:wasm", dwfWasmUrl: "blob:dwf-wasm", dispose }
}

/**
 * flush 资产获取（render 在 await acquireCadBlobAssets 之后才调用 mountViewer；
 * office 无此步——其 mountViewer 同步调用，dwg 的 Blob 资产管线多一个 await）
 */
const tick = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  hooks = null
  destroySpy = vi.fn()
  mockedMount.mockReset()
  mockedAssets.mockReset()
  mockedAssets.mockResolvedValue(fakeAssets() as never)
  mockedTheme.mockReturnValue("light")
  mockedMount.mockImplementation(((container: HTMLElement, opts: never, core: never) => {
    const o = opts as {
      onStateChange: (s: unknown) => void
      options: { hooks: { onLoadComplete: (ctx: { duration?: number }) => void } }
    }
    const c = core as { onError: (err: unknown) => void }
    hooks = { onLoadComplete: o.options.hooks.onLoadComplete, onStateChange: o.onStateChange, onError: c.onError }
    return { destroy: destroySpy } as unknown as ReturnType<typeof mountViewer>
  }) as typeof mountViewer)
})

describe("classifyError（降级决策）", () => {
  it("unsupported/not-supported → not-supported", () => {
    expect(classifyError(new Error("unsupported format"))).toEqual({ level: "error", kind: "not-supported" })
    expect(classifyError(new Error("not supported entity"))).toEqual({ level: "error", kind: "not-supported" })
  })
  it("version/AC10 → old-version（CAD 特有：老版本 DWG）", () => {
    // 注意：信息含 "unsupported" 会先命中 not-supported（分类顺序优先）
    expect(classifyError(new Error("legacy AC1009 file"))).toEqual({ level: "error", kind: "old-version" })
  })
  it("password/encrypt/corrupt/invalid/parse → corrupt", () => {
    for (const msg of ["password required", "encrypted file", "corrupt header", "invalid CFB", "parse error"]) {
      expect(classifyError(new Error(msg))).toEqual({ level: "error", kind: "corrupt" })
    }
  })
  it("其他错误 → internal", () => {
    expect(classifyError(new Error("boom"))).toEqual({ level: "error", kind: "internal" })
  })
  it("null/undefined → internal", () => {
    expect(classifyError(null)).toEqual({ level: "error", kind: "internal" })
    expect(classifyError(undefined)).toEqual({ level: "error", kind: "internal" })
  })
})

describe("getAdapter.render（封装层 mock）", () => {
  it("解析成功：onLoadComplete 触发 resolve，携带耗时文案；file 以独立 ArrayBuffer 传入", async () => {
    const adapter = getAdapter("dwg")
    const req = makeRequest()
    const bytes = req.bytes
    const promise = adapter.render(req)
    await tick()
    expect(hooks).not.toBeNull()
    hooks!.onLoadComplete({ duration: 123.4 })
    const summary = await promise
    expect(summary.statusText).toContain("123")
    const callArg = mockedMount.mock.calls[0][1] as { buffer: unknown }
    expect(callArg.buffer).toBeInstanceOf(ArrayBuffer)
    // 独立副本：不共享原 bytes 的缓冲
    expect(callArg.buffer).not.toBe(bytes.buffer)
  })

  it("无 duration 时 resolve 缺省文案", async () => {
    const adapter = getAdapter("dwg")
    const promise = adapter.render(makeRequest())
    await tick()
    hooks!.onLoadComplete({})
    const summary = await promise
    expect(summary.statusText).not.toContain("ms")
  })

  it("onError 抛错 → reject 并按信息分类（corrupt）", async () => {
    const adapter = getAdapter("dwg")
    const promise = adapter.render(makeRequest())
    await tick()
    hooks!.onError(new Error("password protected"))
    await expect(promise).rejects.toEqual({ level: "error", kind: "corrupt" } satisfies RenderFailure)
  })

  it("onError not-supported → reject not-supported", async () => {
    const adapter = getAdapter("dxf")
    const promise = adapter.render(makeRequest())
    await tick()
    hooks!.onError(new Error("unsupported"))
    await expect(promise).rejects.toEqual({ level: "error", kind: "not-supported" })
  })

  it("onStateChange 错误 → reject", async () => {
    const adapter = getAdapter("dwg")
    const promise = adapter.render(makeRequest())
    await tick()
    hooks!.onStateChange({ error: new Error("parse failed") })
    await expect(promise).rejects.toEqual({ level: "error", kind: "corrupt" })
  })

  it("resolve 后重复回调被忽略（settled 幂等）", async () => {
    const adapter = getAdapter("dwg")
    const promise = adapter.render(makeRequest())
    await tick()
    hooks!.onLoadComplete({ duration: 10 })
    await expect(promise).resolves.toBeDefined()
    hooks!.onError(new Error("late error"))
    await expect(promise).resolves.toBeDefined()
  })

  it("挂载超时（30s）→ reject internal 并触发 dispose", async () => {
    vi.useFakeTimers()
    try {
      const adapter = getAdapter("dwg")
      // 超时定时器必须在 fake timers 下排程（先 useFakeTimers 再 render）
      const promise = adapter.render(makeRequest())
      // flush 资产获取 microtask（fake timers 下不能用 setTimeout flush）
      for (let i = 0; i < 5; i++) await Promise.resolve()
      vi.advanceTimersByTime(30_000)
      await expect(promise).rejects.toEqual({ level: "error", kind: "internal" })
      expect(destroySpy).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it("Blob 资产注入失败 → reject internal（CAD 特有降级）", async () => {
    mockedAssets.mockRejectedValue(new Error("wasm missing"))
    const adapter = getAdapter("dwg")
    await expect(adapter.render(makeRequest())).rejects.toEqual({ level: "error", kind: "internal" })
    expect(mockedMount).not.toHaveBeenCalled()
  })
})

describe("CAD 选项接线（cad 选项契约）", () => {
  it("浅色宿主：色彩模式默认黑白；导出能力缺失时隐藏 PNG/JPEG", async () => {
    const adapter = getAdapter("dwg")
    const promise = adapter.render(makeRequest())
    await tick()
    const opts = (mockedMount.mock.calls[0][1] as unknown as { options: { cad: Record<string, unknown> } }).options
    expect(opts.cad.colorMode).toBe("monochrome")
    expect(opts.cad.showImageExport).toBe(false)
    hooks!.onLoadComplete({})
    await promise
  })

  it("深色宿主：色彩模式默认彩色（source）；有导出能力时不隐藏按钮", async () => {
    mockedTheme.mockReturnValue("dark")
    const kmgr = { writeFileBytes: vi.fn() } as unknown as KmgrApi
    const adapter = getAdapter("dwg")
    const promise = adapter.render(makeRequest({ path: "C:/x/图.dwg", kmgr, emit: vi.fn() }))
    await tick()
    const opts = (mockedMount.mock.calls[0][1] as unknown as { options: { cad: Record<string, unknown> } }).options
    expect(opts.cad.colorMode).toBe("source")
    expect("showImageExport" in opts.cad).toBe(false)
    hooks!.onLoadComplete({})
    await promise
  })

  it("DWFx（纯 OPC 容器）浅色宿主默认彩色（3D 族默认 source，用户确认 2026-11-27）", async () => {
    const adapter = getAdapter("dwf")
    const dwfxBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x02, 0x00, 0x08, 0x00, 0x78, 0x7c, 0x98, 0x44, 0x80, 0x50])
    const promise = adapter.render({ ...makeRequest(), family: "dwf", fileName: "robot-arm.dwfx", bytes: dwfxBytes })
    await tick()
    const call = mockedMount.mock.calls[mockedMount.mock.calls.length - 1]!
    const opts = (call[1] as unknown as { options: { cad: Record<string, unknown> } }).options
    expect(opts.cad.colorMode).toBe("source")
    expect(opts.cad.dwfWasmUrl).toBe("blob:dwf-wasm")
    hooks!.onLoadComplete({})
    await promise
  })

  it("classic DWF（(DWF V 头）浅色宿主保持黑白线稿语义", async () => {
    const adapter = getAdapter("dwf")
    const dwfBytes = new TextEncoder().encode("(DWF V06.00)PK\x03\x04-rest-of-file")
    const promise = adapter.render({ ...makeRequest(), family: "dwf", fileName: "blocks_and_tables.dwf", bytes: dwfBytes })
    await tick()
    const call = mockedMount.mock.calls[mockedMount.mock.calls.length - 1]!
    const opts = (call[1] as unknown as { options: { cad: Record<string, unknown> } }).options
    expect(opts.cad.colorMode).toBe("monochrome")
    hooks!.onLoadComplete({})
    await promise
  })
})

describe("getAdapter.dispose（卸载清理）", () => {
  it("dispose 调用 viewer destroy 并清空容器、释放 Blob 资产", async () => {
    const adapter = getAdapter("dwg")
    const promise = adapter.render(makeRequest())
    await tick()
    hooks!.onLoadComplete({ duration: 5 })
    await promise
    // adapter 跨用例缓存（adapters Map），取最近一次资产获取的实例
    const results = mockedAssets.mock.results
    const assets = (await results[results.length - 1]!.value) as { dispose: ReturnType<typeof vi.fn> }
    adapter.dispose()
    expect(destroySpy).toHaveBeenCalledTimes(1)
    expect(replaceChildrenSpy).toHaveBeenCalledTimes(1)
    expect(assets.dispose).toHaveBeenCalledTimes(1)
  })

  it("未 render 直接 dispose 不抛错", () => {
    const adapter = getAdapter("dwg")
    expect(() => adapter.dispose()).not.toThrow()
    expect(destroySpy).not.toHaveBeenCalled()
  })

  it("destroy 抛错被吞掉（切换文件场景不致命）", async () => {
    const adapter = getAdapter("dwg")
    const promise = adapter.render(makeRequest())
    await tick()
    hooks!.onLoadComplete({ duration: 5 })
    await promise
    destroySpy.mockImplementation(() => {
      throw new Error("destroy failed")
    })
    expect(() => adapter.dispose()).not.toThrow()
  })
})

describe("getAdapter.setTheme（主题联动）", () => {
  it("dispose 后调用 setTheme 静默跳过", () => {
    const adapter = getAdapter("dwg")
    adapter.dispose()
    expect(() => adapter.setTheme("dark")).not.toThrow()
  })
})

describe("resolveExportsDir（GeWu 导出目录惯例，REQUIREMENTS §9-2）", () => {
  const kmgrMock = (impl: Partial<KmgrApi>): KmgrApi => impl as KmgrApi

  it(".pack 内文件 → <pkgAbs>/exports/（反斜杠归一）", async () => {
    const kmgr = kmgrMock({
      resolveFilePackage: vi.fn().mockResolvedValue({ package: { uuid: "u1" } }),
      getPackageAbsPath: vi.fn().mockResolvedValue("D:\\packs\\abc"),
    })
    const dir = await resolveExportsDir({ path: "D:/packs/abc/图.dwg", kmgr, emit: vi.fn() })
    expect(dir).toBe("D:/packs/abc/exports")
  })

  it("非 .pack 成员（解析抛错）→ 同级 exports/", async () => {
    const kmgr = kmgrMock({
      resolveFilePackage: vi.fn().mockRejectedValue(new Error("not in pack")),
    })
    const dir = await resolveExportsDir({ path: "C:/Users/lilei/图.dwg", kmgr, emit: vi.fn() })
    expect(dir).toBe("C:/Users/lilei/exports")
  })

  it("uuid 存在但 getPackageAbsPath 失败 → 回退同级 exports/", async () => {
    const kmgr = kmgrMock({
      resolveFilePackage: vi.fn().mockResolvedValue({ package: { uuid: "u1" } }),
      getPackageAbsPath: vi.fn().mockRejectedValue(new Error("gone")),
    })
    const dir = await resolveExportsDir({ path: "D:/packs/abc/图.dwg", kmgr, emit: vi.fn() })
    expect(dir).toBe("D:/packs/abc/exports")
  })
})

describe("exportExt（导出格式判定）", () => {
  it("锚点名优先：png/jpg/jpeg；jpg 归一为 jpeg", () => {
    expect(exportExt("drawing.png", "")).toBe("png")
    expect(exportExt("drawing.jpg", "")).toBe("jpeg")
    expect(exportExt("drawing.jpeg", "")).toBe("jpeg")
  })
  it("MIME 兜底（锚点名无扩展名）", () => {
    expect(exportExt("snapshot", "image/png")).toBe("png")
    expect(exportExt("snapshot", "image/jpeg")).toBe("jpeg")
  })
  it("不支持的格式 → null（拦截层据此报错）", () => {
    expect(exportExt("file.svg", "image/svg+xml")).toBeNull()
    expect(exportExt("", "")).toBeNull()
  })
})
