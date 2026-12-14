window.__ModuleLoader__.load({
  id: '@mxh110708/dsh-compaction-threshold',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const WINDOW_1M = 1048576;
    const BUILTIN_MODES = [
      { id: 'standard', label: '标准模式' },
      { id: 'chat', label: '聊天模式' },
      { id: 'ptc', label: 'PTC 模式' },
      { id: 'minimal', label: '极简模式' },
      { id: 'cordis', label: '创造模式' },
    ];
    const BUILTIN_MODE_IDS = new Set(BUILTIN_MODES.map((m) => m.id));

    function round1(num) {
      return Math.round(num * 10) / 10;
    }

    function decodeModeSelection(presets, excludePresets) {
      const pList = Array.isArray(presets) && presets.length > 0 ? presets : ['*'];
      const eSet = new Set(Array.isArray(excludePresets) ? excludePresets : []);
      if (pList.includes('*')) {
        const selected = new Set(
          BUILTIN_MODES.map((m) => m.id).filter((id) => !eSet.has(id)),
        );
        return { selected, includeCustom: true, extraCustom: [] };
      }
      const pSet = new Set(pList);
      const selected = new Set(
        BUILTIN_MODES.map((m) => m.id).filter((id) => pSet.has(id) && !eSet.has(id)),
      );
      const extraCustom = pList.filter((id) => !BUILTIN_MODE_IDS.has(id) && !eSet.has(id));
      return { selected, includeCustom: false, extraCustom };
    }

    function encodeModeSelection(selected, includeCustom, extraCustom) {
      if (includeCustom) {
        const excludePresets = BUILTIN_MODES.map((m) => m.id).filter((id) => !selected.has(id));
        return { presets: ['*'], excludePresets };
      }
      const presets = [
        ...BUILTIN_MODES.map((m) => m.id).filter((id) => selected.has(id)),
        ...(Array.isArray(extraCustom) ? extraCustom : []),
      ];
      return { presets, excludePresets: [] };
    }

    function ToggleSwitch({ checked, disabled, onChange, label }) {
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': checked,
          'aria-label': label,
          disabled,
          onClick: () => !disabled && onChange(!checked),
          style: {
            width: 38,
            height: 22,
            borderRadius: 999,
            border: '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.16))',
            background: checked ? '#22c55e' : 'rgba(255,255,255,0.12)',
            position: 'relative',
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.5 : 1,
            padding: 0,
            transition: 'background 0.15s ease',
            flexShrink: 0,
          },
        },
        h('span', {
          style: {
            position: 'absolute',
            top: 2,
            left: checked ? 18 : 2,
            width: 16,
            height: 16,
            borderRadius: '50%',
            background: '#ffffff',
            transition: 'left 0.15s ease',
          },
        }),
      );
    }

    function CompactionConfigPanel({ form }) {
      const subscribe = React.useCallback((cb) => form.subscribe(cb), [form]);
      const getSnapshot = React.useCallback(() => form.getSnapshot(), [form]);
      const snap = React.useSyncExternalStore(subscribe, getSnapshot);

      const val = snap.value || {};
      const initTokens = val.thresholdTokens ?? 350000;
      const initIsTokens = initTokens > 0;
      const initRatioPct = round1((val.thresholdRatio ?? 0.75) * 100);

      const initModes = decodeModeSelection(val.presets ?? ['*'], val.excludePresets ?? ['chat']);

      const [enabled, setEnabled] = React.useState(val.enabled !== false);
      const [thresholdMode, setThresholdMode] = React.useState(initIsTokens ? 'tokens' : 'ratio');
      const [tokensText, setTokensText] = React.useState(initIsTokens ? String(initTokens) : '350000');
      const [capRatioPct, setCapRatioPct] = React.useState(initIsTokens ? initRatioPct : 75);
      const [ratioPct, setRatioPct] = React.useState(initIsTokens ? 75 : initRatioPct);
      const [retainPct, setRetainPct] = React.useState(round1((val.retainRatio ?? 0.16) * 100));
      const [selectedModes, setSelectedModes] = React.useState(() => initModes.selected);
      const [includeCustom, setIncludeCustom] = React.useState(initModes.includeCustom);
      const [extraCustom, setExtraCustom] = React.useState(initModes.extraCustom);
      const [saving, setSaving] = React.useState(false);
      const [notice, setNotice] = React.useState(null);

      React.useEffect(() => {
        if (snap.status !== 'ready' || !snap.value) return;
        const nextTokens = snap.value.thresholdTokens ?? 350000;
        const isTokens = nextTokens > 0;
        const nextRatioPct = round1((snap.value.thresholdRatio ?? 0.75) * 100);
        const nextModes = decodeModeSelection(
          snap.value.presets ?? ['*'],
          snap.value.excludePresets ?? ['chat'],
        );
        setEnabled(snap.value.enabled !== false);
        setThresholdMode(isTokens ? 'tokens' : 'ratio');
        setTokensText(isTokens ? String(nextTokens) : '350000');
        setCapRatioPct(isTokens ? nextRatioPct : 75);
        setRatioPct(isTokens ? 75 : nextRatioPct);
        setRetainPct(round1((snap.value.retainRatio ?? 0.16) * 100));
        setSelectedModes(nextModes.selected);
        setIncludeCustom(nextModes.includeCustom);
        setExtraCustom(nextModes.extraCustom);
      }, [snap.status, snap.revision]);

      const toggleMode = (modeId) => {
        setSelectedModes((prev) => {
          const next = new Set(prev);
          if (next.has(modeId)) next.delete(modeId);
          else next.add(modeId);
          return next;
        });
      };

      const writable = snap.status === 'ready' && snap.writable && !saving;

      const parsedTokens = Number(tokensText.trim());
      const validTokens = Number.isInteger(parsedTokens) && parsedTokens >= 10000;
      const effective1MRatio =
        thresholdMode === 'tokens'
          ? validTokens
            ? Math.min(capRatioPct / 100, parsedTokens / WINDOW_1M)
            : capRatioPct / 100
          : ratioPct / 100;
      const clamped1MRatio = Math.min(0.95, Math.max(0.05, Number.isFinite(effective1MRatio) ? effective1MRatio : 0.75));
      const effective1MTokens = Math.floor(WINDOW_1M * clamped1MRatio);
      const safeRetainPct = Number.isFinite(Number(retainPct))
        ? Math.min(50, Math.max(2, Number(retainPct)))
        : 16;
      const effective1MRetainTokens = Math.floor(effective1MTokens * (safeRetainPct / 100));

      const handleSave = async () => {
        setNotice(null);
        let saveTokens;
        let saveRatio;

        if (thresholdMode === 'tokens') {
          if (!validTokens) {
            setNotice({ tone: 'error', text: '目标触发 Token 数必须为 >= 10000 的整数（例如 350000）' });
            return;
          }
          const cap = Number(capRatioPct) / 100;
          if (!Number.isFinite(cap) || cap < 0.05 || cap > 0.95) {
            setNotice({ tone: 'error', text: '上下文窗口比例上限必须在 5% ~ 95% 之间' });
            return;
          }
          saveTokens = parsedTokens;
          saveRatio = Math.round(cap * 10000) / 10000;
        } else {
          const ratio = Number(ratioPct) / 100;
          if (!Number.isFinite(ratio) || ratio < 0.05 || ratio > 0.95) {
            setNotice({ tone: 'error', text: '触发百分比必须在 5% ~ 95% 之间' });
            return;
          }
          saveTokens = 0;
          saveRatio = Math.round(ratio * 10000) / 10000;
        }

        const retain = Number(retainPct) / 100;
        if (!Number.isFinite(retain) || retain < 0.02 || retain > 0.5) {
          setNotice({ tone: 'error', text: '原文保留比例必须在 2% ~ 50% 之间' });
          return;
        }
        const { presets, excludePresets } = encodeModeSelection(
          selectedModes,
          includeCustom,
          extraCustom,
        );
        if (!includeCustom && presets.length === 0) {
          setNotice({ tone: 'error', text: '请至少选中一个生效模式（如需全部停用，请关闭上方总开关）' });
          return;
        }

        setSaving(true);
        try {
          const ok = await form.mutate([
            { op: 'set', path: ['enabled'], value: enabled },
            { op: 'set', path: ['thresholdTokens'], value: saveTokens },
            { op: 'set', path: ['thresholdRatio'], value: saveRatio },
            { op: 'set', path: ['retainRatio'], value: Math.round(retain * 10000) / 10000 },
            { op: 'set', path: ['presets'], value: presets },
            { op: 'set', path: ['excludePresets'], value: excludePresets },
          ]);
          setNotice(
            ok
              ? { tone: 'success', text: '已保存并立即生效（无需重启 DSH）' }
              : { tone: 'error', text: '保存被拒绝，请检查参数范围' },
          );
        } catch (err) {
          setNotice({ tone: 'error', text: `保存失败: ${err?.message || String(err)}` });
        } finally {
          setSaving(false);
        }
      };

      const cardStyle = {
        border: '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.12))',
        borderRadius: 12,
        padding: 18,
        background: 'var(--dsw-alias-bg-surface, rgba(255,255,255,0.03))',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      };
      const subPanelStyle = {
        border: '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.1))',
        borderRadius: 10,
        padding: 14,
        background: 'var(--dsw-alias-bg-base, rgba(0,0,0,0.16))',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      };
      const rowStyle = {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 16,
      };
      const labelStyle = { fontSize: 13, fontWeight: 500, color: 'var(--dsw-alias-label-primary, #f1f5f9)' };
      const hintStyle = { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #94a3b8)', marginTop: 3 };
      const inputStyle = {
        width: '100%',
        boxSizing: 'border-box',
        padding: '8px 10px',
        borderRadius: 8,
        border: '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.16))',
        background: 'var(--dsw-alias-bg-base, rgba(0,0,0,0.22))',
        color: 'var(--dsw-alias-label-primary, #f1f5f9)',
        fontSize: 13,
        fontFamily: 'inherit',
      };
      const chipBtn = (active) => ({
        padding: '6px 12px',
        borderRadius: 8,
        border: active
          ? '1px solid #38bdf8'
          : '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.16))',
        background: active ? 'rgba(56,189,248,0.18)' : 'transparent',
        color: active ? '#e0f2fe' : 'var(--dsw-alias-label-primary, #e2e8f0)',
        fontSize: 12,
        fontWeight: active ? 600 : 400,
        cursor: writable ? 'pointer' : 'not-allowed',
      });

      if (snap.status === 'loading') {
        return h('div', { style: cardStyle }, h('div', { style: hintStyle }, '正在加载压缩阈值配置…'));
      }
      if (snap.status === 'unavailable') {
        return h(
          'div',
          { style: cardStyle },
          h('div', { style: hintStyle }, '插件当前未启用或未加载，启用后即可在此自由调整压缩阈值。'),
        );
      }

      return h(
        'div',
        { style: cardStyle },
        h(
          'div',
          { style: { fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary, #f8fafc)' } },
          '自动压缩阈值配置',
        ),
        // Master toggle
        h(
          'div',
          { style: rowStyle },
          h(
            'div',
            null,
            h('div', { style: labelStyle }, '启用自定义自动压缩阈值'),
            h('div', { style: hintStyle }, '关闭后自动恢复 DSH 官方默认压缩阈值。'),
          ),
          h(ToggleSwitch, {
            checked: enabled,
            disabled: !writable,
            label: '启用自定义自动压缩阈值',
            onChange: setEnabled,
          }),
        ),
        // Mutually exclusive threshold mode selector
        h(
          'div',
          { style: { opacity: enabled ? 1 : 0.55, display: 'flex', flexDirection: 'column', gap: 10 } },
          h(
            'div',
            { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' } },
            h(
              'div',
              null,
              h('div', { style: labelStyle }, '压缩阈值触发方式（二选一）'),
              h(
                'div',
                { style: hintStyle },
                `当前 1M 窗口（1,048,576）下实际触发点：约 ${effective1MTokens.toLocaleString('en-US')} tokens（${(clamped1MRatio * 100).toFixed(1)}%）`,
              ),
            ),
            h(
              'div',
              { style: { display: 'flex', gap: 8 } },
              h(
                'button',
                {
                  type: 'button',
                  disabled: !writable,
                  style: chipBtn(thresholdMode === 'tokens'),
                  onClick: () => setThresholdMode('tokens'),
                },
                '目标触发 Token 数',
              ),
              h(
                'button',
                {
                  type: 'button',
                  disabled: !writable,
                  style: chipBtn(thresholdMode === 'ratio'),
                  onClick: () => setThresholdMode('ratio'),
                },
                '百分比数',
              ),
            ),
          ),
          thresholdMode === 'tokens'
            ? h(
                'div',
                { style: subPanelStyle },
                // Token count input + single 350K quick button
                h(
                  'div',
                  null,
                  h(
                    'div',
                    { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                    h('div', { style: labelStyle }, '目标触发 Token 数（任意整数，≥ 10,000）'),
                    h(
                      'button',
                      {
                        type: 'button',
                        disabled: !writable,
                        style: chipBtn(validTokens && parsedTokens === 350000),
                        onClick: () => setTokensText('350000'),
                      },
                      '350K（推荐）',
                    ),
                  ),
                  h('input', {
                    type: 'number',
                    min: 10000,
                    step: 10000,
                    value: tokensText,
                    disabled: !writable,
                    placeholder: '350000',
                    onChange: (e) => setTokensText(e.target.value),
                    style: { ...inputStyle, marginTop: 8 },
                  }),
                ),
                // Ceiling / fallback ratio inside Token mode
                h(
                  'div',
                  null,
                  h(
                    'div',
                    { style: rowStyle },
                    h(
                      'div',
                      null,
                      h('div', { style: labelStyle }, '上下文窗口比例上限 / 回退比例（%）'),
                      h('div', { style: hintStyle }, '切到 128K 等小窗口模型时自动按此比例作为上限兜底，避免超出模型窗口。'),
                    ),
                    h('input', {
                      type: 'number',
                      min: 5,
                      max: 95,
                      step: 1,
                      value: capRatioPct,
                      disabled: !writable,
                      onChange: (e) => setCapRatioPct(Number(e.target.value)),
                      style: { ...inputStyle, width: 88, textAlign: 'right' },
                    }),
                  ),
                  h('input', {
                    type: 'range',
                    min: 5,
                    max: 95,
                    step: 1,
                    value: Number.isFinite(capRatioPct) ? capRatioPct : 75,
                    disabled: !writable,
                    onChange: (e) => setCapRatioPct(Number(e.target.value)),
                    style: { width: '100%', marginTop: 6, accentColor: '#38bdf8' },
                  }),
                ),
              )
            : h(
                'div',
                { style: subPanelStyle },
                // Pure percentage mode + single 75% quick button
                h(
                  'div',
                  null,
                  h(
                    'div',
                    { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                    h('div', { style: labelStyle }, '触发压缩的上下文窗口百分比（%）'),
                    h(
                      'div',
                      { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                      h(
                        'button',
                        {
                          type: 'button',
                          disabled: !writable,
                          style: chipBtn(Number(ratioPct) === 75),
                          onClick: () => setRatioPct(75),
                        },
                        '75%（官方默认）',
                      ),
                      h('input', {
                        type: 'number',
                        min: 5,
                        max: 95,
                        step: 1,
                        value: ratioPct,
                        disabled: !writable,
                        onChange: (e) => setRatioPct(Number(e.target.value)),
                        style: { ...inputStyle, width: 88, textAlign: 'right' },
                      }),
                    ),
                  ),
                  h('div', { style: hintStyle }, '纯按当前模型上下文窗口百分比触发压缩，随不同模型窗口自动等比缩放。'),
                  h('input', {
                    type: 'range',
                    min: 5,
                    max: 95,
                    step: 1,
                    value: Number.isFinite(ratioPct) ? ratioPct : 75,
                    disabled: !writable,
                    onChange: (e) => setRatioPct(Number(e.target.value)),
                    style: { width: '100%', marginTop: 8, accentColor: '#38bdf8' },
                  }),
                ),
              ),
        ),
        // Retain ratio slider + input
        h(
          'div',
          { style: { opacity: enabled ? 1 : 0.55 } },
          h(
            'div',
            { style: rowStyle },
            h(
              'div',
              null,
              h('div', { style: labelStyle }, '压缩后原文保留比例（%）'),
              h(
                'div',
                { style: hintStyle },
                `按触发阈值计算（非整窗 1M）：当前 1M 窗口下约保留最近 ${effective1MRetainTokens.toLocaleString('en-US')} tokens 原文不被压缩（触发阈值的 ${safeRetainPct}%）。`,
              ),
            ),
            h('input', {
              type: 'number',
              min: 2,
              max: 50,
              step: 1,
              value: retainPct,
              disabled: !writable,
              onChange: (e) => setRetainPct(Number(e.target.value)),
              style: { ...inputStyle, width: 88, textAlign: 'right' },
            }),
          ),
          h('input', {
            type: 'range',
            min: 2,
            max: 50,
            step: 1,
            value: Number.isFinite(retainPct) ? retainPct : 16,
            disabled: !writable,
            onChange: (e) => setRetainPct(Number(e.target.value)),
            style: { width: '100%', marginTop: 6, accentColor: '#38bdf8' },
          }),
        ),
        // Direct per-mode toggle chips
        h(
          'div',
          { style: { opacity: enabled ? 1 : 0.55 } },
          h('div', { style: labelStyle }, '生效模式'),
          h('div', { style: hintStyle }, '点击选中或取消选中需要接管自动压缩阈值的模式。'),
          h(
            'div',
            { style: { display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' } },
            [
              ...BUILTIN_MODES.map((m) => {
                const checked = selectedModes.has(m.id);
                return h(
                  'button',
                  {
                    key: m.id,
                    type: 'button',
                    role: 'checkbox',
                    'aria-checked': checked,
                    disabled: !writable,
                    style: {
                      ...chipBtn(checked),
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    },
                    onClick: () => toggleMode(m.id),
                  },
                  h(
                    'span',
                    {
                      style: {
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 14,
                        height: 14,
                        borderRadius: 4,
                        fontSize: 10,
                        lineHeight: 1,
                        border: checked
                          ? '1px solid #38bdf8'
                          : '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.28))',
                        background: checked ? '#38bdf8' : 'transparent',
                        color: '#0b1220',
                        fontWeight: 700,
                      },
                    },
                    checked ? '✓' : '',
                  ),
                  m.label,
                );
              }),
              h(
                'button',
                {
                  key: '__custom__',
                  type: 'button',
                  role: 'checkbox',
                  'aria-checked': includeCustom,
                  disabled: !writable,
                  style: {
                    ...chipBtn(includeCustom),
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  },
                  onClick: () => setIncludeCustom((v) => !v),
                },
                h(
                  'span',
                  {
                    style: {
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 14,
                      height: 14,
                      borderRadius: 4,
                      fontSize: 10,
                      lineHeight: 1,
                      border: includeCustom
                        ? '1px solid #38bdf8'
                        : '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.28))',
                      background: includeCustom ? '#38bdf8' : 'transparent',
                      color: '#0b1220',
                      fontWeight: 700,
                    },
                  },
                  includeCustom ? '✓' : '',
                ),
                '其他自定义模式',
              ),
            ],
          ),
        ),
        // Footer actions
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 4, flexWrap: 'wrap' } },
          h(
            'div',
            {
              style: {
                fontSize: 12,
                color: notice
                  ? notice.tone === 'error'
                    ? '#f87171'
                    : '#4ade80'
                  : 'var(--dsw-alias-label-secondary, #94a3b8)',
              },
            },
            notice ? notice.text : '修改后点击保存即可实时生效，无需重启 DSH。',
          ),
          h(
            'div',
            { style: { display: 'flex', gap: 8 } },
            h(
              'button',
              {
                type: 'button',
                disabled: !writable,
                style: chipBtn(false),
                onClick: () => {
                  setEnabled(true);
                  setThresholdMode('tokens');
                  setTokensText('350000');
                  setCapRatioPct(75);
                  setRatioPct(75);
                  setRetainPct(16);
                  setSelectedModes(new Set(['standard', 'ptc', 'minimal', 'cordis']));
                  setIncludeCustom(true);
                  setExtraCustom([]);
                },
              },
              '恢复默认 (350K)',
            ),
            h(
              'button',
              {
                type: 'button',
                disabled: !writable,
                onClick: handleSave,
                style: {
                  padding: '8px 16px',
                  borderRadius: 8,
                  border: 'none',
                  background: writable ? '#38bdf8' : 'rgba(148,163,184,0.3)',
                  color: '#0b1220',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: writable ? 'pointer' : 'not-allowed',
                },
              },
              saving ? '保存中…' : '保存并立即生效',
            ),
          ),
        ),
      );
    }

    return {
      inject: ['slots', 'configForms'],
      apply(ctx) {
        const form = ctx.configForms.get('compaction-threshold');
        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register(
            {
              name: 'plugins.bundle.config',
              key: '@mxh110708/dsh-compaction-threshold',
              id: 'compaction-threshold-config',
              inject: () => ({ form }),
            },
            CompactionConfigPanel,
          ),
        );
      },
    };
  },
});
