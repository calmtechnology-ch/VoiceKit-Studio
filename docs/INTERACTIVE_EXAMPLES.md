# VoiceKit Studio v0.7.1 — Interactive Examples

VoiceKit Studio v0.7.1 introduces a pedagogical catalog of **5 interactive applications** running directly on a real **M5Stack CoreS3** using the single generic firmware (`v0.5.1`) and **VoiceKit v0.6.7.2**.

Each application answers three questions:
1. **What can I do with VoiceKit?** (*Discover* / *Découvrir*)
2. **How can I try it right now?** (*Try* / *Essayer*)
3. **How can I reuse it in my own project?** (*Understand* + *View code* / *Comprendre* + *Voir le code*)

---

## Navigation Order

The main navigation bar follows a fixed order across all screen sizes:
- **FR:** `Mon assistant | Applications | Mon CoreS3`
- **EN:** `My assistant | Applications | My CoreS3`

---

## The 5 Applications

### 1. Make CoreS3 Speak (`tts-speak` — Text to Speech / TTS)
- **Mode:** Try (temporary RAM settings, restored cleanly on exit)
- **VoiceKit APIs:** `VoiceKit::say()`, `VoiceKit::stop()`, `VoiceKit::setVolume()`, `VoiceProfile`
- **Capabilities:** Free text input, compatible provider/voice/language/volume selection via interactive sentences, real CoreS3 speaker playback, immediate `STOP`, reset button, and live C++ code reflection.
- **Minimum Firmware:** `v0.4.1`

### 2. Show What I Say (`stt-transcribe` — Speech to Text / STT)
- **Mode:** Try (uses exclusively the built-in CoreS3 ES7210 microphone — never the PC mic or browser speech API)
- **VoiceKit APIs:** `VoiceKit::listen()`, `VoiceKit::stopListening()`, `VoiceKit::cancelListening()`, `VoiceKit::onTranscription()`, `VoiceCaptureValidator`
- **Capabilities:** Language, provider, and maximum duration (5–30 s) configuration, live audio level bar from CoreS3, local silence rejection, transcription displayed in both Studio and CoreS3 screen, copy & clear actions.
- **Minimum Firmware:** `v0.5.1`

### 3. Personal Assistant (`personal-assistant` — Voice Conversation)
- **Mode:** Autonomous (Activate on CoreS3)
- **VoiceKit APIs:** `VoiceKit::startConversation()`, `VoiceInteractionController`, `VoiceProfileManager`, `VoiceKit::stop()`
- **Capabilities:** Pedagogical overview + direct jump to the main **My assistant** tab (no duplicate configuration UI), activation on CoreS3, and View Code access.
- **Minimum Firmware:** `v0.4.1`

### 4. Voice Commands (`voice-commands` — Local Actions)
- **Mode:** Try (cloud STT via Gemini/OpenAI + 100% local deterministic command matching and hardware execution on CoreS3)
- **VoiceKit APIs:** `VoiceKit::listen()`, `VoiceKit::onTranscription()`, `ToolRegistry`
- **Closed Allow-List (8 commands, zero arbitrary code execution):**
  - `set_screen_color(red | blue | green)` — *"Affiche un écran rouge / bleu / vert"*
  - `draw_shape(circle | square)` — *"Affiche un cercle / carré"*
  - `clear_screen()` — *"Efface l'écran"*
  - `adjust_volume(up | down)` — *"Augmente / Diminue le volume"*
- **Minimum Firmware:** `v0.5.1`

### 5. Interactive Quiz (`interactive-quiz` — Touch + TTS + State Machine)
- **Mode:** Autonomous (Try preview or Activate persistently on CoreS3)
- **VoiceKit APIs:** `VoiceKit::say()`, `M5.Display`, `M5.Touch`, local state machine
- **Capabilities:** Preserves all validated v0.7.0 themes, settings, and autonomous scoring. Initial quiz language aligns automatically with the active Studio UI language (FR → French, EN → English), while preserving explicit manual selection.
- **Minimum Firmware:** `v0.5.0`

---

## View Code Feature

Every application provides a **View code** (`Voir le code`) modal featuring:
- Local C++17 syntax highlighting (no external CDN)
- Real, minimal, commented, compilable C++ code targeting M5Stack CoreS3 (`setRotation(0)` native 320×240 landscape)
- Live reflection of user-selected parameters (text, provider, voice, language, volume) with safe C++ string escaping
- Zero personal API keys or Wi-Fi passwords (paired with a downloadable `secrets.example.h`)
- Copy code, Download `.cpp`, Download `secrets.example.h`, and direct GitHub repository link.
