import { describe, expect, it } from "vitest"

import {
  checkMagic,
  extOf,
  formatBytes,
  formatForExt,
  isOversize,
  isSupportedExt,
  isUsableBinary,
  MAX_FILE_SIZE,
  PREFERRED_EXTENSIONS,
} from "../src/format"

const dwg = (version: string) => new TextEncoder().encode(version + "\u0000".repeat(24))
const DWG_R2000 = dwg("AC1015")
const DWG_R13 = dwg("AC1012")
const DWG_R12 = dwg("AC1009")
const DWG_FUTURE = dwg("AC1032")
const DXF_TEXT = new TextEncoder().encode("0\r\nSECTION\r\n  2\r\nHEADER\r\n  9\r\n$ACADVER\r\n  1\r\nAC1015\r\n  0\r\nENDSEC\r\n  0\r\nEOF\r\n")
const DXF_BIN = new TextEncoder().encode("AutoCAD Binary DXF\r\n\u001a\u0000" + "\u0000".repeat(16))
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0])
const JUNK = new Uint8Array(32).fill(0x7f)

describe("formatForExt", () => {
  it("映射 dwg/dxf/dwf 到格式族", () => {
    expect(formatForExt(".dwg")).toBe("dwg")
    expect(formatForExt(".dxf")).toBe("dxf")
    expect(formatForExt(".dwf")).toBe("dwf")
    expect(formatForExt(".dwfx")).toBe("dwf")
    expect(formatForExt(".docx")).toBeNull()
    expect(formatForExt(".step")).toBeNull()
  })
  it("大小写不敏感", () => {
    expect(formatForExt(".DWG")).toBe("dwg")
    expect(formatForExt(".DXF")).toBe("dxf")
    expect(formatForExt(".DWFx")).toBe("dwf")
  })
  it("PREFERRED_EXTENSIONS 覆盖全部映射键", () => {
    expect(PREFERRED_EXTENSIONS.slice().sort()).toEqual([".dwf", ".dwfx", ".dwg", ".dxf"])
  })
})

describe("checkMagic", () => {
  it("识别 DWG 各支持版本", () => {
    for (const [bytes, ver] of [
      [DWG_R2000, "AC1015"],
      [DWG_R13, "AC1012"],
      [DWG_FUTURE, "AC1032"],
    ] as const) {
      const r = checkMagic("dwg", bytes)
      expect(r).toEqual({ ok: true, container: "dwg", version: ver })
    }
  })
  it("拒绝过旧 DWG 版本（R11/12 = AC1009）", () => {
    expect(checkMagic("dwg", DWG_R12)).toEqual({ ok: false, reason: "unsupported-version" })
  })
  it("拒绝伪装成 .dwg 的 DXF（mismatch）", () => {
    expect(checkMagic("dwg", DXF_TEXT)).toEqual({ ok: false, reason: "mismatch" })
  })
  it("拒绝无关文件（unknown）", () => {
    expect(checkMagic("dwg", JUNK)).toEqual({ ok: false, reason: "unknown" })
    expect(checkMagic("dwg", ZIP)).toEqual({ ok: false, reason: "unknown" })
  })
  it("拒绝过短文件", () => {
    expect(checkMagic("dwg", DWG_R2000.slice(0, 8))).toEqual({ ok: false, reason: "too-short" })
  })
  it("识别文本 DXF", () => {
    expect(checkMagic("dxf", DXF_TEXT)).toEqual({ ok: true, container: "dxf" })
  })
  it("识别二进制 DXF 哨兵", () => {
    const r = checkMagic("dxf", DXF_BIN)
    expect(r).toEqual({ ok: true, container: "dxf", version: "binary" })
  })
  it("拒绝伪装成 .dxf 的 DWG（mismatch）", () => {
    expect(checkMagic("dxf", DWG_R2000)).toEqual({ ok: false, reason: "mismatch" })
  })
  it("DXF 无关文件 → unknown", () => {
    expect(checkMagic("dxf", JUNK)).toEqual({ ok: false, reason: "unknown" })
  })

  it("识别 DWF 头签名（(DWF V，DWF 6.x 后跟 ZIP 体）", () => {
    const dwf6 = new TextEncoder().encode("(DWF V06.00)PK\x03\x04-rest-of-file")
    expect(checkMagic("dwf", dwf6)).toEqual({ ok: true, container: "dwf", version: "(DWF V06.00)" })
    const classic = new TextEncoder().encode("(DWF V00.55)some-legacy-w2d-body")
    expect(checkMagic("dwf", classic)).toEqual({ ok: true, container: "dwf", version: "(DWF V00.55)" })
  })
  it("识别 DWFx（OPC/XPS ZIP 容器）", () => {
    const dwfx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x02, 0x00, 0x08, 0x00, 0x78, 0x7c, 0x98, 0x44, 0x80, 0x50])
    expect(checkMagic("dwf", dwfx)).toEqual({ ok: true, container: "dwf", version: "dwfx-opc" })
  })
  it("拒绝伪装成 .dwf 的 DWG/无关文件", () => {
    expect(checkMagic("dwf", DWG_R2000)).toEqual({ ok: false, reason: "unknown" })
    expect(checkMagic("dwf", JUNK)).toEqual({ ok: false, reason: "unknown" })
  })
  it("DWG 魔数不接受 DWF 头（反向伪装）", () => {
    const dwf6 = new TextEncoder().encode("(DWF V06.00)PK\x03\x04-rest-of-file")
    expect(checkMagic("dwg", dwf6)).toEqual({ ok: false, reason: "unknown" })
  })
})

describe("isOversize", () => {
  it("dwg 上限 100MB，dxf/dwf 上限 50MB", () => {
    expect(isOversize("dwg", 100_000_000)).toBe(false)
    expect(isOversize("dwg", 100_000_001)).toBe(true)
    expect(isOversize("dxf", 50_000_000)).toBe(false)
    expect(isOversize("dxf", 50_000_001)).toBe(true)
    expect(isOversize("dwf", 50_000_000)).toBe(false)
    expect(isOversize("dwf", 50_000_001)).toBe(true)
    expect(MAX_FILE_SIZE.dwg).toBe(100_000_000)
    expect(MAX_FILE_SIZE.dwf).toBe(50_000_000)
  })
})

describe("杂项", () => {
  it("extOf 提取小写扩展名", () => {
    expect(extOf("图纸.DWG")).toBe(".dwg")
    expect(extOf("no-ext")).toBe("")
  })
  it("isSupportedExt", () => {
    expect(isSupportedExt(".dxf")).toBe(true)
    expect(isSupportedExt(".dwf")).toBe(true) // M9 起
    expect(isSupportedExt(".dwfx")).toBe(true)
  })
  it("isUsableBinary 仅接受 Uint8Array 预载内容", () => {
    expect(isUsableBinary(new Uint8Array(4))).toBe(true)
    expect(isUsableBinary("text")).toBe(false)
    expect(isUsableBinary(undefined)).toBe(false)
  })
  it("formatBytes 人类可读大小", () => {
    expect(formatBytes(512)).toBe("512 B")
    expect(formatBytes(2048)).toBe("2.0 KB")
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB")
  })
})
