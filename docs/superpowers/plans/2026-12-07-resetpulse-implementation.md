# ResetPulse MVP Implementation Plan

> **For agentic workers:** Execute task-by-task cleanly in this session, running verification commands after each task before moving on.

**Goal:** Build and locally verify the working ResetPulse MVP: a Vercel + Neon Postgres backend API (`apps/web`) and a cross-platform Windows/macOS Tauri v2 tray monitor (`apps/desktop`) with first-launch 2-step onboarding, 3D optical dual-ring dial, reset calendar drawer, official-reset 3D fireworks + native alerts, bilingual UI (zh/en), and local read-only Codex/Claude log parsing with customizable paths.

**Architecture:** pnpm Monorepo with `packages/shared` (domain models, provider/model-pool definitions, calendar helpers), `apps/web` (Next.js App Router API routes + Drizzle ORM on Neon with automatic in-memory fallback when `DATABASE_URL` is unset), and `apps/desktop` (Tauri v2 Rust backend for tray/vibrancy/notifications/local JSONL parsing + React 19 Vite frontend).

**Tech Stack:** TypeScript 5.8, React 19, Vite 6, Tailwind CSS v4, Next.js 15, Drizzle ORM, `@neondatabase/serverless`, Tauri v2, Rust (`serde`, `chrono`, `dirs`, `tauri-plugin-notification`, `tauri-plugin-dialog`, `tauri-plugin-opener`, `tauri-plugin-autostart`, `window-vibrancy`).

**Spec:** `docs/superpowers/specs/2026-12-07-resetpulse-design.md`

## Global Constraints
- No demo controls in production UI (no wallpaper switcher button, no manual firework test button).
- Top bar contains only `ResetPulse` brand mark on left and two 1.75px line icons on right: Calendar and Settings.
- Default UI language is Simplified Chinese (`zh`), switchable to English (`en`) in both Onboarding Step 1 and Settings.
- Local IDE log reading is strictly read-only (`~/.codex/sessions`, `~/.claude/projects`), never reads encrypted credentials, never uploads local logs/paths, and follows priority: `custom path > env var > OS default`.
- Must run locally with zero config even when `DATABASE_URL` is empty.
- Cross-platform Windows & macOS tray compatibility (`ActivationPolicy::Accessory` on macOS, tray-anchored positioning, blur auto-hide paused while native folder picker dialog is open).

## Review Focus
1. Corrupted or empty `.jsonl` lines in `~/.codex/sessions` or `~/.claude/projects` must be skipped gracefully without panicking or failing the whole scan.
2. Four or more subscribed platforms must never collide with top-right icons or overflow the `420px` popover width.
3. Cold-start sync must seed `notifiedEventIds` with existing historical confirmed events so the user is not spammed with old notifications or fireworks on first launch.
4. Opening the native folder picker dialog in Settings/Onboarding must suspend window blur-to-hide so the tray popover stays visible while choosing a directory.
5. Clicking a platform with a single model pool or weekly-only pool (Grok) must render cleanly without duplicated text or broken ring math (`0..100` clamped).

---

### Task 1: Upgrade `packages/shared` Domain Models & `apps/web` Neon State API
**Files:**
- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/providers.ts`
- Modify: `apps/web/src/db/schema.ts`
- Modify: `apps/web/src/app/api/state/route.ts`
- Modify: `apps/web/src/app/page.tsx` (lightweight API status overview page while Landing Page stays Phase 2)

**Steps:**
- [ ] Add `ModelPoolConfig`, `PoolOverride`, `AppLanguage`, `LocalUsageReport`, `LocalToolProbe`, and updated `UserSyncState` (`subscribedProviders`, `poolOverrides`, `notifiedKeys`, `language`) to `packages/shared`.
- [ ] Update `apps/web/src/db/schema.ts` (`userStates`) and `/api/state` route to persist `subscribedProviders`, `poolOverrides`, and `notifiedKeys`.
- [ ] Replace `apps/web/src/app/page.tsx` with a concise live API status & Neon sync health page (Phase 2 landing page preserved in `design/landing-glisse/`).

### Task 2: Build Tauri v2 Rust Backend (`apps/desktop/src-tauri`)
**Files:**
- Create: `apps/desktop/src-tauri/Cargo.toml`
- Create: `apps/desktop/src-tauri/build.rs`
- Create: `apps/desktop/src-tauri/tauri.conf.json`
- Create: `apps/desktop/src-tauri/capabilities/default.json`
- Create: `apps/desktop/src-tauri/icons/*` (generated valid RGBA PNG + ICO tray & app icons)
- Create: `apps/desktop/src-tauri/src/main.rs`
- Create: `apps/desktop/src-tauri/src/local_usage.rs` (3-tier path resolver + Codex/Claude JSONL read-only scanner + Rust unit tests)
- Create: `apps/desktop/src-tauri/src/settings.rs` (local `settings.json` persistence)
- Create: `apps/desktop/src-tauri/src/lib.rs` (Win/Mac tray icon, left-click positioning, blur auto-hide with dialog lock, right-click menu, Tauri commands)

**Steps:**
- [ ] Write `local_usage.rs` with unit tests covering 3-tier path precedence, malformed JSONL lines, Codex `rate_limits` extraction, and Claude 5h/7d token aggregation.
- [ ] Run `cargo test` in `apps/desktop/src-tauri` and verify all Rust tests pass.
- [ ] Implement `lib.rs` with cross-platform tray creation, macOS `ActivationPolicy::Accessory`, Windows/macOS popover positioning, `set_blur_hide_locked`, `load_settings`, `save_settings`, `probe_local_ide_usage`, and `pick_directory`.

### Task 3: Build Desktop React UI (`apps/desktop/src`)
**Files:**
- Create: `apps/desktop/package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`
- Create: `apps/desktop/src/index.css` (`oil-motion-effect` spring tokens + Liquid Glass surface styles)
- Create: `apps/desktop/src/lib/i18n.ts` (full `zh`/`en` dictionary, default `zh`)
- Create: `apps/desktop/src/lib/desktop.ts` (Tauri IPC wrapper with graceful browser preview fallback)
- Create: `apps/desktop/src/components/FireworksCanvas.tsx` (04-spec 3D Fibonacci spherical 6-frame trail fireworks)
- Create: `apps/desktop/src/components/OpticalDualDial.tsx` (60-tick 3D fisheye hover zoom + ±8° perspective tilt + recessed optical dual ring)
- Create: `apps/desktop/src/components/CalendarSheet.tsx` (bottom slide-up Liquid Glass monthly calendar + source post viewer + external X opener)
- Create: `apps/desktop/src/components/OnboardingFlow.tsx` (2-step first-launch wizard with `zh/en` switch, provider picker, auto IDE probe + custom dir picker, alert/firework toggles)
- Create: `apps/desktop/src/components/SettingsDrawer.tsx` (language switch, subscriptions, notifications/fireworks switches, collapsible custom IDE path manager, API URL & profileKey sync, rerun onboarding)
- Create: `apps/desktop/src/components/CalibrateModal.tsx` (lightweight manual calibration popover when clicking 5h/Weekly cards)
- Create: `apps/desktop/src/App.tsx` (polling loop, cold-start notification seeding, official reset detection -> native notification + 3D fireworks)

### Task 4: Cross-Platform CI & Documentation
**Files:**
- Create: `.github/workflows/release-desktop.yml` (Tauri Action matrix for `windows-latest` and `macos-latest` universal/arm64/x64)
- Create: `.github/workflows/sync-resets.yml` (optional 10-minute cron calling `POST /api/sync`)
- Create: `README.md` (local dev, Vercel + Neon setup, desktop build instructions)

### Task 5: End-to-End Verification
**Steps:**
- [ ] Install all workspace dependencies via `pnpm install`.
- [ ] Run `pnpm typecheck` across all packages -> 0 errors.
- [ ] Run `cargo test` and `cargo check` in `apps/desktop/src-tauri` -> 0 errors.
- [ ] Run `pnpm build:web` and start `apps/web` locally, verify `GET /api/resets` and `GET /api/state` return live data.
- [ ] Run `pnpm --filter @reset-monitor/desktop build` and verify Tauri desktop app launches cleanly with `tauri dev` / binary build.
