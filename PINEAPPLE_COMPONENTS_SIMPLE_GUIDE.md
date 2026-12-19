# 🍍 Pineapple game components — simple guide

Imagine a box of LEGO bricks. Instead of making everything from scratch for every new game, we make reusable pieces once and connect them to different games.

## What we have built
- **Intro/outro:** opening and closing screens, with optional videos and music. The shared player has passed desktop/mobile browser tests with Polo, Catchphrase and Fortunes in development.
- **Audio:** optional shared background and victory playback; existing audio tools and special game sounds stay in place.
- **Component Manager:** select games from the catalogue, choose pieces and save a plan on your device. A plan does NOT change live games.
- **Secret Guess:** a test version accepts private guesses, gives everyone the same acknowledgement, can signal that somebody is correct, and keeps the answer hidden until you reveal it. The real Telegram bot is NOT connected.
- **Quiz rounds:** optional timers, progressive clues and reveal controls.
- **Scores:** points, shared places for ties, optional fastest-answer and double-points bonuses.
- **Quiz format presets:** classic, quick-fire, progressive clues/Lock-In and all-day guessing. Default rules are suggested settings for future integration, not new rules for existing games.
- **Players and teams:** optional fixed teams of equal size; each participant belongs to one team. Scores are for that game only, not the whole group. Still a test version.
- **Results preview:** a fictional sample scoreboard that shows no scores before reveal, then individual or team scores and final winners, including ties. Find it via Component Manager in the development branch.

- **Complete practice game:** the pieces now work together in a simulated two-round game, with separate host and public screens, private guesses, suspense, reveals and a host-controlled final results board. Both mobile and desktop browser tests passed. This is not connected to the real bot or live website.

- **Save and resume:** a fictional quiz can now be saved and recovered in a fresh process, including its round, timer, attempts, scores and final results. Actual private guess text is not saved. This is a private local-file test; secure real database saving still needs integration.

- **Database practice:** the save-and-resume logic now also works in a disposable database. Two workers deliberately tried to save at the same time; neither guess was lost and repeat guesses were not counted twice. Real database roles, member identity and test-bot delivery still need verification.

- **Manager database practice:** the actual manager has passed tests saving and reopening plans for two fictional hosts. Neither can see the other's plan, and an older tab cannot overwrite newer settings. Normal use remains device-local; nothing becomes a live game when a plan is saved.

- **Account permission checks:** the new server-side check has passed a fictional-account test. Full owners can manage saved plans; restricted hosts can only run approved quiz formats. The real account connection is not switched on yet.

- **Quiz host keys:** the practice quiz now checks that the person has both the right type of host account and permission for that particular game. Another fictional host cannot open answers or control a game they have not been assigned.

- **Bot practice:** the simulated bot now checks that an incoming private guess really comes through its test-message gateway and that the person belongs to the designated test group. It prepares the same private acknowledgement for right and wrong guesses, and cannot prepare a group reply. No real bot messages have been sent.

- **Bot reply queue:** the test database now saves an acknowledgement with each accepted guess or pass. If a simulated delivery definitely fails temporarily, it can retry; an uncertain send is held instead of being blindly repeated. The real bot is not connected. The future main-group games topic is called **Pineapple Games**; automatic posting remains disabled.

- **One Pineapple bot:** Scott chose to keep the existing bot. A separate game-command handler has passed local tests with its switch off by default. It can eventually accept private guesses from test-group members without disturbing polls, attendance, themes or the group menu. Real shared-bot connection is not switched on yet.

- **Teaser of the Day:** a practice schedule now tells the quiz when to open, add optional clues and close guesses, using UK local time. You choose whether to reveal manually (default) or at the scheduled close. The test keeps late guesses out and avoids repeating a completed stage. No live schedule or Telegram posts created.

- **Teaser library practice:** save draft questions, approve them and reserve one for each date. The practice database remembers the choice, rotates unused questions first and prevents two workers selecting different teasers for the same date. Cancelled or withdrawn questions stay stopped. No real database or automatic posting yet.

- **Daily teaser screen:** a development preview in Component Manager shows a date, first clue and release/hint/close times. The practice version lets a fictional host save or cancel the date without exposing the answer. The normal static page shows an example only. Nothing is posted to Telegram.

- **Saved teaser runs:** the practice date now drives the existing quiz engine. The test worker opens guesses, adds clues and closes them at the chosen times; the database remembers what happened if it restarts. Two workers cannot start the same round twice, and late guesses are refused. Still no actual timer or Telegram delivery.

- **Teaser bot practice:** the saved daily game now accepts test-bot commands and saves a private reply with each accepted guess or pass. It can restart without forgetting the reply and won't deliberately send it twice. Uncertain sends are held for review. Ordinary bot commands and group messages are left alone. This is still a simulation, with no real bot messages sent.

- **Database dress rehearsal:** the daily teaser now passes the same practice tests in a separate PostgreSQL database. It blocks unauthorised access, can refuse a late guess even when a worker's clock is wrong, and preserves replies. The real database and bot have not been changed. A safe test and emergency-stop checklist is documented.

- **Real-clock database candidate:** the next database version uses the database clock, separate default-off intake and reply switches, and a restricted server-only connection. All practice checks passed. It has not been installed on the live site or bot.

- **Existing bot connection practice:** the new test-only connector checks the bot's identity, existing webhook, test-group membership and an explicit list of private recipients. It refuses all group/topic replies and checks that a reply is still authorised just before sending. These tests use a pretend Telegram service; your existing bot is unchanged.

- **Safety check before real testing:** we found that a brand-new login in the current database would inherit access it should not have. The new automated test detects this. We will not change existing automation permissions just to get the new game running. A separately isolated test database is the safer next step; any cost needs Scott’s approval. The existing bot and games still work as before (not changed by this audit).

- **Separate real testing database:** Pineapple Games Test is now set up separately from your live site, with no copied data. A fictional guess and reply passed a database-only practice run; the practice data was rolled back, both switches are off, and nothing was sent to Telegram. The project creation quote was zero per month. The existing bot is not connected yet.

- **Staging connection safety:** the new connector rejects the original database and anyone who is not the dedicated test worker. A disabled test identity has been created in the separate test database. It cannot log in yet; the real driver and private credential still need setting up. No messages sent.

- **Actual database driver practice:** the real PostgreSQL connection software is now pinned and tested in a temporary database with encryption. A real software connection processed a fictional guess and reply. The test caught and fixed a formatting issue. It also refused a mismatched certificate. Our separate hosted staging account is still disabled, and nothing went to Telegram.

- **Real hosted health screen:** a tiny staging-only server function is installed and responds safely when credentials are missing. It does not accept guesses or send messages. The next real connection check needs private credentials in the provider's secret settings, not in chat. Both game switches remain off.

## Where we are going
1. Check everything on a phone and desktop with real test media.
2. Connect the pieces to compatible existing engines, one at a time, keeping their existing features.
3. Add more player, team and game-show presentation components where suitable.
4. Connect the tested Component Manager saving system to real, authorised host accounts. A saved draft is not a published game configuration.
5. Connect private guessing to the existing bot using an isolated test database and an explicit private-recipient allowlist, with retries, privacy and identity checks.
6. Release only verified features; keep untested components in development.

## How it will eventually work
Choose a game → pick a format → pick optional pieces → add questions and media → preview → host the game → reveal answers → show scores and winners.

Scott stays in control. Members still play in Telegram; the website is the host studio. No live group posting has been enabled. Real authenticated storage, MP4/iPhone playback and secure bot testing still need verification. None of these new draft features changes existing games, past results, assets or data. The technical record is [PINEAPPLE_GAME_COMPONENTS.md](PINEAPPLE_GAME_COMPONENTS.md).
