import z from '@deepseek-ai/schemastery';
import { brandString } from '@deepseek-ai/dsh-brand';
import {
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_EXCLUDE_PRESETS,
  DEFAULT_PRESETS,
  applyConfigToCompaction,
  computePolicy,
  formatStatus,
  formatUsageHelp,
  matchesPreset,
  normalizeConfig,
  parseCommandArgs,
  restoreAllCompactions,
  restoreCompaction,
} from './core.js';

export const name = 'compaction-threshold';
export const inject = ['agentPresets'];

export const Config = z.object({
  enabled: z
    .boolean()
    .default(true)
    .volatile()
    .description('启用自定义自动压缩阈值 / Enable custom auto-compaction threshold'),
  thresholdTokens: z
    .natural()
    .min(0)
    .default(350000)
    .volatile()
    .description('目标触发阈值（Token 数，如 350000 = 350K；设为 0 则仅按 thresholdRatio 计算）'),
  thresholdRatio: z
    .number()
    .min(0.05)
    .max(0.95)
    .default(0.75)
    .volatile()
    .description('上下文窗口比例上限 / 回退比例（当 thresholdTokens 为 0 或大于模型窗口时生效）'),
  retainRatio: z
    .number()
    .min(0.02)
    .max(0.5)
    .default(0.16)
    .volatile()
    .description('压缩后原文保留比例（按实际触发阈值计算，而非整窗 1M；例如 350K × 16% ≈ 56K tokens）'),
  presets: z
    .array(z.string())
    .default([...DEFAULT_PRESETS])
    .volatile()
    .description('生效的 Agent 模式列表（默认 ["*"] 表示除排除项外的全部模式）'),
  excludePresets: z
    .array(z.string())
    .default([...DEFAULT_EXCLUDE_PRESETS])
    .volatile()
    .description('排除的 Agent 模式列表（默认排除 chat 聊天模式）'),
});

function unwrap(val) {
  return val && typeof val.get === 'function' ? val.get() : val;
}

function readLiveConfig(raw = {}) {
  return normalizeConfig({
    enabled: unwrap(raw.enabled),
    thresholdTokens: unwrap(raw.thresholdTokens),
    thresholdRatio: unwrap(raw.thresholdRatio),
    retainRatio: unwrap(raw.retainRatio),
    presets: unwrap(raw.presets),
    excludePresets: unwrap(raw.excludePresets),
  });
}

function withinFiber(fiber, root) {
  let cur = fiber;
  while (cur) {
    if (cur === root) return true;
    cur = cur.parent;
  }
  return false;
}

function findCompactionInMount(ctx, mount) {
  if (!mount?.fiber) return undefined;
  try {
    const store = ctx.reflect?.store;
    if (!store) return undefined;
    for (const key of Object.getOwnPropertySymbols(store)) {
      const impl = store[key];
      if (!impl || impl.name !== 'compaction') continue;
      if (withinFiber(impl.ctx?.fiber, mount.fiber)) return impl.value;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function resolveWindowForTarget(ctx, target, signal) {
  if (!target?.provider || !target?.model) return DEFAULT_CONTEXT_WINDOW;
  try {
    const llm = ctx.get('llm');
    if (!llm?.resolveModelInfo) return DEFAULT_CONTEXT_WINDOW;
    const info = await llm.resolveModelInfo(target.provider, target.model, signal);
    const w = info?.context?.contextWindow;
    return Number.isInteger(w) && w > 0 ? w : DEFAULT_CONTEXT_WINDOW;
  } catch {
    return DEFAULT_CONTEXT_WINDOW;
  }
}

export function apply(ctx, rawConfig) {
  let config = readLiveConfig(rawConfig);
  const originalConfigs = new Map();

  function syncMountedPresets(contextWindow = DEFAULT_CONTEXT_WINDOW) {
    const definitions = ctx.agentPresets?.definitions;
    if (!(definitions instanceof Map)) return;
    const policy = computePolicy(config, contextWindow);
    for (const [presetId, record] of definitions.entries()) {
      const mount = record?.generation?.mount;
      if (!mount) continue;
      const compaction = findCompactionInMount(ctx, mount);
      if (!compaction) continue;
      if (config.enabled && matchesPreset(config.presets, presetId, config.excludePresets)) {
        applyConfigToCompaction(compaction, originalConfigs, policy);
      } else {
        restoreCompaction(compaction, originalConfigs);
      }
    }
  }

  async function syncAgent(agent, modelSelection, signal) {
    const presetId = ctx.agentPresets?.composedPreset?.(agent.ctx);
    const compaction = ctx.agentPresets?.serviceFor?.(agent, 'compaction');
    if (!compaction) return { presetId, policy: undefined, active: false };

    const active = config.enabled && matchesPreset(config.presets, presetId, config.excludePresets);
    if (!active) {
      restoreCompaction(compaction, originalConfigs);
      return { presetId, policy: undefined, active: false };
    }

    const target = modelSelection ?? agent.session?.requestHeader?.()?.config;
    const contextWindow = await resolveWindowForTarget(ctx, target, signal);
    const policy = computePolicy(config, contextWindow);
    applyConfigToCompaction(compaction, originalConfigs, policy);
    return { presetId, policy, active: true };
  }

  async function persistPatch(patch) {
    config = normalizeConfig({ ...config, ...patch });
    syncMountedPresets();
    const entry = ctx.fiber?.entry;
    const editor = ctx.get('configEditor');
    if (!entry || !editor?.edit) {
      return { persisted: false };
    }
    await editor.edit(entry, (current) => ({
      ...(current && typeof current === 'object' ? current : {}),
      ...config,
    }));
    return { persisted: true };
  }

  ctx.on('loader/volatile-update', () => {
    config = readLiveConfig(rawConfig);
    syncMountedPresets();
  });

  ctx.effect(() => {
    syncMountedPresets();
    return () => {
      restoreAllCompactions(originalConfigs);
    };
  }, 'compaction-threshold lifecycle');

  ctx.on('agent-preset/selected', () => {
    syncMountedPresets();
  });

  ctx.on(
    'agent/pre-step',
    async ({ agent, signal, modelSelection }, next) => {
      try {
        if (!signal?.aborted) {
          await syncAgent(agent, modelSelection, signal);
        }
      } catch (error) {
        ctx.logger?.warn?.(
          `compaction-threshold: sync skipped (${error instanceof Error ? error.message : String(error)})`,
        );
      }
      return next();
    },
    true,
  );

  ctx.inject(['commands'], (cmdCtx) => {
    cmdCtx.effect(() => {
      return cmdCtx.commands.register({
        definitionId: brandString('@mxh110708/dsh-compaction-threshold'),
        name: 'compact-threshold',
        description: 'View or adjust auto-compaction threshold (e.g. 350k, 40%, on, off)',
        handler: async (invocation) => {
          const parsed = parseCommandArgs(invocation.rawInput);
          if (parsed.action === 'help') {
            return {
              kind: 'error',
              text: `${parsed.error}\n\n${formatUsageHelp()}`,
            };
          }

          const agent = invocation.agent;
          const target = agent?.session?.requestHeader?.()?.config;
          const contextWindow = await resolveWindowForTarget(ctx, target, invocation.signal);

          if (parsed.action === 'status') {
            const presetId = agent ? ctx.agentPresets?.composedPreset?.(agent.ctx) : undefined;
            const active = Boolean(config.enabled && matchesPreset(config.presets, presetId, config.excludePresets));
            const policy = computePolicy(config, contextWindow);
            return {
              kind: 'success',
              text: formatStatus(config, { presetId, policy, active }),
            };
          }

          let patch = {};
          if (parsed.action === 'toggle') {
            patch = { enabled: parsed.enabled };
          } else if (parsed.action === 'presets') {
            patch = { presets: parsed.presets };
          } else if (parsed.action === 'exclude') {
            patch = { excludePresets: parsed.excludePresets };
          } else if (parsed.action === 'retain') {
            patch = { retainRatio: parsed.retainRatio };
          } else if (parsed.action === 'set') {
            patch =
              parsed.thresholdTokens > 0
                ? { enabled: true, thresholdTokens: parsed.thresholdTokens }
                : { enabled: true, thresholdTokens: 0, thresholdRatio: parsed.thresholdRatio };
          }

          const { persisted } = await persistPatch(patch);
          const presetId = agent ? ctx.agentPresets?.composedPreset?.(agent.ctx) : undefined;
          const active = Boolean(config.enabled && matchesPreset(config.presets, presetId, config.excludePresets));
          const policy = computePolicy(config, contextWindow);
          const note = persisted
            ? '已保存至当前配置并立即生效。'
            : '已在当前运行进程生效（未能自动写入配置文件，请在「插件」设置面板中保存）。';

          return {
            kind: 'success',
            text: `${note}\n\n${formatStatus(config, { presetId, policy, active })}`,
          };
        },
      });
    }, 'compaction-threshold command');
  });
}
