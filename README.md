# @mxh110708/dsh-compaction-threshold

零外部依赖、代码完全可审计的 **DeepSeek Harness (DSH)** 插件：支持全部模式（标准 `standard`、聊天 `chat`、PTC `ptc`、极简 `minimal`、创造 `cordis` 及未来自定义模式）按需自由勾选（默认勾选除聊天外的全部模式），可按 Token 数量或窗口百分比自由调整自动上下文压缩阈值。

## 为什么做这个插件

- **零第三方依赖、无构建脚本**：仅使用纯 ESM JavaScript 和 DSH 自带的 `@deepseek-ai/schemastery` / `@deepseek-ai/dsh-brand`，代码简洁易审计。
- **不冻结官方预设**：动态接管已挂载预设内的 `@deepseek-ai/dsh-compaction-basic` 配置，关闭或卸载插件时自动恢复原始配置，不影响未来 DSH 升级同步官方预设。
- **按 Token 数与小窗口自动兜底**：默认 `thresholdTokens: 350000`（在 1M 窗口的 DeepSeek 模型上精确对应约 350K），如果切到 128K 等小窗口模型则自动受 `thresholdRatio: 0.75` 上限保护，避免溢出。

## 在 DSH 中安装

1. 打开 DeepSeek Harness 桌面端 → 左侧 **插件** → 右上角 **+ 添加插件**。
2. 粘贴仓库地址安装：
   ```text
   https://github.com/mxh110708/dsh-compaction-threshold
   ```
   （也可以直接填写本地目录路径进行本地安装。）

## 调整阈值

### 方式一：插件设置界面
在 **插件 → 已安装** 中找到 **自动压缩阈值控制**，直接修改：
- `thresholdTokens`（默认 `350000`，即 350K；设为 `0` 表示仅按比例）
- `thresholdRatio`（默认 `0.75`，作为比例上限或纯比例值）
- `retainRatio`（默认 `0.16`，压缩后保留原文比例）
- `presets`（默认 `["*"]`，除排除项外对全部模式生效）
- `excludePresets`（默认 `["chat"]`，自动排除聊天模式）

### 方式二：对话中斜杠命令
```text
/compact-threshold                        # 查看当前阈值与生效状态
/compact-threshold 350k                   # 设为 350K tokens
/compact-threshold 512k                   # 设为 512K tokens（对标 Codex 1M 窗口）
/compact-threshold 40%                    # 设为上下文窗口的 40%
/compact-threshold presets *              # 生效模式（或指定 standard,ptc,minimal,cordis）
/compact-threshold exclude chat           # 排除模式（默认 chat，填 none 清空）
/compact-threshold retain 16%
/compact-threshold on | off
```

## 本地测试

```bash
node --test test/core.test.mjs
```

## License

MIT
