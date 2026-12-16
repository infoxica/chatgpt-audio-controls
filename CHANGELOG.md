# Changelog

All notable changes to **ChatGPT Audio Controls & Read Aloud** are documented in this file following [Semantic Versioning](https://semver.org/).

---

## [1.5.0] — Unreleased

Includes the unpublished 1.4.2 compatibility corrections from PR #29.

- Start native Read Aloud with the player's Play button or playback shortcut. Choose the latest reply (default) or the reply in view from the popup, dashboard, or userscript settings. In Reply in view mode, use Previous reply and Next reply to move through the conversation.
- The interface language picker now has its own dashboard tab. Popup tabs stay visible while scrolling, and volume and seek sliders show the filled portion in the accent color.

- Add Stop immediately after Play/Pause and as an unassigned command. Stop resets to zero and cancels playback intent while retaining the audio for replay and download.
- Shift-click Stop to discard the current recording and request Read Aloud again on the same reply. A separate browser shortcut can be assigned to this action.
- Add an unassigned desktop-global native composer dictation command, with document validation, recording-tab affinity and acknowledged state changes. It never submits a prompt or records microphone audio in extension code.
- Add a compact desktop free-floating player with one shared surface, arbitrary placement, pill swapping, keyboard movement and v3 device-local coordinates. The handle follows the player's physical left/right side. Preserve saved v2 presets and mobile composer docking.
- Restore composer docking to the 1.4.1 selection, collision, sizing and fallback rules, retaining space for the new Stop control. Keep free-floating and split-layout features.
- Handle extension-context invalidation after reload without uncaught bridge errors or replacing active preferences with defaults. Refresh existing ChatGPT tabs after reloading the extension.
- Keep scrolling response/code-block toolbars out of application obstacle detection while preserving clearance for genuinely fixed controls.
- Restore the full player after temporary placement failures without changing native composer styling.
- Resolve an unknown streaming duration from retained audio metadata without pausing native playback or requesting the audio again.
- Show the current volume in its tooltip and accessible label, with a brief percentage indicator when scrolling. Compact shortcut help wraps translated labels and lists assigned browser bindings without horizontal scrolling.
- Add optional foreground autoplay for newly completed assistant responses, disabled by default. Existing history, interrupted responses and busy/background completions are skipped.
- Autoplay follows the first submitted prompt into its new conversation and waits briefly for the reply's Read Aloud button to appear.
- Support the signed-in ChatGPT transcript with keyed turns and a labeled Read Aloud button. When this interface caches audio in the open tab, Shift-click Stop offers a reload and checks for a new speech response for the selected reply.
- Preserve known duration through recovery and show observed progress with an unknown total rather than treating buffering as the full duration.
- Add website and dashboard FAQs about autoplay, requesting fresh audio with Shift-click Stop, desktop dictation, moving the player, and pronunciation. The FAQs and new controls are localized across all 67 interface languages.

- Add bottom-aligned split controls alongside the existing top-aligned split, following composer growth with matching drag previews. Composer docking is now the default and layout-reset destination; saved layouts remain unchanged.
- Preserve 1.4.1 composer surface sampling, collapsed-tab placement and native input styling. Response buttons no longer invoke the newer proximity-based undocking behavior.
- Prevent the optional audio-retention timeout from aborting ChatGPT's native speech request. Reset the capture deadline when bytes arrive, cancel only the retained copy on inactivity, and preserve native cancellation and pause recovery.
- Show floating controls only on chat, project/custom-GPT conversation and Codex surfaces. Hide them on other pages and behind native modal dialogs without changing saved layout or visibility preferences.
- Restore an already-shown support reminder after a native dialog closes without consuming another reminder; navigation and intentionally hidden controls still clear it.
- Introduce a localized feature tour on fresh extension installs, with replay from popup About, getting started, dashboard navigation and player Help. Standalone userscript users can open the tour from Help and settings.
- Preserve fresh website ratings when another store's retained rating expires by excluding expired contributors before weighted or maximum aggregation.

## [1.4.1] — 2026-11-03

Includes the unpublished 1.4.0 feature work and the following corrections.

- Widen desktop language navigation and add a full-screen multi-column phone picker. Mobile headers span the viewport in a single row no taller than 72px, with navigation at the far right.
- Group playback controls as Play/Pause, jump backward, jump forward. Follow current ChatGPT accent tokens and nested theme owners across player, popup, settings and drag previews without changing light/dark preferences.
- Measure consented website PayPal-link clicks separately from payments; retain direct links and no extension telemetry.

- Main dragging now lifts into an inert, proportionate compact preview. Fitting destinations initially show only circles; only the magnetically active destination reveals its full-size outlines. Reduced motion, cancellation, pill swapping and saved layouts remain intact.
- Ignore hidden or clipped sidebar and navigation space when resolving laptop layouts. Test the reported 1512×982 and 1536×864 viewports and smaller browser content areas in both distributions.
- Keep website navigation sticky, measure its height for anchor offsets, and fit the expanded language menu inside the viewport.
- Add 34 UI locales and regional/script variants, bringing coverage to 67, with Urdu RTL and exact locale matching before language fallback. Generate browser-managed catalogs only for Chrome-supported locales.
- Add clearly labelled PayPal coffee support alongside GitHub Sponsors, with US$1/$3/$5/$10 links. Either provider retires the same optional donation reminder without detecting payment completion.
- Preserve original and corner placement at constrained laptop viewport sizes by using full-size compact controls before changing arrangement. Secondary actions remain available through More; vertical compact controls open their menu toward the viewport interior.
- Recover retained AAC playback on Edge Android through the browser's native streaming decoder when its file decoder rejects the same bytes. Pausing, resuming and seeking reuse the retained payload without another request. Raw AAC downloads use the matching `.aac` filename extension.
- Center image-viewer close icons with SVGs and consistent keyboard/touch targets.
- Consolidate release history here and simplify README demo copy. Recording provenance and acceptance evidence remain in release documentation.
- Prepare the official website at https://chatgpt-audio-controls.infoxica.com/ alongside the existing private feedback service. Add staged Worker static assets, legacy Pages redirects, readable validated sitemaps, and a root-domain-safe preview server.

- Apply RTL document direction throughout Arabic, Persian and Hebrew website pages. Close wide-player help, volume and speed popovers with Escape and return focus to their visible trigger, in both distributions.

- Optional support on the website, dashboard, popup About, and standalone settings, with one-time US$1/$3/$5/$10 links and copy in all 67 locales. Privacy and features remain unconditional.
- Device-local meaningful-listening count, review invitation after four uses, and support invitation after ten. Non-modal cards wait until playback pauses/ends, respect hidden controls and typing, and allow permanent dismissal or one reminder after both 14 days and ten further uses. No telemetry or additional permissions.

- Restore floating controls if ChatGPT replaces their DOM during hydration or navigation, retaining playback, saved layouts and intentional hide/collapse settings. Keep early audio capture while deferring UI insertion until the document is parsed; restore removed standalone userscript styles as well.

- Align left-side layouts and drag destinations with the visible sidebar rail, ignoring transparent navigation panels and clipping hidden overflow. Follow sidebar expansion/collapse without changing saved layouts.

- Replace popup/dashboard theme dropdowns with compact Light, Dark and System icon buttons, retaining localized labels, keyboard access and saved preferences.

- Close the visual dock/input gap with a non-interactive fill outside the native composer's rounded top corners, preserving its original border and input behavior.

- Native 48px player pills, icon-only circle, four corner L presets, two vertical side-center presets and original automatic placement.
- Composer dock joins the input without a seam: one desktop row, two mobile rows, and a compact menu for secondary controls on small screens.
- Exact-shape drag previews, 24px magnetic capture with at most 12px attraction, 220ms drop/swap settling, 280ms reset and 200ms collapse. Reduced-motion support and smooth cancellation.
- Pill grips swap only within the selected layout. Keyboard layout settings and version-2 per-device desktop/mobile profiles migrate compatible earlier preferences; mobile uses composer docking only.
- Responsive popup and dashboard, touch-accessible controls, viewport-aware docking, and LTR/RTL interfaces.
- Bengali, Marathi, Telugu, Tamil, Arabic, Persian, Hebrew, Polish, Hungarian, Swedish, Czech, Ukrainian, Catalan, Greek, Romanian and Norwegian Bokmål across the player, extension, website, feedback and supported listing resources (33 interface languages total; new translation review pending).
- Collision-aware L-layout seek widths, native top-action clearance and corner-aware dock tabs. Composer borders, radii and shadows remain untouched.
- Compact open settings sections, alphabetical language choices, shortcut-edit guidance and suggestion/bug/Chrome-review/Edge-review actions with localized feedback intent.
- Benefit-led website/listing copy, updated screenshots, consent-gated campaign allowlisting and a dated audience baseline. No extension telemetry added. Package signing assessed without enrollment or publishing.
- Optional full-audio-ready notification tied to the current retained playback session.
- Fifteen assignable desktop commands, with optional commands API support on mobile.
- Standalone userscript generated from the shared player source and styles.
- Refined composer docking with a small branded tab, native surface treatment, menu-safe layering and stable placement around response/email headers. Adaptive seek tracks and interior-facing volume popovers keep controls clear.
- Fixed desktop toolbar popup sizing, aligned settings cards, added danger styling for resets and localized suggestion/review cards in all 24 languages. Download-ready notifications use a compact success treatment and dismiss after five active seconds.

## [1.3.0] - 2026-10-26

- Preserve playback position, speed and volume across destructive host pauses with a session-specific retained source and an owned audio element. Ignore stale loads and play results, show loading/recovery state, and prevent overlapping sessions.
- Reset the playback progress anchor after seeking so a backward seek during resume cannot cause a false loading timeout; seeking alone does not count as advancing playback.
- Recognize ChatGPT's updated composer. Restore two separate rounded capsules beside it when space permits and above it on narrow screens.
- Remove injected response Read Aloud buttons, toolbar/menu automation and the obsolete setting from both extension and userscript. Start with ChatGPT's native button.
- Add localized feedback entry points in About and settings.
- Add remembered System / Light / Dark preferences to popup, dashboard and feedback, with icon controls on the feedback form.
- Keep README source-version metadata synchronized through CI and packaging checks.
- Replace the Google survey backend with a Cloudflare Worker, private D1 storage and Turnstile. Support voluntary uninstall reasons and installed-user bug/suggestion/other feedback in 17 languages, with idempotent submissions and owner query/export tools.
- Keep the existing Google URL as a localized transition page with no spreadsheet writes. Update privacy and store disclosures.
- Reset release acceptance; require fresh Windows Chrome, Edge and actual Tampermonkey checks. Native Mac testing is waived for v1.3.0, not passed.

## [1.2.0] - 2026-09-09

- Add Hindi, French, German, Japanese, Korean, Indonesian, Italian and Turkish, for 17 interface and manifest locales.
- Keep paused audio controls visible and use a compact panel above the composer when side controls cannot fit.
- Add synchronized floating-control visibility settings, with idle-bubble-only and all-controls modes.
- Add a customizable browser visibility command that works while typing, with Mac labels and actual assigned shortcuts.
- Add localized first-use help, playback/download recovery messages and native control detection independent of extension language.
- Launch the localized official website with optional consent-gated analytics and the voluntary uninstall survey backed by a private response Sheet.
- Match the website to the extension design with accessible React/Radix menus, a desktop language grid, on-site guides, official store badges and review links. Link the localized website from popup and options.
- Generate canonical sitemaps, Markdown mirrors and full context files for all 85 localized pages. Keep preview redirects within the preview origin.
- Gate automatic master publishing on version increases and verified acceptance; separate Chrome/Edge submission and manual retries. Validate archive contents and exercise the loaded extension in Chromium fixtures.
- Preserve standalone userscript functionality. Its version metadata follows this release; new extension features are not a claim of userscript parity.

## [1.1.0] - 2026-08-27

### 🌐 Multi-Language & Internationalization (i18n) Support
- **Supported Languages & Regional Variants**:
  - 🇺🇸 English (`en`) — Default fallback
  - 🇨🇳 Chinese (Simplified) — 简体中文 (`zh-CN`)
  - 🇹🇼 / 🇭🇰 Chinese (Traditional) — 繁體中文 (`zh-TW`)
  - 🇻🇳 Vietnamese — Tiếng Việt (`vi`)
  - 🇹🇭 Thai — ไทย (`th`)
  - 🇪🇸 Spanish — Español (`es`)
  - 🇧🇷 Portuguese (Brazil) — Português do Brasil (`pt-BR`)
  - 🇵🇹 Portuguese (Portugal) — Português de Portugal (`pt-PT`)
  - 🇷🇺 Russian — Русский (`ru`)
- **Automatic Browser Locale Detection**: Detects user browser language via `chrome.i18n.getUILanguage()` and `navigator.languages` with exact regional variant matching.
- **Language Switcher in Options Dashboard**: Allows users to manually configure and switch their preferred extension language.
- **Comprehensive Real-Time UI Localization**: Localized Options Dashboard, Popup extension interface, floating Read Aloud player tooltips, shortcuts popover, and inline response speech buttons.
- **Chrome Store & Edge Add-ons Multilingual Listings**: Created localized `_locales` metadata and `docs/STORE-LISTINGS.md` for store publishing.

## [1.0.2] - 2026-08-16

### 🏪 Store Badges & UI Showcase
- Added official Chrome Web Store and Microsoft Edge Add-ons installation badges and direct store links.
- Reorganized the installation guide to highlight one-click store installation as the primary recommended option.
- Added live UI preview screenshots for the floating Read Aloud player in ChatGPT and the popup settings dashboard.

## [1.0.1] - 2026-08-14

### ✨ Launch Readiness & Playback Polish
- Added the shared ChatGPT Audio brand mark to the popup and options navigation, with theme-aware accent treatment.
- Removed the popup Status tab and the options interactive player sandbox.
- Connected popup and options preferences to the main-world audio player through a dedicated settings bridge.
- Made Inline Speech Buttons, Global Shortcuts, and Smooth Scrubbing settings apply immediately to an open ChatGPT page.
- Restored and documented `Space` / `K` play-pause controls while retaining `Alt+P` as an alias.
- Updated the floating control icon to follow the active ChatGPT theme accent.

### 🔒 Store Readiness
- Restricted content-script access to `https://chatgpt.com/*` only.
- Clarified local-only data handling, ChatGPT page access, and project independence in the privacy policy.
- Added Chrome Web Store and Microsoft Edge Add-ons submission guidance.
- Made the release ZIP filename follow the package version automatically.

## [1.0.0] - 2026-08-14

### ✨ Chromium Extension Release (Manifest V3)
- **React SPA Popup**:
  - Fast-opening, interactive popup with dark/light themes.
  - Active audio status indicator and ChatGPT tab connection diagnostics.
  - Default playback speed selector and interactive volume slider.
  - Toggles for inline response speech buttons and keyboard shortcuts.
  - Integrated shortcuts reference drawer.
- **Options Dashboard & Sandbox**:
  - Full-page React SPA with audio preferences, custom steps, and theme toggles.
  - Interactive simulator with dynamic soundwave visualizer and floating controls test bench.
  - Detailed FAQ and technical audio interception guide.
- **Injected Audio Engine & Player**:
  - Main-world (`world: "MAIN"`) interception of `HTMLMediaElement.prototype` and network pipeline (`fetch`, `XMLHttpRequest`, `URL.createObjectURL`).
  - Fused dual-capsule floating player anchored beside ChatGPT's composer prompt.
  - Dynamic 2px resting / 4px hover seeker track with zero double-track artifacts.
  - Smooth scrubbing acceleration when holding the ◀10s or 10s▶ buttons.
  - 1-Click inline Read Aloud button on assistant responses placed next to "Copy".
  - One-click direct audio download for `.mp3`, `.m4a`, `.wav`, `.ogg`, and `.webm` formats.
- **Tooling & Open Source**:
  - Full build system powered by **Bun** and **Vite**.
  - Multi-resolution icon generation script.
  - Automated `.zip` packaging script.
  - Full MIT License, Privacy Policy, Contributing guide, and GitHub Actions release workflow.
- **Standalone Userscript**:
  - Updated `userscript/chatgpt-audio-controls.user.js` for Tampermonkey and Violentmonkey users.
