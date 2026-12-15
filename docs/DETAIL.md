# 自动压缩阈值控制（Compaction Threshold Control）

零第三方依赖的 DeepSeek Harness（DSH）插件，支持全部模式（标准 `standard`、聊天 `chat`、PTC `ptc`、极简 `minimal`、创造 `cordis` 及未来自定义模式）在面板中自由勾选生效范围（默认勾选除聊天外的全部模式），按 Token 数或窗口百分比调整自动上下文压缩阈值，无需手改或冻结官方内置预设文件。

## 配置项说明

- `enabled`：是否启用自定义阈值（默认 `true`）
- 压缩阈值模式（面板中为互斥两选一）：
  - **目标触发 Token 数**（`thresholdTokens > 0`，默认 `350000` 即 **350K**）：按固定 Token 数触发，并可配合 `thresholdRatio`（默认 `75%`）作为小窗口模型的上限兜底。
  - **百分比数**（`thresholdTokens = 0`，默认快捷项 `75%`）：纯按当前模型上下文窗口百分比 `thresholdRatio` 触发。
- `retainRatio`：压缩后保留的最近对话比例（按**实际触发阈值**计算，而非整窗 1M；默认 `16%`，例如 350K 阈值下约保留最近 56K tokens 原文）
- `presets`：生效的 Agent 预设列表（默认 `["*"]` 表示除排除项外的全部模式）
- `excludePresets`：排除的 Agent 预设列表（默认 `["chat"]`，自动排除聊天模式）

## 对话命令

- `/compact-threshold`：查看当前配置与当前模型实际生效的 Token 阈值
- `/compact-threshold 350k`：按 Token 数量设置（支持 `350k`、`512k`、`400000`、`0.5m`）
- `/compact-threshold 40%`：按上下文窗口比例设置（支持 `35%` 或 `0.35`）
- `/compact-threshold presets *`：修改生效模式（或指定 `standard,ptc,minimal,cordis`）
- `/compact-threshold exclude chat`：修改排除模式（默认排除 `chat`，填 `none` 清空排除）
- `/compact-threshold retain 16%`：修改原文保留比例
- `/compact-threshold on` / `off`：启用或关闭（关闭或卸载插件后自动恢复官方默认配置）
