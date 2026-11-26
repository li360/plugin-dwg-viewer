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
  "emits": ["dwg-viewer:status", "toast:show"],
  "capabilities": ["kmgr:read", "kmgr:write"],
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

## 5. CAD shell CSS 覆盖治理（ui-guidelines §3.1 过渡层约束）

`src/loaders/cad-css.ts` 对 renderer-cad 的 Shadow DOM 注入样式覆盖（GeWu 对齐 + 面板收起）。
按上游要求分三层管理，每层设**到期删除条件**：

| 层 | 内容 | 锚点 | 到期删除条件 |
|----|------|------|--------------|
| L1 令牌引用 | 按钮尺寸/圆角/边框/激活态引用 `--color-*`/`--radius-*`（穿透 Shadow DOM） | 上游类名 `.cad-tools button` 等 | 上游把硬编码色值改为消费 CSS 变量（上游 issue #1，最小可合并 PR）→ 删除本层 |
| L2 布局补缺 | 面板默认收起 + 工具栏开关 + 窄容器单列网格（上游容器查询只覆盖工具栏，面板收起缺挂点） | `@container file-viewer-cad`（上游自有基建） | 上游提供 `panels` 配置键或容器查询覆盖面板 → 删除本层 |
| L3 视觉重造 | hover 主色描边、激活态主色实底、卡片画布 | 同 L1 | slot/toolbar 定制 API 落地（仅在"必须把按钮放进渲染器内部"时向上游提）→ 删除本层 |

**安全机制**（全部已实现）：构建期锚点校验（`scripts/prepare-cad-assets.mjs`，命中≠1 即构建失败）；
运行时回退（覆盖失效时退回上游原生样式，无功能性破坏，选择器全部锚定公开类名）；
截图回归（验收基线见 REQUIREMENTS §5）；修改声明见 THIRD-PARTY-NOTICES「对上游组件的修改声明」。
**特异性策略**：覆盖规则统一 `.cad-shell.cad-shell` 双类名前缀（0-3-x > 上游最高 0-2-1），
不依赖注入顺序——真机发现上游会在生命周期内重新插入 `<style>`，同特异性时后到者胜，
顺序依赖会导致覆盖整体回退（2026-11-26 真机复现修复）。

**L3 验收基线表（上游 2026-11-26 给定；每次改 L3 对照，不另行口头对齐）**：

| 项 | 基线 | 当前实现 |
|----|------|----------|
| 工具栏行高 | 28–32px | 30px |
| 按钮高度 | 22–24px | 23px |
| 圆角 | `--radius-sm`（4px） | ✅ |
| 字号/字重 | 11px / 400–500 | `--font-size-xs` / 400 |
| hover | bg-secondary 底 + text-primary 字（不用主色字） | ✅ |
| active | primary-bg 底 + primary 字（非主色实底） | ✅ |
| 硬编码 | 禁止（`#fff` → token） | ✅ 全令牌化 |
| 画布卡片 | 保留则须声明为产品风格 | **保留，声明为产品风格**（GeWu 内容区卡片语言，见下） |

**混排决策**（上游要求"整体保留或 toolbar:false，不要一半一半"）：选**方案 A = 整体保留并 token 化**
——上游工具栏按钮 + 本插件注入的面板开关同处 `.cad-tools`，样式统一走本覆盖层（单一来源）；
`toolbar:false` + 宿主 Toolbar 为终局方案，前置 = 上游 Issue 0（core 关不掉 .cad-toolbar）+
Issue 4（colorMode set/订阅），落地后删除本覆盖层。
**画布卡片**（margin + border + radius-lg + shadow）：**产品风格决策**，非上游对齐项——
GeWu 内容区为卡片语言（对照文件列表/编辑器卡片），画布同构；上游验收时按此口径。
**截图矩阵必检项**：上架/更新前必须产出 before/after 矩阵（5 主题 × 容器 1200/800/500px，
共 15 张）——工具：`spike/matrix.js`（import 插件 cad-css 源码，零复制漂移）+ playwright-cli
循环出图，产物归档 `docs/shots/{before,after}/`（2026-11-26 首轮已产出，基线表全项达标）。

**多实例隔离**：面板收起状态存于各实例 shell 的 classList、开关 aria-pressed 为实例级 DOM 状态，
**无全局单例**；色彩模式为上游渲染器实例内部状态（各自隔离）；仅提示条「不再显示」为
localStorage 全局持久化（非工具栏状态，跨实例共享是有意行为）。

## 6. 状态栏语义（manifest statusBarItems 约定）

`dwg-viewer:status` 为插件级全局单值：多实例 last-writer-wins，dispose 时复位为 idle
（`src/index.tsx` 卸载 effect）。**结构统计（实体/块）暂不进状态栏**——前置条件未满足：
上游 summary API 未暴露 + 全局单值语义与多实例统计冲突（REQUIREMENTS §10 反馈项 #5）。
