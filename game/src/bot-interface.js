// BotArena developer interface: what a bot is, and how to add one.
//
// A bot is a JavaScript object with a bid function:
//
//   const myBot = {
//     id: 'my-bot',              // stable, lowercase, used in logs
//     name: 'My Bot',            // shown in the arena
//     blurb: 'One line on how it bids.',
//     bid(state) {               // returns an integer bid, or null
//       if (state.size > state.capacityLeft) return null;
//       return state.cost + 1;   // the cheapest bid that can win
//     },
//   };
//
// state holds only what a bot may see on an order:
//   seat           'A' or 'B' (Seat A wins equal bids, always)
//   leg            1 or 2 (the second playing swaps the seats)
//   orderIndex     0..29, ordersLeft counts down from 30
//   size           capacity units this order needs, 1..5
//   ceiling        most this order pays, 8..28 points
//   cost           3 * size; a valid bid is above cost, at most ceiling
//   capacityLeft   your own remaining capacity (starts at 24 per leg)
//   score          your own running profit in this leg
//   history        revealed earlier orders of this leg, bids included
//
// A bid that is not an integer, not above cost, above the ceiling, or
// larger than your capacity counts as a pass, and the log says why.
// Bots must be deterministic: no Math.random, no clock. Use
// BotArena.drawFor(...) for seeded pseudo-random choices.

(function (global) {
  'use strict';

  var BA = global.BotArena;

  var BOT_INTERFACE_EXAMPLE = [
    'const myBot = {',
    "  id: 'my-bot',",
    "  name: 'My Bot',",
    "  blurb: 'Bids cost + 2 while capacity is plentiful.',",
    '  bid(state) {',
    '    if (state.size > state.capacityLeft) return null;',
    '    if (state.ceiling - state.cost < 2) return null;',
    '    return state.cost + 2;',
    '  },',
    '};',
    'BotArena.registerBot(myBot);',
  ].join('\n');

  var customBots = [];

  // Checks a bot object against the interface. Returns a list of
  // problems; an empty list means the bot can enter the arena.
  function validateBot(bot) {
    var problems = [];
    if (!bot || typeof bot !== 'object') return ['bot is not an object'];
    if (typeof bot.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(bot.id)) {
      problems.push('id must be lowercase letters, digits and dashes');
    }
    if (typeof bot.name !== 'string' || !bot.name.trim()) problems.push('name is missing');
    if (typeof bot.bid !== 'function') problems.push('bid(state) function is missing');
    if (problems.length) return problems;
    // Probe the bot on three visible states: it must answer with an
    // integer or null, and the same answer twice (determinism).
    var probes = [
      { size: 2, ceiling: 20, cost: 6, capacityLeft: 24 },
      { size: 5, ceiling: 9, cost: 15, capacityLeft: 24 },
      { size: 1, ceiling: 8, cost: 3, capacityLeft: 0 },
    ];
    probes.forEach(function (probe, i) {
      var state = {
        botId: bot.id, seat: 'A', leg: 1, orderIndex: i,
        ordersTotal: 30, ordersLeft: 30 - i, size: probe.size,
        ceiling: probe.ceiling, costPerUnit: 3, cost: probe.cost,
        capacityLeft: probe.capacityLeft, score: 0, history: [],
      };
      var first;
      var second;
      try {
        first = bot.bid(state);
        second = bot.bid(state);
      } catch (error) {
        problems.push('bid() threw on probe ' + (i + 1) + ': ' + error.message);
        return;
      }
      if (first !== second) problems.push('bid() is not deterministic on probe ' + (i + 1));
      if (first !== null && first !== undefined && !Number.isInteger(first)) {
        problems.push('bid() returned a non-integer on probe ' + (i + 1));
      }
    });
    return problems;
  }

  // Adds a validated bot to the arena's bot list for this page session.
  function registerBot(bot) {
    var problems = validateBot(bot);
    if (problems.length) return { ok: false, problems: problems };
    var existing = BA.allBots().some(function (other) { return other.id === bot.id; });
    if (existing) return { ok: false, problems: ['a bot with id ' + bot.id + ' already exists'] };
    customBots.push({
      id: bot.id,
      name: bot.name,
      blurb: bot.blurb || 'Custom bot.',
      bid: bot.bid,
    });
    return { ok: true, problems: [] };
  }

  // A parameterised bot from the developer page sliders, for people who
  // want to test a bidding idea without writing code: bid a chosen share
  // of the room above cost, pass below a profit-per-unit floor, and get
  // keener when capacity would otherwise go unused late in the leg.
  function makeSliderBot(options) {
    var share = options.share;
    var floorPerUnit = options.floorPerUnit;
    var lateDump = options.lateDump;
    return {
      id: options.id,
      name: options.name,
      blurb: 'Slider bot: ' + Math.round(share * 100) + '% of room, floor ' +
        floorPerUnit.toFixed(1) + '/unit' + (lateDump ? ', late dump on.' : '.'),
      bid: function bidSliderBot(state) {
        var room = state.ceiling - state.cost;
        if (state.size > state.capacityLeft || room < 1) return null;
        var effectiveShare = share;
        if (lateDump && state.ordersLeft <= 5) effectiveShare = Math.min(share, 0.08);
        if (room / state.size < floorPerUnit && !(lateDump && state.ordersLeft <= 5)) return null;
        var bid = state.cost + Math.max(1, Math.floor(room * effectiveShare));
        return Math.min(state.ceiling, bid);
      },
    };
  }

  function allBots() {
    return BA.referenceBots.concat(customBots);
  }

  function findBot(id) {
    var bots = allBots();
    for (var i = 0; i < bots.length; i++) {
      if (bots[i].id === id) return bots[i];
    }
    return bots[0];
  }

  BA.BOT_INTERFACE_EXAMPLE = BOT_INTERFACE_EXAMPLE;
  BA.validateBot = validateBot;
  BA.registerBot = registerBot;
  BA.makeSliderBot = makeSliderBot;
  BA.allBots = allBots;
  BA.findBot = findBot;
})(typeof window !== 'undefined' ? window : globalThis);
