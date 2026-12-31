// 대국 리포트: 모든 수를 엔진으로 다시 보고 정확도·승률 그래프·결정적 장면을 만든다
import { t as _t } from './i18n.js?v=20261229085707';
import { Chess } from './lib/chess.js?v=20261229085707';
import { winPctWhite, classify } from './facts.js?v=20261229085707';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const CLS_KO = { best: _t('r.2b071ee8'), excellent: _t('r.1a8c1160'), good: _t('r.5cd0d95b'), inaccuracy: _t('r.454facad'), mistake: _t('r.4193cb5a'), blunder: _t('r.e34bfa50') };
const CLS_ORDER = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

// 리체스와 같은 방식의 수 정확도 (승률 하락 → 0~100)
export const moveAccuracy = (drop) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, drop)) - 3.1669));

function terminalWhite(c) {
  if (c.isCheckmate()) return c.turn() === 'w' ? 0 : 100;
  if (c.isGameOver()) return 50;
  return null;
}

// analyse(fen) → { lines:[{whiteCp, whiteMate, pv}] }
export async function analyzeGame({ startFen, ucis }, analyse, { onProgress = () => {}, isCancelled = () => false } = {}) {
  const c = startFen ? new Chess(startFen) : new Chess();
  const fens = [c.fen()];
  const moves = [];
  for (const u of ucis) {
    let m;
    try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    moves.push(m);
    fens.push(c.fen());
  }
  const evals = [];
  for (let i = 0; i < fens.length; i++) {
    if (isCancelled()) return null;
    const ch = new Chess(fens[i]);
    const t = terminalWhite(ch);
    if (t != null) evals.push({ white: t, best: null });
    else {
      const a = await analyse(fens[i]);
      const l = a.lines?.[0];
      evals.push({ white: winPctWhite(l), best: l?.pv?.[0] || null });
    }
    onProgress(i + 1, fens.length);
  }
  const out = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const sign = m.color === 'w' ? 1 : -1;
    const winBefore = sign > 0 ? evals[i].white : 100 - evals[i].white;
    const winAfter = sign > 0 ? evals[i + 1].white : 100 - evals[i + 1].white;
    const uci = m.from + m.to + (m.promotion || '');
    const isBest = evals[i].best === uci;
    const { cls, drop } = classify({ isBest, winBefore, winAfter, mode: 'normal' });
    let bestSan = null;
    if (evals[i].best && !isBest) { try { bestSan = new Chess(fens[i]).move({ from: evals[i].best.slice(0, 2), to: evals[i].best.slice(2, 4), promotion: evals[i].best[4] }).san; } catch {} }
    out.push({ ply: i, san: m.san, color: m.color, cls, drop: Math.max(0, winBefore - winAfter), winBefore, winAfter, best: evals[i].best, bestSan, fenBefore: fens[i], acc: moveAccuracy(winBefore - winAfter) });
  }
  const side = (col) => {
    const mv = out.filter((x) => x.color === col);
    const counts = Object.fromEntries(CLS_ORDER.map((k) => [k, mv.filter((x) => x.cls === k).length]));
    // 리체스처럼 산술 평균과 조화 평균의 중간값 (한 번의 큰 실수를 더 무겁게)
    const arith = mv.length ? mv.reduce((s, x) => s + x.acc, 0) / mv.length : 0;
    const harm = mv.length ? mv.length / mv.reduce((s, x) => s + 1 / Math.max(5, x.acc), 0) : 0;
    return { acc: Math.round((arith + harm) / 2), counts, n: mv.length };
  };
  return { moves: out, graph: evals.map((e) => e.white), white: side('w'), black: side('b'), fens };
}

// 결정적 장면: 내 큰 손해 / 상대가 준 기회
export function keyMoments(rep, me) {
  const mine = rep.moves.filter((x) => x.color === me && (x.cls === 'mistake' || x.cls === 'blunder')).sort((a, b) => b.drop - a.drop).slice(0, 3);
  const theirs = rep.moves.filter((x) => x.color !== me && (x.cls === 'mistake' || x.cls === 'blunder')).sort((a, b) => b.drop - a.drop).slice(0, 2);
  const missed = theirs.map((t) => {
    const next = rep.moves[t.ply + 1];
    return { ...t, punished: next && next.cls !== 'mistake' && next.cls !== 'blunder' && next.cls !== 'inaccuracy' };
  });
  return { mine, theirs: missed };
}

function graphSvg(rep, me, W = 640, H = 150) {
  const n = rep.graph.length;
  if (n < 2) return '';
  const xs = (i) => (i / (n - 1)) * W;
  const ys = (w) => H - (w / 100) * H;
  const vals = rep.graph.map((w) => (me === 'w' ? w : 100 - w));
  const pts = vals.map((w, i) => `${xs(i).toFixed(1)},${ys(w).toFixed(1)}`).join(' ');
  const dots = rep.moves.filter((x) => x.color === me && (x.cls === 'mistake' || x.cls === 'blunder'))
    .map((x) => `<circle cx="${xs(x.ply + 1).toFixed(1)}" cy="${ys(vals[x.ply + 1]).toFixed(1)}" r="5" class="g-${x.cls}" data-ply="${x.ply}"><title>${Math.floor(x.ply / 2) + 1}. ${esc(x.san)} · ${CLS_KO[x.cls]}</title></circle>`).join('');
  return _t('r.58ec9f36', W, H, H / 2, W, H / 2, H, pts, W, H, pts, W, H, dots);
}

export function renderReport(root, rep, { me, title, onPly, onReview, saved }) {
  const mine = me === 'w' ? rep.white : rep.black;
  const opp = me === 'w' ? rep.black : rep.white;
  const km = keyMoments(rep, me);
  const verdict = mine.acc >= 90 ? _t('r.99484c99') : mine.acc >= 80 ? _t('r.682eeb7a') : mine.acc >= 65 ? _t('r.8873ca44') : mine.acc >= 50 ? _t('r.bb43d7d7') : _t('r.75e5c725');
  const row = (k) => `<tr class="c-${k}"><td><i class="tag ${k}"></i>${CLS_KO[k]}</td><td class="${mine.counts[k] ? 'nz' : ''}">${mine.counts[k]}</td><td>${opp.counts[k]}</td></tr>`;
  const moment = (x, kind) => `<button class="rp-m ${kind}" data-ply="${x.ply}"><b>${Math.floor(x.ply / 2) + 1}${x.color === 'w' ? '.' : '...'} ${esc(x.san)}</b>
      <span>${kind === 'mine' ? _t('r.0a807679', CLS_KO[x.cls], Math.round(x.drop), x.bestSan ? _t('r.aad6fc59', esc(x.bestSan)) : '') : _t('r.8da05a4c', CLS_KO[x.cls], x.punished ? _t('r.97f9bdec') : _t('r.fbdd7d27', rep.moves[x.ply + 1]?.bestSan ? _t('r.c63d8a15', esc(rep.moves[x.ply + 1].bestSan)) : ''))}</span></button>`;
  root.innerHTML = _t('r.ff7fff77', esc(title || ''), mine.acc, mine.n ? mine.acc : '-', opp.n ? _t('r.3f6181db', opp.acc, opp.acc) : '', verdict, graphSvg(rep, me), CLS_ORDER.map(row).join(''), km.mine.length ? _t('r.a7bccfd7', km.mine.map((x) => moment(x, 'mine')).join('')) : _t('r.1c36a4a3'), km.theirs.length ? _t('r.59d3a0f2', km.theirs.map((x) => moment(x, 'theirs')).join('')) : '', saved ? _t('r.f54827c9', saved) : '');
  root.onclick = (e) => {
    const p = e.target.closest('[data-ply]');
    if (p) return onPly(+p.dataset.ply);
    const g = e.target.closest('.g-hit');
    if (g) {
      const r = g.getBoundingClientRect();
      const i = Math.round(((e.clientX - r.left) / r.width) * (rep.graph.length - 1));
      return onPly(Math.max(0, i - 1));
    }
    const b = e.target.closest('[data-rp]');
    if (!b) return;
    if (b.dataset.rp === 'close') root.close();
    if (b.dataset.rp === 'review') onReview();
  };
}
