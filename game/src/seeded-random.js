// BotArena seeded randomness.
//
// Everything in a duel derives from one seed string: the 30 delivery
// orders, and every pseudo-random bot decision. No Math.random anywhere,
// so the same seed with the same two bots always produces the same log.

(function (global) {
  'use strict';

  // xmur3-style string hash: turns any seed text into a 32-bit state.
  function hashSeedText(text) {
    var h = 1779033703 ^ text.length;
    for (var i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }

  // mulberry32: small, fast, deterministic PRNG stream from a state.
  function mulberry32(state) {
    var a = state >>> 0;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngFromSeed(seed) {
    return mulberry32(hashSeedText(String(seed)));
  }

  // A one-shot deterministic draw in [0, 1) for a labelled moment, e.g.
  // ("42", "zufall-fix", "leg1", 17). Bots use this instead of a stream so
  // their bid never depends on how many draws happened before it.
  function drawFor() {
    var label = Array.prototype.join.call(arguments, '|');
    return mulberry32(hashSeedText(label))();
  }

  // cyrb53 hash of a string, as 13 hex characters. Used for the short
  // duel-log hash shown on the arena and replay screens.
  function shortHash(text) {
    var h1 = 0xdeadbeef;
    var h2 = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var combined = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    return combined.toString(16).padStart(13, '0');
  }

  global.BotArena = global.BotArena || {};
  global.BotArena.hashSeedText = hashSeedText;
  global.BotArena.rngFromSeed = rngFromSeed;
  global.BotArena.drawFor = drawFor;
  global.BotArena.shortHash = shortHash;
})(typeof window !== 'undefined' ? window : globalThis);
