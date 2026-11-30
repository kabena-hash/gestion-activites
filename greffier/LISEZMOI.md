# Greffier 1.0.0

Logiciel Windows pour consigner une réunion : enregistrement en direct ou import d'un fichier audio, transcription sur l'ordinateur, attribution des interventions, rédaction du compte rendu, du procès-verbal ou du rapport, édition sur page A4, export Word (.docx) et PDF.

Conception et maintenance : P. Bendé André, netweb@gmail.com

## Fonctions

- **Fiche de séance** : instance, nature, date, heures, lieu, président, secrétaire, participants avec qualité et statut (présent, excusé, absent, invité), ordre du jour, notes du secrétaire.
- **Captation** : enregistrement par le micro (WAV 16 kHz mono écrit au fil de l'eau), pause, reprise à la suite ; import MP3, M4A, AAC, WAV, OGG, OPUS, FLAC, WEBM, notes vocales WhatsApp.
- **Pupitre du secrétaire** pendant la séance : qui parle (touches 1 à 9), point suivant de l'ordre du jour (flèche droite), marques Décision, Action, Vote, À retenir (D, A, V, N).
- **Transcription hors ligne** par Whisper (Transformers.js, ONNX Runtime, carte graphique ou processeur). Trois modèles : Léger, Équilibré, Haute précision. Le modèle se télécharge une fois, au premier usage ; l'audio ne quitte jamais l'ordinateur. Reprise d'une transcription interrompue.
- **Relecture** : écoute synchronisée, correction du texte, orateur, étiquettes, découpage par point, recherche, export de la transcription (Word, texte, audio).
- **Rédaction** de trois documents : compte rendu, procès-verbal (formule d'ouverture en toutes lettres, décisions numérotées, clôture, signatures), rapport.
  - avec **Claude** ou **ChatGPT** : demande complète préparée et copiée, ouverture du site, collage de la réponse, assemblage automatique de l'en-tête, du titre, de la formule « Fait à » et des signatures ;
  - **rédaction locale** sans Internet : structure complète, paroles citées fidèlement.
- **Éditeur A4** : styles, gras, italique, souligné, listes, alignements, tableaux, zones « à compléter » surlignées, actualisation de l'en-tête.
- **Export Word** (A4, en-tête avec logo, titres, listes, tableaux, signatures, numéros de page) et **PDF** par l'impression.
- **Relecture** du document par Claude ou ChatGPT.
- **Sécurité** : base SQLite chiffrée par SQLCipher (AES-256), clé dérivée du code d'accès par Argon2id ; ouverture dès que le bon code est tapé ; verrouillage à l'inactivité.
- **Sauvegardes** : copie chiffrée quotidienne (60 gardées), sauvegarde sur clé USB, restauration (y compris d'une sauvegarde faite avec un autre code ou sur un autre ordinateur).
- Menus Windows en français, guide intégré (F1), mode clair et sombre, instance unique.

## Installation

1. Lancer `Greffier-Installation-1.0.0.exe`.
2. « Windows a protégé votre ordinateur » : **Informations complémentaires**, puis **Exécuter quand même**.
3. Fichier reçu par Internet : clic droit, **Propriétés**, cocher **Débloquer**.

Installation par utilisateur, sans droits d'administrateur. WebView2 est présent sur Windows 10 et 11 ; sinon l'installateur le télécharge.

Version portable : `Greffier.exe`, sans installation.

## Données

Dossier : `%APPDATA%\ci.yamoussoukro.greffier\`

- `greffier.db` : base chiffrée
- `coffre.json` : sel de dérivation (non secret)
- `audio\` : enregistrements WAV des séances
- `sauvegardes\` : copies quotidiennes `.greffier`

Une mise à jour s'installe par-dessus : même identifiant, la base et l'audio restent ; les migrations de schéma font une copie de la base avant de s'appliquer.

## Construction

Prérequis : Node 18+, Rust stable, et pour Windows depuis Linux : `mingw-w64`, `nsis`, `rustup target add x86_64-pc-windows-gnu`.

```
npm install
npm run build:windows      # installateur NSIS et exécutable Windows
npm run build              # version de la plateforme courante
```

Tests du cœur Rust : `cd src-tauri && cargo test --release`.

L'interface (`ui/`) fonctionne aussi dans Chrome ou Edge, servie par un serveur local avec les en-têtes `Cross-Origin-Opener-Policy: same-origin` et `Cross-Origin-Embedder-Policy: require-corp` ; les données vont alors dans IndexedDB.

## Architecture

| Élément | Fichier |
|---|---|
| Coffre chiffré, séances, paramètres, sauvegardes | `src-tauri/src/vault.rs` |
| Enregistrement WAV, conversion des fichiers audio (symphonia), lecture par tranches | `src-tauri/src/audio.rs` |
| Commandes, menus, fenêtres, dialogues | `src-tauri/src/lib.rs` |
| Interface | `ui/js/app.js` |
| Micro, découpage aux silences | `ui/js/recorder.js`, `ui/js/pcm-worklet.js` |
| Moteur de transcription | `ui/js/asr.js`, `ui/js/asr-worker.js` |
| Documents, demandes pour Claude et ChatGPT, Markdown | `ui/js/report.js` |
| Export Word | `ui/js/docx.js` |
| Guide | `ui/js/guide.js` |
