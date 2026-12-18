# Admin Hub and Creative Studio desktop layout

18 December 2026

The shared `admin-desktop.css` stylesheet is loaded after the legacy page styles on
`admin.html`, `game-media-lab.html` and `game-artwork-library.html`.
It applies from 960px viewport width; coarse-pointer devices retain larger tap targets.
Mobile widths retain existing layout.

- 36px desktop navigation and compact toolbars, with wrapping rather than page overflow.
- Wider workspace (up to 1600px), smaller section headings, tighter gaps and adaptive card grids.
- Creative game manager: a search/selection column beside the selected game's overview,
  with advanced classification fields below; existing bulk, audit and engine tabs remain.
- Artwork and media tools share the same compact desktop rules, without modifying poster assets.
- Preserve existing access gates, hidden states, game launch links, handlers, media slots,
  storage, data and Telegram settings. Only two presentation class names were added to existing JS.

## Second pass: every workspace
The update now overrides legacy inline two-column widths in the Admin, Creative,
Schedule, PinePals and other hub workspaces. Direct shortcut cards and secondary
tabs use compact wrapping rows. Linked tools now load version 2 explicitly:
- `community-planning.html`
- `daily-theme-picker.html`
- `game-prompt-maker.html`
- `attendance-weekly-test.html`
- `pinepal-media-factory.html`
- `pinepal-avatar-lab.html`
- `pinepal-encounter-lab.html`
- `animation-engine-ideas.html`

Planning screenshot/export view is excluded from the new general density rules.
No handlers or data storage changed. The browser regression test now switches
all hub workspace tabs and Creative sub-tabs as well as checking the original
organiser and media controls. Actual browser execution remains unverified.

## Verification
Inline JavaScript syntax checked locally with Node. Browser testing could not run locally
because the installed Chromium launcher points to a missing executable. The isolated
`scripts/admin-responsive-test.cjs` runs in the dedicated GitHub Actions workflow at
390, 1024 and 1440px, intercepting all external network calls with synthetic fixtures;
it checks navigation sizing, overflow and game manager/audio mode switching. No
production data or Telegram calls are made. Confirm the Actions result and visually
check the authenticated live page after deployment before calling this fully verified.

Rollback: revert this commit; the previous mobile and desktop markup remains intact.

## Community workspace
The former PinePals workspace is now named Community. Existing PinePal management, scores and Health & Fitness remain under it; Community Toolkit and Photo Toolkit links are added alongside them. Legacy `workspace=PinePals` links and stored preferences are migrated to Community. The restricted guest dashboard remains unchanged.
