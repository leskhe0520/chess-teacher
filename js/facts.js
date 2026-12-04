// 상황 요약기(Fact Extractor)
// 보드와 엔진 결과에서 "100% 사실"만 뽑아낸다. 선생님(내장/AI)은 이 사실만 가지고 설명한다.
import { Chess } from './lib/chess.js?v=20261204183811';
import { VALUE } from './korean.js?v=20261204183811';

const opp = (c) => (c === 'w' ? 'b' : 'w');

export function allPieces(chess) {
  const out = [];
  for (const row of chess.board()) for (const p of row) if (p) out.push(p); // {square,type,color}
  return out;
}

// 수비/공격 기물 목록 (chess.js attackers 사용)
function attackersOf(chess, sq, color) {
  try { return chess.attackers(sq, color); } catch { return []; }
}

// 공격받고 있고(수비 없음 또는 더 싼 기물에게 공격받음) 위험한 기물들
export function hangingPieces(chess, color) {
  const res = [];
  for (const p of allPieces(chess)) {
    if (p.color !== color || p.type === 'k') continue;
    const atk = attackersOf(chess, p.square, opp(color));
    if (!atk.length) continue;
    const def = attackersOf(chess, p.square, color);
    const minAtk = Math.min(...atk.map((s) => VALUE[chess.get(s).type]));
    if (def.length === 0 || minAtk < VALUE[p.type] || atk.length > def.length) {
      const reason = def.length === 0 ? 'undefended' : minAtk < VALUE[p.type] ? 'cheaper' : 'outnumbered';
      res.push({ square: p.square, type: p.type, value: VALUE[p.type], attackers: atk, defenders: def, undefended: def.length === 0, reason });
    }
  }
  return res.sort((a, b) => b.value - a.value);
}

// square의 기물이 공격하고 있는 상대 기물들
export function targetsOf(chess, square) {
  const me = chess.get(square);
  if (!me) return [];
  const res = [];
  for (const p of allPieces(chess)) {
    if (p.color === me.color) continue;
    if (attackersOf(chess, p.square, me.color).includes(square)) res.push(p);
  }
  return res;
}

// 포크: 한 기물이 가치 있는 기물 2개 이상(킹 포함)을 동시에 노림
export function forkTargets(chess, square) {
  const me = chess.get(square);
  if (!me) return [];
  const myVal = VALUE[me.type];
  const valuable = targetsOf(chess, square).filter((t) => {
    if (t.type === 'k') return true;
    if (t.type === 'p') return false;
    const defended = attackersOf(chess, t.square, t.color).length > 0;
    return VALUE[t.type] > myVal || !defended;
  });
  return valuable.length >= 2 ? valuable : [];
}

export function uciToMove(fen, uci) {
  if (!uci) return null;
  try {
    const c = new Chess(fen);
    return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
  } catch { return null; }
}

export function moveToUci(m) {
  return m.from + m.to + (m.promotion || '');
}

// 수 하나의 성격
export function moveFeatures(fenBefore, m, plyIndex) {
  const after = new Chess(fenBefore);
  after.move({ from: m.from, to: m.to, promotion: m.promotion });
  const f = {
    capture: m.captured || null,
    check: after.inCheck(),
    mate: after.isCheckmate(),
    castle: m.flags.includes('k') || m.flags.includes('q'),
    promotion: m.promotion || null,
    fork: forkTargets(after, m.to),
    development: false,
    centerPawn: false,
    earlyQueen: false,
    kingWalk: false,
  };
  const backRank = m.color === 'w' ? '1' : '8';
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === backRank && plyIndex < 24) f.development = true;
  if (m.piece === 'p' && !m.captured && ['e4', 'd4', 'e5', 'd5', 'c4', 'c5'].includes(m.to) && plyIndex < 16) f.centerPawn = true;
  if (m.piece === 'q' && plyIndex < 12 && !m.captured) f.earlyQueen = true;
  if (m.piece === 'k' && !f.castle && plyIndex < 40) {
    const before = new Chess(fenBefore);
    const rights = before.getCastlingRights ? before.getCastlingRights(m.color) : null;
    if (!rights || rights.k || rights.q) f.kingWalk = true;
  }
  return { ...f, afterFen: after.fen() };
}

// ── 승률 ──────────────────────────────────────────────
// line: {cp, mate} (흑백 무관, 백 기준으로 정규화된 값: whiteCp / whiteMate)
export function winPctWhite(line) {
  if (!line) return 50;
  if (line.whiteMate != null) return line.whiteMate > 0 ? 100 : line.whiteMate < 0 ? 0 : 50;
  const cp = Math.max(-1500, Math.min(1500, line.whiteCp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
export function winPct(line, color) {
  const w = winPctWhite(line);
  return color === 'w' ? w : 100 - w;
}

// 초보용으로 너그러운 기준(승률 하락폭, %p)
export const THRESHOLDS = {
  gentle: { excellent: 4, good: 10, inaccuracy: 20, mistake: 32 },
  normal: { excellent: 2, good: 6, inaccuracy: 12, mistake: 22 },
};

export function classify({ isBest, winBefore, winAfter, mode = 'gentle' }) {
  const t = THRESHOLDS[mode] || THRESHOLDS.gentle;
  let drop = winBefore - winAfter;
  if (isBest || drop < 1) return { cls: 'best', drop: Math.max(0, drop) };
  // 이미 크게 이기고 있으면 너그럽게
  if (winBefore > 95 && winAfter > 85) drop = Math.min(drop, t.good - 0.1);
  // 이미 거의 진 상태면 크게 혼내지 않음
  if (winBefore < 8) drop = Math.min(drop, t.inaccuracy - 0.1);
  let cls = 'blunder';
  if (drop < t.excellent) cls = 'excellent';
  else if (drop < t.good) cls = 'good';
  else if (drop < t.inaccuracy) cls = 'inaccuracy';
  else if (drop < t.mistake) cls = 'mistake';
  return { cls, drop };
}

// ── 사용자 수 분석 ────────────────────────────────────
// before: 사용자가 두기 전 국면 분석(사용자 차례), after: 두고 난 후 분석(상대 차례)
export function analyzeUserMove({ fenBefore, move, before, after, plyIndex, mode }) {
  const me = move.color;
  const chessBefore = new Chess(fenBefore);
  const feat = moveFeatures(fenBefore, move, plyIndex);
  const chessAfter = new Chess(feat.afterFen);

  const bestUci = before?.lines?.[0]?.pv?.[0];
  const isBest = bestUci === moveToUci(move);
  const winBefore = winPct(before?.lines?.[0], me);
  const winAfter = after?.terminal != null ? after.terminal[me] : winPct(after?.lines?.[0], me);
  const { cls, drop } = classify({ isBest, winBefore, winAfter, mode });

  const hangBefore = hangingPieces(chessBefore, me);
  const hangAfter = hangingPieces(chessAfter, me);
  const beforeSet = new Set(hangBefore.map((h) => h.square));
  const movedHanging = hangAfter.find((h) => h.square === move.to) || null;
  const newlyHanging = hangAfter.filter((h) => h.square !== move.to && !beforeSet.has(h.square));
  const leftHanging = hangAfter.filter((h) => beforeSet.has(h.square) && h.square !== move.from);
  const savedPiece = hangBefore.find((h) => !hangAfter.some((a) => a.square === h.square || (h.square === move.from && a.square === move.to))) || null;

  // 상대의 최선 응수 (응징 수)
  const oppLine = after?.lines?.[0];
  const oppBest = oppLine ? uciToMove(feat.afterFen, oppLine.pv[0]) : null;
  let oppBestFork = [];
  if (oppBest) {
    const c = new Chess(feat.afterFen);
    c.move({ from: oppBest.from, to: oppBest.to, promotion: oppBest.promotion });
    oppBestFork = forkTargets(c, oppBest.to);
  }
  const oppMate = oppLine && oppLine.whiteMate != null && Math.sign(oppLine.whiteMate) === (me === 'w' ? -1 : 1) ? Math.abs(oppLine.whiteMate) : null;

  // 놓친 기회 (최선수의 성격)
  let missed = null;
  if (!isBest && bestUci) {
    const bm = uciToMove(fenBefore, bestUci);
    if (bm) {
      const bf = moveFeatures(fenBefore, bm, plyIndex);
      const bestLine = before.lines[0];
      const myMate = bestLine.whiteMate != null && Math.sign(bestLine.whiteMate) === (me === 'w' ? 1 : -1) ? bestLine.whiteMate * (me === 'w' ? 1 : -1) : null;
      const freeCapture = bm.captured && !hangingPieces(new Chess(bf.afterFen), me).some((h) => h.square === bm.to);
      missed = { move: bm, features: bf, mateIn: myMate, freeCapture: !!freeCapture, savesPiece: hangBefore.length && hangBefore.some((h) => h.square === bm.from) };
    }
  }

  return {
    cls, drop, winBefore, winAfter, isBest, features: feat, me, moveType: move.piece, move,
    movedHanging, newlyHanging, leftHanging, savedPiece,
    oppBest, oppBestFork, oppMate, missed,
    punishLine: oppLine ? oppLine.pv.slice(0, 3) : [],
  };
}

// ── 상대 수 분석 (사용자에게 경고할 것) ─────────────
export function analyzeOpponentMove({ fenBefore, move, plyIndex }) {
  const me = opp(move.color);
  const feat = moveFeatures(fenBefore, move, plyIndex);
  const chessAfter = new Chess(feat.afterFen);
  const myHanging = hangingPieces(chessAfter, me);
  const targets = targetsOf(chessAfter, move.to).filter((t) => t.type !== 'p' || myHanging.some((h) => h.square === t.square));
  return { features: feat, me, myHanging, targets, fork: feat.fork, moveType: move.piece, move };
}

// 이 수를 둔 뒤, 방금 움직인 기물이 다음 수에 노리는 것(위협). 상대가 아무것도 안 한다고 가정.
export function threatAfter(fenAfter, me, movedTo) {
  const parts = fenAfter.split(' ');
  parts[1] = me;
  parts[3] = '-';
  let c;
  try { c = new Chess(parts.join(' ')); } catch { return null; }
  let best = null;
  for (const m of c.moves({ verbose: true })) {
    if (m.from !== movedTo) continue;
    const t = new Chess(c.fen());
    t.move({ from: m.from, to: m.to, promotion: m.promotion });
    const mate = t.isCheckmate();
    const check = t.inCheck();
    let capV = m.captured ? VALUE[m.captured] : 0;
    // 지켜지는 기물을 더 비싼 기물로 잡는 건 위협이 아님
    if (capV && !check && !mate && c.isAttacked(m.to, me === 'w' ? 'b' : 'w') && capV <= VALUE[m.piece]) capV = 0;
    if (!mate && !check && !capV) continue;
    const score = (mate ? 1000 : 0) + (check ? 5 : 0) + capV * 10;
    if (!best || score > best.score) best = { san: m.san, captured: m.captured || null, check, mate, score, move: m };
  }
  return best;
}
