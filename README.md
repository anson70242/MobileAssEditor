# MobileAssEditor

A mobile-first, fully offline **Progressive Web App (PWA)** for editing and
proofreading `.ass` subtitle files with synchronized local video playback.

## Features

- 📂 Load a local `.ass` file and a local video (`.mp4` / `.mkv`) — nothing is uploaded.
- ✍️ Per-line editing: tap ▶ on a card to seek the video to that line's exact start time and play.
- 🎬 Real-time canvas subtitle overlay on the video (live preview of your edits).
- 🏷️ "Hide effect tags" toggle — edit clean text while `{\...}` override tags are preserved losslessly on export.
- ⏱️ End-offset setting (auto-defaults: desktop `0.1s`, mobile `0.2s`) to stop cleanly before the next line.
- 💾 Auto-save to IndexedDB (via localforage) — your session restores on reload.
- 🌗 Light / dark theme.
- 📤 Lossless export back to a valid `.ass` file, preserving headers, styles, and formatting.
- 📱 Installable PWA — works fully offline once loaded.

## Tech stack

Vite · React · TypeScript · Tailwind CSS · localforage · vite-plugin-pwa · lucide-react

## Development

```bash
npm install
npm run dev        # dev server
npm run build      # production build (outputs dist/)
npm run preview    # serve the production build locally
```
