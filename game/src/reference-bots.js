// BotArena reference bots: deterministic, shipped with the app.
//
// Every bot is a plain object { id, name, blurb, bid(state) }. bid returns
// an integer bid or null to pass. The state holds only what a bot may see
// (see duel-engine.js). No bot reads the clock or Math.random, so a duel
// replays bit for bit from its seed.

(function (global) {
  'use strict';

  var BA = global.BotArena;

  function room(state) {
    return state.ceiling - state.cost;
  }

  function canBid(state) {
    return state.size <= state.capacityLeft && room(state) >= 1;
  }

  function clampBid(state, bid) {
    if (!canBid(state)) return null;
    return Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(bid)));
  }

  // Sprint bids the minimum that can win: cost + 1. It takes almost every
  // order it can carry and burns its 24 capacity early, which is exactly
  // the volume strategy the brief names.
  var sprint = {
    id: 'sprint',
    name: 'Sprint',
    blurb: 'Bids cost + 1 to win volume; spends capacity fast.',
    bid: function bidSprint(state) {
      return clampBid(state, state.cost + 1);
    },
  };

  // Marge bids for margin: it wants about 3 points of profit per
  // capacity unit and passes when the ceiling cannot pay that. It wins
  // fewer orders, but each one is worth carrying.
  var marge = {
    id: 'marge',
    name: 'Marge',
    blurb: 'Bids for margin, about 3 profit per unit, or passes.',
    bid: function bidMarge(state) {
      var wanted = Math.ceil(state.size * 3.0);
      if (room(state) < wanted) return null;
      return clampBid(state, state.cost + wanted);
    },
  };

  // Taktik adapts to remaining capacity and orders left. Early, with
  // plenty of capacity per remaining order, it bids keenly; when capacity
  // is scarce relative to the orders still coming, it shades up and only
  // spends on ceilings that pay well per unit. Version 1 is the baseline
  // the version-comparison screen measures version 2 against.
  function taktikBid(state, tuning) {
    if (!canBid(state)) return null;
    var expectedDemand = state.ordersLeft * 3; // average order size is 3
    var abundance = state.capacityLeft / Math.max(1, expectedDemand);
    var profitPerUnitAtCeiling = room(state) / state.size;
    var lateGame = state.ordersLeft <= 6;
    var share;
    if (lateGame && state.capacityLeft >= state.size) {
      share = tuning.lateShare; // unused capacity is worth nothing at the end
    } else if (abundance > 0.55) {
      share = tuning.keenShare;
    } else if (abundance > 0.32) {
      share = tuning.midShare;
    } else {
      share = tuning.scarceShare;
      if (profitPerUnitAtCeiling < tuning.scarceFloorPerUnit) return null;
    }
    return clampBid(state, state.cost + Math.max(1, Math.floor(room(state) * share)));
  }

  var taktikV1 = {
    id: 'taktik-v1',
    name: 'Taktik v1',
    blurb: 'Adapts its shade to capacity left versus orders left.',
    bid: function bidTaktikV1(state) {
      return taktikBid(state, {
        keenShare: 0.3,
        midShare: 0.42,
        scarceShare: 0.55,
        lateShare: 0.18,
        scarceFloorPerUnit: 1.2,
      });
    },
  };

  // Taktik v2 is the tuned successor: it shades higher instead of
  // burning capacity on cheap wins, is pickier when scarce, and dumps
  // leftover capacity harder in the last orders. Same interface,
  // different numbers — built for version comparison.
  var taktikV2 = {
    id: 'taktik-v2',
    name: 'Taktik v2',
    blurb: 'Tuned Taktik: shades higher, pickier scarce, dumps late.',
    bid: function bidTaktikV2(state) {
      return taktikBid(state, {
        keenShare: 0.38,
        midShare: 0.5,
        scarceShare: 0.62,
        lateShare: 0.12,
        scarceFloorPerUnit: 1.8,
      });
    },
  };

  // Zufall-fix is seeded pseudo-random: its draw is a hash of the seed
  // context the arena passes through history length and order index, so
  // it is random-looking but perfectly replayable. It bids a random share
  // of the room above cost and sometimes passes.
  var zufallFix = {
    id: 'zufall-fix',
    name: 'Zufall-fix',
    blurb: 'Seeded pseudo-random share of the room; replayable.',
    bid: function bidZufallFix(state) {
      if (!canBid(state)) return null;
      var draw = BA.drawFor('zufall-fix', state.leg, state.orderIndex, state.size, state.ceiling, state.capacityLeft, state.score);
      if (draw < 0.12) return null;
      var share = 0.08 + draw * 0.72;
      return clampBid(state, state.cost + Math.max(1, Math.floor(room(state) * share)));
    },
  };

  // Sniper waits: it only bids when the ceiling pays at least 3.4 profit
  // per unit, then bids just under that line. Against Sprint it starves;
  // against Marge it steals the fat orders.
  var sniper = {
    id: 'sniper',
    name: 'Sniper',
    blurb: 'Only bids on fat ceilings, 3.4+ profit per unit.',
    bid: function bidSniper(state) {
      if (!canBid(state)) return null;
      if (room(state) / state.size < 3.4) return null;
      return clampBid(state, state.cost + Math.ceil(state.size * 3.0));
    },
  };

  var referenceBots = [sprint, marge, taktikV1, taktikV2, zufallFix, sniper];

  function botById(id) {
    for (var i = 0; i < referenceBots.length; i++) {
      if (referenceBots[i].id === id) return referenceBots[i];
    }
    return null;
  }

  BA.referenceBots = referenceBots;
  BA.botById = botById;
  BA.clampBid = clampBid;
})(typeof window !== 'undefined' ? window : globalThis);
