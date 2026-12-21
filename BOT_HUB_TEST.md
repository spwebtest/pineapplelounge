# Bot Management Hub

Open bot-management.html from Admin Hub. The signed-in owner can check the test schedules, copy a game intro and run a manual Quickie. The timer is local. Copy the question separately from the answer. Artwork opens separately via a temporary signed link. Refresh to renew it. Suggestions are opt-in, one UK day per four-day block, and do not trigger a Telegram send.

## Schedule controls

The site database owns the theme, poll and dated test-week clocks. The games database owns the scheduled Lock In clock. The latter uses the pineapple-hub-clock-owner Edge Function, which checks the site Auth user before calling the service-only games RPC. Each database has a pine_hub_v1 RPC with a fixed list of jobs. Never add a main-group job to the list. Retired test jobs appear unavailable. If a new test week replaces the dated job, review its destination and update the site allowlist before enabling controls.

Pause all requests two independent changes. If a connection fails, check each row and refresh. Manual posts, immediate replies, external workers and in-flight requests are outside these controls. Check pending items before resuming individual clocks. A running clock does not guarantee delivery. The timeline combines test game starts, recent switch changes, up to 60 test polls and 14 recent theme records. It excludes raw chat content and error bodies.

## Verification

Run node --test daily-pineapple.test.mjs quickie.test.mjs. Verify owner and signed-out views at phone and desktop widths with mocked service responses. Simulate a failed second clock and game dashboard outage. Test database changes in rollback transactions to avoid interrupting schedules. The two deployed database functions and owner Edge Function are managed in Supabase separately from this static site.
