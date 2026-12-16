<div align="center">

<img src="public/assets/aistudio/ic_launcher_round_c1bef4d7.png" width="128" height="128" alt="ORCA App Icon" />

# ORCA

**Monochrome Dark Cinematic Video Client (React Web + Windows Desktop)**

[![Platform](https://img.shields.io/badge/Platform-Web%20%7C%20Windows%20.exe-0A0A0A?style=for-the-badge)](electron-builder.yml)
[![Stack](https://img.shields.io/badge/Stack-React%2019%20%7C%20TypeScript%20%7C%20Express-151515?style=for-the-badge)](package.json)
[![Localization](https://img.shields.io/badge/Languages-EN%20%7C%20%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A%D8%A9%20RTL-101B15?style=for-the-badge)](src/i18n/translations.ts)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-FFFFFF?style=for-the-badge&labelColor=0A0A0A)](LICENSE)
[![Version](https://img.shields.io/badge/Version-v1.1.0-FFFFFF?style=for-the-badge&labelColor=0A0A0A)](CHANGELOG.md)

</div>

---

## Overview

**ORCA** (`v1.1.0`, originally created by **Malek Hassan Ashour** based on [**notPipe**](LICENSE-NOTPIPE) and [**NNJSON**](LICENSE-NNJSON)) is a distraction-free, monochrome dark cinematic video client licensed under [**GNU GPL v3.0**](LICENSE) (`GPL-3.0-only`).

This project has been ported to a **React + TypeScript + Express** web application with an **Electron** desktop wrapper for building a standalone **Windows `.exe`** (both NSIS installer and Portable executable).

---

## Core Capabilities

- **Multi-Backend Failover Engine**: Randomized instance selection, quality-pool routing (`360p` vs `480p+`), and dead-instance pruning across **Invidious**, **yt2009**, **Piped**, **TypeType**, and **YtAPILegacy**, paired with signed HTTPS instance list synchronization (`ECDSA P-256` verified via `/api/instances/remote`).
- **ORCA Regional Discovery**: Automatic country detection via HTTPS IP geolocation (`/api/geo`), manual ISO 3166-1 Alpha-2 picker, category chips, blended local/regional/global feeds, and deterministic client-side behavioral ranking.
- **ORCA Shorts**: Vertical portrait Shorts feed with autoplay, preloading, and Data Saver options.
- **Monochrome Cinema Design**: Obsidian canvas (`#0A0A0A`), layered dark surfaces (`#151515` / `#202020`), crisp `#FFFFFF` primary CTAs, Featured Hero card, floating navigation, and distraction-free playback.
- **Express Server & Media Proxy**: Built-in `/api/proxy` and range-capable `/api/media` stream proxy in `server.ts` (and `electron/main.cjs`) to handle CORS and `http://` community instances seamlessly.
- **Arabic & RTL Support**: Full English and Arabic (`العربية`) localization with 6-form Arabic pluralization and automatic RTL layout mirroring (`dir="rtl"`).

---

## Running the Web App Locally

```bash
npm install
npm run dev
```

The server listens on `http://localhost:3000`.

To create a production build and run it:

```bash
npm run build
npm start
```

---

## Building the Windows `.exe`

ORCA includes an Electron desktop wrapper (`electron/main.cjs`) and `electron-builder.yml` configured to produce:
- **Portable executable**: `dist-win/ORCA-1.1.0-Portable.exe` (runs directly without installation)
- **Windows Installer**: `dist-win/ORCA-1.1.0-Setup.exe`

### Option 1: Build directly on Windows

Ensure **Node.js 20+** is installed, then double-click or run:

```bat
build-windows.bat
```

### Option 2: Automated GitHub Actions Build

Push to GitHub and trigger the **`Build ORCA Windows EXE`** workflow ([`.github/workflows/build-windows.yml`](.github/workflows/build-windows.yml)) from the **Actions** tab to download the generated `.exe` artifacts automatically.

---

## Ownership & Licensing

```text
Application: ORCA
Developer: Malek Hassan Ashour
Version: v1.1.0
License: GNU General Public License v3.0 (GPL-3.0-only)
Copyright © 2026 Malek Hassan Ashour. Licensed under GPL-3.0-only.
```

See [`LICENSE`](LICENSE), [`LICENSE-NOTPIPE`](LICENSE-NOTPIPE), [`LICENSE-NNJSON`](LICENSE-NNJSON), and [`NOTICE`](NOTICE) for full license and attribution details.