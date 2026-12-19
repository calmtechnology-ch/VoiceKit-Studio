import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_VOICE_CATALOG, SUPPORTED_LANGUAGES } from '../public/js/configuration.js';
import { resolveCapabilities } from '../public/js/simple/capabilityResolver.js';
import { resolveFieldEditorSpec } from '../public/js/simple/sentenceRenderer.js';

test('v0.7.1.1 — resolveFieldEditorSpec résout valeurs dynamiques et statiques en préservant false, 0 et onCommit', () => {
  const calls = [];
  const onCommit = (v) => calls.push(v);
  const state = { flag: false, count: 0, text: '' };
  const caps = { maxLen: 42 };

  const dynamicBool = resolveFieldEditorSpec(
    {
      type: 'boolean',
      field: 'flag',
      label: 'Option',
      getValue: (st) => st.flag,
      getOptions: () => [
        { value: true, label: 'Oui' },
        { value: false, label: 'Non' },
      ],
    },
    { state, caps, onCommit }
  );
  assert.equal(dynamicBool.value, false);
  assert.equal(dynamicBool.options.length, 2);
  assert.equal(dynamicBool.onCommit, onCommit);

  const dynamicZero = resolveFieldEditorSpec(
    {
      type: 'range',
      field: 'count',
      label: 'Volume',
      min: 0,
      max: 100,
      step: 1,
      formatValue: (v) => `${v} %`,
      getValue: (st) => st.count,
    },
    { state, caps, onCommit }
  );
  assert.equal(dynamicZero.value, 0);
  assert.equal(dynamicZero.step, 1);
  assert.equal(dynamicZero.formatValue(81), '81 %');

  const staticItem = resolveFieldEditorSpec(
    {
      type: 'text-input',
      field: 'name',
      label: 'Nom',
      value: '',
      hint: 'Aide statique',
      maxLength: 30,
      options: [{ value: 'a', label: 'A' }],
    },
    { state, caps, onCommit }
  );
  assert.equal(staticItem.value, '');
  assert.equal(staticItem.hint, 'Aide statique');
  assert.equal(staticItem.maxLength, 30);
  assert.deepEqual(staticItem.options, [{ value: 'a', label: 'A' }]);

  dynamicZero.onCommit(67);
  assert.deepEqual(calls, [67]);
});

test('v0.7.1.1 — resolveFieldEditorSpec recalcule les voix après changement de fournisseur et gère un catalogue vide', () => {
  const state = {
    connectionState: 'connected',
    capabilities: { providers: { openai: { available: true }, gemini: { available: false } } },
    voiceCatalog: DEFAULT_VOICE_CATALOG,
    ttsDemo: { provider: 'openai', voice: 'echo' },
  };
  const caps = resolveCapabilities(state);

  const voiceToken = {
    type: 'voice',
    field: 'voice',
    label: 'Voix',
    getValue: (st) => st.ttsDemo.voice,
    getOptions: (st, c) => c.getVoicesForProvider(st.ttsDemo.provider),
  };

  const openaiSpec = resolveFieldEditorSpec(voiceToken, { state, caps });
  assert.equal(openaiSpec.value, 'echo');
  assert.ok(openaiSpec.options.some((v) => v.id === 'echo'));
  assert.ok(openaiSpec.options.every((v) => v.provider === 'openai'));

  // Bascule vers Gemini sans exiger deux clés API
  state.ttsDemo.provider = 'gemini';
  state.ttsDemo.voice = 'Kore';
  const geminiSpec = resolveFieldEditorSpec(voiceToken, { state, caps });
  assert.equal(geminiSpec.value, 'Kore');
  assert.ok(geminiSpec.options.some((v) => v.id === 'Kore'));
  assert.ok(geminiSpec.options.every((v) => v.provider === 'gemini'));

  // Catalogue USB vide / indisponible -> repli propre sur DEFAULT_VOICE_CATALOG
  const emptyCatalogCaps = resolveCapabilities({
    connectionState: 'connected',
    voiceCatalog: { openai: [], gemini: [] },
  });
  const fallbackSpec = resolveFieldEditorSpec(voiceToken, {
    state: { ttsDemo: { provider: 'openai', voice: 'echo' } },
    caps: emptyCatalogCaps,
  });
  assert.ok(fallbackSpec.options.length >= DEFAULT_VOICE_CATALOG.openai.length);
  assert.ok(fallbackSpec.options.some((v) => v.id === 'echo'));

  // Langues prises en charge complètes (dont fr-CH)
  assert.equal(caps.languages.length, SUPPORTED_LANGUAGES.length);
  assert.ok(caps.languages.some((l) => l.value === 'fr-CH'));
});
