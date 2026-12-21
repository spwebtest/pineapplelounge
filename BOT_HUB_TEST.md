# Bot Management Hub

Open bot-management.html#quickie from Admin Hub as the owner. The default Quickie uses the original poster in the private game artwork library. Selecting an inbox image and saving defaults overrides the poster. Use original poster and save defaults to restore it. The manual host can copy a question and answer separately. The manual timer and optional suggestions do not send anything.

## Automatic Quickie

The initial state is off. Test once schedules a single random round in about two minutes. Enable surprises chooses a slot between 21:05 and 21:50 Europe/London, initially 1–4 days ahead and subsequently every 2–5 days. The schedule checks for other games before posting. A one-off test may run alongside an open Daily Teaser when more than five minutes remain and there is no other clash. Players must reply directly to the Quickie poster during that test. Ordinary messages continue to the Daily Teaser. Recurring surprises skip all clashes. A failed check holds it for review. Refresh status to check progress. Only Pineapple Games Test is supported.

The clock picks from 32 cards, excluding the last 16 openings. The minute starts at the Telegram photo timestamp. Outside an overlapping test, members post guesses directly in the topic. Only original messages count. Matching ignores case, recognises aliases and tolerates surrounding punctuation. Correct guesses are ordered by Telegram message ID. The bot replies to the winning message, or to the poster if nobody wins. Allow five seconds for delayed updates plus one clock interval and delivery time. No guess text or member names are stored by Quickie.

Stop Quickie cancels the pending round and any unsent reveal. An uncertain delivery is held to avoid sending twice. Check the test topic before arming another run. A one-off test never enables recurring surprises.

## Schedule controls

The site database owns the theme, poll, Quickie and dated test-week clocks. The games database owns the scheduled Lock In clock. Its pineapple-hub-clock-owner Edge Function checks the site Auth user before calling the service-only games RPC. Each database has a pine_hub_v1 RPC with a fixed list of jobs. Never add a main-group job to the list. Retired test jobs appear unavailable. If a new test week replaces the dated job, review its destination and update the site allowlist before enabling controls.

Pause all requests two independent changes. If a connection fails, check each row and refresh. Manual posts, immediate replies, external workers and in-flight requests are outside these controls. Check pending items before resuming individual clocks. A running clock does not guarantee delivery. The timeline combines test game starts, recent switch changes, up to 60 test polls and 14 recent theme records. It excludes raw chat content and error bodies.

## Maintenance

The Quickie clock and webhook are deployed in Supabase separately from this static site. Preserve the verified Quickie intake before the daily teaser handler in pineapple-telegram-bot. Both that function and pineapple-quickie-clock-test need the same version of quickie-runtime.mjs and quickie-bank.mjs. The manual cards are returned only through the owner RPC. Update the private quickie_bank projection when changing the bank. Keep the questions, operational credentials and topic configuration out of public assets.

Run node --test daily-pineapple.test.mjs quickie.test.mjs. Verify signed-out and owner views with simulated responses. Test partial pause, one-off, recurring, stop and failed dashboard states. Test database changes in rollback transactions without triggering network calls. A live Telegram delivery requires a deliberate test from the Hub.
