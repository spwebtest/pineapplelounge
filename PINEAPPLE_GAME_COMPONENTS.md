# Pineapple Game Component Library

Companion to [existing development plan](PINEAPPLE_GAMES_DEVELOPMENT.md) and game-engine-audit.json. This is a proposed registry, not evidence of implementation. Extend Creative Hub, Game Format Builder and existing media management; do not create a competing hub.

## Architecture
Engine = core mechanics; format = rules and progression; component = reusable optional capability; content = questions/clues; media = assets; preset = saved configuration. Preserve game-specific rules, assets, saved state and historical results. Telegram remains the participation room; website remains host-operated.

## Registry backlog
All entries below are planned for shared integration; individual implementations may already exist and must be audited before replacement.

| Phase | Components |
|---|---|
| 1 Presentation | Intro, Outro, Theme Music, Background Audio, Sound Effects, Audio Transitions, Commentary, Celebration, Game Header, Scene Transitions |
| 2 Participation | Secret Guess, Suspense Announcement, Private Answers, Poll Builder, Scheduled Rounds, Automatic Announcements, Answer Collection, Results Publisher, Screenshot Export, Game Reminders |
| 3 Gameplay | Answer Reveal, Countdown, Progressive Clues, Lifelines, Random Events, Power-Ups, Elimination, Round Manager, Difficulty Progression, Risk and Reward (fictional points), Steal, Second Chance |
| 4 PinePals | Avatar Display, Avatar Animations, Player Selection, Team Selection, Head-to-Head, Health Bars, Player Introductions, Player Reactions |
| 5 Results | Score Manager, Leaderboard, Speed Bonus, Double Points, Streaks, Results Board, Winner Announcement, Game History, Tournament Brackets |
| 6 Extras | Mystery Box, Prize Wheel, Audience Vote, Prediction, Jackpot (fictional points), Sudden Death, Replay, Game Recap |

Track development status separately from per-game compatibility (Supported / Needs Integration / Not Required / Unverified). Do not mark ready without tests.

## First implementation: intro and outro
- Audit current playback code, media references, audio editor and shared presentation helpers before introducing new modules.
- Reuse existing media storage and authenticated access; do not expose private assets or credentials.
- Support optional video, static artwork and audio, duration, volume, fade-in/out, preview, manual start, skip and completion.
- Preserve host control and game state; prevent duplicate playback, stop audio on exit, handle missing media and rejected autoplay gracefully.
- Shared defaults with game overrides; individual and bulk assignment in existing Creative Hub, advanced settings collapsed.
- Pilot Deal or No Deal, Wheel of Misfortune, Polo and Pineapple Park one at a time. Test portrait mobile recording, return to host, reset and legacy fallback.
- No main Telegram group posting; test group only when delivery is explicitly tested.

## Quiz formats
Reuse compatible question banks and components across classic, quick-fire, all-day, team, head-to-head, mixed rounds, ladder and specialist formats. Keep specialist mechanics separate where necessary. Question types include multiple choice, true/false, free text, image/audio/video, progressive clues, closest guess, ordering, connections and multiple answers.

## Secret Guess
Private bot submissions initiated by members; accepted answer variants, attempt limits, timestamps, optional anonymous correct-guess announcement, host-controlled close and reveal, optional scoring. Never expose answers or private identities before configured reveal. Verify privacy and delivery before release.

## Acceptance and migration
Document component ID, version, settings, dependencies, compatible games, fallback and tests. Keep existing games working throughout incremental migration. Verify actual implementation and browser behaviour before marking ready. This document alone changes no runtime functionality.

## 18 December 2026 — Presentation v2 (development branch)
Source audit: `game-show-media.js` already powered Polo, Catchphrase and Fortunes. The Media Lab already offers an authenticated standard-slot inventory and separate audio editor. Horse Race, Deal and Wheel have dedicated playback and are not migrated in this change.

| Component | Status | Compatibility |
|---|---|---|
| Intro / Outro | Implemented on development branch; browser test pending | Polo, Catchphrase, Fortunes adapters |
| Theme / voice / background music | Reuses existing slots; background fade and volume settings added | Same three |
| Preview / skip / cancel | Implemented; mock lifecycle test passed | Same three |
| Batch media assignment | Implemented in existing Media Lab; live storage test pending | Same three |
| Other engines | Needs integration / verification | Horse Race, Deal, Wheel and others unchanged |

Added `closing-video` as an optional authenticated storage slot (no migration or changes to existing assignments). Playback settings are device-local per game, with defaults and reset; the existing audio editor is linked, not duplicated. Media Lab adds a batch helper for one file across selected supported games; skips existing assignments, reports errors individually and does not upload automatically. Concurrent administrators should avoid editing the same slot simultaneously. No changes to roles, credentials, Telegram or game/results data.

Test evidence: `node tests/test-show-media.cjs` passed mocked check deduplication, preview, natural completion, stale callbacks, skip, cancel, missing/broken media, stop and settings persistence. JS syntax checked. `tests/test-show-media.py` is a local Chromium fixture smoke test, requiring ffmpeg, Playwright and a working Chromium executable; attempted but blocked by missing browser binary in current executor. Real media playback, actual batch upload, iPhone portrait, integration regressions and iOS volume restrictions still require verification. Do not mark Ready or deploy until these gates are satisfied. Existing bespoke playback remains untouched.

Additional verification: `node tests/test-component-assignments.cjs` passed mocked existing-assignment preservation, partial upload failure, retry and invalid file validation. Pull request #3 includes an isolated read-only GitHub Actions workflow to run the lifecycle and Chromium fixture checks. A completed Actions run has not been observed; no production deployment claimed.

### Next adapters — source audit (no runtime changes)
- Wheel of Misfortune: bespoke intro is armed when a new game starts, opens in presentation mode, then calls `pineParade` exactly once after skip/end. Existing audio buffers cover special events and closing. Preserve arm/replay distinction, parade sequencing and effect mixing. Do not add a second auto-opening player.
- Deal or No Deal Classic: dedicated query-parameter presentation intro dialog, per-game disabled flag, background loop and box-effect ducking via `pine-box-fx`. Preserve manual replay, intro preference, original .08/.01 volumes and game rules. Integrate playback only after verifying dialog/box effect coexistence.
- Horse Race: intro advances to per-course looping video/artwork, course music, meet-the-horses announcer and starting line. Preserve race states and existing commentary/volume controls; use adapters for opener/closer, not a replacement for the broadcast sequence.
- Subsequent shared gameplay components should follow successful presentation pilot: evaluate bot-private Secret Guess, then timers/reveal/poll/scoring presets. Do not enable main Telegram publishing.

GitHub run 50340876150 confirmed syntax and both mocked tests; Chromium dependency install failed because ubuntu-latest resolved to an unsupported Ubuntu 26.04 runner. Workflow pinned to Ubuntu 24.04 for retry. No application failure inferred from the infrastructure failure.

GitHub run 50340988050: syntax, mock tests, Chromium and ffmpeg installation passed. Browser fixture failed waiting for its H.264 video element (the player removed it on media failure); switched fixture to VP8/WebM for bundled Chromium compatibility. Retry run 50341372323 is the next source of browser evidence; do not infer a pass until it completes. Production MP4 and iOS playback still need separate checks. Preview currently stops any active PineShow background music; use before starting the game.

### Phase 2 pre-audit — Secret Guess (no bot changes)
Existing rules already describe private, one-attempt Lock-In for Movie and other clue games. PINEAPPLE_GAMES_DEVELOPMENT.md specifies a six-round Movie Lock-In bot pilot with lock/pass, counts, deadline and final reveal. Repository search found these plans but no verified private-answer bot endpoint. The public repository explicitly prohibits private member details. Implement a shared round state machine and test it with synthetic identities first; keep accepted answers, private Telegram IDs, attempt history and correct status server-side under existing authenticated policies. Group/screenshot projections must include only public clue, round status and optional anonymous suspense signal before host reveal; no answer, variants, raw guess, hidden DOM or metadata. Require member-initiated private bot chat, idempotent event IDs, round binding, per-round attempt limits and safe confirmation that does not disclose correctness. Verify bot worker and database access before live integration; keep main-group posting disabled. Apply the same component to Throwback Toybox, Movie Lock-In and Mystery clues, with each format preserving its own existing scoring rules.

Browser retry 50341372323 successfully exercised preview, natural intro completion, portrait overlay sizing, Escape cancellation, outro skip and no-media cancellation. Failed only at the broken-video fallback message assertion (after a simulated 404). A playback promise could overwrite the fallback message; guarded both synchronous and async playback rejection handlers and added a fallback assertion in the mock suite. Both Node suites passed locally after the fix. Await a clean browser run of the corrected revision; remain in development and do not merge until verified.

### Phase 2 prototype — 18 December 2026
Component ID `secret-guess/v0`: `components/server/secret-guess.mjs` is an isolated, in-memory server-side domain prototype (not imported by any game, page, worker or bot). No production data is stored or transmitted. Supports exact normalised matching plus explicitly configured variants, 1–20 attempts, optional pass, absolute deadline, accepted-event deduplication, optional anonymous suspense boolean, explicit close then reveal, host-only counts and post-reveal result records. Correct/incorrect replies have the same acknowledgement and attempt rules; no raw guess text is retained. Public projection contains clue, round ID, status/deadline, optional suspense, and canonical answer only after reveal. Host must review the supplied public clue for spoilers. Public projection does not include private identity or scoring metadata. One round is not yet a multi-round session; no database or account integration, scoring, outbound posting, persistent deduplication or restart recovery is implemented.

Local test `node tests/test-secret-guess.mjs` passed with fictional IDs/answers, including normalisation, duplicate accepted events, conflicting event ownership, wrong-round requests, deadlines, pass/lock behavior, identical acknowledgements, no public answer/IDs before reveal, reveal sequencing, and optional suspense. `Game component checks` runs it with the presentation tests. All three Node suites passed against the exact reconciled GitHub revision.

Integration gates: trusted server timestamps and verified Telegram private chats and membership; enforce host authorisation for round setup/close/reveal/results; transactionally persist attempts and accepted events with round/player/event constraints, recover after worker restart, test concurrent submissions and retries, enforce rate/size/retention limits, keep private records out of public client and screenshots. Announcements must be opt-in and idempotent; never enable main-group posting here. Use only synthetic fixtures until an isolated test environment and bot destination are verified. Candidate formats (not connected): Toybox, Movie Lock-In, Mystery clues, Where's Scotty Lock-In. Their actual scoring, passes and round rules stay format-specific.

Concurrent desktop layout work reconciled in merge commit 153fd304998e8d208578b4687a53e6241e30ab14: both Media Lab batch script and admin-desktop CSS retained. Verified compare against both parents and GitHub reports clean mergeability. Draft remains unmerged; browser run 50343367381 started on that revision, with syntax checks and all three Node suites passing in GitHub Actions. Run completed successfully: Chromium fixture passed preview, natural completion, portrait sizing, Escape/cancel, skip, missing/broken media and stop with no page errors. This supersedes earlier browser-pending entries for the fixture only. Actual authenticated storage/upload, production MP4, iPhone Safari and per-game integration regressions remain release gates; do not mark live Ready or merge yet.

### Host-page regression and quiz progression — 18 December 2026
GitHub run 50344346190 passed the actual checked-out Polo, Catchphrase and Fortunes host pages at 390×844 and 1280×900 Chromium viewports. `tests/test-show-adapters.py` uses a temporary local server, synthetic media and session flags, blocks outbound network, and verifies preview, intro/skip, host controls hidden during presentation, return with audio cleanup, unchanged game round/score state, outro and locked routes. Six combinations passed and zero page errors. This is not live authentication, real storage, production MP4, screenshot sharing or physical iPhone testing. These remain release gates; no deployment.

Component ID `secret-quiz-session/v0`: `components/server/quiz-session.mjs` composes existing SecretGuessRound with ordered rounds (1–100), progressive clues (1–20), optional duration (up to 24 hours), trusted monotonic observed time, countdown, timeout that closes entries but never reveals automatically, explicit close/reveal/advance, current-round validation and host-only results from revealed rounds. No future clues, answers, variants or player IDs are returned in public projections. Configuration is validated before start. Host must ensure clues themselves contain no answer spoilers. This is an in-memory server domain prototype, not imported by live pages or workers. Pausing/resuming, durable scheduled rounds, scoring, difficulty and other formats are still separate planned components. `node tests/test-quiz-session.mjs` passed synthetic progression, stale events/control checks, expiry, countdown, results and privacy projections.

Component ID `private-guess-intake/v0`: `components/server/private-guess-intake.mjs` is a disabled-by-default, test-only Telegram message adapter prototype. Draft private commands `/guess ROUND ANSWER` and `/pass ROUND`; requires caller-verified webhook, private chat matching sender ID, configured test-group membership verifier, trusted server time and scoped session lookup. Ignores ordinary messages, group chat, edits, bots, unverified requests and nonmembers. Returns only a private reply descriptor; correct/incorrect acknowledgement is identical. Does not send messages or expose the answer/correctness. Round codes accept letters, digits, hyphen and underscore (1–64). `node tests/test-private-guess-intake.mjs` passed fictional webhook, membership, group isolation, round binding and repeat-event cases. This is not real webhook validation or real membership verification: caller must implement them.

Supabase read-only integration audit: one accessible live Pineapple project; existing game library/catalogue and Telegram poll tables have RLS enabled, no dedicated Secret Guess sessions/rounds/attempt tables identified in public schema. The deployed pineapple-telegram-bot has its own webhook-secret check, test-group message guard and test poll event deduplication; ordinary private chat is currently rejected by its group-only guard. No function, credentials, policies, database rows, webhooks or Telegram destinations were changed. Keep new route behind an independently verified private-chat/membership gate **before** the existing group-only guard, disabled by default and restricted to a verified test environment. Do not weaken existing guard or reuse poll vote tables for private guesses. Put private secrets, accepted events and results in a separate least-privilege transactional store; verify role privileges, constraints, concurrent attempts, replay safety, expiry, retention and restart recovery before any real bot connection. No main group posting. Current execution host lacks local PostgreSQL/Supabase CLI; only the live project was discoverable, so the real persistence/deployment gate remains pending. A future isolated database fixture is needed before applying any migration or worker change.

Combined GitHub Actions run 50344892816 passed all five Node suites, shared player Chromium fixture and all six host-page browser combinations on the revision including the quiz session and private intake prototypes. Development remains draft and unmerged.
