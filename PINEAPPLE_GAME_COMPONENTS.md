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
