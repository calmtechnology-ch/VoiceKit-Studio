import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createFirmwareReleaseManager } from '../public/js/firmware/firmwareReleaseManager.js';
import { verifyPackageFiles } from '../public/js/firmware/firmwareValidator.js';
import { CAPABILITY_REASONS, detectBrowserCapabilities } from '../public/js/platform/browserCapabilities.js';
import {
  RUNTIME_EDITIONS,
  detectRuntimeEdition,
  getRuntimeConfig,
  resolveAppUrl,
  resolveFirmwareFileUrl,
} from '../public/js/platform/resourceResolver.js';
import { APP_VERSION } from '../public/js/views/viewRouter.js';
import { buildWebEdition } from '../tools/build-web.mjs';
import { createStaticWebServer } from '../tools/preview-web.mjs';
import { verifyWebDistribution } from '../tools/verify-web.mjs';

test('v0.6.0 — resourceResolver distingue proprement Local Edition et Web Edition sans dépendre du domaine', () => {
  const fakeDocWeb = {
    baseURI: 'https://calmtechnology-ch.github.io/VoiceKit-Studio/',
    querySelector: (sel) => (sel.includes('voicekit-runtime') ? { getAttribute: () => 'web' } : null),
  };
  const fakeDocLocal = {
    baseURI: 'http://127.0.0.1:3000/',
    querySelector: (sel) => (sel.includes('voicekit-runtime') ? { getAttribute: () => 'local' } : null),
  };

  assert.equal(detectRuntimeEdition({ doc: fakeDocWeb }), RUNTIME_EDITIONS.WEB);
  assert.equal(detectRuntimeEdition({ doc: fakeDocLocal }), RUNTIME_EDITIONS.LOCAL);

  const webCfg = getRuntimeConfig({ doc: fakeDocWeb });
  assert.equal(webCfg.isWebEdition, true);
  assert.equal(webCfg.enableRemoteGithub, false);
  assert.equal(webCfg.profilesCatalogUrl, 'https://calmtechnology-ch.github.io/VoiceKit-Studio/data/profiles.json');
  assert.equal(
    webCfg.firmwareCatalogUrl,
    'https://calmtechnology-ch.github.io/VoiceKit-Studio/data/firmware-catalog.json'
  );
  assert.equal(
    webCfg.esptoolBundleUrl,
    'https://calmtechnology-ch.github.io/VoiceKit-Studio/vendor/esptool-js/bundle.js'
  );

  // Fonctionne aussi dans un sous-répertoire arbitraire ou à la racine d'un domaine personnalisé
  const customRoot = getRuntimeConfig({
    baseUrl: 'https://studio.calmtechnology.example/',
    edition: RUNTIME_EDITIONS.WEB,
  });
  assert.equal(customRoot.profilesCatalogUrl, 'https://studio.calmtechnology.example/data/profiles.json');
  assert.equal(
    resolveFirmwareFileUrl('firmware/generic/pkg-v1', 'firmware.bin', {
      baseUrl: 'https://studio.calmtechnology.example/app/v2/',
      edition: RUNTIME_EDITIONS.WEB,
    }),
    'https://studio.calmtechnology.example/app/v2/firmware/generic/pkg-v1/firmware.bin'
  );

  const localCfg = getRuntimeConfig({ doc: fakeDocLocal });
  assert.equal(localCfg.isLocalEdition, true);
  assert.equal(localCfg.profilesCatalogUrl, 'http://127.0.0.1:3000/api/profiles');
  assert.equal(localCfg.firmwareCatalogUrl, 'http://127.0.0.1:3000/api/firmware/catalog');
  assert.equal(resolveAppUrl('vendor/esptool-js/bundle.js', { doc: fakeDocLocal }), 'http://127.0.0.1:3000/vendor/esptool-js/bundle.js');
});

test('v0.6.0 — browserCapabilities détecte contexte non sécurisé et absence de Web Serial', () => {
  const insecure = detectBrowserCapabilities({
    win: { isSecureContext: false },
    nav: { serial: { getPorts: () => [], requestPort: () => {} } },
  });
  assert.equal(insecure.webSerialSupported, false);
  assert.equal(insecure.reason, CAPABILITY_REASONS.INSECURE_CONTEXT);

  const noSerial = detectBrowserCapabilities({
    win: { isSecureContext: true },
    nav: {},
  });
  assert.equal(noSerial.webSerialSupported, false);
  assert.equal(noSerial.reason, CAPABILITY_REASONS.WEB_SERIAL_UNAVAILABLE);

  const ok = detectBrowserCapabilities({
    win: { isSecureContext: true },
    nav: { serial: { getPorts: async () => [], requestPort: async () => ({}) } },
  });
  assert.equal(ok.webSerialSupported, true);
  assert.equal(ok.reason, null);
});

test('v0.6.0 — build:web produit une distribution statique autonome, reproductible et vérifiée par verify:web', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-web-dist-'));
  try {
    const r1 = buildWebEdition({ outDir: tmpDir, silent: true });
    const r2 = buildWebEdition({ outDir: tmpDir, silent: true });
    assert.equal(r1.buildId, r2.buildId, 'Le build Web doit être reproductible');
    assert.equal(r1.appVersion, APP_VERSION);
    assert.equal(r1.complete, true);
    assert.ok(r1.profilesCount >= 6);

    const verification = verifyWebDistribution({ distDir: tmpDir, silent: true });
    assert.equal(verification.valid, true, `Erreurs verify:web : ${verification.errors.join(' | ')}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v0.6.0 — preview:web sert dist-web/ sous /VoiceKit-Studio/ et retourne 404 sur /api/*', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-web-preview-'));
  let server = null;
  try {
    buildWebEdition({ outDir: tmpDir, silent: true });
    server = createStaticWebServer({ distDir: tmpDir, basePath: '/VoiceKit-Studio' });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const origin = `http://127.0.0.1:${port}`;

    // Page d'accueil sous sous-répertoire
    const home = await fetch(`${origin}/VoiceKit-Studio/`);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /voicekit-runtime" content="web"/);

    // Catalogue profils statique
    const prof = await fetch(`${origin}/VoiceKit-Studio/data/profiles.json`);
    assert.equal(prof.status, 200);
    const profData = await prof.json();
    assert.ok(Array.isArray(profData.profiles) && profData.profiles.length >= 6);

    // Catalogue firmware statique + chargement esptool-js
    const fw = await fetch(`${origin}/VoiceKit-Studio/data/firmware-catalog.json`);
    assert.equal(fw.status, 200);
    const fwData = await fw.json();
    assert.equal(fwData.available, true);
    assert.equal(fwData.baseUrl.startsWith('/'), false);

    const esptool = await fetch(`${origin}/VoiceKit-Studio/vendor/esptool-js/bundle.js`);
    assert.equal(esptool.status, 200);

    // Les routes serveur locales /api/* doivent retourner 404
    const apiRoot = await fetch(`${origin}/api/profiles`);
    assert.equal(apiRoot.status, 404);
    const apiSub = await fetch(`${origin}/VoiceKit-Studio/api/profiles`);
    assert.equal(apiSub.status, 404);

    // Vérification téléchargement et intégrité SHA-256 via FirmwareReleaseManager en mode Web
    const webRuntime = getRuntimeConfig({
      baseUrl: `${origin}/VoiceKit-Studio/`,
      edition: RUNTIME_EDITIONS.WEB,
    });
    const relMgr = createFirmwareReleaseManager({ runtimeConfig: webRuntime });
    const avail = await relMgr.checkAvailableFirmware();
    assert.equal(avail.available, true);
    assert.equal(avail.entry.source, 'web-static');

    const downloaded = await relMgr.downloadEntryPackage();
    assert.equal(downloaded.validation.valid, true);

    // Corruption d'un binaire -> refus obligatoire
    const corruptedMap = new Map(downloaded.fileMap);
    const firstKey = downloaded.manifest.files[0].path;
    const badBytes = new Uint8Array(corruptedMap.get(firstKey));
    badBytes[0] ^= 0xff;
    corruptedMap.set(firstKey, badBytes);
    const badCheck = await verifyPackageFiles(downloaded.manifest, corruptedMap);
    assert.equal(badCheck.valid, false);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v0.7.1.3 — Cohérence de version (0.7.1.3 / 0.7.1+3)', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  const html = fs.readFileSync(path.resolve('public/index.html'), 'utf8');
  assert.equal(APP_VERSION, '0.7.1.3');
  assert.equal(pkg.version, '0.7.1+3');
  assert.match(html, /VoiceKit Studio v0\.7\.1\.3/);
  assert.match(html, /Local Edition/);
  assert.match(html, /id="info-dialog"/);
});
