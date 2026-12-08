<p align="center">
  <img src="./assets/readme/hero-en.png" width="100%" alt="ResetDial — Liquid Glass AI quota and reset dial tray app for macOS and Windows supporting Antigravity, Cursor, OpenAI Codex, and Claude Code">
</p>

<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="https://resetdial.emptyset.site"><strong>Official Website</strong></a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="https://github.com/Achilles822/resetdial/releases/latest"><strong>Download Latest (macOS / Windows)</strong></a>
</p>

<p align="center">
  <a href="https://github.com/Achilles822/resetdial/releases/latest"><img src="https://img.shields.io/github/v/release/Achilles822/resetdial?display_name=tag&style=flat-square&color=0071e3" alt="Latest Release"></a>
  <img src="https://img.shields.io/badge/macOS-Universal%20(.dmg)-111827?style=flat-square&logo=apple&logoColor=white" alt="macOS Universal">
  <img src="https://img.shields.io/badge/Windows-x64%20(.exe%20%2F%20.msi)-0071e3?style=flat-square" alt="Windows x64">
  <img src="https://img.shields.io/badge/Tauri%20v2-Rust%20%2B%20React-f97316?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-30d158?style=flat-square" alt="MIT License"></a>
</p>

---

**ResetDial** is a native, lightweight (~3.3 MB) Apple Liquid Glass menu-bar & system-tray dial for heavy AI coding workflows. It keeps your **5-hour rolling windows**, **7-day weekly caps**, **Cursor billing seats**, and **official global reset announcements** one click away — while keeping every cookie, log file, and path strictly on your local machine.

<p align="center">
  <img src="./assets/readme/showcase-en.png" width="100%" alt="ResetDial three real native surfaces: Optical Dual-Ring Dial, Official Global Reset Calendar with X source posts, and Cursor Enterprise billing plus drag-to-reorder home tabs">
</p>

## Supported AI Platforms

| Platform | Data Source | Accuracy | What ResetDial Shows |
| :--- | :--- | :--- | :--- |
| **Antigravity** | Built-in first-party Sidecar (`~/.gemini/config/plugins/resetdial-quota`), 25s local JSON sync | **Exact** | Gemini & Claude/GPT pools · 5h rolling outer ring + 7d weekly inner ring + exact reset clocks |
| **Cursor** | Direct local HTTPS query to `cursor.com/api/usage-summary` (Cookie stays local only) | **Exact** | Auto-detects **Pro / Ultra / Team / Enterprise** seats + Team Shared / On-Demand pools + billing cycle reset |
| **OpenAI Codex CLI** | Local read-only scan of `~/.codex/sessions/**/rollout-*.jsonl` | **Exact** | Primary `codex` rate-limit pool · 5h & 7d remaining percentages + reset timestamps |
| **Claude Code** | Local read-only scan of `~/.claude/projects/**/*.jsonl` (plus `~/.config/claude/projects` on macOS) | **Estimated** | Streaming-deduped token tracking calibrated by plan tier (`Pro` / `Max 5x` / `Max 20x`) |

## Why ResetDial

- **Optical Dual-Ring Dial**: 60-tick precision ring inspired by Apple Watch & Liquid Glass — compare 5h short-term headroom and 7-day weekly capacity in a single glance.
- **Zero Third-Party Plugins**: One-click installer sets up ResetDial's own minimal Antigravity Sidecar; no external plugin suite required.
- **Official Global Reset Radar**: Monitors verified X announcements for global quota resets, bonus reset credits, and scheduled maintenance — triggering native **macOS Notification Center / Windows Toast** alerts + a single **3D fireworks** burst.
- **Clean Native Tray UX**: Frameless transparent Liquid Glass popover, smooth top-bar window dragging, hidden scrollbars, **drag-to-reorder home tabs**, and instant **English / 简体中文** switching.

## Local-First Privacy Architecture

<p align="center">
  <img src="./assets/readme/architecture.svg" width="100%" alt="ResetDial local-first privacy architecture showing local Sidecar, local Cursor direct request, and read-only JSONL parsers staying on device while public reset announcements sync from resetdial.emptyset.site">
</p>

- **Zero credential upload**: Your Cursor session token, Antigravity quota snapshot, and local IDE logs never leave your machine.
- **Optional public radar**: The desktop client only makes a read-only `GET https://resetdial.emptyset.site/api/resets` request for public global reset announcements.

## Quick Start

### Download Prebuilt Binaries

Download the latest release from [GitHub Releases](https://github.com/Achilles822/resetdial/releases/latest):

- **macOS (Apple Silicon & Intel)**: `ResetDial_<version>_universal.dmg`
- **Windows 10 / 11 (x64)**: `ResetDial_<version>_x64-setup.exe` or `.msi`

### Build From Source

Prerequisites: **Node.js 22+**, **pnpm 10+**, and **Rust (stable)**.

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Run the Next.js official website & reset radar API locally (port 3100)
pnpm dev:web

# 3. Run the Tauri v2 desktop tray app in dev mode
pnpm dev:desktop

# 4. Build desktop production installers (version automatically read from apps/desktop/package.json)
pnpm build:desktop
```

## Workspace Structure

```text
resetdial/
├── packages/shared/   # Shared domain types, provider metadata & reset clock formatters
├── apps/desktop/      # Tauri v2 + React + Rust desktop tray client & Antigravity Sidecar
├── apps/web/          # Next.js 15 official website & /api/resets radar (Vercel + optional Neon)
└── assets/readme/     # Project-native README visual proof & architecture diagram
```

## License

MIT © [EmptySet Software](https://emptyset.site) · [Achilles822](https://github.com/Achilles822)
