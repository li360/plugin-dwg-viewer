# CAD 图纸查看器（plugin-dwg-viewer）

GeWu 插件：查看 AutoCAD 图纸 `.dwg` 与交换格式 `.dxf`，只读预览。

## 支持格式

| 扩展名 | 解析 | 说明 |
|--------|------|------|
| `.dwg` | LibreDWG (WASM) | R13–R2018（AC1012–AC1032）；R12 及更早提示另存新版本 |
| `.dxf` | dxf-parser | 文本与二进制 DXF |

OOXML/旧版 Office 文档请用内置查看器或 `plugin-office-viewer`。

## 里程碑

- [x] M0 决策（AGPL-3.0-only / v0.1 仅 DWG+DXF / li360 仓库）——见 `REQUIREMENTS.md` §2
- [x] M1 仓库脚手架（可构建 + 单测 + typecheck）
- [x] M2 spike：Blob URL 环境可行性**实证通过**（worker 3 锚点 patch + wasm gzip 内联 + glue Blob，DWG/DXF 真渲染；记录 `docs/renderer-evaluation.md`）
- [x] M3 核心实现（资产内联构建链 + loader Blob 注入，产物 5.3 MB ≤ 8MB 红线）
- [ ] M4-M7（同 office 插件流程；宿主端到端验收待用户实测）

## 许可证

本插件以 **AGPL-3.0-only** 发布（DWG 解析依赖 LibreDWG/GPL-3.0 与
@flyfish-dev/cad-viewer/AGPL-3.0，无宽松许可替代，决策记录见 REQUIREMENTS §2/§7）。
完整组件清单、许可证文本与上游源码链接见
[THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md)。分发产物（Release ZIP）的
`index.js` 头部内嵌同份声明。

## 开发

```bash
npm install
npm run typecheck && npm test && npm run build
```
