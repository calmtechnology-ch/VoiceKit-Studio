import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { APP_VERSION } from '../public/js/views/viewRouter.js';

const ROOT = process.cwd();

test('v0.7.1.4 — Tests C++ natifs de mise en page STT (SttTextLayout + SttFont)', (t) => {
  let hasGpp = false;
  try {
    execFileSync('g++', ['--version'], { stdio: 'ignore' });
    hasGpp = true;
  } catch {
    hasGpp = false;
  }
  if (!hasGpp) {
    t.skip('g++ indisponible dans cet environnement');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-stt-layout-'));
  const binPath = path.join(tmpDir, process.platform === 'win32' ? 'test_stt_layout.exe' : 'test_stt_layout');
  try {
    execFileSync(
      'g++',
      ['-std=c++17', '-Wall', '-Wextra', '-Werror', path.join(ROOT, 'tests', 'cpp', 'test_stt_layout.cpp'), '-o', binPath],
      { stdio: 'pipe' }
    );
    const out = execFileSync(binPath, { encoding: 'utf8' });
    assert.match(out, /ALL STT LAYOUT C\+\+ TESTS PASSED/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v0.7.1.5 — Cohérence firmware générique v0.5.3, Version.h, latest.json et empreintes SHA-256', () => {
  assert.equal(APP_VERSION, '0.7.1.5');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  assert.equal(pkg.version, '0.7.1+5');
  assert.equal(lock.version, '0.7.1+5');
  assert.equal(lock.packages[''].version, '0.7.1+5');

  const versionH = fs.readFileSync(path.join(ROOT, 'firmware', 'include', 'Version.h'), 'utf8');
  assert.match(versionH, /kFirmwareVersion\s*=\s*"0\.5\.3"/);
  assert.match(versionH, /kVoiceKitExpectedVersion\s*=\s*"0\.6\.7\.2"/);
  assert.match(versionH, /kProtocolVersion\s*=\s*1;/);

  const latestPath = path.join(ROOT, 'firmware-packages', 'generic', 'latest.json');
  const latest = JSON.parse(fs.readFileSync(latestPath, 'utf8'));
  assert.equal(latest.firmwareVersion, '0.5.3');
  assert.equal(latest.packageDir, 'voicekit-studio-v0.5.3-generic');
  assert.equal(latest.voiceKitVersion, '0.6.7.2');

  const pkgDir = path.join(ROOT, 'firmware-packages', 'generic', latest.packageDir);
  const manifestPath = path.join(pkgDir, 'manifest.json');
  assert.equal(fs.existsSync(manifestPath), true, 'manifest.json du paquet v0.5.3 présent');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.firmwareVersion, '0.5.3');
  assert.equal(manifest.containsSecrets, false);
  assert.equal(manifest.nvsPreservedOnUpdate, true);
  assert.equal(manifest.environment, 'm5stack-cores3-generic');

  for (const fileEntry of manifest.files) {
    const filePath = path.join(pkgDir, fileEntry.path);
    assert.equal(fs.existsSync(filePath), true, `Binaire présent : ${fileEntry.path}`);
    const buf = fs.readFileSync(filePath);
    assert.equal(buf.byteLength, fileEntry.size, `Taille exacte pour ${fileEntry.path}`);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    assert.equal(sha, fileEntry.sha256, `Empreinte SHA-256 valide pour ${fileEntry.path}`);
  }
});
