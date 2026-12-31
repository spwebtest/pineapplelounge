# Games Test database

This directory belongs to the separate Games Test project. Run the migrations here only on that project, outside the main site's migration directory.

## Weekly game readiness

The owner endpoint returns the eligible game identifiers in `botReady` alongside weekly cards from the Test overview. The interface preselects eligible, unreserved formats. When the check is unavailable all selections start clear. Manual tests are still available. Sunday Review uses the same server rule.

A Lock In game or Mystery Box needs a single completed test with six distinct clue receipts and the reveal. A weekly Showdown needs a confirmed native poll and positive evidence from Telegram that the same poll closed. A manual poll from the separate poll builder cannot qualify.

## Deployment order

1. Apply the Games Test migration and update the owner response for both week and approveWeek.
2. Include `bot-showdown-receipts.mjs` in the private relay, webhook and clock bundles. The scheduled relay uses `finish_showdown` when the worker sends a confirmed poll ID. Only the authenticated intake route can request `closed_showdown` for that ID, independently of the currently active game.
3. Deploy the relay, then the Telegram webhook, then the sender. The sender preserves the exact string ID when confirming an opening. The webhook accepts verified, closed, named, single-choice weekly Showdown updates and forwards only the ID. No votes, message text, member records or secrets are needed in the receipt table.
4. Publish the planner. Confirm that existing bookings stay untouched and that previews, old results or an opening alone cannot qualify.

Run `node --test bot-showdown-receipts.test.mjs` and `node scripts/bot-game-automation-test.cjs` for the isolated checks. Keep private entry points, keys, group details and proof material outside the repository.

## Delayed poll closure

If the final update has not arrived 45 seconds after voting was due to finish, the Test clock can check the original message via Telegram’s stopPoll method. The check runs only for an enabled weekly Showdown with a sent opening receipt. It cannot choose another destination or act on attendance polls. The result must be the same closed poll or an explicit Telegram response that the original poll has already closed. Missing messages and uncertain results never count as successful. If a stop request is inconclusive, the worker checks the original Telegram message once, at least 100 seconds later. The check temporarily adds a Bot menu button to the original unadorned Test poll and restores its empty keyboard. Only a response containing the matching closed poll in the original topic is proof. Checks expire after two hours.

The private relay handles the worker-only checkShowdown operation. The private clock checks its existing operator proof and a separate request header before using the Test-only transport. Install both updated bundles before enabling the check migration. The check never sends an extra message or records a vote.

## Manual Test games

A one-off game can be marked `manual_trial` on its style record before the announcement window. This marks that game as having no expected weekly advert. It leaves actual notice receipts, delivery alerts for game steps, and the seven-day booking plan intact. The default remains false for normal bookings.
