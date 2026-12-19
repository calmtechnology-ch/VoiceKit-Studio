<p align="right">
  <strong>English</strong> | <a href="README.fr.md">Français</a>
</p>

<div align="center">

# VoiceKit Studio

**Create your own AI voice assistant in minutes.**  
No coding required.

[![Latest Release](https://img.shields.io/github/v/release/calmtechnology-ch/VoiceKit-Studio?label=Release)](https://github.com/calmtechnology-ch/VoiceKit-Studio/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](#license)
![Platform: ESP32-S3](https://img.shields.io/badge/Platform-ESP32--S3-00979D.svg)
![Hardware: M5Stack CoreS3](https://img.shields.io/badge/Hardware-M5Stack%20CoreS3-007ACC.svg)
![Languages: EN / FR](https://img.shields.io/badge/Languages-EN%20%2F%20FR-4CAF50.svg)

<br />

### [🚀 Launch VoiceKit Studio](https://calmtechnology-ch.github.io/VoiceKit-Studio/)

[Latest Release (v0.6.1)](https://github.com/calmtechnology-ch/VoiceKit-Studio/releases/latest) · [Quick start](#quick-start) · [Documentation](#documentation)

</div>

<br />

![VoiceKit Studio home screen](docs/images/en/home.png)

---

## What is VoiceKit Studio?

**VoiceKit Studio** turns an **M5Stack CoreS3** into a standalone AI voice assistant right from your web browser—with no coding, no IDE, and no software to install.

Connect your CoreS3 over USB-C, install the VoiceKit firmware if needed, configure your Wi-Fi network and AI provider (**Google Gemini** or **OpenAI**), and personalize your assistant's name, voice, language, and personality. Once saved, unplug the USB cable: your CoreS3 runs completely on its own.

### Interactive Examples & Standalone PlatformIO Export (`v0.7.2` development branch)

VoiceKit Studio includes a pedagogical **Applications** catalog (`My assistant | Applications | My CoreS3`) to discover, try directly on your CoreS3, understand, and export **5 standalone PlatformIO projects (.zip)** ready to open in VS Code + PlatformIO IDE and build out of the box (no API key required for the first build):
1. **Make CoreS3 speak** (*Text to Speech — TTS* → `VoiceKit-TTS.zip`)
2. **Show what I say** (*Speech to Text — STT* → `VoiceKit-STT.zip`)
3. **Personal Assistant** (*Bidirectional Voice Conversation* → `VoiceKit-Assistant-CoreS3.zip`)
4. **Voice Commands** (*Cloud STT + safe closed allow-list of 8 local CoreS3 actions + offline touch demo* → `VoiceKit-Commandes.zip`)
5. **Interactive Quiz** (*100% offline touch UI + optional TTS + on-device state machine & scoring* → `VoiceKit-Quiz.zip`)

See [docs/INTERACTIVE_EXAMPLES.md](docs/INTERACTIVE_EXAMPLES.md), [docs/QUICK_TEST_V072.md](docs/QUICK_TEST_V072.md), [docs/VOICEKIT_EXAMPLES_ANALYSIS.md](docs/VOICEKIT_EXAMPLES_ANALYSIS.md), and [docs/ADDING_AN_EXAMPLE.md](docs/ADDING_AN_EXAMPLE.md).

---

## How it works

VoiceKit Studio separates initial setup from everyday use. You only need a computer to install the firmware, configure your assistant, or change settings later.

```mermaid
flowchart TB
  subgraph P1["Phase 1 — Setup (USB)"]
    direction LR
    Browser["Web Browser"] --> Studio["VoiceKit Studio"]
    Studio --> USB["USB Connection (Web Serial)"]
    USB --> CoreS3A["M5Stack CoreS3"]
    CoreS3A --> Save["Configure & Save"]
  end

  subgraph P2["Phase 2 — Standalone Operation (No PC)"]
    direction LR
    User["User"] <--> CoreS3B["M5Stack CoreS3"]
    CoreS3B <--> WiFi["Wi-Fi (2.4 GHz)"]
    WiFi <--> AI["Google Gemini or OpenAI"]
  end
```

Once configuration is saved to your CoreS3, **you can unplug your computer**. Your assistant connects directly to Wi-Fi and talks to your chosen AI service autonomously.

---

## Key features

- **Direct browser access** — Open the Web Edition in Google Chrome or Microsoft Edge with zero software installation.
- **No coding required** — Everything is handled through clear, guided screens and interactive sentences.
- **Browser-based firmware installation** — Flash, update, or recover the official CoreS3 firmware directly over USB using Web Serial.
- **Direct USB connection** — Automatic reconnection after a one-time browser USB permission.
- **Guided Wi-Fi setup** — Scan 2.4 GHz networks or enter an SSID manually, with physical touch authorization on the CoreS3 screen.
- **Google Gemini & OpenAI support** — Configure one or both AI providers and switch between them at any time.
- **Full assistant customization** — Choose the assistant's name, AI provider, voice, conversation language, speaker volume, tone, response style, and custom instructions.
- **Live voice preview** — Test and listen to voices directly on your CoreS3 speaker before choosing.
- **Automatic saving** — Settings are automatically saved to the CoreS3 two seconds after any change.
- **Profile management** — Create, load, export, and import assistant profiles locally as JSON files (without credentials).
- **Bilingual interface & synchronized language** — Switch between **English** and **Français** at any time; the selected language stays synchronized across VoiceKit Studio, the voice assistant, and the CoreS3 screen (with firmware `v0.4.1`).
- **Standalone operation** — Unplug the USB cable after setup and use your CoreS3 anywhere on Wi-Fi.

---

## Requirements

### Hardware and software

- **1 × M5Stack CoreS3** (ESP32-S3)
- **1 × USB-C data cable** (not charge-only)
- **1 × 2.4 GHz Wi-Fi network** with internet access
- **1 × Google Gemini or OpenAI API key** (one key is enough to get started)
- **Google Chrome** or **Microsoft Edge** on desktop (Windows 11 recommended)

### Versions and compatibility

| Component | Stable version |
| --- | --- |
| **VoiceKit Studio** | `v0.7.0` (development branch `develop/v0.7.0`, stable release `v0.6.1`) |
| **CoreS3 Firmware** | `v0.5.0` (Application Engine; `v0.4.1` remains compatible for Personal Assistant) |
| **VoiceKit Library** | `v0.6.7.2` |
| **Hardware** | M5Stack CoreS3 (ESP32-S3) |
| **Languages** | English / Français |

> **Note:** CoreS3 firmware **`v0.4.1`** is required to display the bilingual English / French interface on the CoreS3 screen. Firmware `v0.4.0` remains compatible with Studio `v0.6.1`, but keeps its on-device display in French.

---

## Quick start

Get your voice assistant running in six simple steps:

1. **Plug in your CoreS3** — Connect your M5Stack CoreS3 to your computer with a USB-C data cable.
2. **Open VoiceKit Studio** — Launch [VoiceKit Studio](https://calmtechnology-ch.github.io/VoiceKit-Studio/) in Google Chrome or Microsoft Edge, then click **Connect my CoreS3** and select your device in the browser prompt.
3. **Install VoiceKit if needed** — If your CoreS3 is new or blank, click **Install or recover VoiceKit** to install the firmware directly from the browser.
4. **Set up Wi-Fi and your API key** — Select your 2.4 GHz Wi-Fi network, choose **Google Gemini** or **OpenAI**, paste your API key, and click **Verify and save** (confirm on the CoreS3 screen when prompted).
5. **Customize and test your assistant** — Click **Try my assistant**, personalize its voice and behavior, and press **🎙 TALK** to start a voice conversation.
6. **Unplug and use standalone** — Disconnect the USB cable from your computer: your CoreS3 is now ready to run on its own.

![VoiceKit Studio guided setup](docs/images/en/setup.png)

---

## Customize your assistant

Once connected, **My assistant** lets you adjust every aspect of your assistant using natural interactive sentences:

- **Name** — Give your assistant any name you like.
- **AI provider & language** — Switch between **Gemini** and **OpenAI** and choose the conversation language.
- **Voice & live preview** — Pick from the available voices for your chosen provider and click the speaker icon (**Preview voice**) to hear it directly on your CoreS3.
- **Speaker volume** — Adjust the CoreS3 output volume from 0% to 100%.
- **Tone & response style** — Choose the overall tone (friendly, calm, neutral, professional, etc.) and answer length (concise, balanced, or detailed).
- **Custom instructions** — Describe in a few sentences how your assistant should behave.

All changes are **automatically saved** to your CoreS3 after two seconds. Switching **FR / EN** in the header updates VoiceKit Studio, the assistant's language, and the CoreS3 display (firmware `v0.4.1`).

![VoiceKit Studio assistant customization](docs/images/en/studio.png)

### Manage your CoreS3 and profiles

The **My CoreS3** view brings together device connections, AI service keys, assistant profiles, and technical tools (updates, diagnostics, and reset options) in one clean page.

You can save multiple assistant profiles on your computer (**Create an assistant** / **Manage my assistants**) and share or back them up with **Export JSON** and **Import JSON**—always without API keys or Wi-Fi passwords.

![VoiceKit Studio CoreS3 management](docs/images/en/device.png)

---

## Standalone operation

After setup, your CoreS3 stores its active configuration, Wi-Fi network, and API key in its internal memory.

- **No computer required** — Unplug the USB cable from your PC and power the CoreS3 from its internal battery or any USB-C power adapter.
- **Direct Wi-Fi connection** — The CoreS3 connects directly to your 2.4 GHz Wi-Fi network and communicates with Google Gemini or OpenAI on its own.
- **Re-configure anytime** — Plug the CoreS3 back into your computer whenever you want to change its voice, switch profiles, update Wi-Fi, or install a firmware update.

---

## Privacy and security

VoiceKit Studio is designed to stay transparent and keep your credentials out of the browser and hosting servers:

- **Wi-Fi credentials & API keys** — Sent directly from your browser to your CoreS3 over USB (Web Serial) and stored only in the CoreS3's internal NVS memory. They are never saved in browser storage (`localStorage` / `sessionStorage`) and never sent to the hosting server.
- **Physical confirmation on the CoreS3** — Sensitive USB operations (changing Wi-Fi, updating or deleting API keys, resetting credentials) require a physical tap on the CoreS3 touchscreen.
- **Data sent to AI providers** — When you speak to your assistant, audio is sent directly from the CoreS3 over Wi-Fi to the AI provider you configured (**Google Gemini** or **OpenAI**) under your own API account.
- **Internet & potential costs** — An active internet connection is required for cloud AI services. Using Google Gemini or OpenAI APIs may incur charges according to your provider's pricing.
- **No CalmTechnology account** — No account, login, telemetry, or tracking cookies are required.
- **Honest technical limits** — On ESP32-S3, standard NVS storage is not hardware-encrypted by default, and static hosts (such as GitHub Pages) keep standard HTTP access logs when serving page files. Before lending or giving away your CoreS3, use **My CoreS3 → Reset → Reset everything on your CoreS3**.

For full technical details, see [docs/WEB_SECURITY.md](docs/WEB_SECURITY.md) and [docs/CREDENTIALS_SECURITY.md](docs/CREDENTIALS_SECURITY.md).

---

## Web Edition and Local Edition

VoiceKit Studio is built from a single codebase into two editions:

| Feature | Web Edition (`dist-web/`) | Local Edition (`server.js`) |
| --- | --- | --- |
| **Access** | [calmtechnology-ch.github.io/VoiceKit-Studio](https://calmtechnology-ch.github.io/VoiceKit-Studio/) | `http://127.0.0.1:3000` (`start.bat` or `npm start`) |
| **Installation** | None (runs directly in Chrome / Edge) | Requires Node.js 18+ |
| **Firmware flashing** | Built-in over Web Serial (`esptool-js`) | Built-in over Web Serial (`esptool-js`) |
| **Updates** | Automatic on page reload | Manual local update |
| **Best for** | Everyday users, makers, classrooms | Developers and offline local use |

> **Moving profiles between editions:** Browsers isolate local storage per site address. To transfer custom profiles between the Local Edition and the Web Edition, open **My CoreS3 → Manage my assistants** and use **Export JSON** / **Import JSON**.

---

## Firmware installation and recovery

You can install, update, or recover the official VoiceKit firmware directly from your browser—no Arduino IDE or PlatformIO required:

1. Click **Install & recover** in the header (or **Install or recover VoiceKit** on the home screen).
2. VoiceKit Studio downloads the official generic firmware package (containing no credentials) and verifies every binary with **SHA-256** checksums before flashing.
3. Follow the on-screen confirmation to write the firmware over USB via `esptool-js`. Existing settings and credentials are preserved during standard updates.

If your CoreS3 does not respond or needs manual recovery, enter **download mode**:
1. Connect the CoreS3 with a USB-C data cable.
2. Hold the side **Reset (RST)** button (near the microSD slot) for about **2 seconds**.
3. Release it as soon as the internal **green LED** lights up (the screen stays dark).
4. Start the installation again from VoiceKit Studio.

---

## Documentation

> Note: Detailed technical guides in `docs/` are currently written in French.

### User guides

- [docs/WEB_EDITION.md](docs/WEB_EDITION.md) — Web Edition overview and browser compatibility
- [docs/FIRST_SETUP.md](docs/FIRST_SETUP.md) — First-time setup and smart USB reconnection
- [docs/WEB_SECURITY.md](docs/WEB_SECURITY.md) & [docs/CREDENTIALS_SECURITY.md](docs/CREDENTIALS_SECURITY.md) — Privacy model, CSP, and security boundaries
- [docs/CONFIG_SYNCHRONIZATION.md](docs/CONFIG_SYNCHRONIZATION.md) — PC ↔ CoreS3 configuration synchronization
- [docs/CREATE_YOUR_FIRST_APPLICATION.md](docs/CREATE_YOUR_FIRST_APPLICATION.md) — Create or customize a Quiz in JSON without coding
- [docs/QUICK_TEST_V070.md](docs/QUICK_TEST_V070.md) — Quick hardware verification checklist (v0.7.0)
- [docs/QUICK_TEST_V060.md](docs/QUICK_TEST_V060.md) — Quick hardware verification checklist (v0.6.0)

### Technical reference

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Unified architecture (Web Edition, Local Edition, and firmware)
- [docs/APPLICATION_ENGINE.md](docs/APPLICATION_ENGINE.md) — Embedded Application Engine architecture (v0.7.0 / Firmware v0.5.0)
- [docs/APPLICATION_SCHEMA.md](docs/APPLICATION_SCHEMA.md) — Versioned JSON declarative application schema
- [docs/APPLICATION_PROTOCOL.md](docs/APPLICATION_PROTOCOL.md) — USB NDJSON application & chunked transfer protocol
- [docs/APPLICATION_ENGINE_ANALYSIS.md](docs/APPLICATION_ENGINE_ANALYSIS.md) — Pre-implementation technical analysis
- [docs/V070_IMPLEMENTATION_REPORT.md](docs/V070_IMPLEMENTATION_REPORT.md) — v0.7.0 implementation report
- [docs/PROTOCOL.md](docs/PROTOCOL.md) — USB NDJSON v1 serial protocol
- [docs/GENERIC_FIRMWARE.md](docs/GENERIC_FIRMWARE.md) & [docs/WEB_FLASHER.md](docs/WEB_FLASHER.md) — Generic firmware packaging and browser flasher
- [docs/WEB_DEPLOYMENT.md](docs/WEB_DEPLOYMENT.md) — Static build, verification, and GitHub Pages deployment
- [docs/TEST_PLAN.md](docs/TEST_PLAN.md) — Automated and hardware test plan
- [CHANGELOG.md](CHANGELOG.md) — Version history

---

## For developers

<details>
<summary><strong>Local development, build, and test commands (Node.js 18+)</strong></summary>

```powershell
# Install dependencies
npm install

# Run the Local Edition on http://127.0.0.1:3000
npm start

# Run Node.js unit tests
npm test

# Run Local Edition browser tests (Playwright)
npm run test:e2e

# Build the generic CoreS3 firmware package (no secrets)
npm run firmware:build:generic

# Build the static Web Edition into dist-web/
npm run build:web

# Verify dist-web/ integrity, SHA-256, CSP, zero secrets, and zero /api/* routes
npm run verify:web

# Preview dist-web/ locally under the GitHub Pages base path
npm run preview:web -- --base-path /VoiceKit-Studio --port 4173

# Run Playwright browser tests against dist-web/
npm run test:web
```

GitHub Pages deployment is configured via manual trigger (`workflow_dispatch`) in `.github/workflows/deploy-web.yml`. See [docs/WEB_DEPLOYMENT.md](docs/WEB_DEPLOYMENT.md) and [docs/V060_IMPLEMENTATION_REPORT.md](docs/V060_IMPLEMENTATION_REPORT.md) for details.

</details>

---

## Related projects

- **[VoiceKit](https://github.com/calmtechnology-ch/VoiceKit)** — C++17 / Arduino voice assistant library for M5Stack CoreS3 (`v0.6.7.2`) powering the VoiceKit Studio firmware.
- **[CalmTechnology](https://github.com/calmtechnology-ch)** — Open hardware and calm technology projects for embedded devices.

---

## License

This project is released under the **MIT License**.

---

## Author

Developed by **[CalmTechnology](https://github.com/calmtechnology-ch)**.
