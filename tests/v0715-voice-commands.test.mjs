import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { VOICE_COMMANDS_APP_ID } from '../public/js/apps/applicationRegistry.js';
import { buildExampleCodeBundle } from '../public/js/apps/exampleCodeGenerator.js';
import { VOICE_COMMAND_PHRASES } from '../public/js/apps/voiceCommandGrammar.js';
import {
  ALLOWED_VOICE_COMMANDS,
  isAllowedLocalCommand,
  matchVoiceCommandTranscript,
} from '../public/js/apps/voiceCommandsEngine.js';

const ROOT = process.cwd();
const CORPUS = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'voice-command-corpus.json'), 'utf8')
);

function buildCorpusTsv() {
  return (
    CORPUS.cases
      .map((c) =>
        [
          c.id,
          c.transcript,
          c.recognized ? '1' : '0',
          c.command || '',
          c.param || '',
          c.expectedError || '',
        ].join('\t')
      )
      .join('\n') + '\n'
  );
}

function hasGpp() {
  try {
    execFileSync('g++', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

test('v0.7.1.5 — Moteur JS (voiceCommandsEngine.js) sur le corpus complet FR/EN (59 cas)', () => {
  assert.equal(ALLOWED_VOICE_COMMANDS.length, 8);
  assert.ok(CORPUS.cases.length >= 50);

  for (const c of CORPUS.cases) {
    const res = matchVoiceCommandTranscript(c.transcript);
    assert.equal(res.recognized, c.recognized, `[${c.id}] recognized pour "${c.transcript}"`);
    assert.equal(res.command, c.command, `[${c.id}] command pour "${c.transcript}"`);
    assert.equal(res.param, c.param, `[${c.id}] param pour "${c.transcript}"`);
    if (c.recognized) {
      assert.equal(res.error, '', `[${c.id}] pas d'erreur attendue`);
      assert.equal(isAllowedLocalCommand(res.command, res.param), true);
    } else if (c.expectedError) {
      assert.equal(res.error, c.expectedError, `[${c.id}] code d'erreur attendu`);
    }
  }
});

test('v0.7.1.5 — Parité stricte entre voiceCommandGrammar.js et firmware/include/VoiceCommandMatcher.h', () => {
  const header = fs.readFileSync(path.join(ROOT, 'firmware', 'include', 'VoiceCommandMatcher.h'), 'utf8');
  const cppEntries = [];
  const regex = /\{"([^"]+)",\s*"([^"]+)",\s*"([^"]*)"\}/g;
  let m;
  while ((m = regex.exec(header)) !== null) {
    cppEntries.push({ phrase: m[1], command: m[2], param: m[3] });
  }
  assert.deepEqual(cppEntries, VOICE_COMMAND_PHRASES);
});

test('v0.7.1.5 — Analyseur C++ de production (VoiceCommandMatcher.h) compilé nativement sur le même corpus', (t) => {
  if (!hasGpp()) {
    t.skip('g++ indisponible dans cet environnement');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-voice-cmd-cpp-'));
  const binPath = path.join(tmpDir, process.platform === 'win32' ? 'test_voice_commands.exe' : 'test_voice_commands');
  try {
    execFileSync(
      'g++',
      [
        '-std=c++17',
        '-Wall',
        '-Wextra',
        '-Werror',
        path.join(ROOT, 'tests', 'cpp', 'test_voice_commands.cpp'),
        '-o',
        binPath,
      ],
      { stdio: 'pipe' }
    );
    const out = execFileSync(binPath, { input: buildCorpusTsv(), encoding: 'utf8' });
    assert.match(out, /ALL VOICE COMMAND C\+\+ TESTS PASSED/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v0.7.1.5 — Exemple C++ réellement généré (Voir le code) : zéro indexOf, zéro secret, testé sur tout le corpus', (t) => {
  const bundle = buildExampleCodeBundle(
    VOICE_COMMANDS_APP_ID,
    { provider: 'openai', language: 'fr-CH', volume: 81 },
    false
  );

  assert.equal(bundle.code.includes('indexOf'), false, 'L’exemple généré ne doit plus utiliser indexOf');
  assert.equal(bundle.code.includes('VoiceCommandMatcher.h'), false, 'Aucune dépendance à un en-tête privé du firmware');
  assert.ok(bundle.code.includes('#include <ToolRegistry.h>'));
  assert.ok(bundle.code.includes('#include "secrets.example.h"'));
  assert.ok(bundle.code.includes('adjust_volume'));

  if (!hasGpp()) {
    t.skip('g++ indisponible dans cet environnement');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-gen-example-'));
  try {
    // Stub headers to compile and execute the EXACT generated C++ file unmodified on host
    fs.writeFileSync(
      path.join(tmpDir, 'Arduino.h'),
      `#pragma once
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
class String {
  std::string s_;
 public:
  String() = default;
  String(const char* p) : s_(p ? p : "") {}
  String(const std::string& s) : s_(s) {}
  explicit String(int v) : s_(std::to_string(v)) {}
  void trim() {
    while (!s_.empty() && (s_.front() == ' ' || s_.front() == '\\t')) s_.erase(s_.begin());
    while (!s_.empty() && (s_.back() == ' ' || s_.back() == '\\t')) s_.pop_back();
  }
  bool isEmpty() const { return s_.empty(); }
  bool startsWith(const char* p) const { return p && s_.rfind(p, 0) == 0; }
  const char* c_str() const { return s_.c_str(); }
  bool operator==(const char* o) const { return s_ == (o ? o : ""); }
  bool operator==(const String& o) const { return s_ == o.s_; }
  String operator+(const String& o) const { return String(s_ + o.s_); }
  friend String operator+(const char* a, const String& b) { return String(std::string(a ? a : "") + b.s_); }
};
struct StubSerial {
  void begin(int) {}
  void println(const char*) {}
  template <typename... Args> void printf(const char*, Args...) {}
};
static StubSerial Serial;
inline void delay(int) {}
`
    );

    fs.writeFileSync(
      path.join(tmpDir, 'M5Unified.h'),
      `#pragma once
#include <cstdint>
constexpr uint16_t TFT_RED = 1, TFT_BLUE = 2, TFT_DARKGREEN = 3, TFT_BLACK = 4, TFT_GREENYELLOW = 5, TFT_WHITE = 6, TFT_LIGHTGREY = 7;
namespace fonts {
struct DummyFont {};
static constexpr DummyFont DejaVu12{};
static constexpr DummyFont DejaVu18{};
}
struct StubDisplay {
  void fillScreen(uint16_t) {}
  void fillCircle(int, int, int, uint16_t) {}
  void fillRect(int, int, int, int, uint16_t) {}
  void fillRoundRect(int, int, int, int, int, uint16_t) {}
  void setFont(const void*) {}
  void setTextColor(uint16_t, uint16_t) {}
  void drawString(const char*, int, int) {}
  void setCursor(int, int) {}
  void setTextWrap(bool) {}
  void println(const char*) {}
};
struct StubTouchDetail { int x = 0; int y = 0; bool wasClicked() const { return false; } };
struct StubTouch { StubTouchDetail getDetail() const { return {}; } };
struct StubM5 {
  struct Cfg { bool internal_mic = false; bool internal_spk = false; };
  Cfg config() { return {}; }
  void begin(Cfg) {}
  void update() {}
  StubDisplay Display;
  StubTouch Touch;
};
static StubM5 M5;
`
    );

    fs.writeFileSync(
      path.join(tmpDir, 'ToolRegistry.h'),
      `#pragma once
#include <Arduino.h>
#include <functional>
#include <map>
#include <string>
#include <vector>
enum class ToolParamType { STRING };
enum class ToolSecurityPolicy { WRITE };
struct ToolParam {
  ToolParam(const char*, ToolParamType, bool, const char*) {}
};
struct ToolArgs {
  std::map<std::string, std::string> kv;
  void set(const char* k, const String& v) { kv[k] = v.c_str(); }
  String getString(const char* k) const {
    auto it = kv.find(k);
    return it == kv.end() ? String("") : String(it->second);
  }
};
struct ToolResult {
  static ToolResult success(const String&) { return {}; }
  static ToolResult invalidArgument(const String&) { return {}; }
};
using ToolHandler = std::function<ToolResult(const ToolArgs&)>;
struct ToolRegistry {
  int executeCount = 0;
  std::string lastCommand;
  std::string lastParam;
  void registerTool(const char*, const char*, ToolHandler, std::initializer_list<ToolParam>, ToolSecurityPolicy) {}
  void execute(const char* cmd, const ToolArgs& args = ToolArgs{}) {
    executeCount += 1;
    lastCommand = cmd ? cmd : "";
    lastParam = "";
    if (!args.kv.empty()) lastParam = args.kv.begin()->second;
  }
  void update() {}
};
`
    );

    fs.writeFileSync(
      path.join(tmpDir, 'VoiceKit.h'),
      `#pragma once
#include <Arduino.h>
#include <functional>
enum class VoiceProviderType { GEMINI, OPENAI };
enum class WiFiMode { MANAGED_WIFI };
static constexpr const char* VOICEKIT_DEFAULT_STT_INSTRUCTION = "";
struct VoiceKitConfig {
  VoiceProviderType provider = VoiceProviderType::GEMINI;
  const char* apiKey = "";
  const char* language = "";
  const char* inputTranscriptionLanguage = "";
  uint8_t volume = 65;
  WiFiMode wifiMode = WiFiMode::MANAGED_WIFI;
  const char* wifiSSID = "";
  const char* wifiPassword = "";
  bool muteSpeakerDuringSTT = true;
  const char* systemInstruction = "";
};
struct VoiceKit {
  std::function<void(const String&, bool)> cb;
  void onReady(std::function<void()>) {}
  void onTranscription(std::function<void(const String&, bool)> f) { cb = std::move(f); }
  bool begin(const VoiceKitConfig&) { return true; }
  void update() {}
  void setVolume(uint8_t) {}
  bool isListening() const { return false; }
  bool isReady() const { return true; }
  void stopListening() {}
  void listen() {}
};
`
    );

    fs.writeFileSync(path.join(tmpDir, 'secrets.example.h'), bundle.secretsHeader);
    fs.writeFileSync(
      path.join(tmpDir, 'secrets.h'),
      '#pragma once\n#define WIFI_SSID "TestNet"\n#define WIFI_PASSWORD "TestPass"\n#define GEMINI_API_KEY "test-key"\n#define OPENAI_API_KEY "test-key"\n'
    );
    for (const f of bundle.files) {
      if (f.path.startsWith('include/') && f.path !== 'include/secrets.example.h') {
        fs.writeFileSync(path.join(tmpDir, path.basename(f.path)), f.content);
      }
    }
    fs.writeFileSync(path.join(tmpDir, 'generated_example.cpp'), bundle.code);

    fs.writeFileSync(
      path.join(tmpDir, 'harness.cpp'),
      `#include <cassert>
#include <iostream>
#include <string>
#include <vector>
#include "generated_example.cpp"

static std::vector<std::string> splitTabs(const std::string& line) {
  std::vector<std::string> parts;
  size_t start = 0;
  while (true) {
    size_t pos = line.find('\\t', start);
    if (pos == std::string::npos) { parts.push_back(line.substr(start)); break; }
    parts.push_back(line.substr(start, pos - start));
    start = pos + 1;
  }
  return parts;
}

int main() {
  setup();
  assert(voice.cb);

  // Critical interim -> compound final test: ZERO executions
  voice.cb(String("Affiche un cercle"), false);
  assert(registry.executeCount == 0);
  voice.cb(String("Affiche un cercle bleu."), true);
  assert(registry.executeCount == 0);

  int count = 0;
  std::string line;
  while (std::getline(std::cin, line)) {
    if (!line.empty() && line.back() == '\\r') line.pop_back();
    if (line.empty()) continue;
    auto cols = splitTabs(line);
    const std::string& id = cols[0];
    const std::string& transcript = cols[1];
    const bool expectedRec = (cols[2] == "1");
    const std::string& expectedCmd = cols[3];
    const std::string& expectedParam = cols[4];

    registry.executeCount = 0;
    registry.lastCommand.clear();
    registry.lastParam.clear();

    voice.cb(String(transcript), true);

    const int expectedExec = expectedRec ? 1 : 0;
    if (registry.executeCount != expectedExec ||
        (expectedRec && (registry.lastCommand != expectedCmd || registry.lastParam != expectedParam))) {
      std::cerr << "GENERATED EXAMPLE MISMATCH [" << id << "] transcript=\\"" << transcript
                << "\\" exec=" << registry.executeCount
                << " cmd=" << registry.lastCommand << " param=" << registry.lastParam << "\\n";
      return 1;
    }
    ++count;
  }
  std::cout << "GENERATED EXAMPLE C++ PASSED (" << count << " corpus cases)\\n";
  return 0;
}
`
    );

    const binPath = path.join(tmpDir, process.platform === 'win32' ? 'harness.exe' : 'harness');
    execFileSync(
      'g++',
      ['-std=c++17', '-Wall', '-Wextra', `-I${tmpDir}`, path.join(tmpDir, 'harness.cpp'), '-o', binPath],
      { stdio: 'pipe' }
    );
    const out = execFileSync(binPath, { input: buildCorpusTsv(), encoding: 'utf8' });
    assert.match(out, /GENERATED EXAMPLE C\+\+ PASSED/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
