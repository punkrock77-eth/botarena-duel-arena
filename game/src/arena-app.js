// BotArena app: the five screens, all driven by the real duel engine.
//
// Arena (live duel, play/pause/step), Replay (any seed, step through
// every order with the reason it was won or lost), Leaderboard
// (round-robin), Version comparison (same opponents, same seeds), and
// Developer (bot interface, slider bot lab, duel log export/import).
// Nothing here hard-codes a result: every number on screen comes from
// BotArena.playDuel / runRoundRobin / compareVersions on the seed shown.

(function () {
  'use strict';

  var BA = window.BotArena;
  var $ = function (id) { return document.getElementById(id); };

  var params = new URLSearchParams(window.location.search);

  var state = {
    screen: params.get('screen') || 'arena',
    arenaLog: null,
    arenaStep: 0, // global order index 0..59 across both legs
    playing: false,
    timer: null,
    replayLog: null,
    replayStep: 0,
  };

  function botOptions(select, selectedId) {
    select.innerHTML = '';
    BA.allBots().forEach(function (bot) {
      var option = document.createElement('option');
      option.value = bot.id;
      option.textContent = bot.name;
      if (bot.id === selectedId) option.selected = true;
      select.appendChild(option);
    });
  }

  function refreshBotSelects() {
    botOptions($('arena-bot-x'), $('arena-bot-x').value || 'skalp');
    botOptions($('arena-bot-y'), $('arena-bot-y').value || 'marge');
    botOptions($('replay-bot-x'), $('replay-bot-x').value || 'skalp');
    botOptions($('replay-bot-y'), $('replay-bot-y').value || 'marge');
    botOptions($('compare-x'), $('compare-x').value || 'taktik-v2');
    botOptions($('compare-y'), $('compare-y').value || 'skalp');
  }

  function showScreen(name) {
    state.screen = name;
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.classList.toggle('is-active', tab.dataset.screen === name);
    });
    document.querySelectorAll('.screen').forEach(function (screen) {
      screen.classList.toggle('is-active', screen.id === 'screen-' + name);
    });
    if (name !== 'arena') stopPlaying();
  }

  // ---- shared rendering helpers -------------------------------------------

  function legAndOrder(log, globalStep) {
    var legIndex = globalStep < 30 ? 0 : 1;
    return { leg: log.legs[legIndex], order: log.legs[legIndex].orders[globalStep % 30], legIndex: legIndex };
  }

  function bidText(bid) {
    return bid === null ? 'PASS' : String(bid);
  }

  function pipsHtml(capacityLeft) {
    var html = '';
    for (var i = 0; i < BA.RULES.startCapacity; i++) {
      html += '<span class="pip ' + (i < capacityLeft ? 'on' : 'spent') + '"></span>';
    }
    return html;
  }

  function botName(id) {
    return BA.findBot(id).name;
  }

  // Running totals per bot identity up to a global step (inclusive).
  function runningTotals(log, globalStep) {
    var totals = { X: 0, Y: 0 };
    for (var legIndex = 0; legIndex < 2; legIndex++) {
      var leg = log.legs[legIndex];
      var upTo = globalStep - legIndex * 30;
      if (upTo < 0) break;
      var order = leg.orders[Math.min(29, upTo)];
      var seatX = leg.seatA === log.bots.X ? 'A' : 'B';
      var seatY = seatX === 'A' ? 'B' : 'A';
      totals.X += order.scoreAfter[seatX];
      totals.Y += order.scoreAfter[seatY];
    }
    return totals;
  }

  // ---- Arena ---------------------------------------------------------------

  function newArenaDuel(step) {
    var botX = BA.findBot($('arena-bot-x').value);
    var botY = BA.findBot($('arena-bot-y').value);
    var seed = $('arena-seed').value.trim() || '42';
    state.arenaLog = BA.playDuel(seed, botX, botY);
    state.arenaStep = Math.max(0, Math.min(59, step || 0));
    renderArena();
  }

  function renderArena() {
    var log = state.arenaLog;
    if (!log) return;
    var found = legAndOrder(log, state.arenaStep);
    var leg = found.leg;
    var order = found.order;
    var botA = BA.findBot(leg.seatA);
    var botB = BA.findBot(leg.seatB);

    $('arena-seed-label').textContent = log.seed;
    $('arena-hash').textContent = log.hash;
    $('arena-leg-label').textContent = 'Leg ' + leg.leg + ' of 2' +
      (leg.leg === 2 ? ' · seats swapped' : '');
    $('arena-order-label').textContent = 'Order ' + (order.index + 1) + ' of 30';
    $('arena-verdict').textContent = state.arenaStep === 59
      ? (log.winner ? botName(log.winner) + ' wins ' + log.totals.X + '–' + log.totals.Y
                    : 'Draw ' + log.totals.X + '–' + log.totals.Y)
      : '';

    renderBotCard('a', botA, order, 'A');
    renderBotCard('b', botB, order, 'B');
    $('card-a').classList.toggle('is-winner', order.winnerSeat === 'A');
    $('card-b').classList.toggle('is-winner', order.winnerSeat === 'B');

    $('order-size').textContent = order.size;
    $('order-detail').textContent = 'capacity unit' + (order.size === 1 ? '' : 's') +
      ' · leg ' + leg.leg + ', order ' + (order.index + 1);
    $('order-ceiling').textContent = order.ceiling;
    $('order-cost').textContent = order.cost;
    $('order-room').textContent = order.ceiling - order.cost;
    $('order-why').textContent = order.winnerSeat
      ? botName(order.winnerBot) + ' takes it, +' + order.profit + ' profit — ' + order.reason + '.'
      : 'Nobody takes it — ' + order.reason + '.';

    renderQueue(log);
    renderChart(log);
    var totals = runningTotals(log, state.arenaStep);
    $('arena-totals').innerHTML =
      'Running total: <strong>' + botName(log.bots.X) + '</strong> ' +
      '<span class="mono">' + totals.X + '</span> · <strong>' + botName(log.bots.Y) +
      '</strong> <span class="mono">' + totals.Y + '</span>' +
      (state.arenaStep === 59 ? ' · final' : ' · leg scores reset capacity to 24 in leg 2');
    $('legend-a').textContent = botName(log.bots.X) + ' (Bot X)';
    $('legend-b').textContent = botName(log.bots.Y) + ' (Bot Y)';
  }

  function renderBotCard(side, bot, order, seat) {
    $('name-' + side).textContent = bot.name;
    $('blurb-' + side).textContent = bot.blurb;
    var bid = order.bids[seat];
    var bidEl = $('bid-' + side);
    bidEl.textContent = bidText(bid);
    bidEl.classList.toggle('pass', bid === null);
    $('score-' + side).textContent = order.scoreAfter[seat];
    $('cap-' + side).textContent = order.capacityAfter[seat];
    $('pips-' + side).innerHTML = pipsHtml(order.capacityAfter[seat]);
    var bar = $('bar-' + side);
    bar.style.width = bid === null ? '0%' : Math.round((bid / order.ceiling) * 100) + '%';
    $('cost-mark-' + side).style.left = Math.round((order.cost / order.ceiling) * 100) + '%';
    var note = $('note-' + side);
    if (order.winnerSeat === seat) {
      note.innerHTML = '<strong>Wins order · +' + order.profit + ' profit</strong> · spends ' +
        order.size + ' capacity';
    } else if (bid === null) {
      note.textContent = 'Passed on this order';
    } else if (!order.valid[seat]) {
      note.textContent = 'Invalid bid: ' + order.problems[seat] + ' — counts as a pass';
    } else {
      note.textContent = order.bids.A === order.bids.B
        ? 'Valid bid, equal — Seat A tie priority decides'
        : 'Valid bid, beaten by the lower bid';
    }
  }

  function renderQueue(log) {
    var html = '';
    log.legs.forEach(function (leg, legIndex) {
      leg.orders.forEach(function (order) {
        var globalStep = legIndex * 30 + order.index;
        var cls = 'qcell' + (legIndex === 1 ? ' leg2' : '') +
          (globalStep === state.arenaStep ? ' current' : '') +
          (order.winnerSeat === 'A' ? ' won-a' : order.winnerSeat === 'B' ? ' won-b' : ' won-none');
        html += '<button type="button" class="' + cls + '" data-step="' + globalStep +
          '" title="Leg ' + leg.leg + ' order ' + (order.index + 1) + ': ' + order.reason + '">' +
          '<b>' + order.size + '</b>' + order.ceiling + '</button>';
      });
    });
    $('order-queue').innerHTML = html;
    $('order-queue').querySelectorAll('.qcell').forEach(function (cell) {
      cell.addEventListener('click', function () {
        stopPlaying();
        state.arenaStep = Number(cell.dataset.step);
        renderArena();
      });
    });
  }

  function renderChart(log) {
    var width = 560;
    var height = 118;
    var pad = 26;
    var seriesX = [0];
    var seriesY = [0];
    var totalX = 0;
    var totalY = 0;
    log.legs.forEach(function (leg) {
      var seatX = leg.seatA === log.bots.X ? 'A' : 'B';
      var seatY = seatX === 'A' ? 'B' : 'A';
      var baseX = totalX;
      var baseY = totalY;
      leg.orders.forEach(function (order) {
        seriesX.push(baseX + order.scoreAfter[seatX]);
        seriesY.push(baseY + order.scoreAfter[seatY]);
      });
      totalX = seriesX[seriesX.length - 1];
      totalY = seriesY[seriesY.length - 1];
    });
    var max = Math.max.apply(null, seriesX.concat(seriesY).concat([10]));
    function points(series) {
      return series.map(function (value, i) {
        var x = pad + (i / 60) * (width - pad * 2);
        var y = height - 18 - (value / max) * (height - 42);
        return x.toFixed(1) + ',' + y.toFixed(1);
      }).join(' ');
    }
    var cursorX = pad + ((state.arenaStep + 1) / 60) * (width - pad * 2);
    $('score-chart').innerHTML =
      '<line x1="' + pad + '" y1="' + (height - 18) + '" x2="' + (width - pad) + '" y2="' + (height - 18) + '" stroke="#243444"/>' +
      '<line x1="' + (pad + (30 / 60) * (width - pad * 2)) + '" y1="10" x2="' + (pad + (30 / 60) * (width - pad * 2)) + '" y2="' + (height - 18) + '" stroke="#243444" stroke-dasharray="4 4"/>' +
      '<text x="' + (pad + (30 / 60) * (width - pad * 2) + 5) + '" y="20" fill="#93a4b3" font-size="11">leg 2 · seats swap</text>' +
      '<polyline points="' + points(seriesX) + '" fill="none" stroke="#ffb020" stroke-width="3" stroke-linejoin="round"/>' +
      '<polyline points="' + points(seriesY) + '" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-linejoin="round"/>' +
      '<line x1="' + cursorX + '" y1="10" x2="' + cursorX + '" y2="' + (height - 18) + '" stroke="#e8eef4" stroke-width="1.5"/>' +
      '<text x="' + pad + '" y="20" fill="#93a4b3" font-size="11">max ' + max + '</text>';
  }

  function stopPlaying() {
    state.playing = false;
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    $('arena-play').textContent = '▶ Play';
  }

  function togglePlaying() {
    if (state.playing) { stopPlaying(); return; }
    if (state.arenaStep >= 59) state.arenaStep = 0;
    state.playing = true;
    $('arena-play').textContent = '⏸ Pause';
    state.timer = setInterval(function () {
      if (state.arenaStep >= 59) { stopPlaying(); return; }
      state.arenaStep += 1;
      renderArena();
      if (state.arenaStep >= 59) stopPlaying();
    }, Number($('arena-speed').value));
    renderArena();
  }

  // ---- Replay --------------------------------------------------------------

  function openReplay(step) {
    var botX = BA.findBot($('replay-bot-x').value);
    var botY = BA.findBot($('replay-bot-y').value);
    var seed = $('replay-seed').value.trim() || '42';
    state.replayLog = BA.playDuel(seed, botX, botY);
    state.replayStep = Math.max(0, Math.min(59, step || 0));
    $('replay-range').value = state.replayStep;
    renderReplay();
  }

  function renderReplay() {
    var log = state.replayLog;
    if (!log) return;
    var found = legAndOrder(log, state.replayStep);
    var leg = found.leg;
    var order = found.order;
    $('replay-seed-label').textContent = log.seed;
    $('replay-hash').textContent = log.hash;
    $('replay-result').textContent = log.winner
      ? botName(log.winner) + ' wins ' + log.totals.X + '–' + log.totals.Y
      : 'Draw ' + log.totals.X + '–' + log.totals.Y;
    $('replay-step-label').textContent =
      'Leg ' + leg.leg + ' · order ' + (order.index + 1) + '/30';
    $('replay-range').value = state.replayStep;

    var cells = [
      ['Order', order.size + ' units · ceiling ' + order.ceiling + ' · cost ' + order.cost],
      ['Seat A · ' + botName(leg.seatA), 'bid ' + bidText(order.bids.A) +
        (order.valid.A ? '' : ' (' + order.problems.A + ')')],
      ['Seat B · ' + botName(leg.seatB), 'bid ' + bidText(order.bids.B) +
        (order.valid.B ? '' : ' (' + order.problems.B + ')')],
      ['After: capacity / score',
        'A ' + order.capacityAfter.A + ' / ' + order.scoreAfter.A +
        ' · B ' + order.capacityAfter.B + ' / ' + order.scoreAfter.B],
    ];
    $('replay-detail').innerHTML = cells.map(function (cell) {
      return '<div class="cell"><span>' + cell[0] + '</span><strong>' + cell[1] + '</strong></div>';
    }).join('') +
      '<div class="cell why-cell"><span>Why this order was ' +
      (order.winnerSeat ? 'won' : 'lost by both') + '</span><strong>' +
      (order.winnerSeat ? botName(order.winnerBot) + ' +' + order.profit + ' — ' : '') +
      order.reason + '.</strong></div>';

    var rows = '<thead><tr><th>Leg</th><th>#</th><th>Size</th><th>Ceiling</th><th>Cost</th>' +
      '<th>Seat A bid</th><th>Seat B bid</th><th>Winner</th><th>Profit</th><th>Score A–B</th><th>Why</th></tr></thead><tbody>';
    log.legs.forEach(function (eachLeg, legIndex) {
      eachLeg.orders.forEach(function (each) {
        var globalStep = legIndex * 30 + each.index;
        rows += '<tr data-step="' + globalStep + '"' +
          (globalStep === state.replayStep ? ' class="current"' : '') + '>' +
          '<td>' + eachLeg.leg + '</td><td>' + (each.index + 1) + '</td><td>' + each.size +
          '</td><td>' + each.ceiling + '</td><td>' + each.cost + '</td><td class="mono">' +
          bidText(each.bids.A) + '</td><td class="mono">' + bidText(each.bids.B) + '</td><td>' +
          (each.winnerBot ? botName(each.winnerBot) : 'nobody') + '</td><td>' +
          (each.profit ? '+' + each.profit : '—') + '</td><td class="mono">' +
          each.scoreAfter.A + '–' + each.scoreAfter.B + '</td><td>' + each.reason + '</td></tr>';
      });
    });
    $('replay-table').innerHTML = rows + '</tbody>';
    $('replay-table').querySelectorAll('tbody tr').forEach(function (row) {
      row.addEventListener('click', function () {
        state.replayStep = Number(row.dataset.step);
        renderReplay();
      });
    });
  }

  // ---- Leaderboard ---------------------------------------------------------

  function runBoard() {
    var seed = $('board-seed').value.trim() || '42';
    var result = BA.runRoundRobin(seed, BA.referenceBots);
    $('board-title').textContent = 'Leaderboard · seed ' + result.seed + ' · ' +
      result.duels.length + ' duels';
    var rows = '<thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>' +
      '<th>League points</th><th>Average score</th><th>Score for–against</th></tr></thead><tbody>';
    result.table.forEach(function (row, i) {
      rows += '<tr' + (i === 0 ? ' class="rank-1"' : '') + '><td>' + (i + 1) + '</td><td>' +
        row.name + '</td><td>' + row.played + '</td><td>' + row.wins + '</td><td>' + row.draws +
        '</td><td>' + row.losses + '</td><td><strong>' + row.points + '</strong></td><td class="mono">' +
        row.averageScore.toFixed(1) + '</td><td class="mono">' + row.scoreFor + '–' +
        row.scoreAgainst + '</td></tr>';
    });
    $('board-table').innerHTML = rows + '</tbody>';
    var top = result.table[0];
    $('board-note').textContent = top.name + ' leads on seed ' + result.seed + ' with ' +
      top.points + ' points from ' + top.played + ' duels. Every pair played both seat ' +
      'orders on the same 30 orders, so the Seat A tie priority cancels out. ' +
      'Change the seed and run it again: the table is deterministic.';
    $('board-bots').innerHTML = result.table.map(function (row) {
      var bot = BA.findBot(row.botId);
      return '<div class="roster-card"><h4>' + bot.name + '</h4><p>' + bot.blurb +
        '</p><p class="roster-stat">' + row.points + ' pts · avg ' +
        row.averageScore.toFixed(1) + ' · ' + row.wins + 'W ' + row.draws + 'D ' +
        row.losses + 'L</p></div>';
    }).join('');
  }

  // ---- Version comparison ----------------------------------------------------

  function runCompare() {
    var versionX = BA.findBot($('compare-x').value);
    var versionY = BA.findBot($('compare-y').value);
    var seeds = $('compare-seeds').value.split(',')
      .map(function (seed) { return seed.trim(); })
      .filter(Boolean);
    if (!seeds.length) seeds = ['42'];
    var opponents = ['sprint', 'marge', 'zufall-fix']
      .filter(function (id) { return id !== versionX.id && id !== versionY.id; })
      .map(function (id) { return BA.findBot(id); });
    while (opponents.length < 3) {
      var extra = BA.referenceBots.find(function (bot) {
        return bot.id !== versionX.id && bot.id !== versionY.id &&
          !opponents.some(function (opponent) { return opponent.id === bot.id; });
      });
      if (!extra) break;
      opponents.push(extra);
    }
    var report = BA.compareVersions(versionX, versionY, opponents, seeds);
    $('compare-title').textContent = versionX.name + ' vs ' + versionY.name +
      ' · same three opponents · seeds ' + seeds.join(', ');
    $('compare-summary').innerHTML =
      '<strong>' + versionY.name + '</strong> scores <strong class="mono">' + report.grandY +
      '</strong> against <strong>' + versionX.name + '</strong> <strong class="mono">' +
      report.grandX + '</strong> over ' + (seeds.length * opponents.length) + ' duels each: ' +
      '<span class="' + (report.grandDelta >= 0 ? 'pos' : 'neg') + '">' +
      (report.grandDelta >= 0 ? '+' : '') + report.grandDelta + ' difference</span>, with ' +
      report.changedCount + ' orders changing result.';
    var rows = '<thead><tr><th>Opponent</th><th>' + versionX.name + ' total</th><th>Record X</th>' +
      '<th>' + versionY.name + ' total</th><th>Record Y</th><th>Difference Y−X</th>' +
      '<th>Changed orders</th></tr></thead><tbody>';
    report.perOpponent.forEach(function (row) {
      rows += '<tr><td>' + row.opponentName + '</td><td class="mono">' + row.totalX +
        '</td><td>' + row.recordX + '</td><td class="mono">' + row.totalY + '</td><td>' +
        row.recordY + '</td><td class="' + (row.delta >= 0 ? 'pos' : 'neg') + '">' +
        (row.delta >= 0 ? '+' : '') + row.delta + '</td><td>' + row.changed.length + '</td></tr>';
    });
    $('compare-table').innerHTML = rows + '</tbody>';

    var changedRows = '<thead><tr><th>Opponent</th><th>Seed</th><th>Leg · order</th>' +
      '<th>Size · ceiling</th><th>With X</th><th>With Y</th><th>Profit Δ</th></tr></thead><tbody>';
    var allChanged = [];
    report.perOpponent.forEach(function (row) {
      row.changed.forEach(function (entry) {
        allChanged.push({ opponentName: row.opponentName, entry: entry });
      });
    });
    // Biggest swings first: those are the orders a developer debugs.
    allChanged.sort(function (a, b) {
      return Math.abs(b.entry.profitDelta) - Math.abs(a.entry.profitDelta);
    });
    var shown = 0;
    allChanged.forEach(function (item) {
      if (shown >= 12) return;
      shown += 1;
      var entry = item.entry;
      changedRows += '<tr><td>' + item.opponentName + '</td><td class="mono">' + entry.seed +
        '</td><td>leg ' + entry.leg + ' · #' + (entry.index + 1) + '</td><td>' + entry.size +
        ' · ' + entry.ceiling + '</td><td>' + entry.before + '</td><td>' + entry.after +
        '</td><td class="' + (entry.profitDelta >= 0 ? 'pos' : 'neg') + '">' +
        (entry.profitDelta >= 0 ? '+' : '') + entry.profitDelta + '</td></tr>';
    });
    if (report.changedCount > shown) {
      changedRows += '<tr><td colspan="7" class="muted">…and ' +
        (report.changedCount - shown) + ' more changed orders across these seeds.</td></tr>';
    }
    $('compare-changed').innerHTML = changedRows + '</tbody>';
  }

  // ---- Developer -------------------------------------------------------------

  function wireDeveloper() {
    $('dev-example').textContent = BA.BOT_INTERFACE_EXAMPLE;
    function labLabels() {
      $('lab-share-label').textContent = $('lab-share').value + '%';
      $('lab-floor-label').textContent = (Number($('lab-floor').value) / 10).toFixed(1);
    }
    $('lab-share').addEventListener('input', labLabels);
    $('lab-floor').addEventListener('input', labLabels);
    labLabels();

    $('lab-add').addEventListener('click', function () {
      var name = $('lab-name').value.trim() || 'Lab Bot';
      var id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lab-bot';
      var bot = BA.makeSliderBot({
        id: id,
        name: name,
        share: Number($('lab-share').value) / 100,
        floorPerUnit: Number($('lab-floor').value) / 10,
        lateDump: $('lab-late').checked,
      });
      var result = BA.registerBot(bot);
      if (!result.ok) {
        $('lab-note').textContent = 'Not added: ' + result.problems.join('; ') + '.';
        return;
      }
      refreshBotSelects();
      $('arena-bot-x').value = id;
      newArenaDuel(0);
      $('lab-note').textContent = name + ' added and seated as Bot X in the arena. ' +
        'It passed the interface checks: integer-or-pass bids, deterministic on probes.';
    });

    $('dev-export').addEventListener('click', function () {
      $('dev-json').value = BA.exportDuelLogJson(state.arenaLog);
      $('dev-note').textContent = 'Exported duel seed ' + state.arenaLog.seed +
        ', hash ' + state.arenaLog.hash + ' (' + $('dev-json').value.length + ' characters).';
    });
    $('dev-download').addEventListener('click', function () {
      BA.downloadDuelLog(state.arenaLog);
    });
    $('dev-import').addEventListener('click', function () {
      var imported = BA.importDuelLogJson($('dev-json').value);
      if (imported.error) {
        $('dev-note').textContent = 'Import refused: ' + imported.error + '.';
        return;
      }
      var verified = BA.verifyDuelLog(imported.log);
      state.replayLog = imported.log;
      state.replayStep = 0;
      $('replay-seed').value = imported.log.seed;
      if (BA.findBot(imported.log.bots.X).id === imported.log.bots.X) {
        $('replay-bot-x').value = imported.log.bots.X;
      }
      if (BA.findBot(imported.log.bots.Y).id === imported.log.bots.Y) {
        $('replay-bot-y').value = imported.log.bots.Y;
      }
      renderReplay();
      showScreen('replay');
      $('replay-verify-note').textContent = verified.note + '.';
    });
  }

  // ---- wiring ----------------------------------------------------------------

  function init() {
    refreshBotSelects();
    if (params.get('x')) {
      $('arena-bot-x').value = params.get('x');
      $('replay-bot-x').value = params.get('x');
    }
    if (params.get('y')) {
      $('arena-bot-y').value = params.get('y');
      $('replay-bot-y').value = params.get('y');
    }
    if (params.get('seed')) {
      $('arena-seed').value = params.get('seed');
      $('replay-seed').value = params.get('seed');
      $('board-seed').value = params.get('seed');
    }
    var step = Number(params.get('step') === null ? 16 : params.get('step'));

    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () { showScreen(tab.dataset.screen); });
    });

    $('arena-new').addEventListener('click', function () { stopPlaying(); newArenaDuel(0); });
    $('arena-swap').addEventListener('click', function () {
      var x = $('arena-bot-x').value;
      $('arena-bot-x').value = $('arena-bot-y').value;
      $('arena-bot-y').value = x;
      stopPlaying();
      newArenaDuel(0);
    });
    $('arena-bot-x').addEventListener('change', function () { newArenaDuel(0); });
    $('arena-bot-y').addEventListener('change', function () { newArenaDuel(0); });
    $('arena-play').addEventListener('click', togglePlaying);
    $('arena-step').addEventListener('click', function () {
      stopPlaying();
      state.arenaStep = Math.min(59, state.arenaStep + 1);
      renderArena();
    });
    $('arena-back').addEventListener('click', function () {
      stopPlaying();
      state.arenaStep = Math.max(0, state.arenaStep - 1);
      renderArena();
    });
    $('arena-speed').addEventListener('change', function () {
      if (state.playing) { stopPlaying(); togglePlaying(); }
    });

    $('replay-open').addEventListener('click', function () { openReplay(0); });
    $('replay-prev').addEventListener('click', function () {
      state.replayStep = Math.max(0, state.replayStep - 1);
      renderReplay();
    });
    $('replay-next').addEventListener('click', function () {
      state.replayStep = Math.min(59, state.replayStep + 1);
      renderReplay();
    });
    $('replay-range').addEventListener('input', function () {
      state.replayStep = Number($('replay-range').value);
      renderReplay();
    });
    $('replay-verify').addEventListener('click', function () {
      var log = state.replayLog;
      var again = BA.playDuel(log.seed, BA.findBot(log.bots.X), BA.findBot(log.bots.Y));
      $('replay-verify-note').textContent = again.hash === log.hash
        ? 'Re-ran seed ' + log.seed + ': identical log, hash ' + log.hash + '. Deterministic ✓'
        : 'Hash differs on re-run: ' + again.hash + ' vs ' + log.hash;
    });

    $('board-run').addEventListener('click', runBoard);
    $('compare-run').addEventListener('click', runCompare);

    document.addEventListener('keydown', function (event) {
      if (state.screen !== 'arena') return;
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if (event.key === 'ArrowRight') $('arena-step').click();
      if (event.key === 'ArrowLeft') $('arena-back').click();
      if (event.key === ' ') { event.preventDefault(); togglePlaying(); }
    });

    wireDeveloper();
    newArenaDuel(step);
    openReplay(Number(params.get('replayStep') === null ? 46 : params.get('replayStep')));
    runBoard();
    runCompare();
    showScreen(state.screen);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
