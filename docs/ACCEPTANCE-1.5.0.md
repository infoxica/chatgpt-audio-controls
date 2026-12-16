# 1.5.0 candidate acceptance

Prepared 23 November 2026 from current `develop` (PR #29 merged). The unpublished
1.4.2 corrections are included in 1.5.0. Existing device acceptance is not reused.

## Starting playback from the player

The December 8 candidate exposes **When starting Read Aloud** in popup Controls, dashboard preferences, and standalone settings. With no recording loaded, **Latest reply** waits for the newest turn's native action. **Reply in view** starts the readable reply nearest the middle of the visible transcript above the composer. An existing recording retains its pause, resume, and replay behavior.

Chromium fixtures for both distributions cover a missing or late native action, a newer streaming reply, scrolling, settings persistence, keyboard use outside the editor, pending requests, manual retry, and Stop/replay. The extension fixture also exercises the browser-command bridge. These checks use locally served replies and audio.

In Reply in view mode, Chromium fixtures for the extension and userscript check previous/next navigation relative to the playing turn after scrolling away, skipping an unreadable turn, duplicate activation during startup, focus retention, Stop, and More at 360px.

A separate failed-switch fixture verifies that the prior recording can still be downloaded byte-for-byte and that only an explicit retry starts the next reply. The actual Chrome and Edge toolbar popups retained the header and tabs during scrolling in English, German and Arabic. Both rendered the 85% volume setting and compact selects. Dashboard checks covered a mirrored 85% fill in Arabic and a 44px select with touch input emulated.

On December 9 the rebuilt 1.5.0 package passed type checking, 115 unit tests, locale and version checks, and exact userscript parity. The broad browser run had 192 passes, one extension-only skip in userscript mode, and one stale test selector. The standalone settings test passed after it selected Placement by its label. Focused regressions for reply switching and retry passed in both distributions. The local ZIP was validated against all 99 files in the unpacked build.

Live acceptance is pending. On December 8, the latest reply in the signed-in Edge test chat exposed no Read Aloud action on its toolbar or under More actions. The owner deferred live playback testing during the service interruption. ADB listed no connected Android device. When service returns, verify both preferences on a multi-reply chat with the rebuilt candidate before release.

## Scope and checks

- Shared Stop lifecycle: reset to zero, retained bytes, pending retention, stale
  play events, destructive native pause, replay, unknown duration and recovery.
- Desktop free positioning: v3 local coordinates, v2/legacy migration, valid
  arbitrary drops, keyboard save/cancel, grip swapping, compact fallback and
  existing magnetic presets. Mobile remains composer-only.
- Optional foreground autoplay: baseline/history, new streaming responses,
  interrupted/background/busy completions, duplicate events, Stop and natural
  completion ownership. Navigation and disabling discard pending starts.
- Dictation: document-bound acknowledgements, last focused eligible tab,
  recording affinity, duplicate suppression, failed/closed targets and disabled
  shortcuts. Browser fixtures use a synthetic microphone; they never record.
- 67 new-copy catalogs, English fallback, browser-supported manifest catalogs,
  localized FAQ, settings and feature tour; exact generated-userscript parity.
- No new extension permissions, telemetry, microphone capture or remote audio
  service. The native composer is not restyled.

## Local validation

On 6 December 2026 the tester confirmed autoplay in a signed-in ChatGPT chat.
Shift-clicking Stop displayed a browser confirmation. Accepting it reloaded
the same chat and triggered a second successful audio request for the same
reply. The player clock advanced afterward. This check covered desktop Edge.

On 6 December 2026 the full 1.5.0 Playwright suite ran against freshly built
extension, userscript and website assets. Of 174 cases, 173 passed. The
userscript skipped the extension-only dashboard and popup case, which passed
in the extension run. The staging workflow's 23 Worker tests and eight website
HTTP tests also passed. The browser log is `build/1.5.0-contact-browser.log`.

Cloudflare staging version `f6137743-6585-4fa0-a281-a2723e09975f` was
verified in desktop Chrome and Edge. On Home, Feedback and Contact, the header
has one visible Contact link, Arrow Down in Support focuses Help, and Escape
returns focus to Support. At 320 CSS pixels, the Arabic home menu opened Contact
and the Contact page marked its mobile link as current.

- Extension build/type checking pass; generated userscript uses the shared source.
- All 94 unit/integration checks passed with the 1.5.0 metadata, including version
  consistency, all locale catalogs, playback recovery and exact userscript parity.
- The broad 100-case Chromium browser run passed 90 initially. All 10 failures
  were corrected (test expectations/fixtures, autoplay observer and RTL overflow
  placement), then the affected 24-case run passed in full in both distributions.
- A separate final free-position/cancellation run passed four cases after adding
  out-of-viewport drop rejection. Existing laptop, mobile, RTL and retention
  fixtures passed; these are automated Chromium results, not native-device signoff.
- The final 1.5.0 build passed eight additional browser checks for Stop/replay and
  exact download, autoplay, free positioning and RTL menus in both distributions.
- Static site generation produced all 335 pages in 67 locales, including the
  pronunciation FAQ. No production website or store was modified.

Build logs are under `build/next-*.log`. Native acceptance remains open below.

Candidate: `dist-zip/chatgpt-audio-controls-v1.5.0.zip` (99 archive entries;
manifest 1.5.0, Stop and global dictation registrations verified). SHA-256:
`1DB1F13CACF9F98F5A244E6A8FEB7AD96EE80567672D37B388ECB3D59526556A`.
The local nested Windows PowerShell could not load `Compress-Archive`; packaging
used .NET `ZipFile.CreateFromDirectory` on the same validated `dist` directory.
This is a local packaging workaround, not a successful run of that shell command.

The owner requested that changes remain **uncommitted** after GPG signing waited
for local unlock and timed out. The index is clear, and the unrelated
`userscript/partner-center-search-terms.user.js` is untouched. The genuine final
version-bump commit remains pending; 1.5.0 metadata is prepared in the working tree.
Nothing has been pushed, merged, deployed or submitted.

## Required live acceptance — open

1. Fresh Chrome and Edge desktop: real long-response playback with/without the
   candidate, pause/resume, repeated Stop, replay, seek, exact download and native
   replacement. Compare unusual pronunciation using the same native/retained audio.
2. Windows and macOS: invoke the assigned global dictation command from another
   app; verify actual native recording/finishing state, permission denial,
   shortcut conflicts, manual finish, two chat tabs and service-worker restart.
   Check that finishing never submits. Only the current native **idle** selector
   was observed live during implementation; recording-state transitions require
   this acceptance. Unsupported/unknown states deliberately fail closed.
3. Mac: 1512×982 and 1536×864, zoom/sidebar changes, both pill orders, free placement,
   docking, keyboard movement and tour. The general macOS failure report remains
   separate from the confirmed timeout mechanism until reproduced.
4. Edge Android: rotation, keyboard, docking, touch seeking and saved download.
   There is no global-shortcut promise on mobile.
5. Real Chrome/Edge toolbar popup, foreground autoplay on a newly completed native
   answer, background/aborted generation skips and gesture-denied manual recovery.

The matching flags in `config/acceptance.json` remain false. A successful fixture
or source build does not close these gates. Review, merge, deployment, store
submission and public availability are separate and have not been performed.
`RELEASE_TAG=v1.5.0 bun run release:check` confirms that publication is blocked
by these open acceptance flags, while source/version checks pass. The owner will
test this candidate and provide fresh results.

## 24 November player refinement

- Free floating now uses one 408×100px rounded surface on desktop, with the
  handle in the seek row on the player's physical outer side. Both pill orders,
  actual left/right drops, matching destination geometry, keyboard movement and
  RTL retain the same saved coordinate semantics.
- Docking stacks inside narrow desktop composer shells before falling back.
  Hidden duplicate editors are ignored, the painted shell is preferred over
  a nested editor inset, and native buttons fully inside that shell do not
  incorrectly block the space above it. Native input styling is unchanged.
- Volume titles/accessibility labels include the percentage; wheel adjustment
  displays a short-lived, viewport-clamped percentage. Help uses compact wrapping
  rows and assigned browser bindings; the lengthy scope paragraph is removed.
  Open popovers finish their rail's movement transform before viewport placement.
- Build/type checks and 96 unit/integration tests passed, including playback
  recovery. Exact generated userscript/CSS parity and version checks passed again
  after the final CSS update. The six focused floating/help/volume/persistence
  browser cases passed in both distributions. Broader layout coverage passed
  24 cases; the two tour checks required explicit locale setup after the new
  RTL sweep. Interactive checks explicitly foreground their fixture because a
  fresh install opens a welcome tab. The final help/tour checks run with normal
  motion and passed all four cases in both distributions; reduced motion is
  separately covered. Logs: `build/refine-player-*.log`.
- Privacy-safe fixture captures: `build/acceptance-1.5.0/*-compact-free.png`
  and `*-compact-help.png`. These are local Chromium fixtures; real ChatGPT,
  Mac and Edge Android acceptance remains pending. No commit, push or deployment.

## 24 November compatibility follow-up

- The reported compiled bridge line mapped to the focus notification's direct
  `sendMessage(...).catch(...)`: a synchronous invalid-context throw happened
  before a promise existed. API calls now guard runtime validity and catch both
  throws and rejections. Invalidated pages keep their current preferences and
  stop repeating calls; refresh ChatGPT after an extension reload/update.
- Scrolling response/code-block toolbars no longer become application action
  obstacles. Truly fixed controls still reserve clearance. Synthetic sticky code
  toolbars were scrolled through the composer vicinity without moving the dock.
- Highlighting is deferred out of native play interception, tolerates missing or
  throwing highlight APIs and handles same-text DOM replacement. The preference
  descriptions reuse localized native Read Aloud guidance.
- The first 13 relevant browser cases passed, covering Stop/replay/download,
  autoplay/Stop, highlighting, fixed controls, code blocks and bridge invalidation.
  The final nine-case run passed both distributions' highlighting, code blocks
  and two consecutive autoplay/natural-end cycles plus all three invalidation
  modes. The natural-end fixture preserves the browser's real ended event;
  destructive-pause coverage remains enabled in the other fixtures. Logs:
  `build/compatibility-browser.log`, `build/compatibility-final-browser.log`.
- All 96 unit/integration tests, build/type checks and version checks passed.
  Unit coverage includes catalog validation, playback recovery and exact generated
  userscript parity. Final logs: `build/compatibility-unit.log` and
  `build/compatibility-build.log`.
- `build/acceptance-1.5.0/autoplay-demo.webm` demonstrates two automatic starts and
  natural-end collapse at 1920×1080, using fictional content and silent local
  audio. It is a local UI demonstration, not live ChatGPT speech acceptance.
  `autoplay-playing.png` was visually inspected. The live browser connection
  returned `Debugger unattached`; the linked private chats were not inspected,
  copied or recorded. Real-site/device acceptance remains open.

## 25 November dock and retained-duration regressions

- Compared the current composer selection and dock renderer with tag `v1.4.1`.
  Broadening editor detection introduced ambiguity between the prompt and a
  focused response/canvas ProseMirror editor outside conversation wrappers.
  Structural prompt identifiers now take precedence over generic editors/focus.
- The no-fit fallback changed rail visibility and the handle class without
  invalidating the last successful geometry signature. Returning to exactly that
  geometry took the cache shortcut, leaving an empty dock/incorrect handle.
  Invalidating that signature restores the complete renderer state.
- New browser fixtures cover a detached focused writing editor, a temporary
  application obstruction, return to the saved dock, and collapsed-tab styling.
  Native composer borders, radii, shadows and saved layout remain unchanged.
- Retention readiness previously did not read the payload's duration until owned
  playback loaded it after pause/resume. Unknown totals now use a metadata-only
  audio element with the retained Blob, a bounded timeout and abort/replacement
  cleanup. It never calls play, pauses/replaces the host, or requests audio again.
  Tests cover total display during uninterrupted native playback, exact download
  bytes, probe failure and stale metadata after session disposal.
- Removed the mock UI's header notice and the autoplay capture's banner text.
  Fictional content and recording provenance remain documented here rather than
  being inserted into the simulated native interface.
- Validation: 98 unit/integration tests and 26 distinct targeted browser cases
  passed in both distributions, covering the new regressions and existing dock,
  magnetic drag/cancel, playback, highlighting and autoplay behavior. Type/build,
  locale, version and exact userscript parity checks passed. Logs are
  `build/nov25-*.log`. The dock captures and regenerated banner-free autoplay
  capture were visually checked; these remain local fixtures, not real-device
  acceptance. The candidate ZIP above was rebuilt; changes remain uncommitted.

## Requested rollback to 1.4.1 docking — 25 November

This supersedes the newer dock-selection, narrow-desktop stacking and nearby
response-button clearance behavior described in earlier entries above.

- Docked mode uses the exact composer resolver from tag `v1.4.1`. Other selected
  presets retain their current detection. Layout preferences and default docking
  are preserved; there is no migration or reset.
- Restored 1.4.1 desktop single-row/mobile stacked breakpoints, pill insets,
  application-only obstacle detection and compact fallback. Removed the newer
  scan of nearby response buttons and whole-surface collision filtering for the
  dock. The added free-floating surface retains its own collision checks.
- Native styling, tab geometry, join, collapse and expansion match the tagged
  dock implementation. The only transport-size adaptation is 44px for Stop in
  full and compact controls; playback, unknown-duration recovery, free-floating,
  shortcuts, autoplay and highlighting changes are retained.
- Compared 896 resolved dock cases with the actual tagged geometry source after
  adapting only the two control-length constants for Stop. All matched. The
  dock composer resolver also matched the tagged source exactly. Evidence:
  `build/dock-rollback-parity.log` and `build/verify-dock-rollback.ts`.
- Final validation: 36 targeted browser cases passed across extension and
  userscript, plus all 98 unit/integration tests. Build/type checking, locale and
  userscript parity, version validation and diff checks passed. Captured expanded
  docking was visually checked. Logs: `build/dock-rollback-*.log`. Updated local
  ZIP above; native-device acceptance remains pending. No commit or deployment.

## Experimental boundary

Estimated sentence highlighting, offline word timing, and speech for submitted user messages are excluded from the 1.5.0 release. Research and the separate unpacked build remain available for future work. See [POC investigation](POC-1.5.0.md).

## Setup and privacy

The new Stop command is unassigned. The dictation command is unassigned and marked
global. Where ChatGPT exposes a dictation shortcut setting, configure it first,
then use a compatible combination in `chrome://extensions/shortcuts` or
`edge://extensions/shortcuts`. Browser and OS restrictions still apply; no key
simulation or automatic synchronization is used. [Commands API documentation](https://developer.chrome.com/docs/extensions/reference/api/commands).

Only tab/document identity is kept in session storage for dictation. Free-floating
coordinates stay in local storage; autoplay/highlighting preferences follow the
existing synchronized settings convention. Response identifiers, text and ranges
remain in page memory. Stop does not mark a session naturally complete or alter
the engagement counter's session identity.
