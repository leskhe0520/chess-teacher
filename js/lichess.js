// 리체스(Lichess) 무료 API로 분석 자원을 빌려 쓰는 모듈.
//  · 클라우드 평가(cloud-eval): 리체스 서버에 저장된 깊은 Stockfish 분석 (토큰 불필요)
//  · 엔드게임 테이블베이스: 기물 7개 이하는 완벽한 정답 (토큰 불필요)
//  · 오프닝 탐색기(explorer): 실제 사람들이 둔 수 (리체스 토큰 필요, 무료)
// 리체스 규칙: 한 번에 요청 하나씩, 429를 받으면 1분 쉬기.
import { t as _t } from './i18n.js?v=20261229085707';
import { Chess } from './lib/chess.js?v=20261229085707';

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

// ═════════════════ 계정 연동 ═════════════════
// 리체스 OAuth(PKCE): 앱 등록 없이 로그인 가능. board:play 권한은 리체스 AI 대국용.
const ORIGIN = 'https://lichess.org';
const CLIENT_ID = 'chess-teacher-leskhe0520';
const PKCE_KEY = 'chessTeacher.pkce';

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function startLogin() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const stateStr = b64url(crypto.getRandomValues(new Uint8Array(12)));
  const redirect = location.origin + location.pathname;
  localStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state: stateStr, redirect }));
  const q = new URLSearchParams({
    response_type: 'code', client_id: CLIENT_ID, redirect_uri: redirect,
    code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES.join(' '), state: stateStr,
  });
  location.href = `${ORIGIN}/oauth?${q}`;
}

// 로그인 후 돌아왔을 때 호출. 반환: null(해당 없음) | { token, username } | { error }
export async function finishLogin() {
  const q = new URLSearchParams(location.search);
  const code = q.get('code');
  const err = q.get('error');
  if (!code && !err) return null;
  history.replaceState(null, '', location.pathname);
  if (err) return { error: err === 'access_denied' ? _t('l.02a741a5') : _t('l.722e09ab') };
  let saved;
  try { saved = JSON.parse(localStorage.getItem(PKCE_KEY) || 'null'); } catch {}
  localStorage.removeItem(PKCE_KEY);
  if (!saved || saved.state !== q.get('state')) return { error: _t('l.f4b4c373') };
  try {
    const r = await fetch(`${ORIGIN}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: saved.verifier, redirect_uri: saved.redirect, client_id: CLIENT_ID }),
    });
    const j = await r.json();
    if (!j.access_token) return { error: _t('l.aa6bd077') };
    const me = await account(j.access_token);
    return { token: j.access_token, username: me?.username || '' };
  } catch {
    return { error: _t('l.0a4ccd7e') };
  }
}

export async function account(token) {
  try {
    const r = await fetch(`${ORIGIN}/api/account`, { headers: { Authorization: `Bearer ${token}` } });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export async function logout(token) {
  try { await fetch(`${ORIGIN}/api/token`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }); } catch {}
}

// 직접 보내는 요청(대국용, 줄 세우지 않음)
async function call(path, token, { method = 'POST', form } = {}) {
  try {
    const r = await fetch(ORIGIN + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
      body: form ? new URLSearchParams(form) : undefined,
    });
    let json = null;
    try { json = await r.json(); } catch {}
    return { ok: r.ok, status: r.status, json };
  } catch {
    return { ok: false, status: 0, json: null };
  }
}

// ── 끝난 게임 가져오기(import) ──
export async function importGame(token, pgn) {
  const r = await call('/api/import', token, { form: { pgn } });
  if (!r.ok || !r.json?.id) return null;
  return { id: r.json.id, url: r.json.url || `${ORIGIN}/${r.json.id}` };
}

// ── 리체스 AI 대국 ──
export async function challengeAi(token, { level, color, fen }) {
  const form = { level: String(level), color: color === 'w' ? 'white' : 'black', variant: 'standard' };
  if (fen) form.fen = fen; // 특정 국면부터 시작 (무르기 대체·이어 두기용)
  const r = await call('/api/challenge/ai', token, { form });
  if (!r.ok || !r.json?.id) return { error: r.status === 401 || r.status === 403 ? 'auth' : 'fail', status: r.status, detail: r.json };
  return { id: r.json.id };
}
export const boardMove = (token, id, uci) => call(`/api/board/game/${id}/move/${uci}`, token);
export const boardTakeback = (token, id) => call(`/api/board/game/${id}/takeback/yes`, token);
export const boardResign = (token, id) => call(`/api/board/game/${id}/resign`, token);
export const boardAbort = (token, id) => call(`/api/board/game/${id}/abort`, token);

// 대국 실시간 스트림(NDJSON). onEvent(json) 호출, 반환값 close()
export function streamGame(token, id, onEvent, onEnd = () => {}) {
  const ctl = new AbortController();
  (async () => {
    try {
      const r = await fetch(`${ORIGIN}/api/board/game/stream/${id}`, { headers: { Authorization: `Bearer ${token}` }, signal: ctl.signal });
      if (!r.ok) { onEnd({ status: r.status }); return; }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          try { onEvent(JSON.parse(line)); } catch {}
        }
      }
      onEnd({ status: 200 });
    } catch (e) {
      if (e.name !== 'AbortError') onEnd({ status: 0 });
    }
  })();
  return { close: () => ctl.abort() };
}

export const gameUrl = (id) => `${ORIGIN}/${id}`;

// ═════════════════ 범용 API 호출 (리체스 센터·API 탐색기용) ═════════════════
// 로그인 때 요청하는 권한 — 체스 기능에 필요한 것만
// 요청하지 않음: msg:write, team:lead, team:write, preference:write, email:read, follow:write, note:write (민감·불필요)
//               bot:play, web:mod (봇·운영자 전용)
export const SCOPES = [
  'board:play', 'challenge:read', 'challenge:write', 'challenge:bulk',
  'study:read', 'study:write', 'puzzle:read', 'puzzle:write', 'racer:write',
  'tournament:write', 'engine:read', 'engine:write', 'preference:read', 'follow:read', 'team:read',
];

// 토큰의 권한·사용자 확인
export async function tokenInfo(token) {
  try {
    const r = await fetch(`${ORIGIN}/api/token/test`, { method: 'POST', body: token });
    const j = await r.json();
    const t = j[token];
    if (!t) return null;
    return { scopes: (t.scopes || '').split(',').filter(Boolean), userId: t.userId, expires: t.expires };
  } catch { return undefined; } // 네트워크 오류
}

const tok = () => {
  try { return JSON.parse(localStorage.getItem('chessTeacher.v1') || '{}').settings?.lichessToken || ''; } catch { return ''; }
};

function buildUrl(path, query, host = ORIGIN) {
  const u = new URL(path.startsWith('http') ? path : host + path);
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, v);
  return u.toString();
}

// 결과: { ok, status, data, text, error }
export async function api(path, { method = 'GET', query, form, json, text, host, accept, auth = true, signal } = {}) {
  const headers = {};
  const t = auth ? tok() : '';
  if (t) headers.Authorization = `Bearer ${t}`;
  if (accept) headers.Accept = accept;
  let body;
  if (form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(Object.entries(form).filter(([, v]) => v !== undefined && v !== null && v !== '')); }
  else if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  else if (text != null) { headers['Content-Type'] = 'text/plain'; body = text; }
  try {
    const r = await fetch(buildUrl(path, query, host), { method, headers, body, signal });
    const raw = await r.text();
    let data = null;
    const ct = r.headers.get('content-type') || '';
    if (ct.includes('ndjson')) data = raw.split('\n').filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return l; } });
    else if (ct.includes('json')) { try { data = JSON.parse(raw); } catch {} }
    if (data == null && raw && /^\s*[{[]/.test(raw)) { try { data = JSON.parse(raw); } catch {} }
    if (r.status === 429) pausedUntil = Date.now() + 61000;
    const error = r.ok ? null : (data?.error || (typeof data === 'object' && data ? JSON.stringify(data) : '') || `HTTP ${r.status}`);
    return { ok: r.ok, status: r.status, data, text: raw, error, contentType: ct };
  } catch (e) {
    return { ok: false, status: 0, data: null, text: '', error: e.name === 'AbortError' ? _t('l.3aa9e7ee') : _t('l.d3554fe8') };
  }
}

// NDJSON 스트림: onItem(obj) 호출. 반환 { close(), done(Promise) }
export function stream(path, onItem, { method = 'GET', query, form, host, onEnd = () => {} } = {}) {
  const ctl = new AbortController();
  const headers = {};
  const t = tok();
  if (t) headers.Authorization = `Bearer ${t}`;
  let body;
  if (form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(Object.entries(form).filter(([, v]) => v !== undefined && v !== '')); }
  const done = (async () => {
    try {
      const r = await fetch(buildUrl(path, query, host), { method, headers, body, signal: ctl.signal });
      if (!r.ok) { let e = `HTTP ${r.status}`; try { e = (await r.json()).error || e; } catch {} onEnd({ ok: false, status: r.status, error: e }); return; }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done: d } = await reader.read();
        if (d) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          let obj = line;
          try { obj = JSON.parse(line); } catch {}
          onItem(obj);
        }
      }
      if (buf.trim()) { try { onItem(JSON.parse(buf)); } catch { onItem(buf); } }
      onEnd({ ok: true });
    } catch (e) {
      if (e.name !== 'AbortError') onEnd({ ok: false, status: 0, error: _t('l.d3554fe8') });
    }
  })();
  return { close: () => ctl.abort(), done };
}

// 텍스트(PGN 등) 스트림 — 덩어리 단위로 onChunk(text)
export function streamText(path, onChunk, { query, onEnd = () => {} } = {}) {
  const ctl = new AbortController();
  const headers = {};
  const t = tok();
  if (t) headers.Authorization = `Bearer ${t}`;
  (async () => {
    try {
      const r = await fetch(buildUrl(path, query), { headers, signal: ctl.signal });
      if (!r.ok) { onEnd({ ok: false, status: r.status }); return; }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        onChunk(dec.decode(value, { stream: true }));
      }
      onEnd({ ok: true });
    } catch (e) { if (e.name !== 'AbortError') onEnd({ ok: false, status: 0 }); }
  })();
  return { close: () => ctl.abort() };
}

// PGN 여러 판을 한 판씩 나눔
export function splitPgn(text) {
  return text.split(/\n\s*\n(?=\[Event )/).map((s) => s.trim()).filter(Boolean);
}
