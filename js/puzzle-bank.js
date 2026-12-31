// 오프라인 연습 문제 — 앱에 들어 있는 문제(스톡피시로 만들고 검증)
import { PUZZLES } from './puzzles-data.js?v=20261229085707';

// [id, fen, lastUci, lastSan, solution(공백), themes(쉼표), rating]
const rows = PUZZLES.map(([id, fen, last, lastSan, sol, themes, rating]) => ({ id, fen, last, lastSan, sol: sol.split(' '), themes: themes ? themes.split(',') : [], rating }));
export const LOCAL_COUNT = rows.length;
const BANDS = { easiest: [0, 1150], easier: [0, 1450], normal: [900, 1850], harder: [1400, 2400], hardest: [1800, 9999] };
const GENERIC = new Set(['mix', 'opening', 'middlegame', 'endgame']);

export function localMatches(angles = ['mix']) {
  const want = angles.filter(Boolean);
  if (!want.length || want.includes('mix')) return rows;
  return rows.filter((r) => r.themes.some((t) => want.includes(t)));
}
// 특정 전술 주제로 오프라인 문제가 충분한가
export function hasLocal(angles, min = 3) {
  const specific = angles.filter((a) => !GENERIC.has(a) && !/_/.test(a));
  if (!specific.length) return angles.some((a) => GENERIC.has(a));
  return localMatches(specific).length >= min;
}
// 안 푼 문제부터, 난이도 범위 안에서 무작위
export function pickLocal({ angles = ['mix'], diff = 'normal', seen = {}, recent = new Set(), near = null }) {
  if (near != null) {
    const pool = rows.filter((r) => !recent.has(r.id)).sort((a, b) => Math.abs(a.rating - near) - Math.abs(b.rating - near)).slice(0, 8);
    const r = pool[Math.floor(Math.random() * pool.length)];
    if (r) return { game: { pgn: r.lastSan }, puzzle: { id: r.id, fen: r.fen, lastMove: r.last, solution: r.sol, themes: r.themes, rating: r.rating, local: true } };
  }
  // 오프닝 이름(예: Italian_Game)은 오프라인 문제에선 '오프닝 단계' 문제로 대신
  const specific = [...new Set(angles.map((a) => (/_/.test(a) ? 'opening' : a)))];
  let pool = localMatches(specific.length ? specific : ['mix']);
  if (pool.length < 5) pool = localMatches(['mix']);
  if (!pool.length) pool = rows;
  const [lo, hi] = BANDS[diff] || BANDS.normal;
  const tiers = [
    pool.filter((r) => !(r.id in seen) && !recent.has(r.id) && r.rating >= lo && r.rating <= hi),
    pool.filter((r) => !(r.id in seen) && !recent.has(r.id)),
    pool.filter((r) => !recent.has(r.id) && !seen[r.id]),
    pool.filter((r) => !recent.has(r.id)),
    pool,
  ];
  const t = tiers.find((x) => x.length);
  if (!t) return null;
  const r = t[Math.floor(Math.random() * t.length)];
  return { game: { pgn: r.lastSan }, puzzle: { id: r.id, fen: r.fen, lastMove: r.last, solution: r.sol, themes: r.themes, rating: r.rating, local: true } };
}
