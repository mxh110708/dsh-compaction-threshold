import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONTEXT_WINDOW,
  applyConfigToCompaction,
  computePolicy,
  formatStatus,
  matchesPreset,
  normalizeConfig,
  parseCommandArgs,
  restoreAllCompactions,
  restoreCompaction,
} from '../core.js';

test('computePolicy hits exact 350K tokens on 1M DeepSeek window', () => {
  const config = normalizeConfig({ thresholdTokens: 350000, thresholdRatio: 0.75, retainRatio: 0.16 });
  const policy = computePolicy(config, DEFAULT_CONTEXT_WINDOW);
  assert.equal(policy.contextWindow, 1048576);
  assert.equal(policy.targetTokens, 350000);
  assert.equal(policy.retainTokens, 56000);
  assert.equal(policy.retainOfThreshold, 0.16);
  assert.ok(policy.retainRatio < policy.thresholdRatio);
  assert.ok(Math.abs(policy.retainRatio - policy.thresholdRatio * 0.16) < 1e-12);
});

test('computePolicy hits exact 512K tokens on 1M window', () => {
  const config = normalizeConfig({ thresholdTokens: 512000, thresholdRatio: 0.75, retainRatio: 0.16 });
  const policy = computePolicy(config, 1048576);
  assert.equal(policy.targetTokens, 512000);
});

test('computePolicy caps at thresholdRatio on smaller 128K window', () => {
  const config = normalizeConfig({ thresholdTokens: 350000, thresholdRatio: 0.75, retainRatio: 0.16 });
  const policy = computePolicy(config, 128000);
  assert.equal(policy.thresholdRatio, 0.75);
  assert.equal(policy.targetTokens, 96000);
  assert.equal(policy.retainTokens, 15360);
  assert.ok(Math.abs(policy.retainRatio - 0.12) < 1e-12);
});

test('computePolicy scales retainRatio proportionally on low thresholdRatio', () => {
  const config = normalizeConfig({ thresholdTokens: 0, thresholdRatio: 0.1, retainRatio: 0.16 });
  const policy = computePolicy(config, 1048576);
  assert.equal(policy.thresholdRatio, 0.1);
  assert.ok(Math.abs(policy.retainRatio - 0.016) < 1e-12);
  assert.ok(policy.retainRatio < policy.thresholdRatio);
});

test('matchesPreset defaults to all non-chat modes and supports explicit lists', () => {
  const defaults = normalizeConfig({});
  assert.deepEqual(defaults.presets, ['*']);
  assert.deepEqual(defaults.excludePresets, ['chat']);

  assert.equal(matchesPreset(defaults.presets, 'standard', defaults.excludePresets), true);
  assert.equal(matchesPreset(defaults.presets, 'ptc', defaults.excludePresets), true);
  assert.equal(matchesPreset(defaults.presets, 'minimal', defaults.excludePresets), true);
  assert.equal(matchesPreset(defaults.presets, 'cordis', defaults.excludePresets), true);
  assert.equal(matchesPreset(defaults.presets, 'my-custom-mode', defaults.excludePresets), true);
  assert.equal(matchesPreset(defaults.presets, 'chat', defaults.excludePresets), false);

  assert.equal(matchesPreset(['standard', 'ptc'], 'minimal', []), false);
  assert.equal(matchesPreset(['*'], 'chat', []), true);
  assert.equal(matchesPreset([], 'standard', []), false);
});

test('parseCommandArgs handles status, tokens, percentages, presets, retain, toggle, and errors', () => {
  assert.deepEqual(parseCommandArgs(''), { action: 'status' });
  assert.deepEqual(parseCommandArgs('350k'), { action: 'set', thresholdTokens: 350000 });
  assert.deepEqual(parseCommandArgs('512K'), { action: 'set', thresholdTokens: 512000 });
  assert.deepEqual(parseCommandArgs('400000'), { action: 'set', thresholdTokens: 400000 });
  assert.deepEqual(parseCommandArgs('0.5m'), { action: 'set', thresholdTokens: 500000 });
  assert.deepEqual(parseCommandArgs('40%'), { action: 'set', thresholdTokens: 0, thresholdRatio: 0.4 });
  assert.deepEqual(parseCommandArgs('0.35'), { action: 'set', thresholdTokens: 0, thresholdRatio: 0.35 });
  assert.deepEqual(parseCommandArgs('on'), { action: 'toggle', enabled: true });
  assert.deepEqual(parseCommandArgs('off'), { action: 'toggle', enabled: false });
  assert.deepEqual(parseCommandArgs('presets standard,ptc'), {
    action: 'presets',
    presets: ['standard', 'ptc'],
  });
  assert.deepEqual(parseCommandArgs('presets all'), { action: 'presets', presets: ['*'] });
  assert.deepEqual(parseCommandArgs('exclude chat'), { action: 'exclude', excludePresets: ['chat'] });
  assert.deepEqual(parseCommandArgs('exclude none'), { action: 'exclude', excludePresets: [] });
  assert.deepEqual(parseCommandArgs('retain 12%'), { action: 'retain', retainRatio: 0.12 });
  assert.equal(parseCommandArgs('99%').action, 'help');
  assert.equal(parseCommandArgs('invalid-arg').action, 'help');
});

test('applyConfigToCompaction and restoreAllCompactions preserve and restore original config', () => {
  const original = Object.freeze({
    thresholdRatio: 0.8,
    headroomTokens: 65536,
    retainRatio: 0.16,
    retainTokens: 12345,
    modelPolicies: [],
    auto: true,
  });
  const compaction = { config: original };
  const originals = new Map();

  const policy = computePolicy(normalizeConfig({ thresholdTokens: 350000 }), 1048576);
  assert.equal(applyConfigToCompaction(compaction, originals, policy), true);
  assert.equal(Object.isFrozen(compaction.config), true);
  assert.equal(compaction.config.thresholdRatio, policy.thresholdRatio);
  assert.equal(compaction.config.retainRatio, policy.retainRatio);
  assert.equal(compaction.config.retainTokens, undefined);
  assert.equal(compaction.config.headroomTokens, 65536);

  assert.equal(restoreCompaction(compaction, originals), true);
  assert.equal(compaction.config, original);

  applyConfigToCompaction(compaction, originals, policy);
  assert.equal(restoreAllCompactions(originals), 1);
  assert.equal(compaction.config, original);
  assert.equal(originals.size, 0);
});

test('formatStatus renders readable summary', () => {
  const cfg = normalizeConfig({ thresholdTokens: 350000 });
  const policy = computePolicy(cfg, 1048576);
  const text = formatStatus(cfg, { presetId: 'standard', policy, active: true });
  assert.match(text, /350,000/);
  assert.match(text, /56,000/);
  assert.match(text, /standard/);
  assert.match(text, /已接管/);
});
