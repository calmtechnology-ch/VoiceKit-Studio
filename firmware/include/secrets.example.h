#pragma once

// =============================================================================
// VoiceKit-Studio — Exemple de configuration des identifiants (secrets.example.h)
// =============================================================================
// 1. Copiez ce fichier en "firmware/include/secrets.h".
// 2. Renseignez vos propres identifiants Wi-Fi et clés API.
// 3. Ne commitez JAMAIS "secrets.h" dans Git (il est ignoré par .gitignore).
// =============================================================================

#define WIFI_SSID       "VOTRE_RESEAU_WIFI"
#define WIFI_PASSWORD   "VOTRE_MOT_DE_PASSE_WIFI"

// Fournisseur Google Gemini Live (laissez vide si non utilisé)
#define GEMINI_API_KEY  "VOTRE_CLE_API_GEMINI"

// Fournisseur OpenAI Realtime (laissez vide si non utilisé)
#define OPENAI_API_KEY  "VOTRE_CLE_API_OPENAI"
