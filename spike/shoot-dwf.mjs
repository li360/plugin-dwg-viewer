// M9 DWF spike 截图：渲染两个样本并落图（复用 matrix.html harness）
// 用法：node shoot-dwf.mjs <serve-url> ；playwright 取自 MyProj node_modules
import { createRequire } from "node:module"
import { mkdirSync } from "node:fs"

const require = createRequire("E:/GeWu/MyProj/node_modules/")
const { chromium } = require("playwright")

const base = process.argv[2] ?? "http://127.0.0.1:8399"
mkdirSync(new URL("./shots/dwf/", import.meta.url), { recursive: true })

const samples = [
  ["blocks_and_tables.dwf", "classic"],
  ["robot-arm.dwfx", "dwfx"],
]

const browser = await chromium.launch({ channel: "msedge" })
for (const [file, tag] of samples) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } })
  const logs = []
  page.on("console", (m) => {
    const t = m.text()
    if (t.includes("[ERR]") || t.includes("[EV]")) logs.push(t.slice(0, 200))
  })
  page.on("pageerror", (e) => logs.push("pageerror: " + String(e).slice(0, 200)))
  await page.goto(`${base}/matrix.html?theme=light&w=1200&file=${encodeURIComponent(file)}`)
  try {
    await page.waitForFunction(
      () => [...document.querySelectorAll("*")].some((el) => el.shadowRoot?.querySelector(".cad-shell")),
      { timeout: 25_000 },
    )
  } catch {
    logs.push("[timeout] cad-shell 未出现")
  }
  await page.waitForTimeout(8_000) // dwf 渲染 + 字体/图元稳定
  const host = await page.evaluate(
    () =>
      [...document.querySelectorAll("*")].find((el) => el.shadowRoot?.querySelector(".cad-shell"))
        ? "cad-shell OK"
        : "NO cad-shell",
  )
  const dwfv = await page.evaluate(() => {
    const host = [...document.querySelectorAll("*")].find((el) => el.shadowRoot)
    const root = host?.shadowRoot
    return {
      dwfvRoot: !!root?.querySelector(".dwfv-root"),
      dwfvToolbar: !!root?.querySelector(".dwfv-toolbar"),
      cadToolbar: !!root?.querySelector(".cad-toolbar"),
      canvas: (root?.querySelectorAll("canvas")?.length ?? 0) > 0,
    }
  })
  console.log(`=== ${file} (${tag}) ===`)
  console.log("  host:", host, JSON.stringify(dwfv))
  for (const l of logs.slice(0, 12)) console.log("  log:", l)
  const shotPath = new URL(`./shots/dwf/${tag}-light.png`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")
  await page.screenshot({ path: shotPath })
  await page.close()
}
await browser.close()
console.log("✅ 截图完成 spike/shots/dwf/")
