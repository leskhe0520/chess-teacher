// 사람다운 상대: MultiPV 후보 중에서 고르되, 한 수에 잃을 수 있는 승률에 상한을 둔다.
import { t as _t } from './i18n.js?v=20261229085707';
import { winPct, uciToMove } from './facts.js?v=20261229085707';
import { VALUE } from './korean.js?v=20261229085707';

export const LEVELS = {
  1: { name: _t('o.072032df'), pBest: 0.3, maxDrop: 30, multipv: 6 },
  2: { name: _t('o.3f25ba4f'), pBest: 0.45, maxDrop: 20, multipv: 5 },
  3: { name: _t('o.77d05a0d'), pBest: 0.6, maxDrop: 12, multipv: 4 },
  4: { name: _t('o.2fa89ae4'), pBest: 0.8, maxDrop: 6, multipv: 3 },
  5: { name: _t('o.7d6ac68d'), pBest: 1, maxDrop: 0, multipv: 2 },
  6: { name: _t('o.44bd2ea1'), pBest: 1, maxDrop: 0, multipv: 1, depth: 15, movetime: 2500 },
  7: { name: _t('o.5f6cf8e4'), pBest: 1, maxDrop: 0, multipv: 1, depth: 19, movetime: 4000 },
  8: { name: _t('o.da56df69'), pBest: 1, maxDrop: 0, multipv: 1, depth: 24, movetime: 6000 },
};

// analysis: 상대 차례 국면의 분석 결과, color: 상대 색
export function pickOpponentMove(analysis, color, level = 2, rnd = Math.random) {
  const cfg = LEVELS[level] || LEVELS[2];
  const lines = analysis.lines.filter((l) => l.pv && l.pv.length);
  if (!lines.length) return analysis.bestmove;
  const best = lines[0];
  const bestWin = winPct(best, color);
  // 메이트를 할 수 있으면 레벨 4 이상은 놓치지 않음
  if (best.whiteMate != null && level >= 4) return best.pv[0];

  const cands = lines.map((l) => {
    const drop = bestWin - winPct(l, color);
    const m = uciToMove(analysis.fen, l.pv[0]);
    // 퀸·룩을 공짜로 던지는 수는 '초보다운 실수'가 아님 → 제외
    let throwsBig = false;
    if (m && l !== best) {
      const reply = l.pv[1] ? uciToMove(afterFen(analysis.fen, m), l.pv[1]) : null;
      if (reply && reply.captured && VALUE[reply.captured] >= 5 && !(m.captured && VALUE[m.captured] >= VALUE[reply.captured])) throwsBig = true;
    }
    return { uci: l.pv[0], drop, throwsBig };
  });
  const ok = cands.filter((c, i) => i === 0 || (c.drop <= cfg.maxDrop && !c.throwsBig));
  if (ok.length === 1 || rnd() < cfg.pBest) return ok[0].uci;
  // 차선책들 중에서 손해가 적을수록 더 자주 고름
  const rest = ok.slice(1);
  const weights = rest.map((c) => 1 / (1 + c.drop));
  let r = rnd() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < rest.length; i++) { r -= weights[i]; if (r <= 0) return rest[i].uci; }
  return rest[rest.length - 1].uci;
}

function afterFen(fen, m) {
  return m.after || fen;
}
