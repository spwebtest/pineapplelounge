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

## Weekly game hosts · 21 December 2026

The Games hub and Creative Studio both use `PineGameMatch.route` in `game-matching.js` v2. A route opens a host, preparation tool, demo or draft. Readiness and publication still come from the catalogue. Saved weekly assignments, including an empty choice, override suggested matches. Daily photo prompts have their own schedule.

| Component | Supported formats | Host controls and limits |
|---|---|---|
| Creative Games | One Word, Describe It, Truth or Dare, The Forbidden Word, Saturday Scavenger Hunt, Member Takeover | Edit one of three prompts per format. Save challenge text locally and optionally score entries. Describe It keeps its solution off the caption. |
| Creative drafts | Both Wrong ’Un entries | The host supplies the rules and prompt. No default caption is shared. |
| Poll Builder | Flirt or Divert, Filth or Innocent?, Real or Ridiculous? | Five stars or two choices. The host reveals the answer to a claim separately. Opening a preset does not schedule or post it. |
| Memory | Double Trouble, Memory Chain | Match 2–10 pairs or repeat and extend a list up to 24 items. Both accept prepared rounds. |
| Screenshot Games | Say What You See, Pineapple Puzzles, Odd One Out, Pineapple Countdown | Edit or import rounds. Odd One Out uses four options and an explanation. Countdown accepts 5–300 seconds. The host chooses when to show the answer. |
| Strategy | Pineapple Connections, The Bluff, What Happens Next | The host collects answers and controls locking, voting and reveal. Optional scoring lasts for the session. The original prediction engine still opens without a variant. |
| Live rounds v1 | Mr & Mrs, Blind Ranking, Saturday Survival | Compare answers, lock five ranks or eliminate players with undo. Use the board view for members. Reloading clears the session. |
| Clue rounds v1 | Who Am I?, Guess the Songs, Rewind Friday, Zoom In! | Advance clues, ask for a count, reverse entered words or crop a local photo. Copy the visible text or download the current canvas as a PNG. Reloading clears edits and photos. |

The six new memory and screenshot formats share the existing prepared library. They accept single and batch imports. Use the family and exact variant when loading a saved game. Memory pairs use one string per pair with a vertical bar between items. A chain uses one string per item. Puzzle items use question and answer strings, plus a four-element choices array and explanation for Odd One Out, or optional integer seconds for Countdown.

Run `node --test game-matching.test.mjs` for titles, media IDs, saved theme choices and prepared format isolation. Check the Games and Artwork views at 375 and 1280 pixels. Try an edited round, inspect the member board before and after reveal, and test returning to the host. Mock account, storage and Telegram calls during these checks.

## Host rounds and presentation media · 21 December 2026

The weekly catalogue has 39 more host-led games. Open **Games → Themes**, choose a title, and use the host controls to run the round. Existing readiness flags and scheduled posts are separate.

| Family | Titles | Host controls |
|---|---:|---|
| Showdown | 21 | Five voting formats, five fight formats, four quiz formats and seven tournaments. Use the exact variant link. Blind Battle hides the competitors until reveal. The Comeback gives eliminated players a second chance. Hosts enter the votes and results. |
| Match Lab | 5 | Collect answers from consenting PinePals and compare scores. Keep the entry screen private. Use the results board for sharing. Answers stay in the tab and clear on leaving. Fictional profiles are available for practice. The separate Mystery Member practice option remains available. |
| Screenshot Games | 12 | Three starter puzzles per title. Edit sets of up to eight rounds. Save explicitly on this device or use the prepared library. Check the member board before revealing. |
| The Missing Notes | 1 | Start with an existing arrangement or enter notes and durations. Play the clues and reveal the answer separately. |

### Media controls on 11 host pages

These 39 games and 15 existing live, clue, memory and strategy titles use the same controls. The 54 entries in `PineGameMatch.presentations()` map a title to its host, theme and media folder. `PineGameMatch.presentation(title)` resolves a recognised title or ID. The host only accepts a matching page. Keep game-specific IDs stable when revising the catalogue.

- Load `game-matching.js`, `game-media-storage.js`, `game-show-media.js` and `game-round-media.css`. Place `#roundMedia` in host controls outside the shared board. Call `PineRound.select(title)` when the selected format changes and `PineRound.stop()` when switching to another player.
- **Intro** and **Outro** open manually. Saved videos take priority. A themed title card covers missing or unavailable media. Set the card to 3–6 seconds or keep it open until skipped. A voice clip cannot change this duration. Videos can play to completion or be skipped.
- Sound starts off. Enable it for the original synthesised cues or saved audio. Use **Media settings** to preview correct, wrong, reveal, countdown, elimination and winner cues. The host calls `PineRound.cue(key)` for relevant game events. Background music is optional. Stop, hide the tab or change games to end playback.
- **Edit in Media Lab** opens the selected game. After saving a replacement, return to the host and use **Check saved media**. The authenticated folder lookup signs only available presentation slots. A slow lookup falls back after three seconds and a late response cannot take over a running card or a different game.
- Use `node --test game-matching.test.mjs` to check routing, media folders, host dependencies and mocked storage discovery. Exercise all titles on phone and desktop with simulated accounts and storage. Include skip during loading, expired links, landscape controls, answer concealment and the sound toggle. No live Telegram posts are required.

The two Wrong ’Un entries still need confirmed rules. This update leaves existing game progress, custom uploads, automation and Telegram destinations unchanged.

## Reusing existing artwork · 21 December 2026

The [weekly host gallery](game-media-lab.html?artwork=gallery&hosts=weekly) shows poster matches and identifies shared previews. Dedicated assignments take priority. A stored game header can cover a missing thumbnail. The host can use a matching weekly game poster or return to the built-in title card in **Media settings**. Multiple weekly themes require a choice. Missing game artwork stays visible in the missing filter even when a weekly preview is available.

`PineMedia.posterMatch` and `themePosterMatch` resolve read-only matches. Look up exact folders first. The Who Am I? cover can also be read from its verified original in the game inbox. Keep all save, remove and archive operations scoped to the target game. No automatic poster matching changes Telegram defaults.

[Daily Themes](daily-theme-picker.html?artwork=match) has a separate photo library. The review groups original uploads and their private resized copies, checks existing links including variations, and distinguishes names used by several collections. Reviewers tick their choices. Saving a selection links the existing private file when available and checks the current artwork before appending. Readiness is a separate step. The [private ZIP importer](daily-theme-picker.html?artwork=import) previews five existing originals plus Classic Showdown and Mirror Monday and checks each against a fixed list. The repository contains no image payloads from that pack.

Run `node --test game-artwork-fallback.test.mjs daily-theme-artwork.test.mjs game-matching.test.mjs`. Mock storage reads and writes in browser tests. Check direct, legacy, shared, ambiguous and missing artwork, slow media, same-name photo themes, repeated imports and changes made between preview and save.
