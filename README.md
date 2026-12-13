# 7arat · حارات

A city of apps. The page opens on a hand typing on a keyboard. As you scroll, the camera dives in: the keys grow into buildings, the gaps between the rows become streets, and every street is a category of apps.

- **Edit your apps:** `js/data.js` (one street per category, up to 5; each app becomes a lit building with a neon sign).
- **Run locally:** `node server.js`, then open http://localhost:5173
- Built with plain HTML/CSS and three.js (loaded from a CDN), with no build step. Any static host works (GitHub Pages, Netlify…).
- Try typing on your real keyboard during the intro. Add `?debug` to the URL to expose the renderer as `window.__7arat`.
