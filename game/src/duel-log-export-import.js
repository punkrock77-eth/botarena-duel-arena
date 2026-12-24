// BotArena duel log export and import.
//
// A duel log is the whole record of a duel: seed, both bots, both legs,
// every order with both sealed bids revealed, capacity and score after
// each order, why each order was won or lost, the totals, and a short
// hash of everything else. Export writes it as JSON; import reads it
// back, checks its shape, and recomputes the hash so a tampered or
// truncated log is caught before it is replayed.

(function (global) {
  'use strict';

  var BA = global.BotArena;

  function exportDuelLogJson(log) {
    return JSON.stringify(log, null, 2);
  }

  function downloadDuelLog(log) {
    var blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'botarena-duel-' + log.seed + '-' + log.hash + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
  }

  function isNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  // Parses and validates an imported duel log. Returns { log } on success
  // or { error } with a plain-language reason. The hash is recomputed
  // from the log's own contents and must match the stored hash.
  function importDuelLogJson(text) {
    var log;
    try {
      log = JSON.parse(text);
    } catch (error) {
      return { error: 'not valid JSON: ' + error.message };
    }
    if (!log || typeof log !== 'object') return { error: 'log is not an object' };
    if (log.format !== 'botarena-duel-log/v1') {
      return { error: 'format must be botarena-duel-log/v1' };
    }
    if (typeof log.seed !== 'string' || !log.seed) return { error: 'seed is missing' };
    if (!log.bots || typeof log.bots.X !== 'string' || typeof log.bots.Y !== 'string') {
      return { error: 'bots X and Y are missing' };
    }
    if (!Array.isArray(log.legs) || log.legs.length !== 2) {
      return { error: 'a duel log has exactly two legs (seats swapped)' };
    }
    for (var legIndex = 0; legIndex < 2; legIndex++) {
      var leg = log.legs[legIndex];
      if (!Array.isArray(leg.orders) || leg.orders.length !== BA.RULES.ordersPerDuel) {
        return { error: 'leg ' + (legIndex + 1) + ' must hold 30 orders' };
      }
      for (var i = 0; i < leg.orders.length; i++) {
        var order = leg.orders[i];
        if (!isNumber(order.size) || !isNumber(order.ceiling) || !order.bids ||
            !order.capacityAfter || !order.scoreAfter) {
          return { error: 'leg ' + (legIndex + 1) + ' order ' + (i + 1) + ' is incomplete' };
        }
      }
    }
    if (!log.totals || !isNumber(log.totals.X) || !isNumber(log.totals.Y)) {
      return { error: 'totals are missing' };
    }
    var recomputed = BA.duelLogHash(log);
    if (log.hash !== recomputed) {
      return { error: 'hash mismatch: log says ' + log.hash + ', contents hash to ' + recomputed };
    }
    return { log: log };
  }

  // Replays an imported log against the engine: same seed, same two bots
  // (when both are known here) must reproduce the identical hash.
  function verifyDuelLog(log) {
    var botX = BA.findBot(log.bots.X);
    var botY = BA.findBot(log.bots.Y);
    if (!botX || botX.id !== log.bots.X || !botY || botY.id !== log.bots.Y) {
      return { ok: false, note: 'one of the bots is not in this arena, so only the hash was checked' };
    }
    var replayed = BA.playDuel(log.seed, botX, botY);
    return {
      ok: replayed.hash === log.hash,
      note: replayed.hash === log.hash
        ? 'replayed from seed ' + log.seed + ': identical log, hash ' + log.hash
        : 'replay hash ' + replayed.hash + ' differs from imported ' + log.hash,
    };
  }

  BA.exportDuelLogJson = exportDuelLogJson;
  BA.downloadDuelLog = downloadDuelLog;
  BA.importDuelLogJson = importDuelLogJson;
  BA.verifyDuelLog = verifyDuelLog;
})(typeof window !== 'undefined' ? window : globalThis);
