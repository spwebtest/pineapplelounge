# Bot Management Hub

Open bot-management.html#quickie from Admin Hub as the owner. The default Quickie uses the original poster in the private game artwork library. Selecting an inbox image and saving defaults overrides the poster. Use original poster and save defaults to restore it. The manual host can copy a question and answer separately. The manual timer and optional suggestions do not send anything.

## Automatic Quickie

The initial state is off. Test once schedules a single random round in about two minutes. Enable surprises chooses a slot between 21:05 and 21:50 Europe/London, initially 1–4 days ahead and subsequently every 2–5 days. The schedule checks for other games before posting. A one-off test may run alongside an open Daily Teaser when more than five minutes remain and there is no other clash. Players must reply directly to the Quickie poster during that test. Ordinary messages continue to the Daily Teaser. Recurring surprises skip all clashes. A failed check holds it for review. Refresh status to check progress. Only Pineapple Games Test is supported.

The clock picks from 32 cards, excluding the last 16 openings. The minute starts at the Telegram photo timestamp. Outside an overlapping test, members post guesses directly in the topic. Only original messages count. Matching ignores case, recognises aliases and tolerates surrounding punctuation. Correct guesses are ordered by Telegram message ID. The bot replies to the winning message, or to the poster if nobody wins. Allow five seconds for delayed updates plus one clock interval and delivery time. No guess text or member names are stored by Quickie.

Stop Quickie cancels the pending round and any unsent reveal. An uncertain delivery is held to avoid sending twice. Check the test topic before arming another run. A one-off test never enables recurring surprises.

## Schedule controls

The site database owns the theme, poll, Quickie and dated test-week clocks. The games database owns the scheduled Lock In clock. Its pineapple-hub-clock-owner Edge Function checks the site Auth user before calling the service-only games RPC. Each database has a pine_hub_v1 RPC with a fixed list of jobs. Never add a main-group job to the list. Retired test jobs appear unavailable. If a new test week replaces the dated job, review its destination and update the site allowlist before enabling controls.

Pause all requests two independent changes. It stops the six test schedules and switches off automatic welcomes and the interactive FAQ. If a connection fails, check each row and refresh. Manual posts, other immediate replies, external workers and in-flight requests are outside these controls. Check pending items before resuming individual clocks. A running clock does not guarantee delivery. The timeline combines test game starts, recent switch changes, up to 60 test polls and 14 recent theme records. It excludes raw chat content and error bodies.

## Check the next seven days

In Bot Management, open [Photo themes](bot-management.html#themeWeek) and choose **Check week**. This owner preview checks today and the following six UK dates. It only runs with the test destination selected and the main group locked. It reads the existing clock, weekday choices, approved calendar entries, time changes and posting history. It never schedules or sends a post.

Tap **Choose theme** on an empty date or open [Daily Theme Hub](daily-theme-picker.html?plan=week) from Creative, Community or Schedule. Pick one date or use **Fill empty days** for random suggestions. This keeps existing plans and drafts. Review the caption and artwork, then choose **Save to calendar** and confirm the dates. Copying a plan and previewing a random idea in the library leave the calendar unchanged. Unsaved drafts last until you leave or reload the page.

Use **Weekday rules** for recurring automatic choices. A single approved calendar entry wins for that date. Without one, the worker checks whether the day is off, then checks for a specific occasion before applying the usual weekday rule. Manual weekdays with no occasion need a calendar pick. For a clash, keep one approved entry for the date. A paused schedule can still show planned choices. Dates beyond the seven-day forecast show only calendar entries and rules.

Run **Check week** again after editing. The worker checks the actual media at posting time and a random selection may change. Use posting history to confirm delivery and pinning. Check the test topic before retrying an unconfirmed post.

### Repeat & Rotate

In [Weekday rules](daily-theme-picker.html?posting=rules), choose a weekday, then Repeat & Rotate. Choose a Ready main theme and a start date on that weekday. Each run can be 1–52 weeks. Add one or more alternatives, set their individual durations and use the up and down buttons to reorder them. Review the first eight dates before saving that weekday. The example preview shows the rule by itself. The seven-day plan includes actual calendar overrides.

The main theme applies before the start, then returns between alternatives. With Repeat cycle off only the first change applies, followed by the main theme indefinitely. Random order shuffles the alternatives once per pass. Artwork selection is independent. A calendar pick, special occasion or skipped post does not shift later weeks. A theme that loses its Ready status or has no usable artwork needs review.

The browser and the deployed pineapple-daily-theme-post function share daily-theme-cycle.mjs. Keep both copies in sync. Apply database support and the worker before publishing a new rule mode. Use simulated clocks and media responses to check schedule previews, posting, pinning, duplicate reservations and overrides. No cycle is active until an owner saves it.

## Attendance reminders

In [Who’s Going?](attendance-weekly-test.html), open **Posting history & reminders** and find a confirmed test poll. Choose **Preview reminder** and **Copy reminder**. The message links back to the original test poll and includes no voter details. Copying does not send or schedule anything. Polls without a confirmed delivery and valid link have no reminder button.

## 😈Main Chat😈

Use the server-side main-chat.mjs module for both welcome senders and the Daily Pineapple worker. Test and main have separate destinations. The main group is locked. Games and the standalone FAQ remain in the games topic. Each welcome button works in its own message. A failed delivery must never fall back to a different topic.

## Welcome and FAQ

Open Welcome & FAQ from Bot Management Hub or go to bot-welcome.html as the owner. Automatic welcomes and the interactive FAQ start off and have separate switches. Only the test group is active for testing. Welcome samples, greetings for new members and any attached animation and song go exclusively to 😈Main Chat😈. Joining is a group event, so the greeting uses the configured destination regardless of the join notice. The bot skips other bots and duplicate updates.

Choose from three editable greetings or add up to two more. Keep {name} once per message. The welcome links to the group rules, the Getting Started tab at game-rules.html#start and the weekly activities poster. Move the buttons into your preferred order. The FAQ editor has eight questions. When enabled, /faq shows them in the Pineapple Games test topic, and /help and the main menu include a Group FAQ button. Tapping a question opens a private pop-up for that member.

The greeting works without uploads. Add an optional MP4 intro and an MP3 or MP4 song, up to 20 MB each. The intro carries the greeting as its caption. The song follows as a reply. Save after uploading. Detaching an upload leaves its file in private storage.

Preview buttons work locally. Save changes, choose a version and use Send test welcome to confirm a one-off sample for New PinePal. The sample includes the FAQ even with both switches off. It does not turn on automatic messages. Sample taps on the optional rules acknowledgement never count. For actual joins, only new members on that welcome can confirm, once each within seven days. Activity shows totals. Temporary receipts use salted identifiers for acknowledgements and are cleared daily after seven days.

The site project hosts pine_welcome_owner_v1, pine_welcome_worker_v1, the private welcome-media-test bucket and the pineapple-welcome-test function. The existing pineapple-telegram-bot webhook handles group join notices and FAQ callbacks after verifying updates. Keep welcome-kit.mjs and welcome-content.mjs in sync on both functions and the website. The emergency pause invalidates old test controls. Follow up any unconfirmed delivery in the test topic before sending another sample.

## Maintenance

The Quickie clock and webhook are deployed in Supabase separately from this static site. Preserve the verified Quickie intake before the daily teaser handler in pineapple-telegram-bot. Both that function and pineapple-quickie-clock-test need the same version of quickie-runtime.mjs and quickie-bank.mjs. The manual cards are returned only through the owner RPC. Update the private quickie_bank projection when changing the bank. Keep the questions, operational credentials and topic configuration out of public assets.

Run `node --test bot-theme-week.test.mjs daily-*.test.mjs quickie.test.mjs`. The responsive layout checks include simulated theme planning, attendance, welcome, Daily Pineapple and game scheduling tests. Verify signed-out and owner views with simulated responses. Test partial pause, one-off, recurring, stop and failed dashboard states. Test database changes in rollback transactions without triggering network calls. A live Telegram delivery requires a deliberate test from the Hub.

## The Daily Pineapple

Open bot-management.html#edition. The owner can edit today or tomorrow, save a private draft, copy a reviewed preview or schedule that exact text once. Approval locks the edition. Cancel approval to edit it again. The history shows the latest 16 saved editions and their delivery states. Drafts survive changing devices. Unsaved changes do not.

Automatic delivery starts off. The time picker defaults to 08:00 Europe/London. Enabling it uses the ticked sections and fetches fresh summaries at publication. A private draft blocks the automatic edition for its date. Approve the draft to schedule its exact text or discard the draft to allow a future automatic run. A held or sent issue cannot be sent again from the schedule. Stopping delivery returns pending approvals to drafts, turns off recurring delivery and leaves uncertain sends for review. The Hub emergency pause now covers six schedules, including this one.

The source summaries include revealed rounds by closing time, game plans, the latest completed Quickie, confirmed test photo themes, recent and scheduled poll counts, public event dates and a rotating joke. A theme that hasn't posted yet is omitted. Tomorrow's preview is an estimate from the latest known schedule. Approval freezes the wording even if data changes later. The preview and server use the same daily-briefing.mjs. No chat or member list is read.

The server logic is managed in Supabase. The site project owns the pine-daily-paper-test clock, edition records, owner actions, dispatch claims and pineapple-daily-paper-test Edge Function. The games project supplies aggregate rows via pine_paper_games_v1. Never put server keys into the website. When changing the shared formatter, deploy the same modules in the worker and on the website. A missing source, empty or joke-only automatic issue, excessive length or uncertain Telegram response holds the issue for review without an automatic resend. The Daily Pineapple goes exclusively to 😈Main Chat😈 in the test group, both for approved editions and for automatic morning posts.

## Live game lobby

Open Live lobby from the Bot Management Hub or the live host dashboard. The same lobby works for a manually hosted game. Give it a title and a limit of 1–100 players. Create draft saves a private preview only. Send test invitation requires a separate confirmation and always targets Pineapple Games Test. Check the topic if delivery is uncertain. There is no automatic resend. Only one lobby can be open.

Playing reserves a place or joins the waiting list. Watching is voluntary and takes no player place. My status displays a private answer. A free place goes to the first person waiting, so volunteers can check again during the game. Lock entry pauses new registrations, role changes and promotions. Unlocking fills vacant places in order. Members can still mark themselves ready or leave while locked.

The owner view refreshes every 20 seconds while open. Tap a total to see Telegram first names. Silent views and individual game answers are not tracked. Ask players to press Ready on the invitation and draw a contestant from ready players. Reset ready clears their marks and preserves previous draws. Draws do not post to Telegram. The last panel shows the attendance at close and the number drawn during the game.

An open lobby is separate from the six scheduled jobs. End lobby closes it immediately, including the buttons on the old invitation. The invitation remains in Telegram. The server forgets a member’s name when they leave. Temporary per-lobby keys prevent duplicate selections. All entries expire with the lobby after 12 hours. Only the last game title, end time and summary counts remain. Discarding an unsent draft leaves the last summary intact.

The site database hosts pine_lobby_owner_v1 and the service-only pine_lobby_worker_v1. The pineapple-lobby-test function confirms owner access and reserves the saved invitation before sending. The existing pineapple-telegram-bot webhook processes authenticated test-topic callbacks. Keep bot-lobby-card.mjs in sync on the site and both functions. The expiry job can only clear an expired roster. It never sends a message.


## Where’s Scotty? Hot & Cold scheduling

Open the Weekly game planner and use the Hot & Cold section to select a UK date, start time and duration. The owner can cancel an unstarted booking. The server selects an unused European capital from the existing location bank; guesses are accepted in Games Test only. Bookings reject overlapping tests. The existing Games automation switch controls the clock for both Lock In and scheduled Hot & Cold. Separate test-only proof clocks can be scoped to a single approved test. Sunday Review sees Hot & Cold bookings and leaves those days alone. It continues to suggest the existing weekday formats by default. Hot & Cold launches at its booked time; it does not yet generate a separate 10 am game announcement.
