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
