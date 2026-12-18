# BALLAST — tilting-deck card duel

[![make.fun](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/c/best-card-game-20261218-0000?utm_source=github&utm_medium=readme)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/khaw22/ballast-tilting-deck-duel-v2/rank.svg)](https://make.fun/c/best-card-game-20261218-0000?utm_source=github&utm_medium=readme)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/khaw22/ballast-tilting-deck-duel-v2/reward.svg)](https://make.fun/c/best-card-game-20261218-0000?utm_source=github&utm_medium=readme)

**BALLAST: every strike tips the deck toward you — sink your rival before you swamp. 96 cards, 12 harbors, 6 tides, 18 combos**

Entry for the make.fun bounty ["Make the best card game"](https://make.fun/c/best-card-game-20261218-0000).

## The dilemma

You duel a rival captain on a ship's deck that physically tilts toward
whoever plays heavier cards. Every card you play to your **Port** or
**Starboard** lane adds its **Weight** to that side of the tilt, and the
deck on screen rotates with it while the waterline stays level:

- At tilt **4** the low lane **soaks** shut — its cards are stuck and you draw one fewer card.
- At tilt **7** your Hull **leaks** every turn until you level the deck.
- **Broadsides** (the biggest hits) only fire from the red zone, tilt 7+.

So every turn is one decision: strike now and tip yourself toward the
waterline, or play **Ballast** to level the deck and hand the rival tempo.
The rival's next move is always on the table as an **intent chip** — the
headline of the plan the AI actually made.

## Content (simulation-proved)

- **96 cards** — 4 suits (Anchor, Sail, Lantern, Rope) × 12 ranks × 2 variants
  (plain/gilded), generated from suit templates. Four card types: Strike,
  Ballast (level your tilt toward even keel), Rig (draw/repair/Rigging),
  Broadside (red-zone only).
- **18 combos** — 16 ordered suit pairs (first two cards played in a turn)
  plus FULL RIG (three suits in one turn) and GILDED PAIR (two gilded cards).
- **12 harbors** — a 3-act campaign route ending at The First Harbor boss.
  Win a harbor, draft 1 of 3 cards, refit Hull, sail on.
- **6 tides** — per-harbor rules (Swell, Glass Calm, Crosswind, Spring Tide,
  Neap Tide, Following Sea) that move the soak/leak thresholds and card economics.
- **4 rival captains** — Captain Rook the Aggressor, Captain Vale the
  Balancer, Captain Moth the Hoarder, Captain Sly the Trickster, each a
  distinct planning personality behind the intent chip.

A seeded simulation through the shipped engine proves every number above and
measures the balance: 1,000 duels per captain (greedy reference policy vs
AI) land at 62.8–85.4% greedy wins with a 4–5 turn median duel, 83,773
combos fired across 4,000 duels, zero tilt/hand/rigging invariant
violations, zero infinite duels; every harbor is winnable on sampled seeds
(56.5–90% greedy win rate per harbor); the greedy policy completes all 12
harbors on 6.5% of 200 campaign seeds (it never reads the intent chip — a
human does better).

## Play

Open `game/index.html` in a desktop browser (static files, no network).
Mouse: click a card, then click a lane. Keys: `1–7` select card, `Q` Port,
`E` Starboard, `Enter` end turn, `M` mute.

## Structure

- `game/src/cards.js` — the 96-card generator (suits, types, weights, text)
- `game/src/combos.js` — the 18-combo table and trigger rules
- `game/src/harbors.js` — 6 tides, 4 captains, 12 harbors
- `game/src/engine.js` — pure duel logic: tilt, soak, leak, AI planning,
  greedy reference policy, duel/campaign simulation
- `game/src/main.js` — rendering, campaign flow, input, draft, win/loss
  screens, screenshot staging
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to the
  output and writes `dossier.json` with the vendored make.fun library

Run the hand-in locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
