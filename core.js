export const DEFAULT_CONTEXT_WINDOW = 1048576;
export const DEFAULT_PRESETS = ['*'];
export const DEFAULT_EXCLUDE_PRESETS = ['chat'];
export const MIN_RATIO = 0.05;
export const MAX_RATIO = 0.95;
export const MIN_RETAIN_RATIO = 0.02;
export const MAX_RETAIN_RATIO = 0.5;
export const MIN_TOKENS = 10000;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeConfig(raw = {}) {
  const enabled = raw.enabled !== undefined ? Boolean(raw.enabled) : true;
  const rawTokens = Number(raw.thresholdTokens);
  const thresholdTokens =
    Number.isFinite(rawTokens) && rawTokens >= 0 ? Math.floor(rawTokens) : 350000;
  const rawRatio = Number(raw.thresholdRatio);
  const thresholdRatio = Number.isFinite(rawRatio)
    ? clamp(rawRatio, MIN_RATIO, MAX_RATIO)
    : 0.75;
  const rawRetain = Number(raw.retainRatio);
  const retainRatio = Number.isFinite(rawRetain)
    ? clamp(rawRetain, MIN_RETAIN_RATIO, MAX_RETAIN_RATIO)
    : 0.16;
  const presets =
    Array.isArray(raw.presets) && raw.presets.length > 0
      ? [...new Set(raw.presets.map((p) => String(p).trim()).filter(Boolean))]
      : [...DEFAULT_PRESETS];
  const excludePresets = Array.isArray(raw.excludePresets)
    ? [...new Set(raw.excludePresets.map((p) => String(p).trim()).filter(Boolean))]
    : [...DEFAULT_EXCLUDE_PRESETS];

  return {
    enabled,
    thresholdTokens,
    thresholdRatio,
    retainRatio,
    presets,
    excludePresets,
  };
}

export function matchesPreset(presets, presetId, excludePresets = []) {
  if (!presetId || !Array.isArray(presets) || presets.length === 0) return false;
  if (Array.isArray(excludePresets) && excludePresets.includes(presetId)) return false;
  if (presets.includes('*')) return true;
  return presets.includes(presetId);
}

export function computePolicy(config, contextWindow) {
  const window =
    Number.isInteger(contextWindow) && contextWindow > 0
      ? contextWindow
      : DEFAULT_CONTEXT_WINDOW;

  const rawRatio =
    config.thresholdTokens > 0
      ? Math.min(config.thresholdRatio, config.thresholdTokens / window)
      : config.thresholdRatio;

  const effectiveRatio = clamp(rawRatio, MIN_RATIO, MAX_RATIO);
  const targetTokens = Math.floor(window * effectiveRatio);
  const retainOfThreshold = clamp(config.retainRatio, MIN_RETAIN_RATIO, MAX_RETAIN_RATIO);
  const effectiveRetainRatio = effectiveRatio * retainOfThreshold;
  const retainTokens = Math.floor(targetTokens * retainOfThreshold);

  return {
    thresholdRatio: effectiveRatio,
    retainRatio: effectiveRetainRatio,
    retainOfThreshold,
    targetTokens,
    retainTokens,
    contextWindow: window,
  };
}

export function parseCommandArgs(rawInput) {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed) return { action: 'status' };

  const lower = trimmed.toLowerCase();
  if (lower === 'on' || lower === 'enable') {
    return { action: 'toggle', enabled: true };
  }
  if (lower === 'off' || lower === 'disable') {
    return { action: 'toggle', enabled: false };
  }

  const parts = trimmed.split(/\s+/);
  const head = parts[0].toLowerCase();

  if (head === 'presets' || head === 'preset') {
    const rest = parts.slice(1).join(' ').trim();
    if (!rest) {
      return {
        action: 'help',
        error: '请指定模式名称，例如: /compact-threshold presets standard,ptc,minimal 或 presets *',
      };
    }
    const list = rest
      .split(/[,\s]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    if (list.includes('all') || list.includes('*')) {
      return { action: 'presets', presets: ['*'] };
    }
    return { action: 'presets', presets: [...new Set(list)] };
  }

  if (head === 'exclude') {
    const rest = parts.slice(1).join(' ').trim();
    if (!rest) {
      return {
        action: 'help',
        error: '请指定要排除的模式，例如: /compact-threshold exclude chat 或 exclude none',
      };
    }
    const list = rest
      .split(/[,\s]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    if (list.includes('none') || list.includes('clear')) {
      return { action: 'exclude', excludePresets: [] };
    }
    return { action: 'exclude', excludePresets: [...new Set(list)] };
  }

  if (head === 'retain') {
    const val = parts[1];
    if (!val) {
      return {
        action: 'help',
        error: '请指定保留比例，例如: /compact-threshold retain 16% 或 retain 0.16',
      };
    }
    const pctMatch = /^(\d+(?:\.\d+)?)%$/.exec(val);
    const num = pctMatch ? Number(pctMatch[1]) / 100 : Number(val);
    if (!Number.isFinite(num) || num < MIN_RETAIN_RATIO || num > MAX_RETAIN_RATIO) {
      return {
        action: 'help',
        error: `保留比例必须在 ${MIN_RETAIN_RATIO * 100}% ~ ${MAX_RETAIN_RATIO * 100}% 之间`,
      };
    }
    return { action: 'retain', retainRatio: num };
  }

  if (parts.length === 1) {
    const token = parts[0];

    const pctMatch = /^(\d+(?:\.\d+)?)%$/.exec(token);
    if (pctMatch) {
      const ratio = Number(pctMatch[1]) / 100;
      if (!Number.isFinite(ratio) || ratio < MIN_RATIO || ratio > MAX_RATIO) {
        return {
          action: 'help',
          error: `比例必须在 ${MIN_RATIO * 100}% ~ ${MAX_RATIO * 100}% 之间`,
        };
      }
      return { action: 'set', thresholdTokens: 0, thresholdRatio: ratio };
    }

    const kmMatch = /^(\d+(?:\.\d+)?)([km])$/i.exec(token);
    if (kmMatch) {
      const mult = kmMatch[2].toLowerCase() === 'm' ? 1_000_000 : 1_000;
      const tokens = Math.round(Number(kmMatch[1]) * mult);
      if (!Number.isFinite(tokens) || tokens < MIN_TOKENS) {
        return {
          action: 'help',
          error: `Token 阈值不能低于 ${MIN_TOKENS}（例如 350k）`,
        };
      }
      return { action: 'set', thresholdTokens: tokens };
    }

    const num = Number(token);
    if (Number.isFinite(num)) {
      if (num >= MIN_RATIO && num <= MAX_RATIO) {
        return { action: 'set', thresholdTokens: 0, thresholdRatio: num };
      }
      if (Number.isInteger(num) && num >= MIN_TOKENS) {
        return { action: 'set', thresholdTokens: num };
      }
    }
  }

  return {
    action: 'help',
    error: `无法解析参数 "${trimmed}"`,
  };
}

export function applyConfigToCompaction(compaction, originalConfigs, policy) {
  if (!compaction || typeof compaction !== 'object' || !compaction.config) {
    return false;
  }
  if (!originalConfigs.has(compaction)) {
    originalConfigs.set(compaction, compaction.config);
  }
  const base = originalConfigs.get(compaction);
  const nextConfig = Object.freeze({
    ...base,
    thresholdRatio: policy.thresholdRatio,
    retainRatio: policy.retainRatio,
    retainTokens: undefined,
    modelPolicies: Array.isArray(base.modelPolicies) ? base.modelPolicies : [],
  });
  compaction.config = nextConfig;
  return true;
}

export function restoreCompaction(compaction, originalConfigs) {
  if (!compaction || !originalConfigs.has(compaction)) return false;
  compaction.config = originalConfigs.get(compaction);
  originalConfigs.delete(compaction);
  return true;
}

export function restoreAllCompactions(originalConfigs) {
  let count = 0;
  for (const [compaction, original] of originalConfigs.entries()) {
    try {
      compaction.config = original;
      count += 1;
    } catch {
      // Ignore disposed or read-only instances during teardown
    }
  }
  originalConfigs.clear();
  return count;
}

export function formatUsageHelp() {
  return [
    '用法 / Usage:',
    '  /compact-threshold                查看当前阈值与生效状态',
    '  /compact-threshold 350k           按 Token 数设置（如 350k / 512k / 400000）',
    '  /compact-threshold 40%            按窗口比例设置（如 35% / 0.35）',
    '  /compact-threshold presets *      设置生效模式（如 standard,ptc,minimal,cordis 或 *）',
    '  /compact-threshold exclude chat   设置排除模式（默认排除 chat，填 none 清空排除）',
    '  /compact-threshold retain 16%     设置压缩后原文保留比例',
    '  /compact-threshold on | off       启用或关闭自定义阈值',
  ].join('\n');
}

export function formatStatus(config, { presetId, policy, active } = {}) {
  const modeText =
    config.thresholdTokens > 0
      ? `${config.thresholdTokens.toLocaleString('en-US')} tokens（上限比例 ${(config.thresholdRatio * 100).toFixed(1)}%）`
      : `窗口比例 ${(config.thresholdRatio * 100).toFixed(1)}%`;

  const excludeText =
    config.excludePresets.length > 0 ? `（排除: ${config.excludePresets.join(', ')}）` : '（无排除）';

  const lines = [
    `自动压缩阈值状态: ${config.enabled ? '已启用' : '已关闭'}`,
    `配置策略: ${modeText}`,
    `原文保留比例: ${(config.retainRatio * 100).toFixed(1)}%（按触发阈值计算）`,
    `生效模式: ${config.presets.join(', ')}${excludeText}`,
  ];

  if (presetId) {
    lines.push(`当前会话模式: ${presetId}（${active ? '已接管' : '未接管，使用默认阈值'}）`);
  }
  if (policy) {
    const retainPct = ((policy.retainOfThreshold ?? config.retainRatio) * 100).toFixed(1);
    const retainTok = policy.retainTokens ?? Math.floor(policy.targetTokens * config.retainRatio);
    lines.push(
      `当前模型生效阈值: ${policy.targetTokens.toLocaleString('en-US')} / ${policy.contextWindow.toLocaleString('en-US')} tokens (${(policy.thresholdRatio * 100).toFixed(2)}%)，保留约 ${retainTok.toLocaleString('en-US')} tokens（触发阈值的 ${retainPct}%）`,
    );
  }
  return lines.join('\n');
}
