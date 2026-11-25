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

| 阶段 | 内容 | 交付 |
|------|------|------|
| M0 | 决策评审 | ✅ 本文件 §2 |
| M1 | 仓库脚手架：package.json/tsconfig/build.mjs/CONTRACT/manifest/格式识别与降级管线/单测 | ✅ 可构建骨架 |
| **M2** | **spike：Blob URL 环境下 cad-viewer 可行性**（worker-backed 架构与 LibreDWG WASM 的加载方式是最高风险——office 插件已证实 `new URL(import.meta.url)` 在 blob: 下必然失败；验证 worker 可否禁用、wasm 加载路径、实测体积、DXF 真渲染冒烟）；输出验证记录到 `docs/renderer-evaluation.md` | 选型定稿 |
| M3 | 核心实现完善：CAD 渲染适配器真实接入、spike 发现问题的修复 | 功能完整 |
| M4 | 测试：§6.1 单测全绿（基线：office 插件 27 项模式） | 测试报告 |
| M5 | 宿主端到端：本地安装 → §6.3 逐项验收 | 验收记录 |
| M6 | Release v0.1.0（合规 banner 已内建） | Release |
| M7 | registry 上架（直推模式） | 条目上线 |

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
