# Pokémon Card Value Tracker (static site)

A self-contained web app to track Pokémon cards with photos, live price lookup (PokémonTCG.io), and per-card price history. No server or build tools required.

## Quick start
1. Download the ZIP and extract it.
2. Open `index.html` in your browser (double-click it).
3. Click **API Key** and paste your PokémonTCG.io API key (optional, but enables lookup & refresh).
4. Add a card (upload or camera), fill fields, press **Add to Collection**.
5. Press **Refresh Prices** anytime to fetch updated prices for cards added via the API.
6. Use **Export**/**Import** to back up or move your collection.

> All data is stored in your browser (localStorage).

## Files
- `index.html` — UI and dialogs
- `styles.css` — simple responsive styles
- `app.js` — logic, storage, camera, API, sparkline drawing
- `README.md` — this file

## Notes
- Camera capture uses `getUserMedia`. If your desktop browser blocks it for local files, serve the folder via a tiny static server (e.g., `python3 -m http.server`), or use upload instead.
- Price data is derived from PokémonTCG.io (TCGplayer/Cardmarket fields). Field availability can vary by card.
- Currency is USD for now.
