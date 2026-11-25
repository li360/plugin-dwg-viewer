# plugin-dwg-viewer 宿主契约摘要

> 适用宿主：GeWu 0.39.x beta（`minAppVersion: "0.39.0"`）。
> 权威来源：`REQUIREMENTS.md` §2；宿主契约文档 `MyProj/docs/plugin-development/`。
> 结构与 `plugin-office-viewer` 一致（同一宿主契约的 CAD 格式实例）。

## 1. 插件入口

`src/index.tsx` `export default` 一个 `PluginManifest`。宿主从 `dist/index.js` 的 default 导出读取 manifest 与组件。

构建 external（宿主运行时提供）：

```js
external: ["react", "react-dom", "react/jsx-runtime", "plugin-protocol", "kmgr-api", "workspace"]
```

## 2. 本插件使用的 manifest 字段

```json
{
  "id": "plugin-dwg-viewer",
  "name": "CAD 图纸查看器",
  "icon": "📐",
  "version": "0.1.0",
  "minAppVersion": "0.39.0",
  "isEditor": true,
  "preferredExtensions": [".dwg", ".dxf"],
  "fileIcons": { ".dwg": "file-image", ".dxf": "file-code" },
  "handles": ["file:open"],
  "emits": ["dwg-viewer:status"],
  "capabilities": ["kmgr:read"],
  "statusBarItems": [
    { "id": "dwg-viewer:status", "label": "CAD", "value": "-", "align": "right", "priority": 45 }
  ]
}
```

- `isEditor: true` 是宿主路由 + 内容预载的前提，**即使本插件只读也必须如此**（0.39 兼容限制，同 office-viewer）；
- **无默认关联竞争**：宿主无内置 CAD 查看器，`.dwg/.dxf` 由本插件独占（对照 office-viewer 的 `.xls` 问题，REQUIREMENTS §10-5）；
- 新契约 `documentTypes`（role: viewer / binary / maxFileSize）在源码中双写声明，宿主实现前不生效（见 `src/host-contract.ts`）。

## 3. `file:open` 载荷

预载 `content`（Uint8Array，宿主对 binary:true 扩展名预载）优先；缺失时回退 `kmgr.readFileBytes(path)`。见 `src/index.tsx` 的 `acquire()`。

## 4. 宿主主题

宿主把当前主题写在 `<html data-theme="...">`（`light/dark/colorful/ocean/aurora`）。
插件经 `src/host-theme.ts` 读取/监听，并做 design-tokens → `--file-viewer-*` 令牌桥接
（对齐 `MyProj/docs/plugin-development/ui-guidelines.md` §3/§4）。
