# VoiceKit Library & Official Examples Analysis (v0.6.7.2)

> **Date:** 2026-12-14  
> **Reference Library:** `https://github.com/calmtechnology-ch/VoiceKit`  
> **Pinned Version in VoiceKit Studio:** `v0.6.7.2` (commit `487d022d21aeec337d4309eabae9e777e78c01fa`)  
> **Target Hardware:** M5Stack CoreS3 (ESP32-S3, 16 MB Flash, 8 MB PSRAM, 320×240 ILI9342C touchscreen, dual ES7210 microphones, AW88298 speaker)

---

## 1. Public APIs & Architecture Overview

VoiceKit v0.6.7.2 exposes two complementary entry points and several specialized subsystems:

| Header | Role | Recommended Usage |
|---|---|---|
| `<VoiceKit.h>` | High-level unified facade (`class VoiceKit`) | Recommended for all new applications (TTS, STT, Conversation, Wake Word, Voice Profiles). |
| `<VoxCoreVoice.h>` | Underlying real-time audio/session engine (`class VoxCoreVoice`) | Direct engine access (also accessible via `voice.getEngine()`). Used by `VoiceKit-Studio` firmware and several historical examples. |
| `<VoiceKitConfig.h>` | Configuration struct `VoiceKitConfig`, enums `VoiceProviderType`, `VoiceState`, `VoiceStyle`, `VoiceTone`, `WiFiMode`, `QueuePolicy`, default instructions. | Core configuration for both `VoiceKit` and `VoxCoreVoice`. |
| `<VoiceProfileManager.h>` | Universal multi-provider voice catalog (20 voices), `VoiceProfile`, NVS persistence (never stores API keys). | Dynamic voice/language/provider switching. |
| `<ToolRegistry.h>` | Deterministic offline local command registry (`ToolRegistry`, `ToolDefinition`, `ToolArgs`, `ToolResult`, `ToolValidator`, `ToolExecutor`) with safety levels (`READ_ONLY`, `WRITE`, `SENSITIVE`). | Safe local hardware commands with closed allow-list. |
| `<VoiceInteractionController.h>` | Two-click PTT interaction state machine (`PARLER` / `TERMINER` + priority `STOP`). | Touch-based turn control. |
| `<VoiceCaptureValidator.h>` | Local Voice Activity Detection (VAD) & silence/energy rejection before sending to cloud. | Prevents hallucinated transcriptions on silent recordings. |
| `<IntegratedVoicePipeline.h>` | Full orchestrator combining STT, intent routing, local tools, AI fallback, and TTS. | Advanced multi-stage voice applications. |
| `<WakeWordConversationController.h>` | Offline ESP-SR WakeNet 9 ("Bonjour ESP") + cloud conversation lifecycle *(experimental)*. | Hands-free wake-word applications. |

### AI Providers
- **Google Gemini Live** (`VoiceProviderType::GEMINI`) — Default model: `models/gemini-2.5-flash-native-audio-latest`. WebSocket TLS real-time audio.
- **OpenAI Realtime** (`VoiceProviderType::OPENAI`) — Default model: `gpt-4o-realtime-preview` (or `gpt-realtime-mini` / configurable). WebSocket TLS real-time audio.
- Both providers support TTS (`say()`), Push-to-Talk STT (`listen()` / `stopListening()` / `cancelListening()`), bidirectional conversation (`startConversation()` / `stopConversation()`), and dynamic switching (`setProvider()` / `applyVoiceProfile()`).

### Audio Architecture
- **Capture (STT / Conversation):** Dual ES7210 microphones, 16 kHz 16-bit mono PCM streaming (`M5AudioInput`, `LiveAudioStreamer`), real-time RMS audio level via `getEngine().getAudioLevel()`.
- **Playback (TTS / Conversation):** AW88298 speaker, 24 kHz PCM playback (`M5AudioOutput`, `LiveAudioPlayer`), dedicated FreeRTOS audio task (`-DVOXCORE_AUDIO_MODE=2`), software volume 0–100 % (`setVolume()`).
- **Hardware arbitration:** Single exclusive microphone/speaker ownership prevents double initialization.

### Event & Callback Model
All callbacks (except `onAudioChunk`, which runs on the Core 1 audio task) execute safely on the main `loop()` thread via `voice.update()`:
- Lifecycle: `onReady`, `onError`, `onStateChanged`, `onProfileApplied`, `onProfileError`
- TTS: `onSpeechStarted`, `onSpeechFinished` (and `onSpeechFinishedWithId`)
- STT: `onListeningStarted`, `onListeningFinished`, `onTranscription(text, isFinal)`
- Conversation: `onUserText`, `onAssistantText`, `onConversationFinished`, `onConversationTurnMetrics`

---

## 2. Official & Archived Examples Analysis

VoiceKit v0.6.7.2 ships **12 official examples** in `examples/` and **4 archived examples** in `archive/examples/`.

### Requested Reference Examples

| Example | Location in v0.6.7.2 | Status | Feature Demonstrated | Hardware Required | Dependencies | Compatible Providers | Configurable Parameters | VoiceKit APIs Used | Reuse in Studio v0.7.1 | Limitations |
|---|---|---|---|---|---|---|---|---|---|---|
| **MinimalTTS** | `examples/MinimalTTS/` | Official (Level 1) | Pure 24 kHz Text-to-Speech on CoreS3 speaker with touch trigger and STOP | M5Stack CoreS3 only | M5CoreS3, M5Unified, VoiceKit | Gemini Live, OpenAI Realtime (default Gemini in example) | `provider`, `voice`, `language`, `volume`, text phrase, `queuePolicy` | `VoxCoreVoice` / `VoiceKit`: `begin()`, `update()`, `say()`, `stop()`, `isReady()`, `isSpeaking()`, `onReady`, `onSpeechStarted`, `onSpeechFinished`, `onError` | **Direct basis for App 1 (Make CoreS3 Speak / TTS)**. Adapted to use `<VoiceKit.h>` with dynamic provider/voice/language/volume/text reflection. | Requires 2.4 GHz Wi-Fi and valid API key. |
| **MinimalSTT** | `examples/MinimalSTT/` | Official (Level 1) | Push-to-Talk 16 kHz Speech-to-Text with live interim and final transcription | M5Stack CoreS3 only | M5CoreS3, M5Unified, VoiceKit | Gemini Live, OpenAI Realtime | `provider`, `language`, `muteSpeakerDuringSTT`, `sttFinalTimeoutMs`, max duration | `VoiceKit` / `VoxCoreVoice`: `listen()`, `stopListening()`, `cancelListening()`, `onListeningStarted`, `onListeningFinished`, `onTranscription`, `VOICEKIT_DEFAULT_STT_INSTRUCTION` | **Direct basis for App 2 (Show What I Say / STT)**. Enhanced in Studio firmware with local silence rejection (`VoiceCaptureValidator` / RMS energy gate) and live audio level telemetry. | Requires 2.4 GHz Wi-Fi and valid API key; browser/PC mic is never used. |
| **ContinuousSTT** | `archive/examples/ContinuousSTT/` | Archived *(replaced by `IntegratedVoiceDemo`)* | Hands-free continuous dictation with local VAD (`ContinuousListeningController`) | M5Stack CoreS3 only | M5CoreS3, M5Unified, VoiceKit | Gemini Live | VAD silence threshold, `startContinuousListening()`, `pause/resume` | `VoiceKit::startContinuousListening()`, `stopContinuousListening()`, `setVadConfig()` | **Catalog architecture ready** for future "Continuous Dictation" example (not implemented in v0.7.1). | Marked experimental in v0.6.7.2. |
| **WakeWordConversation** | `examples/WakeWordConversation/` | Official (Level 3, experimental) | Offline WakeNet 9 ("Bonjour ESP") → cloud conversation → return to standby | M5Stack CoreS3 only | M5CoreS3, M5Unified, VoiceKit (ESP-SR WakeNet) | Gemini Live & OpenAI Realtime | Wake word phrase, silence timeout, max session duration, stop phrases | `enableWakeWordConversation()`, `onWakeConvDetected`, `onWakeConvEnded`, `getAudioLevel()` | **Catalog architecture ready** for future "Wake Word" example (not implemented in v0.7.1). | Experimental; requires ESP-SR model partition; single French model ("Bonjour ESP"). |
| **OpenAIConversation** | `archive/examples/OpenAIConversation/` | Archived *(replaced by `OpenAIConversationLVGL`)* | Raw M5GFX bidirectional conversation with OpenAI Realtime | M5Stack CoreS3 only | M5CoreS3, M5Unified, VoiceKit | OpenAI Realtime | `provider=OPENAI`, `model`, `voice`, `language`, `volume`, `conversationInstruction` | `VoxCoreVoice::begin()`, `startConversation()`, `listen()`, `stopListening()` | Superseded by `TwoClickConversationLVGL` / `OpenAIConversationLVGL` and Studio's native `AssistantApplication`. | Archived in favor of LVGL 9 version. |
| **OpenAIConversationLVGL** | `examples/OpenAIConversationLVGL/` | Official (Level 2) | Real-time bidirectional voice conversation with OpenAI Realtime + LVGL 9 touch UI | M5Stack CoreS3 only | M5CoreS3, M5Unified, LVGL 9, VoiceKit | OpenAI Realtime | `model`, `voice`, `language`, `volume`, `conversationInstruction` | `VoxCoreVoice`, `VoiceKitConfig`, `enableConversation = true`, `onUserText`, `onAssistantText`, `onReady`, `onError` | **Reference for App 3 (Personal Assistant)** alongside `MinimalConversation` and `TwoClickConversationLVGL`. | Requires 8 MB app partition (`partitions_16MB.csv` or `no_ota.csv`) when using LVGL 9 + UTF-8 fonts. |
| **OrientationClockVoice** | `archive/examples/OrientationClockVoice/` | Archived | Talking clock using CoreS3 IMU orientation + NTP + TTS | M5Stack CoreS3 only (built-in IMU) | M5CoreS3, M5Unified, VoiceKit | Gemini Live | Timezone, NTP, orientation thresholds, voice | `VoiceKit::say()`, `M5.Imu`, NTP time | **Catalog architecture ready** for future "Talking Clock" example (not implemented in v0.7.1). | Archived in VoiceKit v0.6.7.2. |
| **VoiceDiagnostics** | `examples/VoiceDiagnostics/` | Official (Level 2) | 6-screen touch telemetry dashboard (System, Audio RMS, Latency, Network, Connection, Events) | M5Stack CoreS3 only | M5CoreS3, M5Unified, VoiceKit | Gemini Live | `ENABLE_CSV_OUTPUT`, refresh/log intervals | `VoiceKit`: `getConnectionMetrics()`, `getLatencyMetrics()`, `getEngine().getAudioLevel()`, `getState()` | **Catalog architecture ready** for future "Audio Diagnostics" example (not implemented in v0.7.1). | Read-only diagnostic dashboard. |

### Additional Official Examples Relevant to v0.7.1

| Example | Location | Feature Demonstrated | Reuse in Studio v0.7.1 |
|---|---|---|---|
| **MinimalConversation** | `examples/MinimalConversation/` | Minimal M5GFX bidirectional voice conversation | Minimal C++ code basis for **App 3 (Personal Assistant)**. |
| **TwoClickConversationLVGL** | `examples/TwoClickConversationLVGL/` | Two-click PTT (`PARLER`/`TERMINER`), local VAD silence rejection, priority `STOP` | Architecture validated in Studio's existing `AssistantApplication` & `VoiceController`. |
| **LocalToolRegistryDemo** | `examples/LocalToolRegistryDemo/` | Offline deterministic local hardware tools (`ToolRegistry`: `READ_ONLY`, `WRITE`, `SENSITIVE`) | **Direct basis for App 4 (Voice Commands)**: closed allow-list of local CoreS3 actions (`set_screen_color`, `draw_shape`, `clear_screen`, `adjust_volume`) executed deterministically on the microcontroller after STT transcription. |
| **IntegratedVoiceDemo** | `examples/IntegratedVoiceDemo/` | End-to-end pipeline: STT → Intent routing → Local tools → AI fallback → TTS | Reference for combining STT + `ToolRegistry` in App 4. |
| **VoiceSettingsDemo** | `examples/VoiceSettingsDemo/` | Multilingual voice profile selection (20 voices) + NVS persistence | Reference for voice catalog & NVS persistence. |
| **MinimalTTS_Arduino** | `examples/MinimalTTS_Arduino/` | Standalone `.ino` Arduino IDE TTS sketch | Reference for Arduino IDE users. |

### Note on `calmtechnology-ch/VoiceCommands`
During analysis, `https://github.com/calmtechnology-ch/VoiceCommands` was not publicly accessible (either private or not published yet). VoiceKit v0.6.7.2 already provides the official, tested local command subsystem (`<ToolRegistry.h>`, `<ToolDefinition.h>`, `<ToolValidator.h>`, `<ToolExecutor.h>`, and `examples/LocalToolRegistryDemo`), which enforces a strict closed allow-list of typed local actions with zero arbitrary code execution. App 4 (Voice Commands) is built directly on this official VoiceKit pattern.

---

## 3. Mapping to VoiceKit Studio v0.7.1 Applications

1. **Application 1 — Make CoreS3 Speak (TTS)**: Uses `VoiceKit::say()`, `setVolume()`, `stop()`, `applyVoiceProfile()` (based on `examples/MinimalTTS`). Mode: **Try** (interactive from Studio).
2. **Application 2 — Show What I Say (STT)**: Uses `VoiceKit::listen()`, `stopListening()`, `cancelListening()`, `onTranscription()`, real CoreS3 ES7210 microphone, local silence rejection (based on `examples/MinimalSTT`). Mode: **Try** (interactive from Studio).
3. **Application 3 — Personal Assistant (Voice Conversation)**: Reuses Studio's existing `My Assistant` interface and firmware `AssistantApplication` (based on `examples/MinimalConversation` / `examples/TwoClickConversationLVGL`). Mode: **Activate on CoreS3** (autonomous).
4. **Application 4 — Voice Commands**: Combines CoreS3 microphone STT (cloud transcription via Gemini/OpenAI) with a deterministic, closed allow-list of local CoreS3 hardware commands (`set_screen_color`, `draw_shape`, `clear_screen`, `adjust_volume`) inspired by `examples/LocalToolRegistryDemo` (`ToolRegistry`). Mode: **Try** (interactive from Studio).
5. **Application 5 — Interactive Quiz**: Preserves the validated v0.7.0 `QuizApplication` (touch UI + TTS + state machine + local score + autonomous operation), with initial language aligned to the active Studio UI language (FR/EN). Mode: **Activate on CoreS3** (autonomous).
