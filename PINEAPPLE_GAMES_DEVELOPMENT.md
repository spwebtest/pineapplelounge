# Pineapple Games — Development
[Master catalogue](PINEAPPLE_MASTER_GAMES.md) · [Full ideas archive](PINEAPPLE_GAME_IDEAS_ARCHIVE.md) · [Pre-cleanup reference](PINEAPPLE_MASTER_GAMES_LEGACY_2026-11-27.md)

Only unapproved or unfinished concepts belong here. Approved games awaiting trial belong in the master catalogue.

## Current seven-phase roadmap — 1 December 2026

**Development freeze:** No new game formats for now. Finish, test and integrate existing games first. Telegram remains the games room; the website is the host production studio.

### 1. Foundations — mostly built
- [x] Member and Avatar Managers, Team and Couple Managers, Members Gallery, organised admin hub (implemented; live verification remains).
- [ ] Bulk add teams and couples; hide incomplete and temporary teams from gallery.
- [ ] Improve random teams: select participants, preview, rename and reshuffle.
- [ ] Recruit more members with gamer tags.

### 2. Existing games — testing
- [ ] Test Lock-In, Square Reveal, Word Play/Word Ladder, Memory, Code Cracker, Polo Game, Versus and existing live game shows.
- [ ] Verify touchscreen controls, bulk import, host/presentation separation, return to host and preserved progress.
- [ ] Build Catchphrase question bank.

### 3. Artwork and presentation
- [ ] Complete 1200 × 400 game headers; match Telegram poster identities.
- [ ] Improve answer reveals, elimination and winner animations, sound effects and theme music.
- [ ] Test Christmas and birthday themes and mobile layouts.

### 4. Member integration
- [ ] Connect stable member IDs, gamer tags and avatars across games.
- [ ] Select individuals, couples and teams; retain manual entry.
- [ ] Animated avatar introductions and personalised winner/elimination graphics.

### 5. Scoring and achievements
- [ ] Individual lifetime scores, couples scores, permanent team scores and temporary event scores.
- [ ] Central results history, achievements, Hall of Fame and optional avatar accessories.
- [ ] Agree scoring rules before implementation; preserve personal points when changing teams.

### 6. Matching games
- [ ] Questionnaire bank, consenting member responses through Google Forms, local CSV import.
- [ ] Complete Your Perfect Match, Sisters from Another Mister, Brothers from Another Mother, Opposites Attract, My Nemesis and Mystery Member.

### 7. Automation
- [ ] Explore Telegram bot, test in separate group before main group.
- [ ] Poll results, website integration where practical, automated results and announcements.

**Immediate priority order:** recruit gamer tags; finish managers; test games; create headers; integrate avatars; build central scoring.

**Parking lot:** Escape Room, animated Fight Night, advanced picture Code Cracker, further Polo variations and new formats. Revisit after core work is reliable.

## Undecided
- Friday Face-Off, Film Mash-Up, Fails, Forecast, Finish the Joke, Fiction.
- Saturday Scorecard, Spot the Difference, Secret Mission, Super Six, Standoff.
- Sunday Sabotage (maybe), Meme Battle, Autocorrect, Dub, One-Liners, Courtroom, Fortunately / Unfortunately.
- Other historical alternative theme names: see pre-cleanup reference and full archive.

## Not selected for development
Sunday Wrong Answers, Sound Off, Silly Sales, Connections, Fake News.

## Development tasks
- Confirm original Wrong ’Un rules before running Sunday edition.
- Prepare verified entertainment quiz banks and schedule-ready Telegram polls.
- Develop Catchphrase question bank.
- Confirm which historical standalone games have been played before changing their status.
- Match original posters to catalogue entries; do not invent image links.


## Member matching and Pineapple Form Presenter — planned

Standalone games, usable any day: Mystery Member (existing), Your Perfect Match, Sisters from Another Mister, Brothers from Another Mother, Opposites Attract, My Nemesis. Further ideas: Banter Buddies, Partners in Crime, Same Wavelength, Unlikely Allies, Separated at Birth. Standalone artwork must omit Mingle Monday and weekday branding. Hot Seat is separate and excluded.

Website roadmap: collect consenting member responses through Google Forms; export CSV; import locally in a mobile-first host presenter with game-type dropdown, question/participant selection, full-screen reveal and compatibility calculations based on shared answered questions. No registration or accounts. Keep raw responses out of public GitHub; publish only approved results. Scores are playful similarities, not scientific compatibility. Use reusable questionnaires with consent for reuse.

Gamer tags and member-created avatars: optional centrally maintained public-safe directory with stable member ID, gamer tag and approved avatar; keep real names/private mapping separate. Integrate into scoreboards, match reveals, Mystery Member identity reveals, Wheel of Misfortune introductions/eliminations, Deal or No Deal contestant screens, team line-ups, Hall of Fame and awards. Update once for all games. No login system. Central directory and cross-game integration remain planned; prototype uploader implemented as noted below.

## Match Lab and avatar tools — 29 November 2026

- [Match Lab](https://thepineapplelounge.co.uk/pineapple-match-lab.html) — six prototype games: Mystery Member, Your Perfect Match, Sisters from Another Mister, Brothers from Another Mother, Opposites Attract and My Nemesis. Fictional answers only; 18 questions, weighted matching, individual/group modes, private host preview, manual presentation reveals, replay and optional prototype sounds. Mobile-first; preserve existing website design.
- [Avatar Manager](https://thepineapplelounge.co.uk/avatar-manager.html) — working upload confirmed by host; square 512px JPEG, centre crop, circular preview, manual gamer tag entry, restricted GitHub token entered per session. Never share tokens or commit them. [Avatar files](https://github.com/spwebtest/pineapplelounge/tree/main/assets/avatars) are public; upload approved images only.
- First real avatar: Hunkwithatrunk linked to existing hunkwithatruk.jpg (filename typo); replaces QuizKoala in demo, retaining fictional answers. Live reveal not independently verified.
- Outstanding: stable-ID public-safe member directory, searchable member picker, gallery, automatic avatar lookup across games and scoreboards, Google Forms/CSV import, expanded question bank and improved audio. No real questionnaire data in public repository.
- Hosted-game standard: bottom Return to Host control, preserve progress, no host controls or spoilers on presentation screens; audit older games for compliance.

### Member directory prototype
- [Member Directory](https://thepineapplelounge.co.uk/member-directory.html) — searchable public-safe avatar gallery; first confirmed profile only. Data: `assets/members.json`, stable member IDs, gamer tags and approved avatar paths. No real names or Telegram handles. Remaining: populate approved gamer tags, connect uploader and games to directory, verify live deployment.

### Avatar integration update
- Directory populated with 16 confirmed gamer tags, one linked avatar. Searchable gallery and uploader member picker implemented. New uploads use stable member IDs and update the directory via GitHub API; existing avatar path preserved. Match Lab resolves avatars from directory for matching demo names; real member questionnaires remain pending. Enlarged Mystery Member and paired reveals, tap-to-enlarge image preview. Live tests pending for latest changes. Scoreboards, question bank and CSV import remain outstanding.

### Member Manager
- [Member Manager](https://thepineapplelounge.co.uk/member-manager.html): add/edit gamer tags, stable IDs, replace/link/remove avatars, archive members. Private names stored locally in browser only, not GitHub. Restricted session token required. Archived entries excluded from gallery and uploader. Live testing pending; Match Lab still uses demo profiles and name-based lookup, stable-ID game integration pending.

### Team Manager
- [Team Manager](https://thepineapplelounge.co.uk/team-manager.html) uses `assets/teams.json`, stable team IDs and member IDs, names, colours, logos, captains, temporary/permanent status and archiving. Random balanced teams use all active members with preview and explicit save. Shared same-tab token session. Public team metadata and logos only; no private names. Live testing and game/scoreboard integration pending. Older games unchanged.


## Website game header artwork — agreed 1 December 2026

- [ ] Create bespoke illustrated headers matching existing Telegram poster identities, starting with Where's Scotty? as the reference.
- Standard artwork: 1200 × 400 px (3:1), WebP or PNG, ideally under 300 KB, large centred title, 10% safe margins. Keep 16:9 Telegram posters separate.
- [ ] Integrate responsive image headers into host presentation builders; test mobile readability and seasonal swaps (Christmas, birthdays).
- [ ] Artwork queue: Where's Scotty?, Mystery Monday, Mystery Member, Guess the Celebrity, Guess the Movie, Guess the Song, Word Ladder, Word Scramble, Missing Letters, Memory Mayhem, What's Missing?, Spot the Difference, Code Cracker, The Polo Game, Showdown Saturday, Battle of the Best, Saturday Survival, Team Battles, Fight Night.
- [ ] Standardise Guess the Location as Where's Scotty? across builders and documentation.
- Status: shared CSS masthead styles and initial Lock-In/Square Reveal updates committed; bespoke artwork and remaining integration pending. Existing live game-show headers to be reviewed separately.
