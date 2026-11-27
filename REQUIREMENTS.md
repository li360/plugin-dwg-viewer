# plugin-dwg-viewer 需求与执行记录

> 仓库：`E:\GeWu\plugin-dwg-viewer`（独立 git 仓库，勿跨仓库 add）
> 目标宿主：GeWu 0.39.x。上游渲染库：flyfish-dev/file-viewer（renderer-cad 3.3.6）。
> 创建日期：2026-11-25。结构参照 `plugin-office-viewer`（已交付的同类查看器插件）。

## 1. 目标

为 GeWu 提供旧版 Office 查看器之外的 **CAD 图纸只读预览**：`.dwg`（AutoCAD 二进制）
与 `.dxf`（AutoCAD 交换格式）。v0.1 明确不含 DWF/DWFx/XPS、测量标注、打印。

## 2. M0 决策记录（用户确认，2026-11-25）

| 决策点 | 结论 |
|--------|------|
| 许可证 | **AGPL-3.0-only**（DWG 解析必须经 LibreDWG/GPL-3.0 → cad-viewer/AGPL-3.0，无宽松许可替代；义务见 §7） |
| v0.1 范围 | 仅 DWG + DXF（DWF 留 v0.2，避免首版引入双 AGPL 组件） |
| 仓库归属 | `li360/plugin-dwg-viewer`（沿用命名惯例；gh 权限已验证） |
| 文件上限 | DWG 100 MB、DXF 50 MB（DXF 文本内存放大率高，从严） |
| DWG 版本范围 | LibreDWG 支持域：R13(AC1012)–R2018+(AC1032)；R12 及更早明确拒绝并提示 |
| 工具栏 | 只读预览：裁剪 download/exportHtml/theme；缩放/图层等以 renderer-cad 实际提供为准（M2 spike 后冻结） |

## 3. 技术选型（依赖链，2026-11-25 核查）

| 层 | 包 | 许可证 |
|----|----|--------|
| 渲染器 | `@file-viewer/renderer-cad` 3.3.6 | Apache-2.0 |
| 引擎 | `@flyfish-dev/cad-viewer` 0.8.4 | **AGPL-3.0-only** |
| DWG 解析 | `@mlightcad/libredwg-web` 0.7.9 | **GPL-3.0** |
| DXF 解析 | `dxf-parser` 1.1.2 | MIT |
| SHX | `@mlightcad/shx-parser` 1.4.5 | MIT |

外部 SHX 字体自动加载：依赖 kmgr 之外路径，v0.1 缺字体时降级为提示（M2 确认引擎行为）。

## 4. 里程碑

> **2026-11-27 新增终局目标 M8：插件社区上架**——插件更新完成（M4-M7 + office 同步收敛）
> → 上游 issues（已提交）跟进合并 → 向上游申请加入 GeWu 插件社区。
> 上架前必检：CONTRACT §5 截图矩阵（5 主题 × 3 容器宽）+ 本文件 §6.3 验收清单。

| 阶段 | 内容 | 交付 |
|------|------|------|
| M0 | 决策评审 | ✅ 本文件 §2 |
| M1 | 仓库脚手架：package.json/tsconfig/build.mjs/CONTRACT/manifest/格式识别与降级管线/单测 | ✅ 可构建骨架 |
| **M2** | **spike：Blob URL 环境下 cad-viewer 可行性**（worker-backed 架构与 LibreDWG WASM 的加载方式是最高风险——office 插件已证实 `new URL(import.meta.url)` 在 blob: 下必然失败；验证 worker 可否禁用、wasm 加载路径、实测体积、DXF 真渲染冒烟）；输出验证记录到 `docs/renderer-evaluation.md` | 选型定稿 |
| M3 | 核心实现完善：CAD 渲染适配器真实接入、spike 发现问题的修复 | 功能完整 |
| M4 | 测试：§6.1 单测全绿（基线：office 插件 27 项模式）——✅ **2026-11-27 完成**：42 项（format 17 + loader 25，超基线） | 测试报告 |
| M5 | 宿主端到端：本地安装 → §6.3 逐项验收——✅ **2026-11-27 通过**（dwg/DWF 全功能真机验收） | 验收记录 |
| M6 | Release v0.1.0（合规 banner 已内建）——✅ **2026-11-27 发布 v0.2.0**（含 DWF，版本语义 minor）；GitHub Release v0.2.0 + gewu-plugin.zip(2719KB)/update.json | Release |
| M7 | registry 上架（直推模式）——✅ **2026-11-27 上线**：gewu-plugins-registry d7952c4，条目 plugin-dwg-viewer 0.2.0 | 条目上线 |
| **M9（v0.3.0，评估通过）** | **.dwf/.dwfx/.xps 格式支持**——✅ **2026-11-27 spike 实证 + 接线完成**（见 §11；46 项单测全绿，产物 5317KB；真机验收待用户） | spike + 实施记录 |

## 5. 验收标准（v0.1）

1. `.dwg`（覆盖 R14/R2000/R2018 三档固件）与 `.dxf` 渲染成功，无白屏；
2. 伪装/损坏/版本过旧/超限 → 对应错误卡片，UI 不崩溃；
3. 多实例隔离、快速切换无串扰；断网渲染正常（零网络请求）；
4. 主题三件套：初始跟随宿主 / 实时联动 / 令牌桥接（compact 密度、locale 跟随）；
5. 中英文案跟随 `<html lang>`；单测全绿；产物 ≤ 8 MB（spike 后复核）。

## 6. 测试与固件

### 6.1 单元测试（vitest，纯函数）

- 魔数：DWG 各版本/过旧版本/伪装 DXF/无关文件/过短；DXF 文本/二进制哨兵/伪装 DWG/无关。
- 扩展名映射；`isOversize`；`isUsableBinary`；`formatBytes`。
- 降级分类（classifyError）与渲染封装层 mock（M3 后补，模式同 office 插件 loader.test.ts）。

### 6.2 测试固件（test-fixtures/）

- **DXF**：自产最小文本 DXF（纯文本、无版权问题），可入库；
- **DWG**：`test-fixtures/*.dwg` 默认被 .gitignore 排除——真实图纸通常含第三方版权内容；
  自产或获授权样本可移除对应忽略行（须在 README 登记来源）。理想固件：R14/R2000/R2018 各一。

### 6.3 宿主端到端验收清单（M5 执行）

同 office 插件 §6.3 结构（M5 前补全本节）：三类正常渲染、多实例、快速切换、
伪装、损坏、版本过旧、超限、禁用回退、ZIP 安装、断网、minAppVersion、深色主题。

## 7. 许可证合规义务（AGPL-3.0 / GPL-3.0）

1. 仓库 LICENSE = AGPL-3.0 全文；THIRD-PARTY-NOTICES.md = GPL-3.0 全文 + 组件清单 + 上游源码链接；
2. 分发产物 banner 注入完整声明（build.mjs 已实现——发布脚本 ZIP 仅含 index.js+manifest）；
3. **每次 Release 的完整对应源码必须可获得**：GitHub Release 关联 tag 即源码快照，天然满足 §13；
4. 依赖升级 = 重新核对版本号与声明（CI/构建输出已提示）；
5. 宿主经 IPC/Blob 加载，GeWu 主程序不受传染；registry 条目 repository 指向本公开源码仓库。

## 8. Git 纪律

本仓库独立提交（`type(scope): 中文描述`）；任何操作不得 `git add` 到 `MyProj`、
`plugin-office-viewer` 或其他仓库。github.com 直连被阻时可用 Git Data API 回放推送
（已验证模式，脚本要点：逐提交 blob→tree→commit，最终树哈希与本地 HEAD 校验）。

## 9. 主项目反馈项（2026-11-26 登记，待排期）

> **2026-11-27 状态**：`docs/upstream-issues.md` 5 个 issue（0-4）**已提交上游**；
> office 插件按同一张基线表同步收敛完成（office-viewer 仓库独立提交），共用
> token/handoff issue 口径（用户拍板：plugin-office-viewer 同为我们开发）。

| # | 诉求 | 说明 | 影响 |
|---|------|------|------|
| 1 | `kmgr.writeFileBytes(path, base64)` | ✅ **已完成**（kmgr-api 0.1.1，复用既有 `write_file_bytes` 命令；本插件已接线） | CAD 导出 PNG/JPEG 落地 |
| 2 | 插件可用的二进制导出目标目录约定 | ✅ **已完成**（`.pack` → `<pkgAbs>/exports/`；独立文件 → 同级 `exports/`；导出自动进导出管理面板） | 插件导出语义与宿主一致 |

## 10. UI 决策记录（2026-11-26 定稿；2026-11-26 二次修订——上游反馈拆分）

**PNG/JPEG → GeWu 导出整合（已落地）**：
- 拦截 cad 工具栏 PNG/JPEG（Shadow DOM 捕获阶段截获 blob 锚点）→ GeWu exports/ 惯例写入 → toast 反馈；
- 能力探测降级：宿主无 `kmgr.writeFileBytes` 时隐藏按钮（旧版宿主不出现死按钮）；
- kmgr.writeFileBytes 已入 MyProj（反馈项 #1 完成）。

**上游 issue 拆分清单（不打包，按可合并性排序）**——**issue 文本已起草：`docs/upstream-issues.md`（2026-11-26，含代码锚点与验收标准，可直接提交）**：
| # | issue | 内容 | 状态/前置 |
|---|-------|------|-----------|
| 1 | **token 消费**（最小可合并 PR，先做） | renderer-cad 按钮硬编码色值 → CSS 变量（`--fv-button-*`，约 12 个，带原值回退），宿主注入令牌即换装 | 草稿就绪待提交；落地后删 CONTRACT §5 L1 层 |
| 2 | 容器查询覆盖面板 | 上游 `@container file-viewer-cad` 只管工具栏；面板收起挂在视口 `@media (max-width:860px)`（真机截图 + 源码锚点佐证） | 草稿就绪；落地后删 CONTRACT §5 L2 层 |
| 3 | panels 配置键 | `showLayers/showInspector/panels:'collapsed'` 显式覆盖兜底（collapsed = 默认收起可展开，警告不参与） | 草稿就绪（与 #2 相邻提交） |
| 4 | colorMode API 暴露 | controller 无色彩模式读写 API（工具栏按钮是渲染器内部实现），是 `toolbar:false` + 宿主工具栏方案的功能缺口 | 草稿就绪（方案 A：get/set + subscribe 纳入） |
| 5 | slot/toolbar 定制 API | **仅当"必须把按钮放进渲染器内部"才值得**；若提，须明确 replace vs append、溢出归属、焦点顺序、aria-label、卸载清理，renderer-cad 不依赖 React | 冻结，待 #1/#4 结果评估 |

**toolbar:false + 宿主工具栏评估（上游建议路径，2026-11-26）**：
- 可行部分：controller 已暴露 `fitToView/zoomIn/zoomOut/getZoomState/subscribe`——适配/缩放可由宿主工具栏（React + workspace 组件）接管；
- 缺口：色彩模式无 API（issue #4）——缺口补齐前保留渲染器工具栏 + CSS 对齐（CONTRACT §5）；
- 结论：#4 落地 → 宿主工具栏方案成立 → 删 CONTRACT §5 L3 层；slot API 仅作后备。

**状态栏结构统计（冻结）**：
- 前置未满足：上游 summary 数据源未暴露 + statusBarItems 全局单值语义与多实例统计冲突（两实例互覆）；
- 前置落地前不搬状态栏；现有 `dwg-viewer:status` 已按约定实现 last-writer-wins + dispose 复位（CONTRACT §6）。

**多实例隔离（已满足，验收项）**：
- 面板收起状态/开关 aria = 各实例 shell classList（实例级 DOM 状态），色彩模式 = 渲染器实例内部状态，无全局单例；
- 唯一全局持久化：提示条「不再显示」（localStorage，非工具栏状态，有意跨实例共享）。

**CSS 过渡层约束（CONTRACT §5 全文为准）**：
- 三层（令牌引用/布局补缺/视觉重造）各设到期删除条件；构建期锚点校验 + 运行时回退 + 截图回归三机制常备；
- `.cad-warning` 解析警告不参与任何隐藏；Apache-2.0（renderer-cad CSS 覆盖）与 AGPL-3.0（cad-viewer worker patch）修改声明见

## 11. DWF 格式支持评估（2026-11-27，结论：可行性高，列入 M9/v0.3.0）

> **2026-11-27 当日实施完成**：样本实证（blocks_and_tables.dwf classic / robot-arm.dwfx
> 均渲染成功，`load-complete` + cad 工具栏接管确认）→ 全部接线落地（format/manifest
> documentTypes/资产管线/loader/cad-css `.dwfv-*` 对齐/文案）→ **真机验收通过**
> （多页切换流畅、结构面板数据正确、双工具栏收敛/无树单列/图层空面板三修生效）→
> 48 项单测全绿。已知项：① ~~DWFx 3D 黑白模式纯黑~~ ✅ 已解决——DWFx（OPC 容器）
> 默认彩色 source、classic DWF 保持黑白（用户确认 2026-11-27）；② .xps 扩展名未路由
> （DwfLoader 支持 xps 容器，但宿主把 .xps 归文档域，暂不路由）；③ `.dwfv-*` 对齐
> 仅覆盖 chrome（顶栏/树/状态），画布深底为引擎语义不动。

**关键发现（node_modules 实证）**：上游已内置完整 DWF 管线，无需引擎层新开发——
- `@flyfish-dev/cad-viewer` 已有 `loaders/dwf/DwfLoader`：formats `["dwf","dwfx","xps"]`，
  native renderer（dwf-viewer 打包进 cad-viewer.es.js），实现 fit/zoomIn/zoomOut/captureCanvas
  （缩放接管与导出接口齐备）；
- 资产就绪：`wasm/dwfv-render.wasm` 仅 **4 KB**（对比 libredwg-web.wasm 9.7 MB）——产物体积红线无忧；
- `renderer-cad` 已透传 `dwfWasmUrl` 选项，且 colorMode/monochrome 选项对 dwf 同样生效。

**接线方案（预估 1–2 天）**：
1. `format.ts`：新增 family `"dwf"`（.dwf/.dwfx）；魔数——classic DWF 为 ASCII 头
   `(DWF V`，DWFx（OPC 容器）为 ZIP `PK`（需与伪装拒绝逻辑区分：dwf 族允许 ZIP）；
2. `manifest.json`：preferredExtensions + documentTypes 加 `.dwf/.dwfx`；
3. `cad-assets.ts`：资产管线加 `dwfv-render.wasm` → Blob URL → `dwfWasmUrl` 传入
   （与 wasmPath 同范式；4 KB 资产）；
4. `loader.ts`：dwf family 复用现有 adapter——cadRenderer 内部 `accepts()` 自动路由 DwfLoader，零改动预期；
5. spike：真实 .dwf（classic w2d 二进制）与 .dwfx（OPC）双样本渲染实证 + `captureCanvas` 导出链路复验
   （既有 blob 锚点拦截兼容性确认）；
6. UI 对齐：`.dwfv-*` 工具栏（system-ui/#fff 硬编码，见 renderer-cad cad.js 内联样式）
   需 GeWu 对齐——cad-css.ts 扩 `.dwfv-*` 节（同 L3 范式）；先 spike 确认 cad-toolbar 是否已接管
   （DwfLoader 实现了 fit/zoomIn/zoomOut，预期已接管，dwfv-toolbar 或可直接隐藏）。

**风险与前置**：DWF classic（w2d 二进制/legacy ASCII）与 DWFx 两容器需真实样本（向用户收集）；
dwf-viewer 引擎成熟度未知（上游新组件）；实施后截图矩阵（5 主题 × 3 容器宽）+ §6.3 验收清单复检。 THIRD-PARTY-NOTICES。

