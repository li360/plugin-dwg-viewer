# M2 spike 验证记录：Blob URL 环境下 CAD 渲染可行性（2026-11-25）

> 结论：**可行**。worker/wasm/glue 全部可经 blob URL 注入，DWG 与 DXF 均真实渲染出 canvas。
> 测试环境：spike/ 测试架（静态服务器 + Edge/Playwright），样本 AC1021 DWG（222KB）与 AC1032 DXF（176KB）。

## 1. cad-viewer 0.8.4 运行时资产机制（静态逆向 + 真机验证）

| 资产 | 位置 | 加载方式 | 插件环境可行性 |
|------|------|---------|---------------|
| worker | `dist/wasm/dwg-worker.js`（168KB，自包含，含 libredwg-web wrapper） | 主线程 `new Worker(workerUrl, {type:"module"})`；workerUrl 可经 `options.cad.workerUrl` 覆盖（覆盖值原样使用） | ✅ 源文本内联 → Blob URL |
| wasm | `dist/wasm/libredwg-web.wasm`（9.5MB） | worker 内 `fetch(wasmPath)` 取字节 → `createModule({wasmBinary})` | ✅ gzip+base64 内联 → 运行时解压 → Blob URL |
| glue | `dist/wasm/libredwg-web.js`（108KB，Emscripten MODULARIZE/ES6） | worker 内动态 `import()`，URL = `dir(wasmPath) + "libredwg-web.js"` | ⚠️ 见 §2 patch |

关键点：`wasmPath` 在 worker 内是**目录语义**（`${dir}libredwg-web.wasm` / `${dir}libredwg-web.js`），
blob: URL 无目录语义，故需对 worker 文本做确定性 patch（§2）。
另实测 `mountViewer` 会**替换传入容器元素**（宿主 div 出现在容器父级，Shadow DOM 内含 canvas）——
loader 的 dispose 设计需按此语义处理（与 office 插件同款 core，行为一致）。

## 2. worker patch（3 个确定性锚点，构建时校验命中次数==1）

| # | 原文（0.8.4 minified） | 替换 | 作用 |
|---|----------------------|------|------|
| 1 | `function Ce(t){return new URL("libredwg-web.wasm",Oe(t)).href}` | `function Ce(t){return self.__CAD_WASM_URL__}` | wasm fetch URL |
| 2 | `locateFile:E=>new URL(E,Oe(n)).href` | `locateFile:E=>self.__CAD_GLUE_URL__` | glue 动态 import URL |
| 3 | `await ae({locateFile:e=>`${n}/${e}`})` | `await ae({locateFile:e=>self.__CAD_GLUE_URL__})` | fallback 路径 glue URL |

worker blob 前置 `self.__CAD_GLUE_URL__/__CAD_WASM_URL__ = <blob url>`。patch 属于对 AGPL 上游
的运行时修改，随完整源码分发并在此声明（AGPL 义务满足）。

## 3. 真机验证结果（spike/page.js 两阶段）

| 阶段 | 内容 | 结果 |
|------|------|------|
| P1 基线 | 默认资产路径（http 服务器提供 wasm/cad/0.8.4/）挂载 sample.dwg + drawing.dxf | ✅ 双双渲染（Shadow DOM 内 2 canvas/实例；`renderer:"cad"`、zoom 可用、error=null） |
| P2 blob 注入 | worker/glue/wasm 全部 blob URL + 3 锚点 patch | ✅ DWG 渲染成功（canvas 存在，事件流正常）；blob 模块 `import()` 可行 |
| 错误处理 | AC1021 LibreDWG 报 `error code: 64` | 非致命（仅 console.warn，解析继续并成功渲染）——无需降级 |

诊断（`renderer-evaluation` 复现方法）：`node spike/serve.mjs` + `node spike/build.mjs` + 浏览器打开 `http://127.0.0.1:8399/index.html`。

## 4. 体积预估（红线 8MB / 硬上限 15MB）

| 项 | 大小 |
|----|------|
| 现有 bundle（office 同款基建） | 2.1 MB |
| worker 文本 | 168 KB |
| glue 文本 | 108 KB |
| wasm（gzip 2.18MB → base64 ≈ 3.0MB） | ≈ 3.0 MB |
| **预估合计** | **≈ 5.4 MB** ✅ |

## 5. 遗留事项（并入 M3/M5）

1. 构建：node_modules 资产 → gzip(wasm) + 文本内联生成 `src/assets/generated/*.ts`（build.mjs 前置步骤；patch 锚点校验移到构建期）；
2. loader 运行时：DecompressionStream 解压 → 3 个 Blob URL → `options.cad.{workerUrl, wasmPath}`；
3. dispose 语义适配 mountViewer 的容器替换行为（office 同款模式，M5 实测确认）；
4. DWF 样本（blocks_and_tables.dwf）留 v0.2 评估；
5. 真实 GeWu 环境（Blob import 的插件容器）端到端复验：P2 模拟已覆盖核心约束，但插件容器内 React ref 交互需 M5 实测。
