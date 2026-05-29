# PuzzleSlide — Sliding Number Puzzle

A professional, lightweight sliding number puzzle game built with **pure HTML, CSS, and Vanilla JavaScript**. No frameworks, no backend, no heavy dependencies.

## Features

- **3×3, 4×4, 5×5** puzzle modes
- **Unlimited levels** with procedurally generated, always-solvable puzzles
- **Daily Challenge** — same puzzle for everyone each day (seeded RNG)
- **Smart shuffle** — always solvable, never trivial
- **Move counter + live timer** with best-score tracking via localStorage
- **Undo last move** and **Hint** system (Manhattan-distance heuristic)
- **Coin / level progression** stored locally
- **Auto-save** — resumes mid-game after closing the app
- **Confetti** — lightweight canvas particle win animation
- **Sound effects** — synthesised via Web Audio API (zero audio files)
- **Haptic feedback** — vibration on supported devices
- **Swipe + tap** touch controls; keyboard arrow keys on desktop
- **PWA** — installable, offline-ready service worker
- **Dark theme** — premium modern UI with GPU-friendly animations
- **Mobile-first responsive** — works from 320px to 4K
- **Netlify-ready**, **Android Studio WebView-compatible**

---

## Running Locally

### Prerequisites
- Node.js 18+ and pnpm

```bash
# From the monorepo root
pnpm install
pnpm --filter @workspace/puzzle-game run dev
```

Open [http://localhost:23141](http://localhost:23141) in your browser.

### Standalone (no monorepo)

If you extract the `artifacts/puzzle-game` folder:

```bash
cd artifacts/puzzle-game
npm install
npm run dev
```

---

## Netlify Deployment

### Option A — Drag & Drop (fastest)

1. Build the project:
   ```bash
   pnpm --filter @workspace/puzzle-game run build
   ```
2. Go to [netlify.com/drop](https://netlify.com/drop)
3. Drag the `artifacts/puzzle-game/dist/public` folder onto the page
4. Done — your game is live!

### Option B — Git Integration

1. Push your repo to GitHub / GitLab
2. Create a new Netlify site → "Import from Git"
3. Set:
   - **Build command:** `pnpm --filter @workspace/puzzle-game run build`
   - **Publish directory:** `artifacts/puzzle-game/dist/public`
4. Netlify auto-deploys on every push

The included `netlify.toml` configures SPA redirects, caching headers, and security headers automatically.

---

## PWA — Install as App

After deploying:

1. Open the site on **Android** → Chrome menu → "Add to Home Screen"
2. Open on **iOS** → Safari Share → "Add to Home Screen"
3. On **desktop Chrome** → address bar install icon

The service worker (`public/service-worker.js`) caches all assets for offline play.

### Generating PNG icons (for full PWA compliance)

The manifest references `icon-192.png` and `icon-512.png`. Generate them from the SVG:

```bash
# Using Inkscape (free, cross-platform)
inkscape public/icons/icon.svg -w 192 -h 192 -o public/icons/icon-192.png
inkscape public/icons/icon.svg -w 512 -h 512 -o public/icons/icon-512.png
```

Or use any online SVG→PNG converter. Place the files in `public/icons/`.

---

## Android Studio WebView

1. Build the project: `pnpm --filter @workspace/puzzle-game run build`
2. Copy the `dist/public` folder into your Android project's `assets/` directory
3. In your `MainActivity.java` / `MainActivity.kt`:

```kotlin
val webView = findViewById<WebView>(R.id.webview)
webView.settings.apply {
    javaScriptEnabled = true
    domStorageEnabled = true   // required for localStorage
    allowFileAccess = true
    databaseEnabled = true
}
webView.loadUrl("file:///android_asset/public/index.html")
```

4. Add internet permission if needed (for Google Fonts):
   ```xml
   <uses-permission android:name="android.permission.INTERNET" />
   ```

5. For the vibration API to work, add:
   ```xml
   <uses-permission android:name="android.permission.VIBRATE" />
   ```

### Hosting in WebView instead of assets

For PWA features (service worker, install prompt), host the built files on a server and load the HTTPS URL in WebView. Service workers don't work from `file://` origins.

---

## Google Play Store Preparation

1. Use Android Studio to wrap the WebView in a native app or use **Trusted Web Activity (TWA)** for a lighter-weight approach
2. Ensure your deployed HTTPS domain is verified in the Play Console
3. The game is already Play-Store-friendly:
   - No copyright violations
   - No gambling mechanics
   - No adult content
   - No mandatory login
   - Family-friendly (PEGI 3 / Everyone)
   - No harmful permissions required
4. Add a `privacy_policy.html` page to your domain before submitting

### TWA (Trusted Web Activity) — Recommended

```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest https://yourdomain.com/manifest.json
bubblewrap build
```

This generates a signed APK / AAB ready for Play Store submission.

---

## Project Structure

```
artifacts/puzzle-game/
├── index.html              # App shell — all screens as HTML
├── netlify.toml            # Netlify deployment config
├── README.md               # This file
├── .gitignore
├── src/
│   ├── css/
│   │   └── style.css       # Complete dark-theme stylesheet
│   └── js/
│       ├── puzzle.js       # Core puzzle logic (board, shuffle, hint, undo)
│       ├── audio.js        # Web Audio API sound synthesis
│       ├── storage.js      # localStorage persistence layer
│       └── script.js       # Main game controller (entry point)
└── public/                 # Static assets — served as-is
    ├── manifest.json       # PWA manifest
    ├── service-worker.js   # Offline caching service worker
    ├── robots.txt
    ├── sitemap.xml
    └── icons/
        ├── icon.svg        # Vector app icon (any size)
        ├── icon-192.png    # Generate from SVG (see above)
        └── icon-512.png    # Generate from SVG (see above)
```

---

## Customisation Tips

### Change colours
Edit the CSS variables at the top of `src/css/style.css`:
```css
:root {
  --accent: #8b5cf6;   /* purple */
  --cyan:   #06b6d4;   /* teal   */
  --bg:     #0d0d1a;   /* dark background */
}
```

### Add more puzzle sizes
In `src/js/script.js`, add a mode button in `index.html` and update `Puzzle.shuffleCount()` in `puzzle.js` with the new size's parameters.

### Add AdMob placeholders
Add a fixed `<div>` at the bottom of the game screen in `index.html` with `height: 50px` for a banner ad slot. Wire up AdMob in your Android WebView wrapper's Java/Kotlin code.

---

## Technical Notes

- **Solvability guarantee**: the shuffle algorithm performs random *legal moves* from the solved state — every generated board is reachable and therefore solvable.
- **Tile animation**: tiles use `position: absolute` + CSS `transform: translate()` with a `transition` — all GPU-accelerated, no JavaScript animation loops.
- **Sound**: synthesised using the Web Audio API (oscillator nodes). No audio files = zero extra download weight.
- **Daily challenge**: uses a Mulberry32 seeded PRNG with today's date (YYYYMMDD) as the seed. Same seed → same puzzle for all players on that date.
- **Hint**: greedy 1-step look-ahead evaluating all 2–4 possible moves by Manhattan distance reduction.

---

## License

MIT — free to use, modify, and distribute. No attribution required.
