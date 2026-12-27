# Schedule & Bot workspace

Owner navigation now uses the existing Schedule workspace key (preserving links, bookmarks and saved preferences), labelled Schedule & Bot. The original #bot-hub-heading anchor opens it directly. Four groups collect existing tools: Planning & Calendar, Scheduled Posts, Live Bot Management, and Bot Settings & Activity. Manual weekly game preparation is separate from automated weekly games. The original Bot Hub instructions, command register, roadmap and safety notice remain. Club/social/organiser management moves to Community; the event approval shortcut moves to To-Do. Daily Theme Manager stays in Creative, while Themes Schedule and daily posting stay in Schedule & Bot.

This is navigation only: no bot settings, enabled schedules, posting destinations, permissions, data or public game pages are changed. Owner-only setup runs after the existing Creative Studio is created by authentication; restricted guest links remain as before.

Regression checks cover four groups, canonical shortcuts, Community and To-Do relocation, legacy Bot Hub backlinks, mobile/desktop overflow, guest access and existing Creative navigation.

## Admin / Community follow-up

Admin now contains To-Do & Approvals, Website User Guide and Forms & Responses; the old `workspace=To-Do` URL and saved preference redirect to Admin. The pending-approval indicator is on the Admin tab. Community contains Pineapple News & History (Game History, Daily Pineapple, Racing Post) and the existing Workflow Shortcuts. In-page game links in the workflow and task list activate Games before navigating. The guest navigation is unchanged.

## Personality Studio

Open Schedule & Bot → Bot Settings → Personality Studio, or follow the link in Bot Hub. The Chat tab is a local rehearsal. A short set of language rules chooses from the reply library for simulated mentions and direct replies. The bot stays out of ordinary conversation. Practice examples and the last few turns stay in memory. Only the voice, switches, cheekiness and custom reply lines are stored in this browser. Use fictional examples and keep identifying details out of saved lines.

Games and Welcomes offer built-in suggestions. Follow **Review in Message Editor** to compare one against the owner’s saved wording. Adding it to a draft, saving and sending a sample are separate actions. A studio link contains only the name of a built-in preset, a stage, a line number and a game tone. The additional voices do not change the existing game scheduler’s three tone choices.

The practice page cannot make network requests to a bot. It has no Telegram transport or access to message history. Deploying the website does not enable a conversation handler, change schedules or connect the main group.

Run `node --test bot-personality.test.mjs scripts/bot-messages-test.cjs` and `node scripts/personality-studio-test.cjs` to exercise the rules and browser previews with local fixtures.
