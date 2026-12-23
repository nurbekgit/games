/* =====================================================================
   Шахмат двигатели: қоидалар (ҳамма юришлар) ва компьютер ўйини (alpha-beta)
   Саҳифада оддий скрипт сифатида ҳам, Web Worker сифатида ҳам ишлайди.
   Доналар: 1 пешка, 2 от, 3 фил, 4 рух, 5 фарзин, 6 шоҳ; қора доналарга +8.
   Катаклар: 0 = a8 … 63 = h1 (r = sq >> 3, юқоридан пастга).
   ===================================================================== */
(function (root) {
  'use strict';

  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const MATE = 100000, INF = 1e9;

  // Рокировка ҳуқуқлари: 1 = оқ қисқа, 2 = оқ узун, 4 = қора қисқа, 8 = қора узун
  const CR = new Array(64).fill(15);
  CR[60] = 12; CR[63] = 14; CR[56] = 13; CR[4] = 3; CR[7] = 11; CR[0] = 7;

  // Позицион баҳолаш жадваллари (оқ томон учун; қора учун кўзгу)
  const PST = [null,
    [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20]
  ];
  const KING_END = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
  const mirror = sq => ((7 - (sq >> 3)) << 3) | (sq & 7);

  const sqName = sq => 'abcdefgh'[sq & 7] + (8 - (sq >> 3));
  const sqFromName = n => (8 - +n[1]) * 8 + 'abcdefgh'.indexOf(n[0]);
  const CH = ' pnbrqk';

  // ---------- FEN ----------
  function fromFEN(fen) {
    const [pl, turn, cast, ep, half, full] = fen.trim().split(/\s+/);
    const S = { b: new Int8Array(64), turn: turn === 'b' ? 8 : 0, castle: 0, ep: -1, half: +half || 0, full: +full || 1, kings: [60, 4] };
    let sq = 0;
    for (const ch of pl) {
      if (ch === '/') continue;
      if (ch >= '1' && ch <= '8') { sq += +ch; continue; }
      const lo = ch.toLowerCase(), t = CH.indexOf(lo), c = ch === lo ? 8 : 0;
      S.b[sq] = c | t;
      if (t === 6) S.kings[c ? 1 : 0] = sq;
      sq++;
    }
    if (cast && cast.includes('K')) S.castle |= 1;
    if (cast && cast.includes('Q')) S.castle |= 2;
    if (cast && cast.includes('k')) S.castle |= 4;
    if (cast && cast.includes('q')) S.castle |= 8;
    if (ep && ep !== '-') S.ep = sqFromName(ep);
    return S;
  }
  function toFEN(S) {
    let s = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = S.b[r * 8 + f];
        if (!p) { empty++; continue; }
        if (empty) { s += empty; empty = 0; }
        const ch = CH[p & 7];
        s += p & 8 ? ch : ch.toUpperCase();
      }
      if (empty) s += empty;
      if (r < 7) s += '/';
    }
    let c = (S.castle & 1 ? 'K' : '') + (S.castle & 2 ? 'Q' : '') + (S.castle & 4 ? 'k' : '') + (S.castle & 8 ? 'q' : '');
    return `${s} ${S.turn ? 'b' : 'w'} ${c || '-'} ${S.ep >= 0 ? sqName(S.ep) : '-'} ${S.half} ${S.full}`;
  }
  const clone = S => ({ b: S.b.slice(), turn: S.turn, castle: S.castle, ep: S.ep, half: S.half, full: S.full, kings: S.kings.slice() });

  // ---------- Ҳужум остидами ----------
  function attacked(S, sq, by) {
    const b = S.b, r = sq >> 3, f = sq & 7;
    const pr = by === 0 ? r + 1 : r - 1;
    if (pr >= 0 && pr < 8) {
      if (f > 0 && b[pr * 8 + f - 1] === (by | 1)) return true;
      if (f < 7 && b[pr * 8 + f + 1] === (by | 1)) return true;
    }
    for (const [dr, df] of KN) {
      const r1 = r + dr, f1 = f + df;
      if (r1 >= 0 && r1 < 8 && f1 >= 0 && f1 < 8 && b[r1 * 8 + f1] === (by | 2)) return true;
    }
    for (const [dr, df] of KG) {
      const r1 = r + dr, f1 = f + df;
      if (r1 >= 0 && r1 < 8 && f1 >= 0 && f1 < 8 && b[r1 * 8 + f1] === (by | 6)) return true;
    }
    for (const [dr, df] of DIAG) {
      let r1 = r + dr, f1 = f + df;
      while (r1 >= 0 && r1 < 8 && f1 >= 0 && f1 < 8) {
        const p = b[r1 * 8 + f1];
        if (p) { if (p === (by | 3) || p === (by | 5)) return true; break; }
        r1 += dr; f1 += df;
      }
    }
    for (const [dr, df] of ORTH) {
      let r1 = r + dr, f1 = f + df;
      while (r1 >= 0 && r1 < 8 && f1 >= 0 && f1 < 8) {
        const p = b[r1 * 8 + f1];
        if (p) { if (p === (by | 4) || p === (by | 5)) return true; break; }
        r1 += dr; f1 += df;
      }
    }
    return false;
  }
  const inCheck = S => attacked(S, S.kings[S.turn ? 1 : 0], S.turn ^ 8);

  // ---------- Юришлар (аввал псевдо-легал, кейин шоҳ хавфсизлиги текширилади) ----------
  // flag: 0 оддий, 1 ўтиб олиш (en passant), 2 рокировка, 3 пешканинг икки катак юриши
  function gen(S, capsOnly) {
    const moves = [], b = S.b, us = S.turn, them = us ^ 8;
    const promo = (from, to) => {
      moves.push({ from, to, promo: 5, flag: 0 });
      if (!capsOnly) { moves.push({ from, to, promo: 4, flag: 0 }); moves.push({ from, to, promo: 3, flag: 0 }); moves.push({ from, to, promo: 2, flag: 0 }); }
    };
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (!p || (p & 8) !== us) continue;
      const t = p & 7, r = sq >> 3, f = sq & 7;
      if (t === 1) {
        const dir = us ? 1 : -1, start = us ? 1 : 6, last = us ? 7 : 0, r1 = r + dir;
        if (r1 < 0 || r1 > 7) continue;
        const to = r1 * 8 + f;
        if (!b[to]) {
          if (r1 === last) promo(sq, to);
          else if (!capsOnly) {
            moves.push({ from: sq, to, promo: 0, flag: 0 });
            if (r === start && !b[to + dir * 8]) moves.push({ from: sq, to: to + dir * 8, promo: 0, flag: 3 });
          }
        }
        for (const df of [-1, 1]) {
          const f1 = f + df;
          if (f1 < 0 || f1 > 7) continue;
          const t2 = r1 * 8 + f1, q = b[t2];
          if (q && (q & 8) === them) { if (r1 === last) promo(sq, t2); else moves.push({ from: sq, to: t2, promo: 0, flag: 0 }); }
          else if (t2 === S.ep) moves.push({ from: sq, to: t2, promo: 0, flag: 1 });
        }
      } else if (t === 2 || t === 6) {
        for (const [dr, df] of t === 2 ? KN : KG) {
          const r1 = r + dr, f1 = f + df;
          if (r1 < 0 || r1 > 7 || f1 < 0 || f1 > 7) continue;
          const to = r1 * 8 + f1, q = b[to];
          if (q && (q & 8) === us) continue;
          if (capsOnly && !q) continue;
          moves.push({ from: sq, to, promo: 0, flag: 0 });
        }
        if (t === 6 && !capsOnly) {
          if (us === 0 && sq === 60) {
            if ((S.castle & 1) && !b[61] && !b[62] && b[63] === 4 && !attacked(S, 60, 8) && !attacked(S, 61, 8) && !attacked(S, 62, 8)) moves.push({ from: 60, to: 62, promo: 0, flag: 2 });
            if ((S.castle & 2) && !b[59] && !b[58] && !b[57] && b[56] === 4 && !attacked(S, 60, 8) && !attacked(S, 59, 8) && !attacked(S, 58, 8)) moves.push({ from: 60, to: 58, promo: 0, flag: 2 });
          } else if (us === 8 && sq === 4) {
            if ((S.castle & 4) && !b[5] && !b[6] && b[7] === 12 && !attacked(S, 4, 0) && !attacked(S, 5, 0) && !attacked(S, 6, 0)) moves.push({ from: 4, to: 6, promo: 0, flag: 2 });
            if ((S.castle & 8) && !b[3] && !b[2] && !b[1] && b[0] === 12 && !attacked(S, 4, 0) && !attacked(S, 3, 0) && !attacked(S, 2, 0)) moves.push({ from: 4, to: 2, promo: 0, flag: 2 });
          }
        }
      } else {
        const dirs = t === 3 ? DIAG : t === 4 ? ORTH : KG;
        for (const [dr, df] of dirs) {
          let r1 = r + dr, f1 = f + df;
          while (r1 >= 0 && r1 < 8 && f1 >= 0 && f1 < 8) {
            const to = r1 * 8 + f1, q = b[to];
            if (q) { if ((q & 8) === them) moves.push({ from: sq, to, promo: 0, flag: 0 }); break; }
            if (!capsOnly) moves.push({ from: sq, to, promo: 0, flag: 0 });
            r1 += dr; f1 += df;
          }
        }
      }
    }
    return moves;
  }

  function make(S, m) {
    const b = S.b, p = b[m.from], us = S.turn;
    const u = { m, cap: b[m.to], castle: S.castle, ep: S.ep, half: S.half, moved: p, epSq: -1 };
    b[m.to] = m.promo ? (us | m.promo) : p;
    b[m.from] = 0;
    if (m.flag === 1) { const cs = m.to + (us ? -8 : 8); u.cap = b[cs]; u.epSq = cs; b[cs] = 0; }
    else if (m.flag === 2) {
      if (m.to === 62) { b[61] = b[63]; b[63] = 0; } else if (m.to === 58) { b[59] = b[56]; b[56] = 0; }
      else if (m.to === 6) { b[5] = b[7]; b[7] = 0; } else if (m.to === 2) { b[3] = b[0]; b[0] = 0; }
    }
    if ((p & 7) === 6) S.kings[us ? 1 : 0] = m.to;
    S.castle &= CR[m.from] & CR[m.to];
    S.ep = m.flag === 3 ? (m.from + m.to) >> 1 : -1;
    S.half = ((p & 7) === 1 || u.cap) ? 0 : S.half + 1;
    if (us) S.full++;
    S.turn = us ^ 8;
    return u;
  }
  function unmake(S, u) {
    const m = u.m, b = S.b;
    S.turn ^= 8;
    const us = S.turn;
    if (us) S.full--;
    b[m.from] = u.moved;
    if (m.flag === 1) { b[m.to] = 0; b[u.epSq] = u.cap; } else b[m.to] = u.cap;
    if (m.flag === 2) {
      if (m.to === 62) { b[63] = b[61]; b[61] = 0; } else if (m.to === 58) { b[56] = b[59]; b[59] = 0; }
      else if (m.to === 6) { b[7] = b[5]; b[5] = 0; } else if (m.to === 2) { b[0] = b[3]; b[3] = 0; }
    }
    if ((u.moved & 7) === 6) S.kings[us ? 1 : 0] = m.from;
    S.castle = u.castle; S.ep = u.ep; S.half = u.half;
  }
  function legal(S) {
    const us = S.turn, out = [];
    for (const m of gen(S, false)) {
      const u = make(S, m);
      if (!attacked(S, S.kings[us ? 1 : 0], S.turn)) out.push(m);
      unmake(S, u);
    }
    return out;
  }

  // ---------- Баҳолаш ----------
  function evaluate(S) {
    const b = S.b;
    let s = 0, heavy = 0, queens = 0;
    for (let sq = 0; sq < 64; sq++) {
      const t = b[sq] & 7;
      if (t > 1 && t < 6) heavy += VAL[t];
      if (t === 5) queens++;
    }
    const endgame = queens === 0 || heavy <= 1800;
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (!p) continue;
      const t = p & 7, black = p & 8, i = black ? mirror(sq) : sq;
      const v = VAL[t] + (t === 6 && endgame ? KING_END[i] : PST[t][i]);
      s += black ? -v : v;
    }
    return S.turn ? -s : s;
  }

  // ---------- Қидирув (negamax + alpha-beta + quiescence) ----------
  let nodes = 0, deadline = 0, stop = false;
  function order(S, moves) {
    const b = S.b;
    for (const m of moves) {
      const victim = m.flag === 1 ? 1 : (b[m.to] & 7);
      m.s = (victim ? 10 * VAL[victim] - VAL[b[m.from] & 7] + 10000 : 0) + (m.promo ? 8000 + VAL[m.promo] : 0);
    }
    moves.sort((a, c) => c.s - a.s);
  }
  function tick() { if ((++nodes & 1023) === 0 && Date.now() > deadline) stop = true; return stop; }

  function quiesce(S, alpha, beta, ply) {
    if (tick()) return 0;
    const stand = evaluate(S);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (ply > 40) return stand;
    const moves = gen(S, true); order(S, moves);
    const us = S.turn;
    for (const m of moves) {
      const u = make(S, m);
      if (attacked(S, S.kings[us ? 1 : 0], S.turn)) { unmake(S, u); continue; }
      const sc = -quiesce(S, -beta, -alpha, ply + 1);
      unmake(S, u);
      if (stop) return 0;
      if (sc >= beta) return sc;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function search(S, depth, alpha, beta, ply, useQ) {
    if (tick()) return 0;
    if (S.half >= 100) return 0;
    const us = S.turn, check = attacked(S, S.kings[us ? 1 : 0], us ^ 8);
    if (check && ply < 10) depth++;                  // шахда чуқурроқ қараймиз
    if (depth <= 0) return useQ ? quiesce(S, alpha, beta, ply) : evaluate(S);
    const moves = gen(S, false); order(S, moves);
    let legalCount = 0, best = -INF;
    for (const m of moves) {
      const u = make(S, m);
      if (attacked(S, S.kings[us ? 1 : 0], S.turn)) { unmake(S, u); continue; }
      legalCount++;
      const sc = -search(S, depth - 1, -beta, -alpha, ply + 1, useQ);
      unmake(S, u);
      if (stop) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    if (!legalCount) return check ? -MATE + ply : 0;
    return best;
  }

  // level: 1 осон, 2 ўрта, 3 қийин
  const LEVELS = [null,
    { depth: 1, time: 400, noise: 150, q: false },
    { depth: 3, time: 1000, noise: 20, q: true },
    { depth: 6, time: 1800, noise: 0, q: true }];

  function bestMove(S0, level) {
    const cfg = LEVELS[level] || LEVELS[2], S = clone(S0);
    let moves = legal(S);
    if (!moves.length) return null;
    order(S, moves);
    nodes = 0; stop = false; deadline = Date.now() + cfg.time;
    let best = moves[0];
    for (let d = 1; d <= cfg.depth; d++) {
      let alpha = -INF, curBest = null, curScore = -INF;
      const scored = [];
      for (const m of moves) {
        const u = make(S, m);
        // шовқинли даражада ойнани торайтирмаймиз — баҳолар аниқ бўлсин
        let sc = -search(S, d - 1, -INF, cfg.noise ? INF : -alpha, 1, cfg.q);
        unmake(S, u);
        if (stop) break;
        if (cfg.noise) sc += (Math.random() * 2 - 1) * cfg.noise;
        scored.push([sc, m]);
        if (sc > curScore) { curScore = sc; curBest = m; }
        if (sc > alpha) alpha = sc;
      }
      if (stop && d > 1) break;                     // тугалланмаган чуқурликни ташлаймиз
      if (curBest) {
        best = curBest;
        const seen = new Set(scored.map(x => x[1]));
        moves = scored.sort((a, c) => c[0] - a[0]).map(x => x[1]).concat(moves.filter(m => !seen.has(m)));
      }
      if (stop || curScore > MATE - 100) break;
    }
    return { from: best.from, to: best.to, promo: best.promo, flag: best.flag };
  }

  function perft(S, depth) {
    if (depth === 0) return 1;
    let n = 0;
    const us = S.turn;
    for (const m of gen(S, false)) {
      const u = make(S, m);
      if (!attacked(S, S.kings[us ? 1 : 0], S.turn)) n += perft(S, depth - 1);
      unmake(S, u);
    }
    return n;
  }

  const api = { START, fromFEN, toFEN, clone, legal, make, unmake, inCheck, attacked, bestMove, perft, sqName, sqFromName, VAL };
  root.ChessEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  // Web Worker сифатида ишлаганда: { fen, level, id } → { id, move }
  if (typeof document === 'undefined' && typeof importScripts === 'function') {
    root.onmessage = e => {
      const { fen, level, id } = e.data;
      root.postMessage({ id, move: bestMove(fromFEN(fen), level) });
    };
  }
})(typeof self !== 'undefined' ? self : globalThis);
