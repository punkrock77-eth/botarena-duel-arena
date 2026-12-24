// BotArena leaderboard: round-robin of all built-in bots.
//
// Each pair meets in both seat orders. A duel already plays its 30
// orders twice with the seats swapped, so the return duel (the other bot
// starting in Seat A, same seed, same orders) is the mirror fixture:
// together they cancel the fixed Seat A tie priority. League points are
// 3 per win and 1 per draw; average score is mean duel total.

(function (global) {
  'use strict';

  var BA = global.BotArena;

  function emptyRow(bot) {
    return {
      botId: bot.id,
      name: bot.name,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
      scoreFor: 0,
      scoreAgainst: 0,
      averageScore: 0,
    };
  }

  function recordDuel(rows, log) {
    var rowX = rows[log.bots.X];
    var rowY = rows[log.bots.Y];
    rowX.played += 1;
    rowY.played += 1;
    rowX.scoreFor += log.totals.X;
    rowX.scoreAgainst += log.totals.Y;
    rowY.scoreFor += log.totals.Y;
    rowY.scoreAgainst += log.totals.X;
    if (log.result === 'X') {
      rowX.wins += 1; rowX.points += 3; rowY.losses += 1;
    } else if (log.result === 'Y') {
      rowY.wins += 1; rowY.points += 3; rowX.losses += 1;
    } else {
      rowX.draws += 1; rowY.draws += 1; rowX.points += 1; rowY.points += 1;
    }
  }

  // Runs the full round-robin on one seed. Deterministic: the same seed
  // always produces the same table, and every duel log is kept so a row
  // can be opened in the replay screen.
  function runRoundRobin(seed, bots) {
    var rows = {};
    bots.forEach(function (bot) { rows[bot.id] = emptyRow(bot); });
    var duels = [];
    for (var i = 0; i < bots.length; i++) {
      for (var j = i + 1; j < bots.length; j++) {
        var home = BA.playDuel(seed, bots[i], bots[j]);
        var away = BA.playDuel(seed, bots[j], bots[i]);
        recordDuel(rows, home);
        recordDuel(rows, away);
        duels.push(home, away);
      }
    }
    var table = bots.map(function (bot) {
      var row = rows[bot.id];
      row.averageScore = row.played ? row.scoreFor / row.played : 0;
      return row;
    });
    table.sort(function (a, b) {
      return b.points - a.points ||
        b.averageScore - a.averageScore ||
        (b.scoreFor - b.scoreAgainst) - (a.scoreFor - a.scoreAgainst) ||
        a.name.localeCompare(b.name);
    });
    return { seed: String(seed), table: table, duels: duels };
  }

  BA.runRoundRobin = runRoundRobin;
})(typeof window !== 'undefined' ? window : globalThis);
