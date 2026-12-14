import test from 'node:test';
import assert from 'node:assert/strict';
import { alignAssistant, translate } from '../public/js/language.js';
import { createDefaultConfig, computeConfigPatch } from '../public/js/configuration.js';
import { createConfigSyncController } from '../public/js/configSyncController.js';

test('English UI covers home, USB and dynamic setup messages', () => {
  assert.equal(translate('Connecter mon CoreS3'), 'Connect my CoreS3');
  assert.equal(translate('Votre CoreS3 a été déconnecté.'), 'Your CoreS3 has been disconnected.');
  assert.equal(translate('Wi-Fi connecté à Réseau $&'), 'Wi-Fi connected to Réseau $&');
  assert.equal(translate('Clé API Google Gemini'), 'Google Gemini API key');
  assert.equal(translate('🎙 PARLER'), '🎙 TALK');
});

test('Stock Oscar instructions follow the UI in both directions', () => {
  const c = createDefaultConfig();
  alignAssistant(c, 'en-US');
  assert.match(c.systemPrompt, /Reply in English/);
  assert.equal(c.language, 'en-US');
  alignAssistant(c, 'fr-CH');
  assert.deepEqual(c, createDefaultConfig());
});

test('Custom instructions, name, voice, provider and audio settings stay intact', () => {
  const original = { ...createDefaultConfig(), systemPrompt: 'Explain astronomy.', role: 'Teacher', assistantName: 'Luna' };
  const c = { ...original };
  alignAssistant(c, 'en-GB');
  assert.deepEqual(computeConfigPatch(c, original), { language: 'en-GB' });
});

test('FR / EN changes go through apply and confirmed auto-save', async () => {
  const state = { connectionState: 'connected', deviceStatus: { state: 'READY' },
    draftConfig: createDefaultConfig(), appliedConfig: createDefaultConfig(), savedConfig: createDefaultConfig() };
  const calls = [];
  const serial = {
    isConnected: () => true,
    applyConfig: async patch => {
      calls.push(['apply', patch.language]);
      return { ok: true, data: { active: { ...state.appliedConfig, ...patch } } };
    },
    saveConfig: async saved => {
      calls.push(['save', saved.language]);
      return { ok: true, data: { saved, persisted: true } };
    },
  };
  let savedResolve;
  const sync = createConfigSyncController({ getState: () => state, serial,
    autoSaveEnabled: true, autoSaveDelayMs: 10,
    onAppliedConfig: c => { state.appliedConfig = c; },
    onSavedConfig: c => { state.savedConfig = c; savedResolve(); },
  });
  for (const locale of ['en-US', 'fr-CH']) {
    const done = new Promise(resolve => { savedResolve = resolve; });
    alignAssistant(state.draftConfig, locale);
    sync.scheduleApply({ immediate: true });
    await done;
    assert.equal(state.savedConfig.language, locale);
  }
  assert.deepEqual(calls, [['apply','en-US'], ['save','en-US'], ['apply','fr-CH'], ['save','fr-CH']]);
});

test('Switching the UI preserves the same nodes and restores French after a dynamic update', async t => {
  const { installLanguageSwitch, readLocale } = await import('../public/js/language.js');
  const { createHomeView } = await import('../public/js/views/homeView.js');
  class Element {
    nodeType = 1;
    style = {};
    childNodes = [];
    attrs = new Map();
    setAttribute(k,v) { this.attrs.set(k,v); }
    getAttribute(k) { return this.attrs.get(k); }
    hasAttribute(k) { return this.attrs.has(k); }
    addEventListener(type, fn) { this[type] = fn; }
    appendChild(node) { this.childNodes.push(node); node.parentElement = this; }
    append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
    replaceChildren() { this.childNodes = []; }
    closest() { return null; }
    set textContent(data) { this.appendChild({ nodeType: 3, data }); }
    get textContent() { return this.childNodes.map(n => n.data ?? n.textContent).join(' '); }
  }
  const buttons = ['fr','en'].map(lang => Object.assign(new Element(), { lang }));
  const body = new Element();
  const storage = new Map();
  let notify;
  const mocks = {
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    document: { documentElement: {}, body, createElement: () => new Element(),
      querySelector: () => ({ querySelectorAll: () => buttons }) },
    MutationObserver: class {
      constructor(fn) { notify = fn; }
      observe() {}
      disconnect() {}
      takeRecords() {}
    },
    localStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) },
  };
  for (const [key, value] of Object.entries(mocks)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  createHomeView({ container: body, actions: {} }).render({ webSerialSupported: true }, {});
  const card = body.childNodes[0];
  const set = installLanguageSwitch(null, lang => set(lang === 'en' ? 'en-US' : 'fr-CH'));
  buttons[1].click();
  assert.equal(readLocale(), 'en-US');
  assert.equal(card.getAttribute('aria-label'), 'Welcome to VoiceKit Studio');
  assert.match(body.textContent, /Connect my CoreS3/);
  const note = new Element();
  note.textContent = 'Votre CoreS3 a été déconnecté.';
  body.appendChild(note);
  notify([{ type: 'childList', addedNodes: [note] }]);
  assert.equal(note.textContent, 'Your CoreS3 has been disconnected.');
  buttons[0].click();
  assert.equal(body.childNodes[0], card);
  assert.match(body.textContent, /Connecter mon CoreS3/);
  assert.equal(note.textContent, 'Votre CoreS3 a été déconnecté.');
  assert.equal(readLocale(), 'fr-CH');
});
