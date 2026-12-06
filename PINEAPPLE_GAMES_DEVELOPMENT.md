# Pineapple Games — Development
[Master catalogue](PINEAPPLE_MASTER_GAMES.md) · [Full ideas archive](PINEAPPLE_GAME_IDEAS_ARCHIVE.md) · [Pre-cleanup reference](PINEAPPLE_MASTER_GAMES_LEGACY_2026-11-27.md)

Only unapproved or unfinished concepts belong here. Approved games awaiting trial belong in the master catalogue.

## Latest agreed direction — 6 December 2026

This is the current implementation priority, superseding earlier sequencing where it conflicts. Preserve earlier entries as history. Existing games, media, saved content and permissions must not be lost.

**Pathway:** Game Builder → Prepared Games Library → automatic Artwork & Media Manager assignments → Game Host Controls → Presentation → Past Results & Leaderboards. Telegram remains the games room.

| Tool | Agreed direction |
|---|---|
| Game Builder | One content creation entry point for every applicable existing format; manual editing, validated JSON imports, bulk preparation and save to library. |
| Prepared Games Library | Central searchable reusable content, format/theme/difficulty/creator filters, edit and preload into the correct host; shared authorised access for Scott and Coral. |
| Game Artwork & Media Manager | Expand existing Game Media Testing Lab, retain uploads and advanced tests; central posters, thumbnails, headers, backgrounds, intros/outros, music, sound effects, animations and seasonal variants. Show uploaded/partial/missing/not-required based on actual stored assignments. Share assets between Lock-In and Square Reveal where appropriate. |
| Host controls | Select prepared content, theme, media and game type; automatically resolve assigned media, retain manual overrides and manual content entry. Simple Start Presentation and Return to Host. |
| Presentation | Mobile-first, recording-friendly layout, consistent headers, manual answer reveal, touch controls, no host clutter; test on phone and desktop. |
| PinePals and results | Optional tracked PinePal games versus ordinary Telegram group games; integrate stable player IDs, avatars, teams/couples and wins before later achievements. |

### Implementation checklist (not yet completed)
- [ ] Inventory all existing host pages, Game Builder variants, prepared-library formats, catalogue entries and actual stored media. Distinguish prototypes from deployed and tested games.
- [ ] Expand and rename Media Lab in Telegram Games Workshop; preserve existing storage references, media assignments and permissions. Add only applicable media slots per format and wire playback before marking ready.
- [ ] Connect every applicable existing format to central Game Builder and Prepared Games Library; validate imports and correct host routing, including bulk creation.
- [ ] Standardise host loading and presentation controls; test manual answer display, progress preservation, mobile sizing and recording.
- [ ] Verify Scott and Coral can create, save, preload and host using authorised shared access; test cross-device persistence without exposing private data.
- [ ] Connect optional PinePal results and wins, then later leaderboards/achievements.

Artwork audit priorities: Word Play Ladder and Wordle lack dedicated header slots in the inspected Media Lab; check Code Cracker, Versus Battle, Pineapple Fortunes, Catchphrase, Missing Notes and Horse Racing. Verify actual uploaded files rather than assuming a configured slot means artwork exists.

Admin navigation proposal: Game Builder, Prepared Games Library, Artwork & Media Manager, Telegram Group Games, Telegram Live Game Specials, PinePal Management, Past Results & Leaderboards. Preserve existing links and guest-host access. No new formats until integration and testing are complete.

## Presentation sharing — agreed 6 December 2026

- [ ] Build a reusable Share Game Image control for existing presentations, capturing only the current game board, clue, answer or winner display, excluding host controls.
- [ ] Generate a temporary PNG in memory and use native file sharing when supported (including Telegram through the device share sheet). Do not require saving to Photos or Files; offer download only as a fallback. Test iPhone Safari, desktop, image quality, fonts and private signed artwork/CORS handling.
- [ ] Prioritise Lock-In, Square Reveal, Word Ladder, Wordle, Word Scramble, Missing Letters, Memory games and Code Cracker, then applicable live specials. Keep current game progress intact.
- [ ] Later, add optional direct Post to Pineapple through the Telegram bot, with explicit destination/topic selection, caption preview, confirmation, server-side credentials and authorised group permissions. Avoid duplicate posting.
- Keep current media integration work first; sharing belongs to presentation standardisation. No sharing feature is claimed implemented yet.

## Agreed direction — 3 December 2026

Supabase is the chosen central database and authentication backend. Finish and test the existing website first, then undertake one coordinated database migration in tested stages. The Telegram bot is the next major project after the website and database are ready. No new game formats during this period.

### Delivery milestones
1. Finish existing website features, managers, presentation tools, daily themes, community planning and scoring design.
2. Design and migrate to Supabase: stable member IDs, couples, teams, historical results, game banks and saved progress, themes and variations, community events, schedules, permissions and consenting matching responses. Inventory existing GitHub and browser-local data; back up, deduplicate, reconcile historical scores, test access policies and cross-device operation before cutover. Keep private data out of public GitHub.
3. Central media library: initially Supabase Storage within allowance; store provider-independent media references. Friend's server is a possible alternative for videos, artwork and audio, subject to capacity, bandwidth, HTTPS, secure uploads, content permission, availability and independent backups. Cloudflare R2 remains an expansion option, not a required migration. No provider connected yet.
4. Telegram bot: separate test group, secure server-side credentials, approved scheduled posts, topic routing, daily themes and artwork, events/socials, clues, polls, results and announcements. Add retries, duplicate-post prevention, logs and manual override. Keep human approval initially.
5. Later: multiplayer synchronisation, achievements, analytics and advanced automation as needed.

## Development journey — achievements to 3 December 2026

Retrospective based on project work to date; implemented does not mean fully tested or integrated. Earlier dated entries below are retained as historical snapshots.

| Area | Achieved so far | Remaining |
|---|---|---|
| Community and games | Established weekly Telegram themes, reusable game formats, master catalogue and ideas archive; ran quizzes, lock-ins and live competitions | Verify historical results and catalogue statuses |
| Live game shows | Built Deal or No Deal, Million Pound Ladder, Wheel of Misfortune, Family Fortunes, Missing Notes and Catchphrase tools; several used in live games | Reliability, question banks, consistent host controls and integration |
| Website foundations | Pineapple hub, organised admin sections, schedule, guest-host and testing areas, host/presentation separation | Audit access, mobile layouts and progress preservation |
| Member identity | Gamer tags, 512px avatars, avatar uploader, member manager, searchable gallery and stable-ID directory | Complete roster and cross-game integration |
| Couples and teams | Managers, roster selection, logos, random team preview and gallery modes | Bulk entry, participant selection, roster validation and temporary-team visibility |
| Game builders | Lock-In, Square Reveal, Word Ladder, Memory, Code Cracker, Polo, Versus and 5/6-letter Wordle tools implemented or prototyped | Test all; Code Cracker and Square Reveal have host-confirmed working versions; Polo and others need further checks |
| Presentation | Shared theme and masthead CSS, initial Lock-In and Square Reveal headers, seasonal options and reveal controls | Bespoke artwork, consistent headers and animations |
| Scoreboards | Historical results files and newer Games Archive with overview, results, history and profiles; redundant admin tile removed without deleting history | Reconcile old/new records, stable IDs, couples and team scoring; agree points |
| Matching | Six Match Lab prototypes using fictional profiles | Consent, questionnaires, CSV import and real-data testing |
| Daily themes | Interactive picker from 183 catalogue entries, filters, random choice, weekly generator, SFW/NSFW/Mixed controls and Telegram copy; host confirmed picker and generator working | Artwork/variation editor uses local storage; dedicated bulk artwork importer and permanent storage pending |
| Community planning | Planning Centre implemented with calendar, club events, socials and Rules & News; local record editing and Telegram copy | Confirm latest deployment, import actual events, permanent data and automated feed |
| Automation | Weekly Pineapple master update and Ecclesia email schedule established separately from website | Connect approved content to future Telegram bot |

**Current position:** Core tools exist; finish, test and integrate them before expanding. Supabase, external media storage and Telegram bot are not yet connected. Browser-local data is not a permanent shared database. No exact completion percentage is claimed.

## Games Library implementation update — 3 December 2026

- Master Games markdown remains the source of weekday, hosting effort, duration, genre and format classifications. No separate SFW/NSFW filters.
- Planning Centre Games Library reads catalogue entries and provides searchable descriptions and weekly generator filters.
- Supabase `game_library` stores captions, member rules, host instructions and media references by catalogue anchor ID. Private `game-media` bucket supports JPEG, PNG, WebP, MP4, MP3, M4A (audio/mp4) and WAV up to 50 MB each. Scott-only access policies; no public media access.
- Website editor supports multiple uploads, lazy previews, playback and downloads. Database migration applied and table query succeeded; browser upload and playback tests pending.
- Remaining: media assignment to scheduled games, variations, unassigned media, deletion/orphan cleanup, upload optimisation, recurring games, host links and cross-device testing. No new game formats.

## Next five delivery stages — 4 December 2026

Approved sequence: (1) finish Games Library: bulk media, variations, scheduling and tests; (2) Today dashboard: scheduled content, host links and quick posting; (3) weekly preparation: readiness and reusable content banks; (4) usage history and favourites; (5) game integration: saved sessions, PinePal selection and results. Preserve master catalogue filters, existing permissions and Telegram as the main group hub. Test each stage before advancing. Telegram automation follows separately. No new game formats.

## Original seven-phase roadmap — 1 December 2026 (retained detail)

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

**Immediate priority order:** recruit gamer tags; finish managers; test games; create headers; integrate avatars; design central scoring; finish theme/community tools; then coordinated Supabase migration and Telegram bot.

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


### Daily Themes — agreed interface refinement (3 December 2026)
- [ ] Simplify Design Libraries before dedicated artwork storage: hide the optional Telegram command field and Copy prompt control until bot integration; preserve stored commands. Replace the large Regenerate caption button with a compact Reset caption control. Keep editable auto-generated title/description caption, one Copy Telegram caption control, artwork, variations and Save theme.
- [ ] Keep Browse Themes and Weekly Generator unchanged in this refinement; verify mobile layout and both accounts.
- [ ] Later, expose Telegram bot commands when bot integration is implemented.
- [ ] Next: dedicated private artwork storage, then saved weekly plans linked to Master Calendar and Telegram-ready daily posts.

- [x] Design Libraries refinement committed: hidden bot command and Copy prompt controls, compact outlined Reset caption, secondary outlined Copy Telegram caption. Existing commands preserved. Live mobile verification pending.
- [ ] Review button hierarchy across website: gold for primary actions, outlined secondary actions, compact utility controls; apply consistently during interface polish.

### Central Pineapple account
- [x] Central account page and sign-in links from Admin Hub, Community and Daily Themes committed. Existing accounts and remembered session reused.
- [ ] Verify both accounts, navigation and sign-out across sections; consolidate refresh/session handling and add verified signed-in account indicator across management pages.
- [ ] Integrate member and game management with role-based database permissions before granting access; retain existing admin PIN until replacement is verified.

- [x] Homepage Admin link replaced by Login to central account; Scott account links to existing PIN-protected Admin Hub during transition.
- [ ] Add username-or-email sign-in via secure server-side alias resolution; agree usernames first, avoid exposing private email addresses in public HTML. Retain email sign-in.


## Games Manager roadmap — deferred enhancements
- [ ] Individual puzzle artwork and media uploads.
- [ ] Word Ladder validation: real words, one letter change per step, no rearranging.
- [ ] Advanced game-specific fields and validation beyond initial text builders.
- [ ] Send compatible prepared rounds to Host Games.
- [ ] Publish compatible independent puzzles to homepage.
- [ ] Publish member rules without exposing host instructions or answers.
- [ ] Browser-test Games Manager, database saves, Telegram copying and bulk import.


## Website Maintenance & Polish — agreed 4 December 2026

### Batch 1 — Everyday usability
- [ ] Remember filters, regions and views per account/device; retain sensible defaults.
- [ ] Duplicate themes, events and game content as drafts without overwriting originals.
- [ ] Warn about unsaved changes and confirm successful saves only after persistence.

### Batch 2 — Navigation and consistency
- [ ] Recently edited content shortcuts.
- [ ] Consistent primary, secondary and utility button styling.
- [ ] Quick navigation between permitted management areas.
- [ ] Website version indicator tied to deployed build.
- [ ] Last updated indicators based on actual saved timestamps.

### Batch 3 — Storage and protection
- [ ] Compress uploaded images where appropriate, preserving quality and transparency.
- [ ] Recycle bin with restore and explicit permanent deletion; respect account permissions.
- [ ] Review database and media backup coverage, retention and restore testing before implementing backup changes.

Apply in small batches; test mobile Safari, desktop and both account roles where relevant. Preserve existing data and permissions. Games feature development remains paused until explicitly resumed.


## Artwork management — agreed 4 December 2026
- [x] Ecclesia bulk upload and unassigned artwork inbox code committed; live testing pending.
- [ ] Pineapple themes: separate private artwork inbox, bulk upload, assign existing theme or create new, preview, save and delete.
- [ ] Games: separate private artwork inbox with bulk upload and reviewed assignment by game and artwork type.
- [ ] Promotional artwork: reusable announcements, teasers, rules, seasonal variants and winner posters.
- [ ] Playable content: puzzle images, question images and answer reveals; unused/used status, archive and delete independently of promotional artwork.
- [ ] Bulk assignment, filters and download; preserve existing media and verify access controls (Coral manages Ecclesia only).
- [ ] Later link playable artwork to individual rounds without reopening game-engine development now.


## Telegram-first Pineapple Bot roadmap — agreed 4 December 2026

**Status: planned, not implemented.** Telegram remains the community and primary playing area; the website is the preparation, administration and live host control centre; Supabase is the shared source of truth. Keep normal chat uninterrupted, use on-demand replies and host-approved scheduled posts. Retain website presentations where useful. Existing games development pause remains in force until explicitly resumed.

### Phase 1 — Event listings and reliable data
- [ ] Enforce one Club Events record per canonical club and date at database level after auditing existing duplicates; keep Community Socials separate. Same club/date/title is skipped; changed title or details are reviewed as updates, not new events. Rare genuine same-day exceptions need an explicit future design.
- [ ] Validate JSON, compare old/new values, preserve populated fields when imports omit them, never delete missing listings automatically. Add import audit history and safe undo that respects later edits.
- [ ] Booking defaults: CJ's and Ecclesia require booking; Afterdark usually welcomes walk-ins; other clubs unconfirmed. Allow manual event override; keep booking requirement separate from availability (available, limited spaces, fully booked, cancelled, unknown). Do not infer availability.
- [ ] Compact screenshot month headings/filter, club contact/booking caption and exception-only booking labels; verify committed screenshot changes on mobile.
- [ ] Bot commands /events, /cjs, /ecclesia, /afterdark, /weekend, /socials and seasonal listings; inline club/region/weekend/all-events buttons. Read approved upcoming listings only; display dates, times, organiser, verified availability and booking instructions. No AI needed for deterministic replies.

### Phase 2 — Native Telegram games and reusable engine
- [ ] Common game sessions, rounds, player registration, spectator registration, answer submission, pass, timers, scoring, reveal, results, pause/resume/end; persistent state and duplicate-safe callbacks.
- [ ] Manual host (bot collects answers), assisted host (host advances rounds), automatic host (scheduled rounds); host controls on mobile website. Guest hosts limited to authorised games.
- [ ] First pilot: Movie Lock-In, six rounds, artwork/clues, lock answer or pass, private answer confirmation, count answered/awaiting, deadline, reveal and results. Members must initiate private bot chat before private messages; never expose answers in group.
- [ ] Next Mystery Monday/Mystery Member clue releases; Wordle (5/6 letters); Code Cracker; Find the Lie polls; Polo Game player selection/elimination. Later Where's Scotty square reveals, Hot & Cold distance feedback, validated Word Ladder, Musical Notes audio clues, Family Fortunes private answers/scoring.
- [ ] Support native inline buttons, polls (Telegram option limits), images, audio, video and edited progress messages. Connect Games Manager promotional and playable artwork, question banks, rules, private answers, used status, scheduling and winner records. Avoid marking unused content played before successful publication.
- [ ] Independent challenges, teams and individual wins linked to stable PinePal IDs; no general group activity awards.

### Phase 3 — Participation analytics (private host view)
- [ ] Game announcement buttons Join Game, Watch Game, Game Rules. Distinguish registered players and registered spectators; permit spectator-to-player transitions where rules allow; avoid double-counting unique people.
- [ ] Live counts: joined players, registered spectators, answers submitted, awaiting answers, passes, eliminations, completion; authorised host roster with per-round status and timestamps.
- [ ] Historical analytics by game/date: unique players and registered spectators, participation trends, completion rates, busiest playing times, returning/new players, rounds passed, wins and team results. Define denominators and distinguish registrations from actual submissions.
- [ ] Telegram bots cannot identify silent readers or everyone viewing a group message. Never label registered spectators as total viewers; no covert tracking. Mini App opens/interactions may be counted separately with clear notice.
- [ ] Keep detailed individual activity private to authorised hosts; public results and wins only. Link Telegram numeric user ID to PinePal ID via verified opt-in; do not rely on mutable usernames. Minimise stored data, agree retention and access controls before rollout.

### Phase 4 — Advanced games and Telegram Mini Apps
- [ ] Evaluate native message/button versions of Deal or No Deal, Million Pound Ladder, Wheel of Misfortune and Polo Game; persistent turns, eliminations and board updates.
- [ ] Adapt existing browser games into Telegram Mini Apps where richer graphics/keypads/animations are needed: Wordle, Code Cracker, Wheel of Misfortune, Million Pound Ladder and other suitable presentations. Mini Apps open inside Telegram but require web hosting and server-side validation of Telegram initData; native message layouts remain limited.
- [ ] Preserve host/public separation, private answers and game progress; do not expose host controls or secrets.

### Deployment and security gates
- [ ] Test in a separate Telegram group before main-group rollout. Restrict commands to approved group/member context; verify admin/host permissions server-side. Keep bot token and privileged database credentials server-side, never in public GitHub or browser code.
- [ ] Use least-privilege approved-event reads and scoped game writes; preserve Coral's Ecclesia-only editing permissions. Handle Telegram rate limits, retries, duplicate updates, concurrent answers, restart recovery and failed media sends.
- [ ] Test private answer flow, membership checks, mobile usability, analytics accuracy, booking overrides, duplicate rejection and rollback before production. Mock screenshots and example counts/messages are illustrative only.


## Future ideas — Pinder and Telegram Topic Manager (4 December 2026)

**Status: concept only; deferred.** No implementation authorised. Keep current website maintenance, PinePal Manager and existing Telegram roadmap priorities unchanged.

### Pinder — shared interests and member-led meet-ups
- [ ] Optional Telegram Mini App for verified adult Pineapple members, linked to stable PinePal IDs. Individual and joint couple profiles; both partners consent to joint participation.
- [ ] Discover section: show actual overlapping, voluntarily shared interests only. No swiping, likes, match requests, compatibility percentages, automatic introductions, prompts to contact someone, profile-view notifications or automatic messages. Discovery is informational and independent of meet-up activity.
- [ ] Separate Meet-up Board: members or couples independently choose to post invitations for coffee, drinks, dinner, private dates, couple-to-couple meetings or club company. General area, availability, intended company and optional description; edit, close or expire invitations.
- [ ] Private replies only through member-initiated active invitations; poster controls whether to continue. Private in-app conversations to arrange meetings without requiring Telegram username exchange. No contact initiation from discovery profiles.
- [ ] Opt-in visibility, pause/withdraw profile, block/report, consent, data minimisation, restricted access and agreed retention/deletion policies. Verify adult membership and Telegram identity server-side; prevent unsolicited contact and protect exact locations. Agree moderation and private messaging security before implementation.
- [ ] Promotional concept: Pinder pineapple-heart branding; Discover / Post / Respond / Arrange; “No swiping. No pressure. No automatic matches.” Poster mock-up is illustrative, not a launch announcement or working app.

### Telegram Bot Topic Manager
- [ ] Configure allowed features per approved Telegram group and topic ID: games, event listings, theme posts, meet-up board and admin commands; keep main chat free of unsolicited posts.
- [ ] Website controls for individual topic permissions, automatic posting and master Pause Bot switch. Enforce permissions server-side, not just in UI.
- [ ] Mini Apps open separately inside Telegram; restrict launch placement and verify membership and feature permissions server-side rather than assuming topic links enforce access.

Revisit only after the current priorities are complete and development is explicitly approved.
