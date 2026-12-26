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

  // ---- The pro desk ------------------------------------------------------
  // Three bots built the way a professional scalping / market-making desk
  // on a large exchange thinks, translated into this sealed-bid duel:
  // capacity is inventory, the ceiling is the best price the tape will
  // pay, the opponent's revealed bids are the tape, and a win is a fill.
  // Nothing here reads anything the brief hides: the opponent's spent
  // capacity is inferred from revealed winners, exactly as a desk infers
  // a counterparty's inventory from prints.

  function medianOf(values) {
    if (!values.length) return null;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    return sorted[Math.floor(sorted.length / 2)];
  }

  // Shadow price of one capacity unit: what the marginal unit of
  // inventory is expected to earn later. It rises when inventory is
  // scarce against the flow still coming and collapses into liquidation
  // near the close, when unused capacity is worth nothing.
  function shadowPricePerUnit(state, base, curve, lateFactor) {
    var abundance = state.capacityLeft / Math.max(1, state.ordersLeft * 3);
    var lambda = base * Math.pow(0.3 / Math.max(0.05, abundance), curve);
    lambda = Math.min(3.8, Math.max(0.35, lambda));
    if (state.ordersLeft <= 5) lambda *= lateFactor;
    if (state.ordersLeft <= 2) lambda *= 0.45;
    return lambda;
  }

  // Read the tape: the opponent's revealed bids, passes and spent
  // capacity. Two pricing models are fitted to their fills — profit per
  // unit (a margin desk) and share of the room (a shading desk) — and
  // the model that explains their tape better prices the next order.
  function readOpponentTape(state) {
    var oppSeat = state.seat === 'A' ? 'B' : 'A';
    var bids = [];
    var passRoomPerUnit = [];
    var oppSpent = 0;
    state.history.forEach(function (h) {
      var cost = 3 * h.size;
      var bid = h.bids[oppSeat];
      if (h.winnerSeat === oppSeat) oppSpent += h.size;
      if (Number.isInteger(bid) && bid > cost && bid <= h.ceiling) {
        bids.push({ size: h.size, room: h.ceiling - cost, profit: bid - cost });
      } else {
        passRoomPerUnit.push((h.ceiling - cost) / h.size);
      }
    });
    return { bids: bids, passRoomPerUnit: passRoomPerUnit, oppCapacityLeft: 24 - oppSpent };
  }

  function predictedOpponentProfit(state, tape) {
    var medPerUnit = medianOf(tape.bids.map(function (b) { return b.profit / b.size; }));
    var medShare = medianOf(tape.bids.map(function (b) { return b.profit / Math.max(1, b.room); }));
    var errPerUnit = 0;
    var errShare = 0;
    tape.bids.forEach(function (b) {
      errPerUnit += Math.abs(b.profit - medPerUnit * b.size);
      errShare += Math.abs(b.profit - medShare * b.room);
    });
    return errPerUnit <= errShare ? medPerUnit * state.size : medShare * room(state);
  }

  // Skalp, the flagship scalper. Reservation price from the inventory
  // shadow price; anti-adverse-selection from the tape: undercut the
  // predicted counterparty fill by the minimum increment (Seat A needs
  // no increment, it wins ties), refuse fills priced under the
  // reservation line, and quote the full ceiling when the counterparty
  // is out of inventory or their tape says they pass this kind of order
  // — a sole valid bid is paid its own price, so that quote is free.
  var skalp = {
    id: 'skalp',
    name: 'Skalp',
    blurb: 'Pro scalper: tape-reading undercut, inventory shadow price, ceiling quote vs a spent counterparty.',
    bid: function bidSkalp(state) {
      if (!canBid(state)) return null;
      var lambda = shadowPricePerUnit(state, 2.8, 0.25, 0.6);
      var floorProfit = Math.max(1, Math.ceil(state.size * lambda));
      var tape = readOpponentTape(state);
      if (tape.oppCapacityLeft < state.size) {
        return room(state) >= floorProfit || state.ordersLeft <= 5 ? state.ceiling : null;
      }
      if (tape.bids.length < 3) {
        // Opening book: no tape yet, demand a professional spread.
        if (room(state) / state.size < 2.8) return null;
        return clampBid(state, state.cost + Math.max(floorProfit, Math.ceil(state.size * 2.8)));
      }
      var minBidRoomPerUnit = Math.min.apply(null, tape.bids.map(function (b) { return b.room / b.size; }));
      var maxPassRoomPerUnit = tape.passRoomPerUnit.length
        ? Math.max.apply(null, tape.passRoomPerUnit) : -1;
      var opponentLikelyBids = room(state) / state.size >= Math.min(minBidRoomPerUnit, maxPassRoomPerUnit + 0.4);
      if (!opponentLikelyBids) {
        return room(state) >= floorProfit ? state.ceiling : null;
      }
      var predicted = state.cost + predictedOpponentProfit(state, tape);
      var target = Math.floor(predicted) - (state.seat === 'B' ? 1 : 0);
      if (target - state.cost >= floorProfit * 0.7) return clampBid(state, target);
      // Denial fill: a fat order the counterparty would harvest, taken
      // thinner only while we are long inventory.
      var abundance = state.capacityLeft / Math.max(1, state.ordersLeft * 3);
      if (room(state) / state.size >= 3.2 && abundance > 0.45 && target > state.cost) {
        return clampBid(state, target);
      }
      return null;
    },
  };

  // Maker, the market maker. No counterparty model: one reservation
  // quote, skewed by inventory. Long inventory quotes keen to turn it
  // over; short inventory quotes wide and lets flow pass. The spread
  // widens with the volatility of ceiling quality on the tape, and a
  // per-order risk cap refuses to commit most of the book to one fill
  // unless the edge is fat.
  var maker = {
    id: 'maker',
    name: 'Maker',
    blurb: 'Market maker: inventory-skewed reservation quote, volatility spread, per-order risk cap.',
    bid: function bidMaker(state) {
      if (!canBid(state)) return null;
      var qualities = state.history.map(function (h) { return (h.ceiling - 3 * h.size) / h.size; });
      var volatility = 0;
      if (qualities.length >= 4) {
        var mean = qualities.reduce(function (a, b) { return a + b; }, 0) / qualities.length;
        volatility = Math.sqrt(qualities.reduce(function (a, b) {
          return a + (b - mean) * (b - mean);
        }, 0) / qualities.length);
      }
      var lambda = shadowPricePerUnit(state, 2.35, 0.55, 0.5) + 0.22 * volatility;
      var tape = readOpponentTape(state);
      if (tape.oppCapacityLeft < state.size) {
        return room(state) >= Math.ceil(state.size * lambda) || state.ordersLeft <= 5
          ? state.ceiling : null;
      }
      if (state.size > state.capacityLeft * 0.45 && room(state) / state.size < 3.4) return null;
      var quoteProfit = Math.ceil(state.size * lambda);
      if (room(state) < quoteProfit) return null;
      return clampBid(state, state.cost + quoteProfit);
    },
  };

  // Regime, the regime-switching scalper. It classifies the tape:
  // rich ceilings arriving in a run are momentum, so it shades up and
  // lets the run come to it; a poor run is mean reversion due, so it
  // bids keen on anything fair before quality returns. Opponent
  // aggression (their average demanded profit per unit) tightens or
  // loosens the quote, and a drawdown guard — capacity spent faster
  // than the clock — forces a defensive spread.
  var regime = {
    id: 'regime',
    name: 'Regime',
    blurb: 'Regime scalper: momentum/mean-reversion switch, aggression read, drawdown guard.',
    bid: function bidRegime(state) {
      if (!canBid(state)) return null;
      var recent = state.history.slice(-6);
      var quality = recent.length
        ? recent.reduce(function (a, h) { return a + (h.ceiling - 3 * h.size) / h.size; }, 0) / recent.length
        : 2;
      var lambda = shadowPricePerUnit(state, 2.5, 0.4, 0.55);
      if (quality > 2.6) lambda *= 1.18;       // momentum: rich flow, shade up
      else if (quality < 1.2) lambda *= 0.82;  // mean reversion due: bid keen
      var tape = readOpponentTape(state);
      if (tape.oppCapacityLeft < state.size) {
        return room(state) >= Math.ceil(state.size * lambda) || state.ordersLeft <= 5
          ? state.ceiling : null;
      }
      if (tape.bids.length >= 3) {
        var aggression = medianOf(tape.bids.map(function (b) { return b.profit / b.size; }));
        if (aggression < 1) lambda *= 0.8;        // aggressive counterparty: compete or starve
        else if (aggression > 2.6) lambda *= 1.1; // passive counterparty: keep the spread
      }
      var spentShare = (24 - state.capacityLeft) / 24;
      var clockShare = state.orderIndex / 30;
      if (spentShare > clockShare + 0.3) lambda *= 1.3; // drawdown guard
      var floorProfit = Math.max(1, Math.ceil(state.size * lambda));
      if (room(state) < floorProfit) return null;
      if (tape.bids.length >= 3) {
        var predicted = state.cost + predictedOpponentProfit(state, tape);
        var undercut = Math.floor(predicted) - (state.seat === 'B' ? 1 : 0);
        if (undercut - state.cost >= floorProfit) return clampBid(state, undercut);
      }
      return clampBid(state, state.cost + floorProfit);
    },
  };

  var referenceBots = [skalp, maker, regime, sprint, marge, taktikV1, taktikV2, zufallFix, sniper];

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
