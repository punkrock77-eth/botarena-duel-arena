// BotArena duel engine: sealed-bid delivery orders.
//
// The rules, exactly as the brief states them:
//   - A duel has exactly 30 delivery orders. Each order needs 1 to 5
//     capacity units and pays at most 8 to 28 points (its price ceiling).
//   - Each bot starts each playing with 24 capacity units.
//   - On every order both bots see the order size, the price ceiling and
//     their own remaining capacity, then submit one hidden integer bid,
//     or pass.
//   - A bid is valid only if it is above the bot's cost (3 points per
//     capacity unit), not above the price ceiling, and the bot has
//     enough capacity left. An invalid bid counts as a pass and the log
//     says why.
//   - The lowest valid bid wins the order. On equal bids the fixed seat
//     priority decides: Seat A wins ties, in both playings, always.
//   - The winner spends the capacity and earns its own bid minus cost.
//   - An order with no valid bid goes to nobody.
//   - Every order sequence is played twice with the seats swapped, each
//     playing starting again at 24 capacity. The higher total score
//     over both playings wins the duel; equal totals are a draw.

(function (global) {
  'use strict';

  var BA = global.BotArena;

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;
  var MIN_SIZE = 1;
  var MAX_SIZE = 5;
  var MIN_CEILING = 8;
  var MAX_CEILING = 28;
  var TIE_PRIORITY_SEAT = 'A';

  // The 30 orders for a seed. Size and ceiling are drawn independently,
  // so a big order can carry a ceiling at or below cost: then no bid can
  // be valid and the order goes to nobody, which the replay explains.
  function ordersForSeed(seed) {
    var rng = BA.rngFromSeed('orders:' + String(seed));
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      var size = MIN_SIZE + Math.floor(rng() * (MAX_SIZE - MIN_SIZE + 1));
      var ceiling = MIN_CEILING + Math.floor(rng() * (MAX_CEILING - MIN_CEILING + 1));
      orders.push({ index: i, size: size, ceiling: ceiling, cost: size * COST_PER_UNIT });
    }
    return orders;
  }

  // Why a submitted bid does or does not count. Returns null when valid.
  function bidProblem(bid, order, capacityLeft) {
    if (bid === null || bid === undefined) return 'passed';
    if (typeof bid !== 'number' || !Number.isInteger(bid)) return 'not an integer bid';
    if (order.size > capacityLeft) return 'not enough capacity left';
    if (bid <= order.cost) return 'bid not above cost ' + order.cost;
    if (bid > order.ceiling) return 'bid above ceiling ' + order.ceiling;
    return null;
  }

  // The visible state a bot receives. It holds only what the brief lets
  // a bot see: the order, its own capacity and score, its seat, and the
  // revealed history of earlier orders in this playing. It never holds
  // the opponent's hidden bid or remaining capacity.
  function visibleStateFor(botId, seat, leg, order, capacityLeft, score, history) {
    return {
      botId: botId,
      seat: seat,
      leg: leg,
      orderIndex: order.index,
      ordersTotal: ORDERS_PER_DUEL,
      ordersLeft: ORDERS_PER_DUEL - order.index,
      size: order.size,
      ceiling: order.ceiling,
      costPerUnit: COST_PER_UNIT,
      cost: order.cost,
      capacityLeft: capacityLeft,
      score: score,
      history: history.slice(),
    };
  }

  function askBot(bot, state) {
    try {
      var bid = bot.bid(state);
      return bid === undefined ? null : bid;
    } catch (error) {
      return null;
    }
  }

  // One playing of the 30 orders: seatABot sits in Seat A (tie priority),
  // seatBBot in Seat B. Returns the full order-by-order record.
  function playLeg(seed, leg, seatABot, seatBBot, orders) {
    var capacity = { A: START_CAPACITY, B: START_CAPACITY };
    var score = { A: 0, B: 0 };
    var history = [];
    var records = [];

    orders.forEach(function (order) {
      var stateA = visibleStateFor(seatABot.id, 'A', leg, order, capacity.A, score.A, history);
      var stateB = visibleStateFor(seatBBot.id, 'B', leg, order, capacity.B, score.B, history);
      // Both bids are collected before either is revealed: sealed-bid.
      var bidA = askBot(seatABot, stateA);
      var bidB = askBot(seatBBot, stateB);
      var problemA = bidProblem(bidA, order, capacity.A);
      var problemB = bidProblem(bidB, order, capacity.B);
      var validA = problemA === null;
      var validB = problemB === null;

      var winnerSeat = null;
      var reason;
      if (validA && validB) {
        if (bidA < bidB) {
          winnerSeat = 'A';
          reason = 'Seat A bid lower (' + bidA + ' < ' + bidB + ')';
        } else if (bidB < bidA) {
          winnerSeat = 'B';
          reason = 'Seat B bid lower (' + bidB + ' < ' + bidA + ')';
        } else {
          winnerSeat = TIE_PRIORITY_SEAT;
          reason = 'equal bids at ' + bidA + ': fixed Seat A priority decides';
        }
      } else if (validA) {
        winnerSeat = 'A';
        reason = 'only Seat A bid validly (Seat B ' + problemB + ')';
      } else if (validB) {
        winnerSeat = 'B';
        reason = 'only Seat B bid validly (Seat A ' + problemA + ')';
      } else if (order.ceiling <= order.cost) {
        reason = 'no valid bid exists: ceiling ' + order.ceiling + ' is not above cost ' + order.cost;
      } else {
        reason = 'no valid bid (Seat A ' + problemA + ', Seat B ' + problemB + ')';
      }

      var profit = 0;
      if (winnerSeat) {
        var winningBid = winnerSeat === 'A' ? bidA : bidB;
        profit = winningBid - order.cost;
        capacity[winnerSeat] -= order.size;
        score[winnerSeat] += profit;
      }

      var record = {
        index: order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        bids: { A: bidA, B: bidB },
        valid: { A: validA, B: validB },
        problems: { A: problemA, B: problemB },
        winnerSeat: winnerSeat,
        winnerBot: winnerSeat === 'A' ? seatABot.id : winnerSeat === 'B' ? seatBBot.id : null,
        profit: profit,
        capacityAfter: { A: capacity.A, B: capacity.B },
        scoreAfter: { A: score.A, B: score.B },
        reason: reason,
      };
      records.push(record);
      history.push({
        index: order.index,
        size: order.size,
        ceiling: order.ceiling,
        bids: { A: bidA, B: bidB },
        winnerSeat: winnerSeat,
      });
    });

    return {
      leg: leg,
      seatA: seatABot.id,
      seatB: seatBBot.id,
      orders: records,
      score: { A: score.A, B: score.B },
      capacityLeft: { A: capacity.A, B: capacity.B },
    };
  }

  // A full duel: the same 30 orders twice, seats swapped. botX starts in
  // Seat A, botY in Seat B; in leg 2 they trade seats, so the fixed tie
  // priority helps each of them once.
  function playDuel(seed, botX, botY) {
    var orders = ordersForSeed(seed);
    var leg1 = playLeg(seed, 1, botX, botY, orders);
    var leg2 = playLeg(seed, 2, botY, botX, orders);
    var totalX = leg1.score.A + leg2.score.B;
    var totalY = leg1.score.B + leg2.score.A;
    var log = {
      format: 'botarena-duel-log/v1',
      seed: String(seed),
      tiePrioritySeat: TIE_PRIORITY_SEAT,
      rules: {
        orders: ORDERS_PER_DUEL,
        startCapacity: START_CAPACITY,
        costPerUnit: COST_PER_UNIT,
      },
      bots: { X: botX.id, Y: botY.id },
      legs: [leg1, leg2],
      totals: { X: totalX, Y: totalY },
      winner: totalX > totalY ? botX.id : totalY > totalX ? botY.id : null,
      result: totalX > totalY ? 'X' : totalY > totalX ? 'Y' : 'draw',
    };
    log.hash = duelLogHash(log);
    return log;
  }

  // Canonical JSON: sorted keys, no spaces. One spelling per log, so the
  // hash and the exported file are stable across machines.
  function canonicalJson(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
    var keys = Object.keys(value).sort();
    return '{' + keys.map(function (key) {
      return JSON.stringify(key) + ':' + canonicalJson(value[key]);
    }).join(',') + '}';
  }

  function duelLogHash(log) {
    var copy = {};
    Object.keys(log).forEach(function (key) {
      if (key !== 'hash') copy[key] = log[key];
    });
    return BA.shortHash(canonicalJson(copy));
  }

  // Per-bot summary over a duel log, for the stats strip and tables.
  function summariseBot(log, botId) {
    var won = 0;
    var profit = 0;
    var capacitySpent = 0;
    var passes = 0;
    var invalid = 0;
    log.legs.forEach(function (leg) {
      var seat = leg.seatA === botId ? 'A' : leg.seatB === botId ? 'B' : null;
      if (!seat) return;
      leg.orders.forEach(function (order) {
        if (order.winnerBot === botId) {
          won += 1;
          profit += order.profit;
          capacitySpent += order.size;
        }
        if (order.bids[seat] === null) passes += 1;
        else if (!order.valid[seat]) invalid += 1;
      });
    });
    return {
      botId: botId,
      ordersWon: won,
      profit: profit,
      capacitySpent: capacitySpent,
      profitPerUnit: capacitySpent ? profit / capacitySpent : 0,
      passes: passes,
      invalidBids: invalid,
    };
  }

  BA.RULES = {
    ordersPerDuel: ORDERS_PER_DUEL,
    startCapacity: START_CAPACITY,
    costPerUnit: COST_PER_UNIT,
    minSize: MIN_SIZE,
    maxSize: MAX_SIZE,
    minCeiling: MIN_CEILING,
    maxCeiling: MAX_CEILING,
    tiePrioritySeat: TIE_PRIORITY_SEAT,
  };
  BA.ordersForSeed = ordersForSeed;
  BA.bidProblem = bidProblem;
  BA.playLeg = playLeg;
  BA.playDuel = playDuel;
  BA.canonicalJson = canonicalJson;
  BA.duelLogHash = duelLogHash;
  BA.summariseBot = summariseBot;
})(typeof window !== 'undefined' ? window : globalThis);
