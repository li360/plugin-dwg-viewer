// M2 spike 静态服务器：root = spike/，额外映射 /samples/ → ../sample-files（用户样本不入库）
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, join } from "node:path"

const root = new URL(".", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")
const samplesRoot = join(root, "..", "sample-files")
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" }

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost")
    let file = join(root, decodeURIComponent(url.pathname))
    if (url.pathname.startsWith("/samples/")) {
      file = join(samplesRoot, decodeURIComponent(url.pathname).slice("/samples/".length))
    }
    const data = await readFile(file)
    res.writeHead(200, { "content-type": types[extname(file).toLowerCase()] ?? "application/octet-stream" })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end("not found")
  }
}).listen(8399, "127.0.0.1", () => console.log("serving on http://127.0.0.1:8399"))
