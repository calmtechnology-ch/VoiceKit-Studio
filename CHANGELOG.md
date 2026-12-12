# Changelog — VoiceKit-Studio

## [0.1.0] - 2026-12-12

### Ajouté
- Firmware PlatformIO autonome pour M5Stack CoreS3 basé sur **VoiceKit v0.6.7.2** (`VoxCoreVoice` + `VoiceInteractionController` + `VoiceCaptureValidator`).
- Interface tactile autonome 320×240 (M5GFX, orientation paysage native rotation `0`) utilisable sans PC ni USB.
- Protocole USB bidirectionnel **NDJSON v1** (15 commandes + 11 événements asynchrones, priorité immédiate `STOP`, séparation des logs firmware).
- Persistance NVS (`Preferences`) avec séparation stricte Édition / RAM / Enregistré, validation avant écriture et vérification par relecture.
- Serveur local Node.js natif (`127.0.0.1:3000`, zéro dépendance externe, zéro CDN) et lanceur Windows `start.bat`.
- Interface Web 3 zones en français (Tableau de bord, Intelligence artificielle, Voix et langue, Personnalité, Audio, Interaction, Profils, Diagnostics + CoreS3 en direct).
- 6 profils JSON préconfigurés sans secrets (Oscar, English Teacher, Traducteur, Assistant scientifique, Conteur, Personnalisé).
- Suite de tests automatisés Node.js (`tests/voicekit-studio.test.mjs`).
- Documentation complète (`README.md`, `docs/REUSE_ANALYSIS.md`, `docs/ARCHITECTURE.md`, `docs/PROTOCOL.md`, `docs/TEST_PLAN.md`).
