# Adventure & Decision Games

Race Around the World — approved for development. Other titles are suggestions.

- Race Around the World: Travel through branching international checkpoints with virtual money, time and hidden consequences.
- Escape the Island: Gather supplies, explore, build shelter and escape.
- The Great Treasure Hunt: Choose paths, collect treasure and avoid traps.
- Escape the Haunted Mansion: Explore rooms, collect keys and escape before rivals.
- Race to the Summit: Manage stamina, equipment and weather to reach the summit.
- Cruise Ship Chaos: Visit ports, manage money and avoid missing the ship.
- Race Through Space: Travel between planets, manage fuel and encounter surprises.
- Lost in Time: Travel through historical periods and recover time machine parts.

## Race Around the World
Individuals, couples or teams start in Scotland with £1,500 virtual money. Choose transport (flight, train, coach or hitchhike), routes and risk levels; lock choices before revealing outcomes. Track elapsed time, money, location and checkpoints. First to finish wins; use elapsed virtual time to resolve simultaneous finishes. Example London–Paris: flight £180/2h, train £120/3h, coach £40/9h, hitchhike free/unknown. Outcomes can include cancellations, traffic, smooth travel or a lucky ride. Branches via Paris/Rome or Amsterdam/Berlin converge in Istanbul. Random events: lost passport, upgrade, pickpocket, missed connection, hospitality, wrong train, travel competition, food poisoning, shortcut. Earn money through trivia, puzzles or challenges. All prices and times fictional.

Modes: Quick Race (5 checkpoints, 15–20 min), World Adventure (10 checkpoints, 45–60 min), Epic Expedition (multi-day Telegram). Live map, leaderboard, avatar arrivals, animated planes/trains/boats/cars, passport stamps, breaking news, overtakes, announcer commentary, personalised setbacks and winner celebration. Host locks and reveals decisions; separate presentation, mobile-first. Replayable outcomes. Future shared Adventure Game Builder: locations, choices, weighted outcomes, resources, events, winning conditions, artwork and commentary. Build in stages: choices, resources, branching, host/presentation, media, builder.

## Shared engine direction — provisional, in development
All engines: host enters individuals/couples/teams, collects decisions via Telegram or live play, locks choices, reveals outcomes, advances rounds and declares winners. Keep content separate from mechanics. Future builder fields: scenario ID, title, starting resources, round/node ID, clue, choice labels, costs, reward, weighted outcomes, next node, prerequisites, ending and artwork. Add undo, saved sessions, seeded replay, private choices, accessible portrait presentation and host/public separation later. Never use real money. Review balance, ties, resource exhaustion, invalid inputs and mobile layout before approval.

### Race & Resources — race-around-world.html
Existing prototype: 5 or 10 legs, £1500, transport costs, time, events and earnings. Lowest elapsed time wins; ties shared. Future true route graph, differing transport availability, checkpoint requirements and comeback tasks. Summit variation replaces money with stamina/equipment and weather; Space replaces it with fuel/oxygen and planetary events. Review whether risk should be visible before choice.

### Branching Adventure — adventure-branching-host.html
Escape the Island test: five fixed encounters, eight supplies, two choices per encounter, points and occasional bonus. Highest points among survivors wins; zero supplies eliminates. Future true branching nodes, inventory, keys, cooperative decisions, multiple endings and optional timed challenges. Mansion: rooms/keys; Cruise: port deadlines and budget; Lost in Time: historical puzzles and machine parts. Review whether escape should require specific items rather than points alone.

### Treasure Hunt — adventure-treasure-host.html
Five clues, ten energy, two search options each, treasure points and occasional bonus. Highest treasure among players with energy remaining wins. Future clue validation, hidden paths, maps, traps, collectible items, hints with costs, photo clues, team cooperation and configurable final chest. Review whether clues should have objectively correct answers or strategic tradeoffs.

All three are basic engine tests, not approved public games. Branching and treasure currently use fixed rounds, not true branching. No persistence or automatic Telegram integration yet.
