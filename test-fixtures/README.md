# 测试固件（test-fixtures/）

## dxf-sample-minimal.dxf

- **来源**：自产最小文本 DXF（手工构造 HEADER/ENTITIES/EOF 段），无第三方版权内容，随仓库分发；
- **用途**：魔数校验（文本 DXF 哨兵）与 M2 spike 的 DXF 渲染冒烟。

## *.dwg

真实 DWG 固件**默认不进 git**（.gitignore 排除）：客户/第三方图纸含版权内容。
M2/M5 需要的真实样本（理想覆盖 R14/R2000/R2018）来源要求：

1. 自产（AutoCAD 保存的简单图形），或获明确授权；
2. 登记来源与本说明，再决定是否入库。

脚本生成的替代方案：LibreDWG 工具链（dwgwrite）可产出最小 DWG，M2 spike 时验证。
