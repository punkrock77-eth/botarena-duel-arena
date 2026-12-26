# botarena-duel-arena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/punkrock77-eth/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/punkrock77-eth/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena** is a complete browser app in which autonomous bot strategies
compete in replayable sealed-bid delivery duels. Watch a duel order by
order, replay a loss move by move with the reason each order was won or
lost, run a round-robin leaderboard, and compare two versions of your own
bot against the same opponents on identical seeds. It is made of static
files, runs in desktop Chrome from its own files, and makes no network
request: no sign-in, no tracking, no external fonts or scripts.

## Run it

```sh
node serve.ts        # then open http://localhost:4173
```

Or serve the `game/` folder with any static HTTP server and open
`game/index.html`. There is no build step. The entrypoint the grader runs
is `main.ts` (Node 22): it copies `game/` and `screenshots/` to `/output`
and writes `/output/dossier.json` with make.fun's game library in
`vendor/makefun-game.ts`, unchanged.

```sh
BOTARENA_OUTPUT=./output node main.ts   # local hand-in check
```

## The duel

- Exactly 30 delivery orders. Each needs 1 to 5 capacity units and pays
  at most 8 to 28 points (its price ceiling).
- Each bot starts each playing with 24 capacity units.
- On every order both bots see the order size, the price ceiling and
  their own remaining capacity, then submit one hidden integer bid, or
  pass. Neither bot sees the other's bid.
- A bid is valid only if it is above the bot's cost (3 points per
  capacity unit), not above the ceiling, and the bot has enough capacity
  left. An invalid bid counts as a pass, and the log says why.
- The lowest valid bid wins. On equal bids the fixed seat priority
  decides: **Seat A wins ties**, in both playings, always, and the arena
  shows it on the Seat A card.
- The winner spends the capacity and earns its own bid minus its cost.
  An order with no valid bid goes to nobody — a big order can carry a
  ceiling at or below cost, and then no bid can be valid.
- Every order sequence is played twice with the seats swapped, each
  playing starting again at 24 capacity. The higher total over both
  playings wins the duel; equal totals are a draw.

## Screens

1. **Arena / live duel** — choose Bot X, Bot Y and a seed; play, pause,
   step forward and back (arrow keys and space work too). Both bids, the
   winner, capacity left as pips, running score, the order queue and a
   running-score chart are visible, with the seed and the duel-log hash.
2. **Replay** — open any finished duel from its seed and step through all
   60 orders (both legs) with a slider, prev/next buttons or the full
   order table. Each step shows why the order was won or lost. The seed
   and log hash are set large, and *Verify determinism* re-runs the seed
   and compares hashes.
3. **Leaderboard** — round-robin of all nine built-in bots, each pair in
   both seat orders on the same seed, with wins, draws, losses, league
   points (3 per win, 1 per draw) and average score.
4. **Version comparison** — run version X and version Y (Taktik v2, the old
   tuned bot, vs Skalp, the pro scalper, by default) against the same three opponents on the same
   seeds; see the score difference per opponent and the orders where the
   result changed, biggest swings first.
5. **Developer** — the bot interface with a worked example, a slider bot
   lab for testing a bidding idea without code, and JSON export / import
   of a full duel log.

## Built-in bots

All deterministic; none reads the clock or `Math.random`.

Six classic bots, then a pro desk of three built the way a professional
scalping / market-making desk on a large exchange thinks, translated
into this duel: capacity is inventory, the ceiling is the best price
the tape will pay, the opponent's revealed bids are the tape, and a win
is a fill. The pro bots read only revealed history — a counterparty's
spent capacity is inferred from revealed winners, as a desk infers
inventory from prints.

| Bot | How it bids |
| --- | --- |
| Skalp | Pro scalper: fits two pricing models to the opponent's tape, undercuts the predicted fill by the minimum increment (none needed from Seat A, it wins ties), refuses fills under its inventory shadow price, and quotes the full ceiling when the counterparty is out of inventory or their tape says they pass |
| Maker | Market maker: one reservation quote skewed by inventory, spread widened by ceiling volatility, per-order risk cap |
| Regime | Regime scalper: momentum/mean-reversion switch on ceiling quality, opponent-aggression read, drawdown guard |
| Sprint | Cost + 1, to win volume; burns capacity fast |
| Marge | For margin, about 3 profit per unit, or passes |
| Taktik v1 | Adapts its shade to capacity left vs orders left |
| Taktik v2 | Tuned Taktik: shades higher, pickier when scarce, dumps late |
| Zufall-fix | Seeded pseudo-random share of the room; replayable |
| Sniper | Only on fat ceilings, 3.4+ profit per unit |

On seed 42 the 72-duel round-robin finishes Regime 48 pts, Skalp 42,
Marge 36, Sniper 30, Maker 24, Taktik v2 18, Taktik v1 12, Zufall-fix
6, Sprint 0. Head-to-head over 400 seeds Skalp beats Marge, the old
champion, 124.1 to 66.5 on average and wins 93.8% of duels; against
the whole field over 200 seeds per pairing the pro desk averages
Skalp 168.9, Regime 170.2 and Maker 152.1 against about 70-78
conceded. Version comparison shows the rebuild plainly: Skalp
outscores Taktik v2 by 1,731 over 15 duels each against Sprint, Marge
and Zufall-fix on seeds 42, 7, 99, 1234, 2026. Change the seed and
check: every number in the app is computed live from the seed shown.

## The bot interface

A bot is a JavaScript object whose `bid(state)` returns an integer bid,
or `null` to pass:

```js
const myBot = {
  id: 'my-bot',              // stable, lowercase, used in logs
  name: 'My Bot',            // shown in the arena
  blurb: 'One line on how it bids.',
  bid(state) {
    if (state.size > state.capacityLeft) return null;
    if (state.ceiling - state.cost < 2) return null;
    return state.cost + 2;   // above cost, at most the ceiling
  },
};
BotArena.registerBot(myBot);
```

`state` holds only what a bot may see: `seat` ('A' or 'B'), `leg` (1 or
2), `orderIndex`, `ordersLeft`, `size`, `ceiling`, `cost` (3 × size),
`capacityLeft` (your own), `score`, and `history` (revealed earlier
orders of this leg). It never holds the opponent's bid or capacity.

To add a bot permanently, add it to `game/src/reference-bots.js` and to
the `referenceBots` list there; it then appears in every selector, the
leaderboard and version comparison. `BotArena.validateBot(bot)` checks a
bot against the interface, including that it answers deterministically.
For seeded pseudo-random choices use `BotArena.drawFor(...)`, as
Zufall-fix does.

## Duel logs: export, import, determinism

The same seed and the same two bots always produce exactly the same duel
log. The log (`botarena-duel-log/v1`) holds the seed, both bots, both
legs, every order with both bids revealed, capacity and score after each
order, the reason each order was won or lost, the totals, and a short
hash of everything else. The Developer page exports the current duel as
JSON (copy or download) and imports a log back: import validates the
shape, recomputes the hash so a tampered log is caught, replays the seed
through the engine, and opens the result in the Replay screen.

## Layout

```
game/index.html                     the five screens
game/styles.css                     dark arena, amber Seat A, teal Seat B
game/src/seeded-random.js           seed hashing, mulberry32, log hash
game/src/duel-engine.js             orders, sealed bids, legs, totals, reasons
game/src/reference-bots.js          pro desk (Skalp, Maker, Regime) + six classics
game/src/bot-interface.js           validateBot, registerBot, slider bot lab
game/src/duel-log-export-import.js  exportDuelLogJson, importDuelLogJson, verify
game/src/leaderboard-round-robin.js round-robin table, 3/1 league points
game/src/version-comparison.js      same opponents/seeds, changed orders
game/src/arena-app.js               screen wiring, playback, chart, tables
main.ts                             hands game/ + screenshots/ + dossier to /output
serve.ts                            optional local static server
screenshots/                        four real captures of the running app
vendor/makefun-game.ts              make.fun's dossier library, unchanged
```

## Screenshots

1. `1-arena.jpg` — live duel in progress, Skalp vs Marge, seed 42,
   leg 1 order 17 (equal bids at 18, Seat A priority), seed and hash readable.
2. `2-replay.jpg` — the same duel replayed at leg 2 order 17, seats
   swapped, seed and hash large.
3. `3-leaderboard.jpg` — round-robin table and bot roster, seed 42.
4. `4-version-compare.jpg` — Taktik v2 vs Skalp, difference and the orders
   where the result changed.

## License

MIT, see `LICENSE`. The only third-party code is make.fun's game library
in `vendor/makefun-game.ts`, copied unchanged from the bounty kit as the
kit requires; everything under `game/` is original to this entry.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
