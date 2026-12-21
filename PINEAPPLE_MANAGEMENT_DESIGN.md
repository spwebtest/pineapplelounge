# Pineapple management design system

Source: existing Bot Management Hub (not the public arcade/game screens).
The shared stylesheet `pineapple-management.css` contains the palette, section/card/control radii and spacing tokens. The Bot Management, Welcome and Lobby pages use the same tokens without changing their established layout.

Opt in on the `html` element with `data-pine-management="workspace"` for new management pages, load the shared stylesheet, and use section/panel/card/secondary/primary classes. `admin` and `planner` are compatibility adapters for the existing Admin/Creative Hub and older bot planners; `original` retains the Bot Hub design. Keep existing responsive grids and control visibility. Don't apply the management stylesheet to public game or screenshot presentations.

Palette: canvas #f3f2f8, panel #ffffff, cards #f5f3fc, header #291e48, text #221e39, purple actions #5c33a8, secondary #efe8fc, muted #645e74. Semantic status markers, artwork, previews, game stages and community screenshot/read-only views keep their own treatment.

Scope: 33 HTML pages (Admin/Creative, bot tools/planners, daily themes, attendance/polls, media/artwork, community, member/team managers, creative tools and internal catalogues). Public arcade, game hosts and game result/presentation boards are excluded; no JavaScript/data/auth logic changes.

Validation: local static checks passed verifying all 33 pages have exactly one stylesheet link and only opt-in attributes/link/cache-version edits; no markup or script logic was changed. The local Chromium launcher is present but its executable is missing, so browser checks could not execute locally. A dedicated isolated Playwright smoke test and existing responsive regression run in CI before deployment. No bot messages or production database calls are needed.
