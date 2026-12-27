# Schedule & Bot workspace

Owner navigation now uses the existing Schedule workspace key (preserving links, bookmarks and saved preferences), labelled Schedule & Bot. The original #bot-hub-heading anchor opens it directly. Four groups collect existing tools: Planning & Calendar, Scheduled Posts, Live Bot Management, and Bot Settings & Activity. Manual weekly game preparation is separate from automated weekly games. The original Bot Hub instructions, command register, roadmap and safety notice remain. Club/social/organiser management moves to Community; the event approval shortcut moves to To-Do. Daily Theme Manager stays in Creative, while Themes Schedule and daily posting stay in Schedule & Bot.

This is navigation only: no bot settings, enabled schedules, posting destinations, permissions, data or public game pages are changed. Owner-only setup runs after the existing Creative Studio is created by authentication; restricted guest links remain as before.

Regression checks cover four groups, canonical shortcuts, Community and To-Do relocation, legacy Bot Hub backlinks, mobile/desktop overflow, guest access and existing Creative navigation.

## Admin / Community follow-up

Admin now contains To-Do & Approvals, Website User Guide and Forms & Responses; the old `workspace=To-Do` URL and saved preference redirect to Admin. The pending-approval indicator is on the Admin tab. Community contains Pineapple News & History (Game History, Daily Pineapple, Racing Post) and the existing Workflow Shortcuts. In-page game links in the workflow and task list activate Games before navigating. The guest navigation is unchanged.

## Personality Studio

Open [Reply library](bot-personality.html#library) from Personality Studio under Schedule & Bot → Bot Settings. Sign in through Admin Hub as owner, select the personality and situation, edit one line per reply and press **Save replies**. **Saved and ready** means the website confirmed the saved text and its new version. No publish step is needed. Refresh the library to check changes made on another device. **Review device copy** brings older local wording into the editor as a draft without replacing the website copy automatically.

The chat tab uses the shared lines for practice mentions and direct replies. It ignores general chat. Only preview controls and any legacy local edits stay in browser storage. Practice conversations remain in memory. A guest can try the built-in examples without accessing owner edits.

The Lounge database stores one versioned reply set per voice and situation. The website calls `pine_reply_library_v1` through the owner session. A read returns all current sets. A save checks the previous revision for the selected set before updating it. If someone saved a newer version, compare the two drafts before continuing. An uncertain save requires a fresh read. No automatic write retries run.

A future conversation handler can read the same library server-side using the read action. This page does not activate Telegram conversations, send messages or change any schedules.

Games and Welcomes offer built-in suggestions. Follow **Review in Message Editor** to compare one against the owner’s saved wording. Adding it to a draft, saving and sending a sample are separate actions. A studio link contains only the name of a built-in preset, a stage, a line number and a game tone. The additional voices do not change the existing game scheduler’s three tone choices.

Run `node --test bot-personality.test.mjs scripts/bot-messages-test.cjs` and `node scripts/personality-studio-test.cjs` to exercise the rules and browser previews with local fixtures.

## What’s On

In [Message Editor → What’s On](bot-messages.html#whats-on), edit the shared Pineapple link text and website address. Choose CJ’s, Afterdark or Ecclesia for the second link. Switching clubs keeps your current draft. Check the preview and select **Save links** once for all clubs. **Undo edits** returns to the last saved version. **Restore all links** loads the original wording and websites for review. It only takes effect when saved.

Generate new [Weekly previews](community-planning.html?view=clubs&packs=1) to use saved links. Club posters carry the event details. Each club announcement contains just the two labelled links. To edit one draft, keep its two text and URL pairs separated by a blank line. **Copy announcement** copies the plain text with the addresses. The test sender formats the links and suppresses link cards. Independent socials keep their own heading and event list. Attendance polls stay in their existing tool.

Saving the editor does not send a message, change an existing draft, approve anything or start a schedule.

## Weekly club posts · TEST

Open [What’s On + Who’s Going?](attendance-weekly-test.html?clubs=1) from Weekly previews in the Message Editor or from the weekly event lists. The combined view opens next Monday. Choose another Monday to change the week. Check **Weekly mode** for all three clubs. Each card shows the selected week.

**Auto** prepares approved club events and linked socials at 06:00 UK on Sunday for 09:00 UK on Monday. There is no weekly approval step for a valid club. The bot uses the saved wording and links. Each club gets its poster pages, then the two links, then one named poll. Anyone who sees the poll can see the voters and their choices. Independent socials and reminders stay manual.

The preparer checks for gaps every half hour through Monday at 08:30 UK. It skips an empty club and can pick it up if an event is added before the last check. A matching 09:00 poll can receive the poster and links without changing its wording, answers or time. Other times, completed bookings and cancellations take precedence. A change to the reviewed calendar or saved links can hold a booking for review. If you see **Needs review**, check the club preview, existing batches and posting history. No automatic delivery retries run.

Select **Switch to Manual** to stop future preparation. To stop a pending batch as well, cancel it in **Upcoming & recent batches**. Cancelled weeks stay cancelled for that club. A manual replacement is still possible after review.

### Manual bookings

1. Check the poster pages for the month starting that Monday.
2. Check the shared Pineapple link and the club’s website. [Edit the links](bot-messages.html#whats-on) and refresh the preview if needed.
3. Check the named, open attendance poll for Monday to Sunday. If a poll is queued, its question, answers and delivery time are fixed.

**Add poster and links only** attaches the first two steps to a matching queued poll after review and confirmation. **Schedule all three · TEST** books a new reviewed club week at the selected UK time. Opening a preview does neither. Use **Polls only** for independent socials or for weeks that need separate polls. A club with no events that week is skipped. More than ten poll entries require review, as do overlapping bookings or changed events. A poster with more than ten events spans several images.

The attendance worker uses the existing clock. It checks the reviewed calendar and link settings before sending, records each poster page and checks both links before releasing the poll. Cancellation of a pending poll covers any attached posters and links. Separate parts of a post cannot be recalled by cancelling the remainder. If an acknowledgement is missing, check both posting histories and the test topic before considering a manual retry.

The separate test preparer uses a short-lived, single-use database ticket. The settings action checks the owner and the current revision. It shares the booking checks and event locks with the attendance worker. Only the attendance worker handles Telegram delivery. New installations start in Manual. Select Auto in the club preview to enable recurring preparation. The timer uses UK wall time, including summer time.

Deploy the preparer with the shared root files weekly-event-lists.js, club-preview.mjs and bot-message-text.mjs, plus club-week.mjs and weekly.mjs from the attendance test function. The supplied font masks let it draw the same layout without a browser. Unsupported characters, ambiguous answers or a poster over six pages need manual review. Run the isolated checks with Node 24 and Playwright.

```sh
node --test scripts/club-preparation-test.mjs scripts/club-worker-test.mjs scripts/bot-attendance-test.cjs scripts/weekly-event-lists-test.cjs
node scripts/club-preview-test.cjs
node scripts/club-settings-test.cjs
```
