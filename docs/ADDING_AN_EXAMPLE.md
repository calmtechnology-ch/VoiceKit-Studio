# Adding a New Interactive Example to VoiceKit Studio

VoiceKit Studio v0.7.1 uses a centralized, extensible registry (`public/js/apps/applicationRegistry.js`) so future examples (such as **Voice Translator**, **Talking Clock**, **Voice Weather Station**, **Wake Word**, **Continuous Dictation**, or **Audio Diagnostics**) can be added with minimal core changes.

---

## 1. Register the Example Definition

Add a new entry to `BUILTIN_EXAMPLE_ENTRIES` (or call `registry.register(definition)`) in `public/js/apps/applicationRegistry.js`:

```js
registry.register({
  id: 'talking-clock',
  type: 'clock',
  version: '1.0.0',
  icon: 'tts', // or add a new SVG icon in applicationsView.js (no emojis)
  category: 'speech',
  name: { fr: 'Horloge parlante', en: 'Talking Clock' },
  description: {
    fr: 'Annonce l’heure actuelle sur le haut-parleur du CoreS3.',
    en: 'Announces the current time on the CoreS3 speaker.',
  },
  featureTag: { fr: 'NTP + Synthèse vocale', en: 'NTP + Text to Speech' },
  voiceKitFeatures: ['VoiceKit::say()', 'WiFiMode::MANAGED_WIFI'],
  capabilities: ['speaker', 'display'],
  compatibleProviders: ['gemini', 'openai'],
  configurableParams: ['language', 'voice', 'volume'],
  executionMode: 'try', // 'try' or 'autonomous'
  requiresAppEngine: false,
  requiredCapability: null, // e.g. 'supportsSttDemo' or 'supportsApplications'
  minFirmwareVersion: '0.5.1',
  configurableView: 'clock-demo',
  codeSource: {
    officialPath: 'examples/MinimalTTS/src/main.cpp',
    voiceKitVersion: '0.6.7.2',
    adaptedForStudio: true,
    githubUrl: 'https://github.com/calmtechnology-ch/VoiceKit',
  },
  pedagogy: {
    discover: { fr: '...', en: '...' },
    pipeline: {
      fr: ['NTP', 'Heure locale', 'VoiceKit TTS', 'Haut-parleur CoreS3'],
      en: ['NTP', 'Local time', 'VoiceKit TTS', 'CoreS3 speaker'],
    },
  },
});
```

---

## 2. Add Bilingual Strings

Add all FR and EN labels to `public/js/apps/examplesI18n.js` under both `fr` and `en` keys (verified automatically by `tests/v071-interactive-examples.test.mjs`).

---

## 3. Provide the Compilable C++ Example

Add a case for your `appId` in `buildExampleCodeBundle()` inside `public/js/apps/exampleCodeGenerator.js`:
- Use real VoiceKit v0.6.7.2 APIs (`<VoiceKit.h>`, `<M5Unified.h>`).
- Never embed personal secrets — always include `secrets.example.h`.
- Escape user parameters with `escapeCppString()`.
- Keep CoreS3 native 320×240 landscape (`M5.Display.setRotation(0)` / default — never `setRotation(1)`).

---

## 4. Render the Interactive View & Firmware Support (if needed)

- Add a renderer function in `public/js/views/applicationsView.js` following the 4-section pedagogical structure (**Discover**, **Try**, **Understand**, **View code**).
- If the example needs new CoreS3 hardware actions, expose a capability flag in `VoiceController::writeCapabilitiesJson()` and guard the UI with that flag so older firmwares degrade gracefully.
- Add unit tests in `tests/v071-interactive-examples.test.mjs` and verify PlatformIO compilation of the generated C++ example.
