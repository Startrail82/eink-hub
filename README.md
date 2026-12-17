# <img src="docs-site/public/logo.png" alt="" width="40" align="absmiddle" /> E-Ink Hub

[![CI](https://github.com/yayitazale/eink-hub/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/yayitazale/eink-hub/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/yayitazale/eink-hub?sort=semver)](https://github.com/yayitazale/eink-hub/releases/latest)
[![Docker image](https://img.shields.io/badge/ghcr.io-yayitazale%2Feink--hub-2496ED?logo=docker&logoColor=white)](https://github.com/yayitazale/eink-hub/pkgs/container/eink-hub)
[![Docs](https://img.shields.io/badge/docs-yayitazale.github.io-0A7BBB?logo=readthedocs&logoColor=white)](https://yayitazale.github.io/eink-hub/)
[![License: MIT](https://img.shields.io/github/license/yayitazale/eink-hub)](LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/yayitazale/eink-hub/main)](https://github.com/yayitazale/eink-hub/commits/main)

Self-hosted control center for e-ink photo frames, with **Immich** integration. A single Docker container (Node + SQLite) with a mobile-friendly web UI.

📖 **Documentation: https://yayitazale.github.io/eink-hub/**

| Frame | Integration | Status |
| --- | --- | --- |
| [BLOOMIN8 E-Ink Canvas](https://yayitazale.github.io/eink-hub/devices/bloomin8) | 🏠 Local | ✅ |
| [SwitchBot AI Art Frame](https://yayitazale.github.io/eink-hub/devices/switchbot) | ☁️ Cloud | ✅ ⚠️ not tested |
| [TRMNL firmware](https://yayitazale.github.io/eink-hub/devices/trmnl) (TRMNL, Waveshare PhotoPainter, reTerminal…) | 🏠 Local | ✅ ⚠️ not tested |
| [Your own ESP32 / Raspberry Pi frame](https://yayitazale.github.io/eink-hub/diy/) | 🏠 Local | ✅ ⚠️ not tested |

- Exact previews with smart crop, manual crop, border or blurred background
- Hand-picked collections of single pictures (uploads, Immich), and automatic ones from one source: Immich (albums, people, favourites, smart search, "on this day"), a shared Google Photos album, Unsplash, the NASA and Wikimedia Commons pictures of the day, AI images or a weather report
- Several schedules per frame with active hours and a week view; battery-friendly pull mode; Bluetooth wake for BLOOMIN8
- Pause a schedule or a whole Canvas for a while or with no end, and put the Canvases in your own order
- Low-battery alerts as a push notification on your phone or desktop, a webhook, and a warning in the hub
- A label on photos with the date, the place (offline place lookup, nothing sent to outside services) and the weather
- AI-generated collections (Gemini, OpenAI, ComfyUI or any OpenAI-compatible service) from a prompt or a news feed, with the date, time and weather in the prompt
- Weather from Open-Meteo (no account) or OpenWeatherMap, for the hub's or each frame's location
- An open protocol for DIY frames, with ESP32 and Raspberry Pi [examples](examples)

![Adding a Canvas: Add Canvas, Add Canvas manually, a kind of frame, a name](docs-site/public/screenshots/add-canvas.gif)

<p>
  <img src="docs-site/public/screenshots/new-collection.gif" alt="A new collection: pick the weather report source, name it and watch the preview follow the settings" width="49%" />
  <img src="docs-site/public/screenshots/add-schedule.gif" alt="A new schedule: the Canvas, the collection, when it changes and a label with the date, title and text, then its page with the coming changes" width="49%" />
</p>

## Quick start

```bash
cp .env.example .env   # set LOCAL_URL to this machine's LAN address
docker compose up -d
```

Open `http://<host>:8080`, choose an admin password and **Add Canvas**. No hardware? Add a *Virtual frame* and open it in any browser.
See [Docker](https://yayitazale.github.io/eink-hub/guide/docker) for the details and [Getting started](https://yayitazale.github.io/eink-hub/guide/getting-started) for the rest.

On **Unraid**, install *eink-hub* from Community Applications, with Tailscale support built in: see [Unraid](https://yayitazale.github.io/eink-hub/guide/unraid).

## Development

```bash
npm install
npm run dev:server   # API on :8080
npm run dev:web      # UI on :5173
npm test
```

The website lives in [`docs-site/`](docs-site) (VitePress). Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [development docs](https://yayitazale.github.io/eink-hub/development/).

> 🤖 This project has been developed together with [Claude](https://claude.ai).

## License

[MIT](LICENSE) © 2026 [Joseba Egia](https://josebaegia.me/). Third-party components are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Not affiliated with BLOOMIN8, SwitchBot or TRMNL.
