// 리체스(Lichess) 무료 API로 분석 자원을 빌려 쓰는 모듈.
//  · 클라우드 평가(cloud-eval): 리체스 서버에 저장된 깊은 Stockfish 분석 (토큰 불필요)
//  · 엔드게임 테이블베이스: 기물 7개 이하는 완벽한 정답 (토큰 불필요)
//  · 오프닝 탐색기(explorer): 실제 사람들이 둔 수 (리체스 토큰 필요, 무료)
// 리체스 규칙: 한 번에 요청 하나씩, 429를 받으면 1분 쉬기.
import { Chess } from './lib/chess.js';

const API = 'https://lichess.org/api/cloud-eval';
const TB = 'https://tablebase.lichess.ovh/standard';
const EXPLORER = 'https://explorer.lichess.ovh/lichess';

let chain = Promise.resolve();
let pausedUntil = 0;
const missing = new Set(); // 클라우드에 없는 국면 (다시 묻지 않음)

export const usage = { cloud: 0, tablebase: 0, explorer: 0, local: 0 };

const posKey = (fen) => fen.split(' ').slice(0, 4).join(' ');
export const isPaused = () => Date.now() < pausedUntil;

// 요청을 하나씩 줄 세워 보냄
function request(url, { token, timeout = 3500 } = {}) {
  const job = async () => {
    if (isPaused()) return { status: 429 };
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), timeout);
    try {
      const headers = { Accept: 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const r = await fetch(url, { headers, signal: ctl.signal });
      if (r.status === 429) pausedUntil = Date.now() + 61000;
      if (!r.ok) return { status: r.status };
      return { status: r.status, json: await r.json() };
    } catch {
      return { status: 0 };
    } finally {
      clearTimeout(to);
    }
  };
  const p = chain.then(job, job);
  chain = p.catch(() => {});
  return p;
}

// 리체스는 캐슬링을 e1h1(킹이 룩 칸으로)처럼 적음 → chess.js 방식(e1g1)으로 바꾸고,
// 수순을 실제로 두어 보며 불법 수가 나오면 거기서 자름.
export function normalizePv(fen, uciList) {
  const c = new Chess(fen);
  const out = [];
  for (let u of uciList) {
    const from = u.slice(0, 2);
    let to = u.slice(2, 4);
    const p = c.get(from);
    const t = c.get(to);
    if (p && p.type === 'k' && t && t.type === 'r' && t.color === p.color) {
      to = (to[0] === 'h' ? 'g' : 'c') + to[1];
    }
    try {
      const m = c.move({ from, to, promotion: u[4] || undefined });
      out.push(m.from + m.to + (m.promotion || ''));
    } catch { break; }
  }
  return out;
}

// ── 클라우드 평가 ──
export async function cloudEval(fen, multipv = 1) {
  const key = posKey(fen);
  if (missing.has(key)) return null;
  const url = `${API}?fen=${encodeURIComponent(fen)}&multiPv=${Math.min(5, multipv)}`;
  const r = await request(url);
  if (r.status === 404) { missing.add(key); return null; }
  if (!r.json || !Array.isArray(r.json.pvs) || !r.json.pvs.length) return null;
  const lines = [];
  r.json.pvs.forEach((p, i) => {
    const pv = normalizePv(fen, String(p.moves || '').split(/\s+/).filter(Boolean));
    if (!pv.length) return;
    // 리체스 클라우드 점수는 항상 백 기준
    const whiteMate = p.mate != null ? p.mate : null;
    const whiteCp = p.cp != null ? p.cp : (whiteMate > 0 ? 10000 - whiteMate : -10000 - whiteMate);
    lines.push({ multipv: i + 1, depth: r.json.depth, whiteCp, whiteMate, pv });
  });
  if (!lines.length) return null;
  usage.cloud++;
  return { fen, lines, bestmove: lines[0].pv[0], source: 'cloud', depth: r.json.depth };
}

// ── 엔드게임 테이블베이스 (기물 7개 이하, 캐슬링 권리 없음) ──
export function tablebaseEligible(fen) {
  const [placement, , castling] = fen.split(' ');
  const pieces = placement.replace(/[^a-zA-Z]/g, '').length;
  return pieces <= 7 && castling === '-';
}

const flip = { win: 'loss', loss: 'win', 'syzygy-win': 'syzygy-loss', 'syzygy-loss': 'syzygy-win', 'cursed-win': 'blessed-loss', 'blessed-loss': 'cursed-win', 'maybe-win': 'maybe-loss', 'maybe-loss': 'maybe-win', draw: 'draw' };

export async function tablebase(fen, multipv = 1) {
  if (!tablebaseEligible(fen)) return null;
  const r = await request(`${TB}?fen=${encodeURIComponent(fen)}`);
  const j = r.json;
  if (!j || !Array.isArray(j.moves) || !j.moves.length) return null;
  const stm = fen.split(' ')[1];
  const sign = stm === 'w' ? 1 : -1;
  const lines = [];
  for (const m of j.moves.slice(0, Math.max(1, multipv))) {
    // 각 수의 category는 '수를 둔 뒤 상대' 기준 → 뒤집으면 수를 둔 쪽 결과
    const res = flip[m.category] || 'draw';
    const pv = normalizePv(fen, [m.uci]);
    if (!pv.length) continue;
    let moverCp = 0;
    let moverMate = null;
    if (res === 'win' || res === 'syzygy-win' || res === 'maybe-win') {
      if (m.dtm != null) moverMate = Math.max(1, Math.ceil(Math.abs(m.dtm) / 2));
      moverCp = 1200 - Math.min(400, Math.abs(m.dtz ?? 0));
    } else if (res === 'loss' || res === 'syzygy-loss' || res === 'maybe-loss') {
      if (m.dtm != null) moverMate = -Math.max(1, Math.ceil(Math.abs(m.dtm) / 2));
      moverCp = -1200 + Math.min(400, Math.abs(m.dtz ?? 0));
    } else if (res === 'cursed-win') moverCp = 60;   // 50수 규칙 때문에 사실상 무승부
    else if (res === 'blessed-loss') moverCp = -60;
    lines.push({
      multipv: lines.length + 1, depth: 99,
      whiteCp: moverMate != null ? (moverMate > 0 ? 10000 - moverMate : -10000 - moverMate) * sign : moverCp * sign,
      whiteMate: moverMate != null ? moverMate * sign : null,
      pv,
    });
  }
  if (!lines.length) return null;
  usage.tablebase++;
  return { fen, lines, bestmove: lines[0].pv[0], source: 'tablebase' };
}

// ── 오프닝 탐색기: 비슷한 실력의 사람들이 실제로 둔 수 ──
export const LEVEL_RATINGS = { 1: '0,1000', 2: '1000,1200', 3: '1400,1600', 4: '1800,2000', 5: '2200,2500' };

export async function explorer(fen, { token, level = 2 } = {}) {
  if (!token) return null;
  const url = `${EXPLORER}?fen=${encodeURIComponent(fen)}&ratings=${LEVEL_RATINGS[level] || LEVEL_RATINGS[2]}&speeds=blitz,rapid,classical&moves=12&topGames=0&recentGames=0`;
  const r = await request(url, { token, timeout: 4000 });
  if (r.status === 401) return { error: 'token' };
  if (!r.json) return null;
  usage.explorer++;
  const moves = (r.json.moves || []).map((m) => ({
    uci: normalizePv(fen, [m.uci])[0],
    san: m.san,
    games: (m.white || 0) + (m.draws || 0) + (m.black || 0),
  })).filter((m) => m.uci);
  return { opening: r.json.opening || null, moves };
}

// 탐색기 결과에서 '사람다운' 수 하나 고르기 (판수 비례, 너무 드문 수 제외)
export function pickBookMove(book, rnd = Math.random, minGames = 30) {
  if (!book || !book.moves?.length) return null;
  const total = book.moves.reduce((a, m) => a + m.games, 0);
  if (total < minGames) return null;
  const ok = book.moves.filter((m) => m.games / total >= 0.05);
  if (!ok.length) return null;
  let x = rnd() * ok.reduce((a, m) => a + m.games, 0);
  for (const m of ok) { x -= m.games; if (x <= 0) return m.uci; }
  return ok[ok.length - 1].uci;
}

// 토큰 확인 (설정 화면용)
export async function checkToken(token) {
  const r = await explorer('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { token, level: 2 });
  if (!r) return 'network';
  if (r.error) return 'invalid';
  return 'ok';
}
