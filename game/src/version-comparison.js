// BotArena version comparison.
//
// Run bot version X and version Y against the same three opponents on
// the same seeds, so the only difference in any pair of duels is the
// version under test. The report shows the score difference per opponent
// and lists every order where the result changed between the versions:
// a different winner, or the same winner earning a different profit.

(function (global) {
  'use strict';

  var BA = global.BotArena;

  function outcomeOf(order) {
    if (!order.winnerBot) return 'nobody';
    var bot = BA.findBot(order.winnerBot);
    var label = bot && bot.id === order.winnerBot ? bot.name : order.winnerBot;
    return label + ' +' + order.profit;
  }

  // Orders of two logs, aligned leg by leg and index by index. The two
  // logs share seed and opponent, so their order sequences are identical;
  // only the version bot's bids (and everything downstream) can differ.
  function changedOrders(logX, logY, versionXId, versionYId) {
    var changed = [];
    for (var legIndex = 0; legIndex < 2; legIndex++) {
      var ordersX = logX.legs[legIndex].orders;
      var ordersY = logY.legs[legIndex].orders;
      for (var i = 0; i < ordersX.length; i++) {
        var a = ordersX[i];
        var b = ordersY[i];
        var winnerA = a.winnerBot === versionXId ? 'version' : a.winnerBot ? 'opponent' : 'nobody';
        var winnerB = b.winnerBot === versionYId ? 'version' : b.winnerBot ? 'opponent' : 'nobody';
        if (winnerA !== winnerB || a.profit !== b.profit) {
          changed.push({
            leg: legIndex + 1,
            index: i,
            size: a.size,
            ceiling: a.ceiling,
            before: outcomeOf(a).replace(versionXId, 'X'),
            after: outcomeOf(b).replace(versionYId, 'Y'),
            profitDelta: (winnerB === 'version' ? b.profit : 0) - (winnerA === 'version' ? a.profit : 0),
          });
        }
      }
    }
    return changed;
  }

  function compareVersions(versionX, versionY, opponents, seeds) {
    var perOpponent = opponents.map(function (opponent) {
      var totalX = 0;
      var totalY = 0;
      var againstX = 0;
      var againstY = 0;
      var winsX = 0;
      var winsY = 0;
      var drawsX = 0;
      var drawsY = 0;
      var changed = [];
      seeds.forEach(function (seed) {
        var logX = BA.playDuel(seed, versionX, opponent);
        var logY = BA.playDuel(seed, versionY, opponent);
        totalX += logX.totals.X;
        totalY += logY.totals.X;
        againstX += logX.totals.Y;
        againstY += logY.totals.Y;
        if (logX.result === 'X') winsX += 1;
        if (logX.result === 'draw') drawsX += 1;
        if (logY.result === 'X') winsY += 1;
        if (logY.result === 'draw') drawsY += 1;
        changedOrders(logX, logY, versionX.id, versionY.id).forEach(function (entry) {
          entry.seed = String(seed);
          changed.push(entry);
        });
      });
      return {
        opponentId: opponent.id,
        opponentName: opponent.name,
        duels: seeds.length,
        totalX: totalX,
        totalY: totalY,
        delta: totalY - totalX,
        marginX: totalX - againstX,
        marginY: totalY - againstY,
        recordX: winsX + 'W ' + drawsX + 'D ' + (seeds.length - winsX - drawsX) + 'L',
        recordY: winsY + 'W ' + drawsY + 'D ' + (seeds.length - winsY - drawsY) + 'L',
        changed: changed,
      };
    });
    var grandX = perOpponent.reduce(function (sum, row) { return sum + row.totalX; }, 0);
    var grandY = perOpponent.reduce(function (sum, row) { return sum + row.totalY; }, 0);
    var changedCount = perOpponent.reduce(function (sum, row) { return sum + row.changed.length; }, 0);
    return {
      versionX: versionX.id,
      versionY: versionY.id,
      seeds: seeds.map(String),
      perOpponent: perOpponent,
      grandX: grandX,
      grandY: grandY,
      grandDelta: grandY - grandX,
      changedCount: changedCount,
    };
  }

  BA.changedOrders = changedOrders;
  BA.compareVersions = compareVersions;
})(typeof window !== 'undefined' ? window : globalThis);
