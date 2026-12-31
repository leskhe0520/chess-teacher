// 리체스 센터: 리체스 API 기능을 한곳에 모은 화면
// 탭: 내 정보 · 대국·도전 · 퍼즐 · 기록·복기 · TV·중계 · 사람 · 대회·팀 · 스터디 · 분석 · API 탐색기
import { t as _t, LOCALE } from './i18n.js?v=20261229085707';
import { Chess } from './lib/chess.js?v=20261229085707';
import { Board } from './board.js?v=20261229085707';
import * as L from './lichess.js?v=20261229085707';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const LO = 'https://lichess.org';
const EXPLORER_HOST = 'https://explorer.lichess.ovh';

const PERF_KO = {
  ultraBullet: _t('h.a4ef87b7'), bullet: _t('h.60de7984'), blitz: _t('h.51f4fc33'), rapid: _t('h.d041db3c'), classical: _t('h.76f41fa9'), correspondence: _t('h.d6572c21'),
  chess960: _t('h.475ac2b4'), crazyhouse: _t('h.d76efcf6'), antichess: _t('h.2624317f'), atomic: _t('h.1c4975e7'), horde: _t('h.4d03263e'),
  kingOfTheHill: _t('h.d02f9d5e'), racingKings: _t('h.76dc8f31'), threeCheck: _t('h.c11c9927'), puzzle: _t('h.cf69a135'), storm: _t('h.3c85000c'), racer: _t('h.97543b55'), streak: _t('h.5478c52d'),
};
const THEMES = [
  ['mix', _t('h.467a0406')], ['mateIn1', _t('h.43db329b')], ['mateIn2', _t('h.0eb5f56c')], ['mateIn3', _t('h.c88522a3')], ['fork', _t('h.307c6035')], ['pin', _t('h.1b7309fa')],
  ['skewer', _t('h.18ddb093')], ['hangingPiece', _t('h.3751ffe7')], ['discoveredAttack', _t('h.816f114f')], ['doubleCheck', _t('h.b53cdc4b')],
  ['backRankMate', _t('h.1e14539b')], ['sacrifice', _t('h.86e748a9')], ['deflection', _t('h.da5cc048')], ['attraction', _t('h.71243e73')], ['trappedPiece', _t('h.66ac4357')],
  ['promotion', _t('h.2aa01451')], ['opening', _t('h.463e644e')], ['middlegame', _t('h.298fe7ec')], ['endgame', _t('h.cfd0773f')], ['short', _t('h.ea090400')], ['long', _t('h.d01115e7')],
  ['crushing', _t('h.aa6b25a6')], ['advantage', _t('h.73b126ac')], ['equality', _t('h.52892b24')], ['defensiveMove', _t('h.e86a2438')], ['quietMove', _t('h.0c56486d')],
  ['zugzwang', _t('h.adaeccc5')], ['kingsideAttack', _t('h.d8c20396')], ['exposedKing', _t('h.5fa3e8e4')], ['smotheredMate', _t('h.2a17f3f1')], ['intermezzo', _t('h.c9e16364')],
];
const STATUS_KO = { mate: _t('h.909a2be8'), resign: _t('h.ddec7914'), stalemate: _t('h.05d7cd38'), timeout: _t('h.38235ec3'), draw: _t('h.ff1b1cbc'), outoftime: _t('h.0ad9a1ce'), aborted: _t('h.19b2d19b'), started: _t('h.7890cafc'), created: _t('h.bcfe1cbb'), noStart: _t('h.49abb092'), cheat: _t('h.71d18d46'), variantEnd: _t('h.b05890dd'), unknownFinish: _t('h.cafdc61b') };

let ctx = { onPuzzles: () => {}, onReview: () => false, can: () => false, me: () => '', onPlayGame: () => {}, getMainPgn: () => '', getMainFen: () => '', toast: () => {} };
let viewer;
let current = null; // 현재 탭 정리 함수
const streams = new Set();
const track = (s) => { streams.add(s); return s; };
function closeStreams() { for (const s of streams) s.close?.(); streams.clear(); }

// ── 작은 도우미 ──
function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function main() { return $('#hub-main'); }
function setMain(html) { main().innerHTML = html; return main(); }
function busy(box, text = _t('h.c78656b4')) { box.innerHTML = `<p class="muted">${esc(text)}</p>`; }
function fail(box, r) { box.innerHTML = `<p class="err">⚠️ ${esc(r?.error || _t('h.253fdc02'))}</p>`; }
const arr = (x) => (Array.isArray(x) ? x : []);
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }) : '');
const fmtDay = (ms) => (ms ? new Date(ms).toLocaleDateString(LOCALE) : '');
const userLink = (name) => `<a href="#" data-user="${esc(name)}">${esc(name)}</a>`;
const ext = (url, text = _t('h.422011c4')) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
function ratingsTable(perfs = {}) {
  const rows = Object.entries(perfs).filter(([, p]) => p && (p.rating || p.runs || p.score)).map(([k, p]) =>
    `<tr><td>${esc(PERF_KO[k] || k)}</td><td><b>${p.rating ?? p.score ?? ''}</b>${p.prov ? '?' : ''}</td><td>${p.games ?? p.runs ?? ''}${p.games != null ? _t('h.8ce64527') : p.runs != null ? _t('h.2fc05c02') : ''}</td><td class="${(p.prog || 0) >= 0 ? 'up' : 'down'}">${p.prog ? (p.prog > 0 ? '+' : '') + p.prog : ''}</td></tr>`);
  return rows.length ? _t('h.9b6cf5ab', rows.join('')) : _t('h.e29b177e');
}
// 이 로그인에 허락되지 않은 권한이 필요한 기능은 숨김
const can = (scope) => ctx.can(scope);
const NOPERM = _t('h.83a5691e');
function confirmAct(msg) { return window.confirm(msg); }
async function act(btn, fn, okText) {
  btn.disabled = true;
  const r = await fn();
  btn.disabled = false;
  ctx.toast(r.ok ? (okText || _t('h.7efaa45a')) : `⚠️ ${r.error || _t('h.61512a93')}`);
  return r;
}

// ═════════════════ 보기용 보드 (복기·관전·퍼즐·분석) ═════════════════
class Viewer {
  constructor(root) {
    this.root = root;
    root.innerHTML = _t('h.8d1f9dd9');
    this.board = new Board($('#vw-board', root), {
      canSelect: (sq) => !!this.puzzle && this.puzzleTurn() && this.chessAt().get(sq)?.color === this.puzzle.color,
      targets: (sq) => [...new Set(this.chessAt().moves({ square: sq, verbose: true }).map((m) => m.to))],
      onMove: (from, to) => this.onPuzzleMove(from, to),
      onInteract: () => {},
    });
    root.querySelector('.vw-ctrl').addEventListener('click', (e) => {
      const n = e.target.closest('[data-nav]')?.dataset.nav;
      if (!n) return;
      if (n === 'first') this.go(0);
      if (n === 'prev') this.go(this.idx - 1);
      if (n === 'next') this.go(this.idx + 1);
      if (n === 'last') this.go(this.fens.length - 1);
      if (n === 'flip') { this.board.setOrientation(this.board.orientation === 'w' ? 'b' : 'w'); this.board.setPosition(this.fens[this.idx]); this.renderPlayers(); }
      if (n === 'analyse') { this.analysing = !this.analysing; $('#vw-analysis', root).hidden = !this.analysing; if (this.analysing) this.analyse(); }
      if (n === 'close') this.hide();
      if (n === 'main') this.toMain();
    });
    $('#vw-moves', root).addEventListener('click', (e) => { const i = e.target.dataset?.ply; if (i != null) this.go(+i); });
    this.clear();
  }
  // 메인 보드로 보내 선생님 해설 복기
  toMain() {
    const moves = this.moves.filter((m) => m.from && m.to && m.san && m.color !== '?');
    if (!moves.length) return ctx.toast(_t('h.d7010a94'));
    const me = ctx.me().toLowerCase();
    let userColor = this.board.orientation;
    const p = this.players;
    if (p && me) { if (String(p.b || '').toLowerCase().startsWith(me)) userColor = 'b'; else if (String(p.w || '').toLowerCase().startsWith(me)) userColor = 'w'; }
    const title = (this.root.querySelector('#vw-title')?.innerText || '').split('\n')[0];
    if (ctx.onReview({ fens: this.fens.slice(0, moves.length + 1), moves, userColor, title }) !== false) { this.stopLive(); $('#dlg-hub').close(); }
  }
  show() { this.root.hidden = false; this.root.closest('.hub-body')?.classList.add('with-viewer'); }
  hide() { this.stopLive(); this.root.hidden = true; this.root.closest('.hub-body')?.classList.remove('with-viewer'); this.puzzle = null; }
  clear() { this.fens = [new Chess().fen()]; this.moves = []; this.idx = 0; this.players = null; this.puzzle = null; this.meta = {}; }
  stopLive() { this.live?.close?.(); this.live = null; clearInterval(this.clockTimer); }
  chessAt() { return new Chess(this.fens[this.idx]); }

  // 수순 불러오기: { pgn } 또는 { fen, ucis } / { fen } 하나만
  load({ pgn, fen, ucis = [], title = '', players = null, orientation = 'w', goEnd = true, actions = [], status = '' }) {
    this.stopLive();
    this.clear();
    let c;
    if (pgn) {
      c = new Chess();
      try { c.loadPgn(pgn); } catch { try { c.loadPgn(pgn.replace(/\{[^}]*\}/g, '')); } catch { c = new Chess(); } }
      const hist = c.history({ verbose: true });
      const start = new Chess(hist[0]?.before || c.fen());
      this.fens = [start.fen()];
      for (const m of hist) { this.fens.push(m.after); this.moves.push(m); }
      const h = c.getHeaders?.() || {};
      if (!players && ((h.White && h.White !== '?') || (h.Black && h.Black !== '?'))) players = { w: `${h.White || '?'}${h.WhiteElo ? ` (${h.WhiteElo})` : ''}`, b: `${h.Black || '?'}${h.BlackElo ? ` (${h.BlackElo})` : ''}` };
      if (!title && h.Event) title = `${h.Event}${h.Result && h.Result !== '*' ? ` · ${h.Result}` : ''}`;
    } else {
      c = new Chess(fen || undefined);
      this.fens = [c.fen()];
      for (const u of ucis) {
        try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); this.fens.push(m.after); this.moves.push(m); } catch { break; }
      }
    }
    this.players = players;
    $('#vw-title', this.root).innerHTML = title;
    this.board.setOrientation(orientation);
    this.setActions(actions);
    this.setStatus(status);
    this.show();
    this.go(goEnd ? this.fens.length - 1 : 0);
  }
  setStatus(html) { $('#vw-status', this.root).innerHTML = html || ''; }
  setActions(list) {
    const box = $('#vw-actions', this.root);
    box.innerHTML = '';
    for (const [label, fn] of list) { const b = el(`<button class="btn small">${esc(label)}</button>`); b.onclick = () => fn(b); box.appendChild(b); }
  }
  renderPlayers(extra = {}) {
    const p = this.players;
    const top = this.board.orientation === 'w' ? 'b' : 'w';
    const bot = top === 'w' ? 'b' : 'w';
    const txt = (c) => (p ? `${c === 'w' ? '⚪' : '⚫'} ${p[c] || ''}${extra[c] ? ` <span class="clock">${extra[c]}</span>` : ''}` : '');
    $('#vw-top', this.root).innerHTML = txt(top);
    $('#vw-bottom', this.root).innerHTML = txt(bot);
  }
  go(i) {
    i = Math.max(0, Math.min(this.fens.length - 1, i));
    const fwd = i === this.idx + 1;
    this.idx = i;
    const m0 = this.moves[i - 1] || null;
    const m = m0 && m0.from && m0.to ? m0 : null;
    this.board.setPosition(this.fens[i], fwd ? m : null, fwd ? 200 : 0);
    this.board.setLastMove(m);
    const ch = new Chess(this.fens[i]);
    if (ch.inCheck()) { const k = ch.board().flat().find((p) => p && p.type === 'k' && p.color === ch.turn()); this.board.setCheck(k.square); } else this.board.setCheck(null);
    this.board.setArrows([]);
    this.renderMoves();
    this.renderPlayers();
    if (this.analysing) this.analyse();
  }
  renderMoves() {
    let html = '';
    const startNo = +(this.fens[0].split(' ')[5] || 1);
    const blackFirst = this.fens[0].split(' ')[1] === 'b';
    this.moves.forEach((m, k) => {
      const ply = k + 1;
      const isW = m.color === 'w';
      if (isW || k === 0) html += ` <span class="vno">${startNo + Math.floor((k + (blackFirst ? 1 : 0)) / 2)}.${!isW ? '..' : ''}</span>`;
      html += `<span class="vmv ${ply === this.idx ? 'cur' : ''}" data-ply="${ply}">${esc(m.san)}</span> `;
    });
    const box = $('#vw-moves', this.root);
    box.innerHTML = html || _t('h.dd9338bc');
    box.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  }

  // 실시간 위치(TV 등): 수순 없이 FEN만
  setLive(fen, lm) {
    let m = null;
    if (lm) { const n = L.normalizePv(this.fens[this.fens.length - 1], [lm])[0]; if (n) { try { const c = new Chess(this.fens[this.fens.length - 1]); m = c.move({ from: n.slice(0, 2), to: n.slice(2, 4), promotion: n[4] }); } catch {} } }
    const full = fen.split(' ').length >= 4 ? fen : `${fen} ${m ? (m.color === 'w' ? 'b' : 'w') : 'w'} - - 0 1`;
    if (m && m.after.split(' ')[0] === full.split(' ')[0]) { this.moves.push(m); this.fens.push(m.after); }
    else { this.fens.push(full); this.moves.push(lm ? { from: lm.slice(0, 2), to: lm.slice(2, 4), san: lm, color: '?' } : { san: '…', color: '?' }); }
    if (this.idx >= this.fens.length - 2) this.go(this.fens.length - 1);
    else this.renderMoves();
  }

  // ── 분석: 클라우드 평가 · 정답표 · 오프닝 탐색기 ──
  async analyse() {
    const fen = this.fens[this.idx];
    const box = $('#vw-analysis', this.root);
    clearTimeout(this.anaTimer);
    box.innerHTML = _t('h.195044db');
    this.anaTimer = setTimeout(async () => {
      if (this.fens[this.idx] !== fen) return;
      await renderAnalysis(box, fen, {
        stillValid: () => this.fens[this.idx] === fen,
        onBest: (u) => this.board.setArrows([[u.slice(0, 2), u.slice(2, 4), 'green']]),
        onMastersGame: (pgn) => this.load({ pgn, goEnd: false }),
      });
    }, 350);
  }

  // ── 퍼즐 ──
  startPuzzle(p, { onDone } = {}) {
    // p: { id, pgn, solution:[uci], rating, themes, angle }
    this.load({ pgn: p.pgn, goEnd: true });
    const start = this.fens[this.fens.length - 1];
    const color = start.split(' ')[1];
    this.puzzle = { ...p, color, step: 0, failed: false, done: false, onDone };
    this.board.setOrientation(color);
    this.go(this.fens.length - 1);
    $('#vw-title', this.root).innerHTML = _t('h.480684a8', esc(p.id), p.rating || '?', p.themes ? `<div class="muted small">${esc(p.themes.map((t) => THEMES.find((x) => x[0] === t)?.[1] || t).join(', '))}</div>` : '');
    this.setStatus(_t('h.845e54b6', color === 'w' ? _t('h.89d5348b') : _t('h.394a2b7d')));
    this.setActions([[_t('h.5fd78364'), () => this.revealPuzzle()]]);
  }
  puzzleTurn() { const p = this.puzzle; return p && !p.done && this.idx === this.fens.length - 1 && this.chessAt().turn() === p.color; }
  async onPuzzleMove(from, to) {
    const p = this.puzzle;
    if (!this.puzzleTurn()) return;
    const c = this.chessAt();
    const legal = c.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!legal.length) return;
    const want = L.normalizePv(c.fen(), [p.solution[p.step]])[0];
    let m = legal.find((x) => (x.from + x.to + (x.promotion || '')) === want) || legal.find((x) => !x.promotion || x.promotion === 'q');
    const uci = m.from + m.to + (m.promotion || '');
    // 메이트로 끝나는 다른 수도 정답 처리
    const alt = (() => { const t = new Chess(c.fen()); t.move({ from: m.from, to: m.to, promotion: m.promotion }); return t.isCheckmate(); })();
    if (uci !== want && !alt) {
      p.failed = true;
      this.board.render();
      this.setStatus(_t('h.956c0b46'));
      return;
    }
    c.move({ from: m.from, to: m.to, promotion: m.promotion });
    this.pushMove(m, c);
    p.step++;
    if (p.step >= p.solution.length || alt) return this.finishPuzzle(!p.failed);
    this.setStatus(_t('h.33fc1f58'));
    await new Promise((r) => setTimeout(r, 450));
    const reply = L.normalizePv(c.fen(), [p.solution[p.step]])[0];
    const rm = c.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
    this.pushMove(rm, c);
    p.step++;
    if (p.step >= p.solution.length) this.finishPuzzle(!p.failed);
  }
  pushMove(m, c) { this.moves.push(m); this.fens.push(c.fen()); this.go(this.fens.length - 1); }
  revealPuzzle() {
    const p = this.puzzle;
    if (!p || p.done) return;
    p.failed = true;
    const c = this.chessAt();
    for (let i = p.step; i < p.solution.length; i++) {
      const u = L.normalizePv(c.fen(), [p.solution[i]])[0];
      if (!u) break;
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      this.moves.push(m); this.fens.push(c.fen());
    }
    this.go(this.fens.length - 1);
    this.finishPuzzle(false);
  }
  finishPuzzle(win) {
    const p = this.puzzle;
    if (p.done) return;
    p.done = true;
    this.setStatus(win ? _t('h.7507b8c5') : _t('h.c7e023a7'));
    p.onDone?.(win);
  }
}

// ═════════════════ 국면 분석 (보기 보드·메인 화면 공용) ═════════════════
// 클라우드 평가 · 엔드게임 정답표 · 마스터/리체스 오프닝 탐색기
export async function renderAnalysis(box, fen, { stillValid = () => true, onBest, onMastersGame, compact = false } = {}) {
  const parts = [];
  const sanLine = (pv) => { const c = new Chess(fen); const out = []; for (const u of pv.slice(0, compact ? 6 : 8)) { try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } } return out.join(' '); };
  let res = L.tablebaseEligible(fen) ? await L.tablebase(fen, 3) : null;
  if (!res) res = await L.cloudEval(fen, 3);
  if (!stillValid()) return;
  if (res) {
    const label = res.source === 'tablebase' ? _t('h.9fa4d692') : _t('h.3242e5a1', res.depth || '?');
    parts.push(`<h5>${label}</h5>` + res.lines.map((l) => `<div class="pv"><b>${l.whiteMate != null ? `#${l.whiteMate}` : ((l.whiteCp > 0 ? '+' : '') + (l.whiteCp / 100).toFixed(2))}</b> ${esc(sanLine(l.pv))}</div>`).join('') + _t('h.2bfe7c73'));
    if (res.lines[0]) onBest?.(res.lines[0].pv[0]);
  } else parts.push(_t('h.7872610e'));
  for (const [db, name] of [['masters', _t('h.51d3eb26')], ['lichess', _t('h.9704b620')]]) {
    const r = await L.api(`/${db}`, { host: EXPLORER_HOST, query: { fen, moves: compact ? 5 : 6, topGames: db === 'masters' && !compact ? 3 : 0, recentGames: 0 } });
    if (!stillValid()) return;
    if (!r.ok || !r.data) { parts.push(_t('h.c74175b8', name)); continue; }
    const d = r.data;
    const tot = (m) => m.white + m.draws + m.black;
    const rows = (d.moves || []).map((m) => { const t = tot(m) || 1; return _t('h.77dc7f67', esc(m.san), tot(m).toLocaleString(), Math.round((m.white / t) * 100), Math.round((m.draws / t) * 100), Math.round((m.black / t) * 100), (m.white / t) * 100, (m.draws / t) * 100, (m.black / t) * 100); }).join('');
    const op = d.opening ? `<div class="muted">${esc(d.opening.eco)} ${esc(d.opening.name)}</div>` : '';
    const tg = (d.topGames || []).map((g) => `<div><a href="#" data-masters="${esc(g.id)}">${esc(g.white.name)} – ${esc(g.black.name)} (${g.year || ''})</a></div>`).join('');
    parts.push(`<h5>${name}</h5>${op}${rows ? _t('h.60942499', rows) : _t('h.7985f5d1')}${tg ? `<div class="topgames">${tg}</div>` : ''}`);
  }
  box.innerHTML = parts.join('');
  box.querySelectorAll('[data-masters]').forEach((a) => (a.onclick = async (e) => {
    e.preventDefault();
    const r = await L.api(`/masters/pgn/${a.dataset.masters}`, { host: EXPLORER_HOST });
    if (r.ok) onMastersGame?.(r.text);
  }));
}

// ═════════════════ 탭 ═════════════════
const TABS = [
  ['me', _t('h.a1593a99'), tabMe],
  ['play', _t('h.71420b01'), tabPlay],
  ['puzzle', _t('h.cf9196d4'), tabPuzzle],
  ['games', _t('h.f50bb637'), tabGames],
  ['watch', _t('h.7a6084d7'), tabWatch],
  ['people', _t('h.35341c5a'), tabPeople],
  ['events', _t('h.d09e1bc7'), tabEvents],
  ['study', _t('h.987f4dab'), tabStudy],
  ['analysis', _t('h.3307933b'), tabAnalysis],
  ['api', _t('h.b71da16a'), tabApi],
];

export function initHub(opts) {
  ctx = { ...ctx, ...opts };
  const dlg = $('#dlg-hub');
  const nav = $('#hub-nav');
  nav.innerHTML = TABS.map(([k, label]) => `<button data-tab="${k}">${label}</button>`).join('');
  nav.onclick = (e) => { const k = e.target.closest('[data-tab]')?.dataset.tab; if (k) openTab(k); };
  $('#hub-close').onclick = () => dlg.close();
  dlg.addEventListener('close', () => { closeStreams(); viewer?.hide(); });
  viewer = new Viewer($('#hub-viewer'));
  viewer.hide();
  // 사용자 이름 링크는 어디서든 프로필로
  dlg.addEventListener('click', (e) => {
    const a = e.target.closest('[data-user]');
    if (a) { e.preventDefault(); openTab('people', a.dataset.user); }
    const g = e.target.closest('[data-game]');
    if (g) { e.preventDefault(); openGame(g.dataset.game); }
  });
}

export function openHub(tab = 'me', arg) {
  const dlg = $('#dlg-hub');
  if (!dlg.open) dlg.showModal();
  if (tab === 'game') { openTab('games'); openGame(arg); return; }
  openTab(tab, arg);
}

function openTab(k, arg) {
  closeStreams();
  puzzleSession++;
  $('#hub-nav').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === k));
  const t = TABS.find((x) => x[0] === k);
  main().scrollTop = 0;
  t[2](arg);
}

// 게임 하나 열기 (ID)
async function openGame(id) {
  const r = await L.api(`/game/export/${id}`, { accept: 'application/json', query: { pgnInJson: true, opening: true, accuracy: true, clocks: false } });
  if (!r.ok) return ctx.toast(`⚠️ ${r.error}`);
  const g = r.data;
  const me = ctx.me().toLowerCase();
  const orient = g.players?.black?.user?.id === me ? 'b' : 'w';
  const acc = (c) => (g.players?.[c]?.analysis ? _t('h.fe739b9a', g.players[c].analysis.accuracy ?? '?') : '');
  viewer.load({
    pgn: g.pgn, orientation: orient,
    title: `${esc(PERF_KO[g.perf] || g.perf || '')} · ${esc(STATUS_KO[g.status] || g.status)}${g.winner ? _t('h.b570f5fa', g.winner === 'white' ? _t('h.89d5348b') : _t('h.394a2b7d')) : ''}${g.opening ? `<div class="muted small">${esc(g.opening.eco)} ${esc(g.opening.name)}</div>` : ''}`,
    players: { w: `${g.players?.white?.user?.name || 'AI ' + (g.players?.white?.aiLevel || '')} ${g.players?.white?.rating ? `(${g.players.white.rating})` : ''}${acc('white')}`, b: `${g.players?.black?.user?.name || 'AI ' + (g.players?.black?.aiLevel || '')} ${g.players?.black?.rating ? `(${g.players.black.rating})` : ''}${acc('black')}` },
    actions: [
      ...(can('preference:write') ? [[_t('h.21d1d95d'), (b) => act(b, () => L.api(`/bookmark/${id}`, { method: 'POST', query: { v: 1 } }), _t('h.d064b8d3'))]] : []),
      [_t('h.fd87e4bb'), async () => { const c = await L.api(`/api/game/${id}/chat`); viewer.setStatus(c.ok && c.data?.length ? c.data.slice(-15).map((x) => `<div><b>${esc(x.user)}</b>: ${esc(x.text)}</div>`).join('') : _t('h.3efc14f9')); }],
      [_t('h.7e531060'), () => download(`${id}.pgn`, g.pgn)],
      [_t('h.8eac277a'), () => window.open(`${LO}/${id}`, '_blank')],
    ],
  });
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ── 🏠 내 정보 ──
async function tabMe() {
  const box = setMain(_t('h.b346132b', can('preference:read') ? _t('h.34fd622b') : '', can('follow:read') ? _t('h.09a7dcd2') : ''));
  const prof = $('#me-prof', box);
  busy(prof);
  const r = await L.api('/api/account');
  if (!r.ok || !r.data) return fail(prof, r);
  const a = r.data;
  prof.innerHTML = _t('h.81fb5aea', a.title ? `<span class="title">${esc(a.title)}</span> ` : '', esc(a.username), fmtDay(a.createdAt), a.count?.all ?? 0, a.count?.win ?? 0, a.count?.loss ?? 0, a.count?.draw ?? 0, ext(a.url, _t('h.25e1b772')), ratingsTable(a.perfs));
  // 진행 중
  L.api('/api/account/playing').then((p) => {
    const b = $('#me-playing', box);
    if (!p.ok) return fail(b, p);
    const list = p.data?.nowPlaying || [];
    b.innerHTML = list.length ? list.map((g) => _t('h.e5986250', g.isMyTurn ? _t('h.b866a250') : _t('h.83b0c1d4'), userLink(g.opponent?.username || 'AI'), g.opponent?.rating ? `(${g.opponent.rating})` : '', esc(PERF_KO[g.perf] || g.speed), esc(g.gameId), esc(g.gameId))).join('') : _t('h.138c8c65');
    b.querySelectorAll('[data-play]').forEach((x) => (x.onclick = () => { $('#dlg-hub').close(); ctx.onPlayGame(x.dataset.play); }));
  });
  // 레이팅 그래프
  L.api(`/api/user/${a.username}/rating-history`).then((h) => {
    const b = $('#me-hist', box);
    if (!h.ok) return fail(b, h);
    b.innerHTML = ratingChart(h.data || []);
  });
  // 활동
  L.api(`/api/user/${a.username}/activity`).then((h) => { const b = $('#me-act', box); if (!h.ok) return fail(b, h); b.innerHTML = activityHtml(h.data || []); });
  // 설정·이메일·키즈모드
  if (can('preference:read')) Promise.all([L.api('/api/account/preferences'), can('email:read') ? L.api('/api/account/email') : Promise.resolve({}), L.api('/api/account/kid')]).then(([pr, em, kid]) => {
    const b = $('#me-pref', box);
    const p = pr.data?.prefs || {};
    const yes = (v) => (v ? _t('h.8f13d839') : _t('h.66770937'));
    b.innerHTML = _t('h.9aefa9d2', esc(em.data?.email || _t('h.907ef266')), esc(pr.data?.language || '?'), esc(p.dark ? _t('h.8f13d839') : _t('h.66770937')), esc(p.pieceSet || '?'), esc(p.theme || '?'), esc(p.submitMove ?? '?'), esc(p.autoQueen ?? '?'), esc(p.takeback ?? '?'), yes(p.soundSet !== 'silent'), kid.data?.kid ? _t('h.23c83cc9') : _t('h.6f1a9874'), can('preference:write') ? `<button class="btn small" id="kid-toggle">${kid.data?.kid ? _t('h.991911ab') : _t('h.a57a2d9a')}</button>` : '', ext(`${LO}/account/preferences/display`, _t('h.d2d1ac93')));
    if ($('#kid-toggle', b)) $('#kid-toggle', b).onclick = async (e) => {
      const on = !kid.data?.kid;
      if (!confirmAct(on ? _t('h.6864c610') : _t('h.ea2c7563'))) return;
      await act(e.target, () => L.api('/api/account/kid', { method: 'POST', query: { v: on } }), on ? _t('h.37c35e26') : _t('h.e1d47f94'));
      tabMe();
    };
  });
  // 팔로우
  if (can('follow:read')) L.api('/api/rel/following', { accept: 'application/x-ndjson' }).then(async (f) => {
    const b = $('#me-follow', box);
    if (!f.ok) return fail(b, f);
    const list = (Array.isArray(f.data) ? f.data : []).slice(0, 100);
    if (!list.length) { b.innerHTML = _t('h.2e018929'); return; }
    const st = await L.api('/api/users/status', { query: { ids: list.map((u) => u.id).slice(0, 100).join(',') } });
    const on = new Map((st.data || []).map((s) => [s.id, s]));
    b.innerHTML = `<div class="chips">${list.map((u) => { const s = on.get(u.id); return `<span class="chip">${s?.online ? '🟢' : '⚪'}${s?.playing ? '♟' : ''} ${userLink(u.username)}</span>`; }).join('')}</div>`;
  });
}

function ratingChart(hist) {
  const series = arr(hist).filter((h) => h.points?.length > 1);
  if (!series.length) return _t('h.e29b177e');
  const W = 560, H = 160;
  const all = series.flatMap((s) => s.points.map((p) => ({ t: Date.UTC(p[0], p[1], p[2]), r: p[3] })));
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t)) || t0 + 1;
  const r0 = Math.min(...all.map((p) => p.r)) - 20, r1 = Math.max(...all.map((p) => p.r)) + 20;
  const x = (t) => ((t - t0) / (t1 - t0 || 1)) * (W - 40) + 30, y = (r) => H - 15 - ((r - r0) / (r1 - r0 || 1)) * (H - 30);
  const colors = ['#1f6f4a', '#2f7fd1', '#e68a1f', '#d64541', '#7a4fbf', '#555'];
  const lines = series.map((s, i) => `<polyline fill="none" stroke="${colors[i % colors.length]}" stroke-width="2" points="${s.points.map((p) => `${x(Date.UTC(p[0], p[1], p[2])).toFixed(1)},${y(p[3]).toFixed(1)}`).join(' ')}"/>`).join('');
  const legend = series.map((s, i) => `<span style="color:${colors[i % colors.length]}">■ ${esc(s.name)} ${s.points[s.points.length - 1][3]}</span>`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart"><text x="2" y="12" class="ax">${r1}</text><text x="2" y="${H - 4}" class="ax">${r0}</text>${lines}</svg><div class="legend">${legend}</div>`;
}

function activityHtml(acts) {
  acts = arr(acts);
  if (!acts.length) return _t('h.3f9b9f13');
  return acts.slice(0, 7).map((a) => {
    const bits = [];
    for (const [k, v] of Object.entries(a.games || {})) bits.push(_t('h.26ea488f', PERF_KO[k] || k, v.win, v.loss, v.draw, v.rp?.before, v.rp?.after));
    if (a.puzzles) bits.push(_t('h.fb59c55c', a.puzzles.score.win, a.puzzles.score.loss));
    if (a.storm) bits.push(_t('h.ff9bd009', a.storm.score));
    if (a.racer) bits.push(_t('h.bd01eac2', a.racer.score));
    if (a.follows?.in) bits.push(_t('h.2e22547a', a.follows.in.ids?.length || 0));
    if (a.tournaments) bits.push(_t('h.4a63ffdf', a.tournaments.nb));
    if (a.studies) bits.push(_t('h.d687813a', a.studies.length));
    if (a.correspondenceMoves) bits.push(_t('h.01f14cd5', a.correspondenceMoves.nb));
    return `<div class="row-item"><b>${fmtDay(a.interval?.start)}</b> ${esc(bits.join(' · ') || _t('h.8274589b'))}</div>`;
  }).join('');
}

// ── ⚔️ 대국·도전 ──
const TC = [['300+3', _t('h.1d457a63')], ['600+0', _t('h.4b8c103b')], ['600+5', _t('h.5b1d1a0b')], ['900+10', _t('h.29434298')], ['1800+0', _t('h.4870b3e4')], ['1800+20', _t('h.12d9852a')], ['corr3', _t('h.3b574c93')], ['unlimited', _t('h.485c0418')]];
function tcForm(v) {
  if (v === 'unlimited') return {};
  if (v.startsWith('corr')) return { days: v.slice(4) };
  const [l, i] = v.split('+');
  return { 'clock.limit': l, 'clock.increment': i };
}
let seekStream = null;
async function tabPlay() {
  const box = setMain(_t('h.b95b462d', TC.map(([v, t]) => `<option value="${v}" ${v === '900+10' ? 'selected' : ''}>${t}</option>`).join(''), TC.filter(([v]) => !v.startsWith('corr') && v !== 'unlimited' && v !== '300+3').map(([v, t]) => `<option value="${v}" ${v === '900+10' ? 'selected' : ''}>${t}</option>`).join(''), seekStream ? _t('h.48aa692a') : _t('h.a1c394d9'), seekStream ? _t('h.dc1a50a1') : '', TC.map(([v, t]) => `<option value="${v}" ${v === '600+5' ? 'selected' : ''}>${t}</option>`).join(''), can('racer:write') ? _t('h.f9ee5112') : ''));
  loadChallenges();
  $('#ch-send', box).onclick = async (e) => {
    const u = $('#ch-user', box).value.trim();
    if (!u) return ctx.toast(_t('h.37341e78'));
    const form = { ...tcForm($('#ch-tc', box).value), color: $('#ch-color', box).value, rated: $('#ch-rated', box).checked, keepAliveStream: undefined };
    const r = await act(e.target, () => L.api(`/api/challenge/${encodeURIComponent(u)}`, { method: 'POST', form }), _t('h.26cefd9f', u));
    if (r.ok) loadChallenges();
  };
  $('#sk-go', box).onclick = () => {
    if (seekStream) { seekStream.close(); seekStream = null; tabPlay(); return; }
    const v = $('#sk-tc', box).value;
    const form = v.startsWith('corr') ? { days: v.slice(4) } : { time: +v.split('+')[0] / 60, increment: v.split('+')[1] };
    form.rated = $('#sk-rated', box).checked;
    $('#sk-st', box).textContent = _t('h.a2b14ad5');
    $('#sk-go', box).textContent = _t('h.48aa692a');
    seekStream = L.stream('/api/board/seek', (j) => { if (j?.id) ctx.toast(_t('h.1402e525')); }, {
      method: 'POST', form,
      onEnd: (r) => { seekStream = null; const st = $('#sk-st'); if (st) st.textContent = r.ok ? '' : `⚠️ ${r.error}`; const b = $('#sk-go'); if (b) b.textContent = _t('h.a1c394d9'); },
    });
  };
  $('#op-go', box).onclick = async (e) => {
    const r = await act(e.target, () => L.api('/api/challenge/open', { method: 'POST', form: { ...tcForm($('#op-tc', box).value), name: _t('h.345ad059') } }), _t('h.922e03e4'));
    if (r.ok) $('#op-out', box).innerHTML = _t('h.3605166d', esc(r.data.url), ext(r.data.urlWhite, _t('h.6c2e1271')), ext(r.data.urlBlack, _t('h.9551db11')));
  };
  if ($('#race-go', box)) $('#race-go', box).onclick = async (e) => {
    const r = await act(e.target, () => L.api('/api/racer', { method: 'POST' }), _t('h.f34f9e5a'));
    if (r.ok) { $('#race-out', box).innerHTML = _t('h.2d1afa09', esc(r.data.id), ext(r.data.url, _t('h.51bc0803'))); $('#race-id', box).value = r.data.id; }
  };
  $('#race-res', box).onclick = async () => {
    const r = await L.api(`/api/racer/${$('#race-id', box).value.trim()}`);
    $('#race-out', box).innerHTML = r.ok ? `<div class="card small">${(r.data.players || []).map((p) => _t('h.b1eafb0d', esc(p.name), p.score)).join('') || _t('h.70088c99')}</div>` : `<p class="err">${esc(r.error)}</p>`;
  };
  L.api('/api/bot/online', { query: { nb: 30 } }).then((r) => {
    const b = $('#pl-bots', box);
    if (!r.ok) return fail(b, r);
    const list = Array.isArray(r.data) ? r.data : [];
    b.innerHTML = _t('h.8917befa', list.map((u) => `<span class="chip">🤖 ${userLink(u.username)} ${u.perfs?.blitz?.rating || ''}</span>`).join(''));
  });
}
async function loadChallenges() {
  const b = $('#pl-ch');
  if (!b) return;
  busy(b);
  const r = await L.api('/api/challenge');
  if (!r.ok) return fail(b, r);
  const row = (c, dir) => `<div class="row-item">${dir === 'in' ? `📩 ${userLink(c.challenger?.name)} (${c.challenger?.rating || '?'})` : `📤 ${userLink(c.destUser?.name || _t('h.6563f609'))}`} · ${esc(c.timeControl?.show || (c.timeControl?.type === 'unlimited' ? _t('h.98a1bf67') : ''))} · ${c.rated ? _t('h.ecc10547') : _t('h.a8d84e82')} · ${esc(PERF_KO[c.perf?.key] || c.speed || '')}
    ${dir === 'in' ? _t('h.338659b0', c.id, c.id) : _t('h.7884e743', c.id)}</div>`;
  const ins = r.data?.in || [], outs = r.data?.out || [];
  b.innerHTML = [...ins.map((c) => row(c, 'in')), ...outs.map((c) => row(c, 'out'))].join('') || _t('h.688ffc43');
  b.querySelectorAll('[data-acc]').forEach((x) => (x.onclick = async () => { const r2 = await act(x, () => L.api(`/api/challenge/${x.dataset.acc}/accept`, { method: 'POST' }), _t('h.7afa82be')); if (r2.ok) { $('#dlg-hub').close(); ctx.onPlayGame(x.dataset.acc); } }));
  b.querySelectorAll('[data-dec]').forEach((x) => (x.onclick = async () => { await act(x, () => L.api(`/api/challenge/${x.dataset.dec}/decline`, { method: 'POST', form: { reason: 'generic' } }), _t('h.f7a0eee0')); loadChallenges(); }));
  b.querySelectorAll('[data-can]').forEach((x) => (x.onclick = async () => { await act(x, () => L.api(`/api/challenge/${x.dataset.can}/cancel`, { method: 'POST' }), _t('h.dbe4db68')); loadChallenges(); }));
}
export { loadChallenges };

// ── 🧩 퍼즐 ──
async function tabPuzzle() {
  const box = setMain(_t('h.f0ec6d76', THEMES.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')));
  // 퍼즐 연속 풀기: 들어오면 바로 한 문제, 맞히면 자동으로 다음 문제
  const pzTok = ++puzzleSession;
  const alive = () => pzTok === puzzleSession && $('#dlg-hub').open;
  let streak = 0, solved = 0, tried = 0;
  const score = () => _t('h.ea10d19d', tried, solved, streak);
  const play = (j, angle) => {
    if (!j?.puzzle) return ctx.toast(_t('h.49776272'));
    viewer.startPuzzle({ ...j.puzzle, pgn: j.game.pgn }, {
      onDone: async (win) => {
        tried++;
        if (win && !viewer.puzzle?.failed) { solved++; streak++; } else streak = 0;
        let ratingTxt = '';
        if (angle) {
          const r = await L.api(`/api/puzzle/batch/${angle}`, { method: 'POST', json: { solutions: [{ id: j.puzzle.id, win, rated: true }] } });
          const g = r.data?.glicko;
          const rd = r.data?.rounds?.[0];
          if (r.ok) ratingTxt = `${rd?.ratingDiff != null ? _t('h.8fae660b', rd.ratingDiff >= 0 ? '+' : '', rd.ratingDiff) : ''}${g ? ` → ${Math.round(g.rating)}` : ''}`;
        }
        if (!alive()) return;
        viewer.setActions([[_t('h.3fd65482'), () => nextPuzzle()], [_t('h.64b21f35'), () => window.open(`${LO}/training/${j.puzzle.id}`, '_blank')]]);
        if (win) {
          // 맞히면 2초 뒤 자동으로 다음 문제
          viewer.setStatus(_t('h.14093481', ratingTxt, score()));
          const id = j.puzzle.id;
          const timer = setTimeout(() => { if (alive() && viewer.puzzle?.id === id) nextPuzzle(); }, 2000);
          $('#pz-stop')?.addEventListener('click', (e) => { e.preventDefault(); clearTimeout(timer); viewer.setStatus(_t('h.6dd4abd5', ratingTxt, score())); });
        } else {
          viewer.setStatus(_t('h.adbe4e45', ratingTxt, score()));
        }
      },
    });
  };
  // 문제를 한 번에 여러 개 받아 두고 하나씩 꺼냄
  let queue = [], qKey = '';
  const nextPuzzle = async () => {
    if (!alive()) return;
    const angle = $('#pz-theme')?.value || 'mix';
    const diff = $('#pz-diff')?.value || 'normal';
    const key = `${angle}|${diff}`;
    if (key !== qKey) { queue = []; qKey = key; }
    if (!queue.length) {
      viewer.setStatus?.(_t('h.9f0015f3'));
      const r = await L.api(`/api/puzzle/batch/${angle}`, { query: { nb: 10, difficulty: diff } });
      queue = r.ok ? (r.data?.puzzles || []) : [];
      if (!queue.length) {
        const r2 = await L.api('/api/puzzle/next', { query: { angle, difficulty: diff } });
        if (!alive()) return;
        return r2.ok ? play(r2.data, null) : ctx.toast(_t('h.7a798d3e', r2.error || r.error));
      }
    }
    if (!alive()) return;
    play(queue.shift(), angle);
  };
  $('#pz-main', box).onclick = () => { puzzleSession++; viewer.hide(); $('#dlg-hub').close(); ctx.onPuzzles(); };
  $('#pz-daily', box).onclick = async () => { const r = await L.api('/api/puzzle/daily'); r.ok ? play(r.data, null) : ctx.toast(`⚠️ ${r.error}`); };
  $('#pz-next', box).onclick = () => nextPuzzle();
  // 주제·난이도를 바꾸면 바로 새 문제
  $('#pz-theme', box).onchange = () => nextPuzzle();
  $('#pz-diff', box).onchange = () => nextPuzzle();
  nextPuzzle(); // 퍼즐 탭을 열면 바로 시작
  $('#pz-open', box).onclick = async () => { const r = await L.api(`/api/puzzle/${$('#pz-id', box).value.trim()}`); r.ok ? play(r.data, null) : ctx.toast(`⚠️ ${r.error}`); };

  (async () => {
    // 최근 30일에 푼 퍼즐이 없으면 리체스가 404를 돌려줌 → 90일로 한 번 더
    let r = await L.api('/api/puzzle/dashboard/30');
    let days = 30;
    if (r.status === 404) { r = await L.api('/api/puzzle/dashboard/90'); days = 90; }
    return { r, days };
  })().then(({ r, days }) => {
    const b = $('#pz-dash', box);
    if (r.status === 404) { b.innerHTML = _t('h.6b9912d8'); return; }
    if (!r.ok) return fail(b, r);
    if (days !== 30) b.previousElementSibling && (b.previousElementSibling.textContent = _t('h.7a1a4913', days));
    const g = r.data?.global || {};
    const th = Object.entries(r.data?.themes || {}).map(([k, v]) => ({ k, ...v.results, name: v.theme })).sort((a, b) => a.performance - b.performance);
    b.innerHTML = _t('h.a910f2af', g.nb || 0, g.firstWins || 0, (g.nb || 0) - (g.firstWins || 0) - (g.replayWins || 0), g.performance || '-', th.length ? _t('h.a2f52241', th.slice(0, 12).map((t) => `<tr><td>${esc(THEMES.find((x) => x[0] === t.k)?.[1] || t.name || t.k)}</td><td>${t.nb}</td><td>${t.nb ? Math.round((t.firstWins / t.nb) * 100) : 0}%</td><td>${t.performance}</td></tr>`).join('')) : '');
  });
  L.api('/api/puzzle/replay/30/mix').then((r) => {
    const b = $('#pz-replay', box);
    if (!r.ok) { b.innerHTML = _t('h.38d560c6'); return; }
    const ids = r.data?.replay?.remaining || [];
    b.innerHTML = ids.length ? `<div class="chips">${ids.slice(0, 30).map((id) => `<button class="chip btn small" data-pz="${id}">${id}</button>`).join('')}</div>` : _t('h.b37ae42c');
    b.querySelectorAll('[data-pz]').forEach((x) => (x.onclick = async () => { const p = await L.api(`/api/puzzle/${x.dataset.pz}`); if (p.ok) play(p.data, null); }));
  });
  L.api('/api/puzzle/activity', { query: { max: 20 }, accept: 'application/x-ndjson' }).then((r) => {
    const b = $('#pz-act', box);
    if (!r.ok) return fail(b, r);
    const list = Array.isArray(r.data) ? r.data : [];
    b.innerHTML = list.length ? list.map((a) => _t('h.1cc75ce4', a.win ? '✅' : '❌', fmtDate(a.date), a.puzzle?.id, a.puzzle?.rating, a.puzzle?.id)).join('') : _t('h.7f10f588');
    b.querySelectorAll('[data-pz]').forEach((x) => (x.onclick = async () => { const p = await L.api(`/api/puzzle/${x.dataset.pz}`); if (p.ok) play(p.data, null); }));
  });
  L.api(`/api/storm/dashboard/${ctx.me()}`, { query: { days: 30 } }).then((r) => {
    const b = $('#pz-storm', box);
    if (!r.ok) return fail(b, r);
    const h = r.data?.high || {};
    b.innerHTML = _t('h.e97b9463', h.allTime ?? 0, h.month ?? 0, h.week ?? 0, h.day ?? 0, ext(`${LO}/storm`, _t('h.60d0510c')));
  });
}

// ── 📚 기록·복기 ──
async function tabGames(user) {
  const who = user || ctx.me();
  const box = setMain(_t('h.4cc1947a', esc(who), ['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'chess960'].map((k) => `<option value="${k}">${PERF_KO[k]}</option>`).join('')));
  const list = $('#gm-list', box);
  const render = (games) => {
    if (!games.length) { list.innerHTML = _t('h.0e8fcf4f'); return; }
    list.innerHTML = games.map((g) => {
      const w = g.players?.white, b = g.players?.black;
      const nm = (p) => p?.user?.name || (p?.aiLevel ? `AI Lv${p.aiLevel}` : '?');
      const mine = w?.user?.id === who.toLowerCase() ? 'white' : 'black';
      const rk = !g.winner ? 'd' : g.winner === mine ? 'w' : 'l';
      const res = rk === 'd' ? '½' : rk === 'w' ? _t('h.3b1908b7') : _t('h.36260e2c');
      return _t('h.b35be25f', rk === 'w' ? 'good' : rk === 'l' ? 'bad' : '', res, esc(nm(w)), w?.rating ? `(${w.rating})` : '', esc(nm(b)), b?.rating ? `(${b.rating})` : '', esc(PERF_KO[g.perf] || g.perf || ''), esc(STATUS_KO[g.status] || g.status), fmtDay(g.createdAt), g.opening ? ` · ${esc(g.opening.name)}` : '', g.players?.[mine]?.analysis?.accuracy ? _t('h.fe739b9a', g.players[mine].analysis.accuracy) : '', esc(g.id));
    }).join('');
  };
  $('#gm-load', box).onclick = async () => {
    busy(list);
    const r = await L.api(`/api/games/user/${who}`, { accept: 'application/x-ndjson', query: { max: $('#gm-max', box).value, perfType: $('#gm-perf', box).value, vs: $('#gm-vs', box).value.trim(), opening: true, accuracy: true, moves: false } });
    r.ok ? render(Array.isArray(r.data) ? r.data : []) : fail(list, r);
  };
  $('#gm-imports', box).onclick = async () => {
    busy(list);
    const r = await L.api('/api/games/export/imports');
    if (!r.ok) return fail(list, r);
    const pgns = L.splitPgn(r.text);
    list.innerHTML = pgns.length ? pgns.slice(0, 100).map((p, i) => { const h = Object.fromEntries([...p.matchAll(/\[(\w+) "([^"]*)"\]/g)].map((m) => [m[1], m[2]])); return _t('h.f07cce2c', esc(h.White), esc(h.Black), esc(h.Result), esc(h.Date), i); }).join('') : _t('h.a734a4b7');
    list.querySelectorAll('[data-pgn]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pgns[+a.dataset.pgn], goEnd: false }); }));
  };
  $('#gm-bm', box).onclick = async () => {
    busy(list);
    const r = await L.api('/api/games/export/bookmarks', { accept: 'application/x-ndjson', query: { max: 50, opening: true } });
    r.ok ? render(Array.isArray(r.data) ? r.data : r.data ? [r.data] : []) : fail(list, r);
  };
  $('#gm-open', box).onclick = () => { const v = $('#gm-id', box).value.trim(); const id = (v.match(/lichess\.org\/(\w{8})/) || [])[1] || v.slice(0, 8); if (id) openGame(id); };
  $('#gm-ctb', box).onclick = async () => {
    const o = $('#gm-ct', box).value.trim();
    const r = await L.api(`/api/crosstable/${who}/${o}`, { query: { matchup: true } });
    $('#gm-ctout', box).innerHTML = r.ok ? _t('h.275d118e', Object.entries(r.data.users || {}).map(([u, s]) => `${esc(u)} ${s}`).join(' : '), r.data.nbGames) : `<p class="err">${esc(r.error)}</p>`;
  };
  $('#gm-load', box).click();
}

// ── 📺 TV·중계 ──
async function tabWatch() {
  const box = setMain(_t('h.34faca46'));
  L.api('/api/tv/channels').then((r) => {
    const b = $('#w-tv', box);
    if (!r.ok) return fail(b, r);
    b.innerHTML = `<div class="chips">${Object.entries(r.data || {}).map(([k, c]) => `<button class="chip btn small" data-ch="${esc(k)}">📺 ${esc(PERF_KO[k[0].toLowerCase() + k.slice(1)] || k)} · ${esc(c.user?.name)} (${c.rating})</button>`).join('')}</div>`;
    b.querySelectorAll('[data-ch]').forEach((x) => (x.onclick = () => watchTv(x.dataset.ch)));
  });
  L.api('/api/broadcast/top').then((r) => {
    const b = $('#w-bc', box);
    if (!r.ok) return fail(b, r);
    const items = [...(r.data?.active || []).map((x) => ({ ...x, live: true })), ...(r.data?.upcoming || []), ...((r.data?.past?.currentPageResults) || []).slice(0, 10)];
    b.innerHTML = items.map((x) => _t('h.66aedd1e', x.live ? '🔴 ' : '', esc(x.tour?.name), esc(x.round?.name || ''), x.round?.startsAt ? fmtDate(x.round.startsAt) : '', esc(x.tour?.id))).join('') || _t('h.2903d265');
    b.querySelectorAll('[data-tour]').forEach((x) => (x.onclick = () => openTour(x.dataset.tour)));
  });
  L.api('/api/streamer/live').then((r) => {
    const b = $('#w-str', box);
    if (!r.ok) return fail(b, r);
    const list = Array.isArray(r.data) ? r.data : [];
    b.innerHTML = list.length ? list.slice(0, 30).map((s) => `<div class="row-item">🎥 ${userLink(s.name)} ${s.title ? `<span class="title">${esc(s.title)}</span>` : ''} <span class="muted small">${esc(s.stream?.status || '')}</span> ${s.stream?.service ? ext(s.stream.service === 'twitch' ? `https://twitch.tv/${s.streamer?.twitch?.split('/').pop() || ''}` : (s.streamer?.youTube || `${LO}/streamer/${s.id}`), _t('h.0ef3d144')) : ''}</div>`).join('') : _t('h.969dbc4a');
  });
  $('#w-cur', box).onclick = () => watchUser($('#w-user', box).value.trim());
}

function watchTv(channel) {
  closeStreams();
  viewer.load({ fen: undefined, title: _t('h.5e3e6ce4', esc(channel)), actions: [[_t('h.aa35b8cb'), () => { closeStreams(); viewer.setStatus(_t('h.2e80d511')); }]] });
  let secs = {};
  let lastAt = Date.now();
  const tick = () => {
    const el2 = (s) => (s == null ? '' : `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`);
    const turn = viewer.fens[viewer.fens.length - 1]?.split(' ')[1];
    const pass = (Date.now() - lastAt) / 1000;
    viewer.renderPlayers({ w: el2(secs.w - (turn === 'w' ? pass : 0)), b: el2(secs.b - (turn === 'b' ? pass : 0)) });
  };
  const path = `/api/tv/${channel}/feed`;
  track(L.stream(path, (m) => {
    if (m.t === 'featured') {
      const d = m.d;
      const p = (c) => d.players.find((x) => x.color === c);
      viewer.stopLive();
      viewer.clear();
      viewer.fens = [d.fen.split(' ').length >= 4 ? d.fen : `${d.fen} w - - 0 1`];
      viewer.players = { w: `${p('white').user?.title ? p('white').user.title + ' ' : ''}${p('white').user?.name} (${p('white').rating})`, b: `${p('black').user?.title ? p('black').user.title + ' ' : ''}${p('black').user?.name} (${p('black').rating})` };
      viewer.board.setOrientation(d.orientation === 'black' ? 'b' : 'w');
      secs = { w: p('white').seconds, b: p('black').seconds };
      lastAt = Date.now();
      viewer.go(0);
      viewer.setStatus(_t('h.d2e70860', esc(d.id), ext(`${LO}/${d.id}`)));
      clearInterval(viewer.clockTimer);
      viewer.clockTimer = setInterval(tick, 500);
    } else if (m.t === 'fen') {
      secs = { w: m.d.wc, b: m.d.bc };
      lastAt = Date.now();
      viewer.setLive(m.d.fen, m.d.lm);
    }
  }, { onEnd: (r) => { if (!r.ok) viewer.setStatus(`⚠️ ${esc(r.error)}`); } }));
}

async function watchUser(u) {
  if (!u) return;
  const r = await L.api(`/api/user/${u}/current-game`, { accept: 'application/json', query: { pgnInJson: true } });
  if (!r.ok) return ctx.toast(`⚠️ ${r.error === 'HTTP 404' ? _t('h.67efea24') : r.error}`);
  watchGame(r.data.id);
}

function watchGame(id) {
  closeStreams();
  viewer.load({ title: _t('h.f0dbe689', esc(id)), actions: [[_t('h.aa35b8cb'), () => closeStreams()], [_t('h.8eac277a'), () => window.open(`${LO}/${id}`, '_blank')]] });
  track(L.stream(`/api/stream/game/${id}`, (m) => {
    if (m.id && m.players) {
      viewer.players = { w: `${m.players.white?.user?.name || 'AI'} (${m.players.white?.rating || ''})`, b: `${m.players.black?.user?.name || 'AI'} (${m.players.black?.rating || ''})` };
      if (m.initialFen && m.initialFen !== 'startpos' && viewer.moves.length === 0) viewer.fens = [m.initialFen];
      if (m.fen) viewer.setLive(m.fen, m.lastMove);
      if (m.status?.name && m.status.name !== 'started') viewer.setStatus(_t('h.be99b23c', esc(STATUS_KO[m.status.name] || m.status.name)));
    } else if (m.fen) viewer.setLive(m.fen, m.lm);
  }));
}

async function openTour(tourId) {
  const r = await L.api(`/api/broadcast/${tourId}`);
  if (!r.ok) return ctx.toast(`⚠️ ${r.error}`);
  const t = r.data;
  const box = setMain(_t('h.04d7ea95', esc(t.tour?.name), esc(t.tour?.info?.format || ''), esc(t.tour?.info?.location || ''), (t.rounds || []).map((rd) => _t('h.f0ca27d6', rd.ongoing ? '🔴' : rd.finished ? '✔' : '⏳', esc(rd.name), rd.startsAt ? fmtDate(rd.startsAt) : '', esc(rd.id), rd.ongoing ? 1 : 0)).join('')));
  $('#bc-back', box).onclick = () => openTab('watch');
  $('#bc-players', box).onclick = async () => {
    const p = await L.api(`/broadcast/${tourId}/players`);
    $('#bc-games', box).innerHTML = p.ok ? _t('h.ab9149cf', arr(p.data).map((x) => `<tr><td>${esc(x.title || '')} ${esc(x.name)}</td><td>${x.rating || ''}</td><td>${x.score ?? ''}</td><td>${x.played ?? ''}</td></tr>`).join('')) : `<p class="err">${esc(p.error)}</p>`;
  };
  box.querySelectorAll('[data-round]').forEach((x) => (x.onclick = () => openRound(x.dataset.round, x.dataset.live === '1')));
}
async function openRound(roundId, live) {
  const b = $('#bc-games');
  busy(b);
  const r = await L.api(`/api/broadcast/round/${roundId}.pgn`);
  if (!r.ok) return fail(b, r);
  const pgns = L.splitPgn(r.text);
  const head = (p) => Object.fromEntries([...p.matchAll(/\[(\w+) "([^"]*)"\]/g)].map((m) => [m[1], m[2]]));
  b.innerHTML = _t('h.fb8a4d7a', pgns.length, live ? _t('h.09116896') : '') + pgns.map((p, i) => { const h = head(p); return _t('h.576d2f18', esc(h.White), h.WhiteElo ? `(${h.WhiteElo})` : '', esc(h.Black), h.BlackElo ? `(${h.BlackElo})` : '', esc(h.Result), i); }).join('');
  b.querySelectorAll('[data-i]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pgns[+a.dataset.i] }); }));
  $('#bc-refresh', b)?.addEventListener('click', () => openRound(roundId, live));
}

// ── 👥 사람 ──
async function tabPeople(user) {
  const box = setMain(_t('h.c6ab4a8e', esc(user || '')));
  let t;
  $('#pp-q', box).oninput = (e) => {
    clearTimeout(t);
    const q = e.target.value.trim();
    if (q.length < 3) { $('#pp-ac', box).innerHTML = ''; return; }
    t = setTimeout(async () => {
      const r = await L.api('/api/player/autocomplete', { query: { term: q, object: true } });
      $('#pp-ac', box).innerHTML = (r.data?.result || []).slice(0, 12).map((u) => `<span class="chip">${u.online ? '🟢' : '⚪'} ${userLink(u.name)}</span>`).join('');
    }, 300);
  };
  $('#pp-go', box).onclick = () => showUser($('#pp-q', box).value.trim());
  if (user) showUser(user);
  L.api('/api/player').then((r) => {
    const b = $('#pp-top', box);
    if (!r.ok) return fail(b, r);
    b.innerHTML = `<div class="tops">${Object.entries(r.data || {}).filter(([, list]) => Array.isArray(list)).map(([k, list]) => `<div class="card small"><b>${esc(PERF_KO[k] || k)}</b>${list.slice(0, 10).map((u, i) => `<div>${i + 1}. ${u.title ? `<span class="title">${esc(u.title)}</span> ` : ''}${userLink(u.username)} ${u.perfs?.[k]?.rating || ''}</div>`).join('')}</div>`).join('')}</div>`;
  });
  $('#fide-go', box).onclick = async () => {
    const out = $('#fide-out', box);
    busy(out);
    const r = await L.api('/api/fide/player', { query: { q: $('#fide-q', box).value.trim() } });
    if (!r.ok) return fail(out, r);
    out.innerHTML = (r.data || []).slice(0, 30).map((p) => _t('h.adebf1d3', p.title ? `<span class="title">${esc(p.title)}</span> ` : '', esc(p.name), esc(p.federation || ''), p.standard || '-', p.rapid || '-', p.blitz || '-', p.id)).join('') || _t('h.630ab58c');
    out.querySelectorAll('[data-fide]').forEach((x) => (x.onclick = async () => {
      const h = await L.api(`/api/fide/player/${x.dataset.fide}/ratings`);
      const pts = h.data?.standard || h.data?.ratings || [];
      x.insertAdjacentHTML('afterend', `<div class="muted small">${h.ok ? esc(JSON.stringify(h.data).slice(0, 400)) : esc(h.error)}</div>`);
      x.remove();
      void pts;
    }));
  };
}

async function showUser(u) {
  if (!u) return;
  const b = $('#pp-user');
  busy(b);
  const r = await L.api(`/api/user/${u}`, { query: { trophies: true, profile: true, rank: true } });
  if (!r.ok) return fail(b, r);
  const d = r.data;
  const me = ctx.me().toLowerCase() === d.id;
  b.innerHTML = _t('h.2ed8bbd2', d.title ? `<span class="title">${esc(d.title)}</span> ` : '', esc(d.username), d.online ? '🟢' : '', d.patron ? '💎' : '', esc(d.profile?.flag || ''), esc(d.profile?.location || ''), fmtDay(d.createdAt), fmtDate(d.seenAt), d.count?.all ?? 0, d.disabled ? _t('h.25a680f0') : '', d.tosViolation ? _t('h.342279c4') : '', d.profile?.bio ? `<p>${esc(d.profile.bio)}</p>` : '', ratingsTable(d.perfs), me ? '' : _t('h.d281a236', can('follow:write') ? `<button class="btn small" id="u-follow">${d.following ? _t('h.3abd5293') : _t('h.9b74075a')}</button>
      <button class="btn small" id="u-block">${d.blocking ? _t('h.b80f64fc') : _t('h.bb856036')}</button>` : '', can('msg:write') ? _t('h.17153d72') : ''), can('note:write') ? _t('h.9428d321') : '', ext(d.url), Object.keys(d.perfs || {}).map((k) => `<option value="${k}">${PERF_KO[k] || k}</option>`).join(''));
  const extra = $('#u-extra', b);
  const q = (id) => $(id, b);
  q('#u-follow')?.addEventListener('click', async (e) => { await act(e.target, () => L.api(`/api/rel/${d.following ? 'unfollow' : 'follow'}/${d.id}`, { method: 'POST' }), d.following ? _t('h.2f0e42fe') : _t('h.6041d358')); showUser(u); });
  q('#u-block')?.addEventListener('click', async (e) => { if (!confirmAct(d.blocking ? _t('h.acc5a1e4') : _t('h.2c03f8f9', d.username))) return; await act(e.target, () => L.api(`/api/rel/${d.blocking ? 'unblock' : 'block'}/${d.id}`, { method: 'POST' })); showUser(u); });
  q('#u-msg')?.addEventListener('click', () => {
    extra.innerHTML = _t('h.b8195a05', esc(d.username));
    $('#u-msgs', extra).onclick = async (e) => {
      const text = $('#u-msgt', extra).value.trim();
      if (!text) return;
      if (!confirmAct(_t('h.b9917ef5', d.username, text))) return;
      const r2 = await act(e.target, () => L.api(`/inbox/${d.id}`, { method: 'POST', form: { text } }), _t('h.66c1d708'));
      if (r2.ok) extra.innerHTML = '';
    };
  });
  q('#u-ch')?.addEventListener('click', () => { openTab('play'); setTimeout(() => { const i = $('#ch-user'); if (i) i.value = d.username; }, 0); });
  q('#u-games').onclick = () => openTab('games', d.username);
  q('#u-watch').onclick = () => watchUser(d.id);
  if (q('#u-note')) q('#u-note').onclick = async () => {
    const n = await L.api(`/api/user/${d.id}/note`);
    extra.innerHTML = _t('h.9fec689d', (Array.isArray(n.data) ? n.data : []).map((x) => `<div>${fmtDay(x.date)}: ${esc(x.text)}</div>`).join('') || _t('h.07098d5c'));
    $('#u-notes', extra).onclick = async (e) => { const text = $('#u-notet', extra).value.trim(); if (text) { await act(e.target, () => L.api(`/api/user/${d.id}/note`, { method: 'POST', form: { text } }), _t('h.058f217f')); q('#u-note').click(); } };
  };
  q('#u-teams').onclick = async () => { const t = await L.api(`/api/team/of/${d.id}`); extra.innerHTML = t.ok ? arr(t.data).map((x) => _t('h.1a8a1124', esc(x.id), esc(x.name), x.nbMembers)).join('') || _t('h.b4d4e4a0') : `<p class="err">${esc(t.error)}</p>`; bindTeams(extra); };
  q('#u-tours').onclick = async () => { const t = await L.api(`/api/user/${d.id}/tournament/played`, { query: { nb: 20 }, accept: 'application/x-ndjson' }); extra.innerHTML = t.ok ? (Array.isArray(t.data) ? t.data : []).map((x) => `<div class="row-item">🏆 ${esc(x.tournament?.fullName)} · ${x.player?.rank ? _t('h.8655f37d', x.player.rank) : ''} ${x.player?.score != null ? _t('h.6d0d45da', x.player.score) : ''} · ${fmtDay(x.tournament?.startsAt)}</div>`).join('') || _t('h.7f10f588') : `<p class="err">${esc(t.error)}</p>`; };
  q('#u-studies').onclick = () => openTab('study', d.id);
  L.api(`/api/user/${d.id}/rating-history`).then((h) => { const x = q('#u-hist'); if (x) x.innerHTML = h.ok ? ratingChart(h.data || []) : ''; });
  L.api(`/api/user/${d.id}/activity`).then((h) => { const x = q('#u-act'); if (x) x.innerHTML = h.ok ? activityHtml(h.data || []) : ''; });
  q('#u-perfgo').onclick = async () => {
    const p = await L.api(`/api/user/${d.id}/perf/${q('#u-perf').value}`);
    const o = q('#u-perfout');
    if (!p.ok) return fail(o, p);
    const s = p.data.stat || {}, c = s.count || {};
    o.innerHTML = _t('h.cdf35918', Math.round(p.data.perf?.glicko?.rating || 0), p.data.rank ? _t('h.1be470a2', p.data.rank) : '', p.data.percentile != null ? _t('h.bd86d40a', (100 - p.data.percentile).toFixed(1)) : '', c.all || 0, c.win || 0, c.loss || 0, c.draw || 0, c.rated || 0, c.berserk ?? '-', s.highest?.int || '-', fmtDay(Date.parse(s.highest?.at)), s.lowest?.int || '-', s.resultStreak?.win?.max?.v ?? '-', s.resultStreak?.loss?.max?.v ?? '-', (s.bestWins?.results || []).length ? _t('h.4cceaf9e', s.bestWins.results.slice(0, 5).map((w) => `${esc(w.opId?.name)} (${w.opRating})`).join(', ')) : '');
  };
}

// ── 🏆 대회·팀 ──
function bindTeams(root) { root.querySelectorAll('[data-team]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); showTeam(a.dataset.team); })); }
async function tabEvents() {
  const box = setMain(_t('h.e4115979', can('team:read') ? _t('h.052fe49e') : ''));
  L.api('/api/tournament').then((r) => {
    const b = $('#ev-arena', box);
    if (!r.ok) return fail(b, r);
    const row = (t, st) => _t('h.88b25f57', st === 'started' ? '🔴' : st === 'created' ? '⏳' : '✔', esc(t.fullName), t.clock ? `${t.clock.limit / 60}+${t.clock.increment}` : '', t.minutes, t.nbPlayers, fmtDate(t.startsAt), t.id);
    b.innerHTML = [...(r.data?.started || []).map((t) => row(t, 'started')), ...(r.data?.created || []).slice(0, 15).map((t) => row(t, 'created')), ...(r.data?.finished || []).slice(0, 5).map((t) => row(t, 'finished'))].join('');
    b.querySelectorAll('[data-arena]').forEach((x) => (x.onclick = () => showArena(x.dataset.arena)));
  });
  $('#sw-go', box).onclick = async () => {
    const id = $('#sw-id', box).value.trim();
    const r = await L.api(`/api/swiss/${id}`);
    const o = $('#sw-out', box);
    if (!r.ok) return fail(o, r);
    const s = r.data;
    o.innerHTML = _t('h.cdddec04', esc(s.name), esc(s.status), s.round, s.nbRounds, s.nbPlayers, s.clock ? `${s.clock.limit / 60}+${s.clock.increment}` : '', can('tournament:write') ? _t('h.798edbf8') : '', ext(`${LO}/swiss/${id}`));
    if ($('#sw-join', o)) $('#sw-join', o).onclick = (e) => act(e.target, () => L.api(`/api/swiss/${id}/join`, { method: 'POST' }), _t('h.994855ba'));
    if ($('#sw-wd', o)) $('#sw-wd', o).onclick = (e) => act(e.target, () => L.api(`/api/swiss/${id}/withdraw`, { method: 'POST' }), _t('h.228db26f'));
    $('#sw-res', o).onclick = async () => { const x = await L.api(`/api/swiss/${id}/results`, { query: { nb: 30 }, accept: 'application/x-ndjson' }); $('#sw-x', o).innerHTML = (Array.isArray(x.data) ? x.data : []).map((p) => _t('h.d9c954d6', p.rank, userLink(p.username), p.points, p.rating)).join(''); };
    $('#sw-games', o).onclick = async () => { const x = await L.api(`/api/swiss/${id}/games`, { query: { max: 30 } }); const pg = L.splitPgn(x.text || ''); $('#sw-x', o).innerHTML = pg.map((p, i) => `<div><a href="#" data-sp="${i}">${esc((p.match(/\[White "([^"]*)"/) || [])[1])} – ${esc((p.match(/\[Black "([^"]*)"/) || [])[1])}</a></div>`).join(''); $('#sw-x', o).querySelectorAll('[data-sp]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pg[+a.dataset.sp] }); })); };
  };
  L.api('/api/simul').then((r) => {
    const b = $('#ev-simul', box);
    if (!r.ok) return fail(b, r);
    const list = [...(r.data?.started || []).map((s) => ({ ...s, st: _t('h.f65dd790') })), ...(r.data?.created || []).map((s) => ({ ...s, st: _t('h.5d9d62ba') })), ...(r.data?.pending || []).map((s) => ({ ...s, st: _t('h.9c8aa045') }))];
    b.innerHTML = list.map((s) => _t('h.322e512c', s.st, esc(s.fullName || s.name), userLink(s.host?.name), s.host?.rating || '', s.nbPairings || s.nbApplicants || 0, ext(`${LO}/simul/${s.id}`))).join('') || _t('h.06f22d5d');
  });
  L.api(`/api/team/of/${ctx.me()}`).then((r) => {
    const b = $('#ev-myteams', box);
    if (!r.ok) return fail(b, r);
    b.innerHTML = arr(r.data).map((x) => _t('h.1a8a1124', esc(x.id), esc(x.name), x.nbMembers)).join('') || _t('h.ef05e957');
    bindTeams(b);
  });
  const showTeams = (r) => { const o = $('#tm-out', box); if (!r.ok) return fail(o, r); o.innerHTML = (r.data?.currentPageResults || []).map((x) => _t('h.1a8a1124', esc(x.id), esc(x.name), x.nbMembers)).join('') || _t('h.630ab58c'); bindTeams(o); };
  $('#tm-go', box).onclick = async () => showTeams(await L.api('/api/team/search', { query: { text: $('#tm-q', box).value.trim() } }));
  $('#tm-pop', box).onclick = async () => showTeams(await L.api('/api/team/all'));
  if (can('team:read')) L.api('/team/updates').then((r) => {
    const b = $('#ev-upd', box);
    if (!r.ok) { b.innerHTML = _t('h.57116f3b'); return; }
    const list = Array.isArray(r.data) ? r.data : [];
    b.innerHTML = list.slice(0, 10).map((u) => `<div class="row-item">${esc(u.team?.name || '')}: ${esc(u.text || u.content || JSON.stringify(u).slice(0, 120))}</div>`).join('') || _t('h.57116f3b');
  });
}
async function showArena(id) {
  const r = await L.api(`/api/tournament/${id}`);
  if (!r.ok) return ctx.toast(`⚠️ ${r.error}`);
  const t = r.data;
  const box = setMain(_t('h.e3217583', esc(t.fullName), can('tournament:write') ? _t('h.a5ed8a27') : '', ext(`${LO}/tournament/${id}`), t.clock ? `${t.clock.limit / 60}+${t.clock.increment}` : '', t.minutes, t.nbPlayers, t.isFinished ? _t('h.bfa7e0f7') : t.isStarted ? _t('h.7890cafc') : _t('h.9056902d', fmtDate(Date.parse(t.startsAt))), (t.standing?.players || []).map((p) => _t('h.38d54307', p.rank, userLink(p.name), p.rating, p.score)).join('') || _t('h.06638fd4'), t.podium ? _t('h.c3eaff69', t.podium.map((p, i) => `<div>${['🥇', '🥈', '🥉'][i]} ${userLink(p.name)} (${p.rating})</div>`).join('')) : ''));
  $('#ar-back', box).onclick = () => openTab('events');
  if ($('#ar-join', box)) $('#ar-join', box).onclick = (e) => act(e.target, () => L.api(`/api/tournament/${id}/join`, { method: 'POST' }), _t('h.fee032db'));
  if ($('#ar-wd', box)) $('#ar-wd', box).onclick = (e) => act(e.target, () => L.api(`/api/tournament/${id}/withdraw`, { method: 'POST' }), _t('h.7b3cc206'));
  $('#ar-games', box).onclick = async () => { const x = await L.api(`/api/tournament/${id}/games`, { query: { max: 30 } }); const pg = L.splitPgn(x.text || ''); $('#ar-x', box).innerHTML = _t('h.da468cd4') + pg.map((p, i) => `<div><a href="#" data-ap="${i}">${esc((p.match(/\[White "([^"]*)"/) || [])[1])} – ${esc((p.match(/\[Black "([^"]*)"/) || [])[1])} ${esc((p.match(/\[Result "([^"]*)"/) || [])[1])}</a></div>`).join(''); $('#ar-x', box).querySelectorAll('[data-ap]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pg[+a.dataset.ap] }); })); };
}
async function showTeam(id) {
  const r = await L.api(`/api/team/${id}`);
  const box = $('#team-detail') || setMain('<div id="team-detail"></div>');
  if (!r.ok) return fail(box, r);
  const t = r.data;
  box.innerHTML = _t('h.8e0305de', esc(t.name), (t.leaders || [t.leader]).filter(Boolean).map((l) => userLink(l.name)).join(', '), t.nbMembers, t.open ? _t('h.f9b77566') : _t('h.00e1d0b6'), esc((t.description || '').slice(0, 400)), can('team:write') ? `<button class="btn small" id="tm-join">${t.joined ? _t('h.80fa14fb') : _t('h.8b92576f')}</button>` : '', can('team:read') ? _t('h.f164e280') : '', can('team:lead') ? _t('h.bede59af') : '', ext(`${LO}/team/${id}`));
  box.scrollIntoView({ behavior: 'smooth' });
  const x = $('#tm-x', box);
  if ($('#tm-join', box)) $('#tm-join', box).onclick = async (e) => { if (!confirmAct(t.joined ? _t('h.7d8c3455') : _t('h.7b90fa3e'))) return; await act(e.target, () => L.api(`/team/${id}/${t.joined ? 'quit' : 'join'}`, { method: 'POST' }), t.joined ? _t('h.b5b0509c') : _t('h.d8599631')); showTeam(id); };
  if ($('#tm-mem', box)) $('#tm-mem', box).onclick = async () => { const m = await L.api(`/api/team/${id}/users`, { accept: 'application/x-ndjson' }); x.innerHTML = m.ok ? `<div class="chips">${(Array.isArray(m.data) ? m.data : []).slice(0, 100).map((u) => `<span class="chip">${userLink(u.username || u.name)}</span>`).join('')}</div>` : `<p class="err">${esc(m.error)}</p>`; };
  $('#tm-ar', box).onclick = async () => { const m = await L.api(`/api/team/${id}/arena`, { query: { max: 20 }, accept: 'application/x-ndjson' }); x.innerHTML = (Array.isArray(m.data) ? m.data : []).map((a) => _t('h.a22955f3', esc(a.fullName), fmtDate(a.startsAt), a.id)).join('') || _t('h.5c5a6ed1'); x.querySelectorAll('[data-arena]').forEach((b) => (b.onclick = () => showArena(b.dataset.arena))); };
  $('#tm-sw', box).onclick = async () => { const m = await L.api(`/api/team/${id}/swiss`, { query: { max: 20 }, accept: 'application/x-ndjson' }); x.innerHTML = (Array.isArray(m.data) ? m.data : []).map((s) => `<div class="row-item">🇨🇭 ${esc(s.name)} · ${esc(s.status)} · ID ${esc(s.id)}</div>`).join('') || _t('h.5c5a6ed1'); };
  if ($('#tm-req', box)) $('#tm-req', box).onclick = async () => {
    const m = await L.api(`/api/team/${id}/requests`);
    if (!m.ok) { x.innerHTML = _t('h.f94e3cba', esc(m.error)); return; }
    x.innerHTML = arr(m.data).map((q) => _t('h.ff8fd597', userLink(q.user?.name), esc(q.request?.message || ''), esc(q.user?.id), esc(q.user?.id))).join('') || _t('h.b5a32023');
    x.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => act(b, () => L.api(`/api/team/${id}/request/${b.dataset.acc}/accept`, { method: 'POST' }))));
    x.querySelectorAll('[data-dec]').forEach((b) => (b.onclick = () => act(b, () => L.api(`/api/team/${id}/request/${b.dataset.dec}/decline`, { method: 'POST' }))));
  };
}

// ── 📖 스터디 ──
async function tabStudy(user) {
  const who = user || ctx.me();
  const box = setMain(_t('h.511a48c7', esc(who), can('study:write') ? _t('h.326f9810') : _t('h.fca8e42f')));
  const list = $('#st-list', box);
  const showList = (r) => {
    if (!r.ok) return fail(list, r);
    const arr = Array.isArray(r.data) ? r.data : [];
    list.innerHTML = arr.map((s) => _t('h.9b1fe4f3', esc(s.name), fmtDay(s.updatedAt), esc(s.id), ext(`${LO}/study/${s.id}`))).join('') || _t('h.bcc8c9bd');
    list.querySelectorAll('[data-st]').forEach((x) => (x.onclick = () => openStudy(x.dataset.st)));
  };
  $('#st-mine', box).onclick = async () => { busy(list); showList(await L.api(`/api/study/by/${who}`, { accept: 'application/x-ndjson' })); };
  $('#st-member', box).onclick = async () => { busy(list); showList(await L.api('/api/study/member', { accept: 'application/x-ndjson' })); };
  $('#st-open', box).onclick = () => { const v = $('#st-id', box).value.trim(); const id = (v.match(/study\/(\w{8})/) || [])[1] || v; if (id) openStudy(id); };
  if (can('study:write')) $('#st-new', box).onclick = async (e) => {
    const name = $('#st-name', box).value.trim() || _t('h.e881f1c8');
    const r = await act(e.target, () => L.api('/api/study', { method: 'POST', form: { name, visibility: $('#st-vis', box).value } }), _t('h.604e99ec'));
    if (r.ok) { $('#st-tid', box).value = r.data.id; $('#st-mine', box).click(); }
  };
  const imp = async (btn, pgn) => {
    const id = $('#st-tid', box).value.trim();
    if (!id || !pgn) return ctx.toast(_t('h.2189d040'));
    await act(btn, () => L.api(`/api/study/${id}/import-pgn`, { method: 'POST', form: { pgn, name: $('#st-ch', box).value.trim() || _t('h.23b2da16') } }), _t('h.7f0dc8ac'));
  };
  if (can('study:write')) $('#st-imp-main', box).onclick = (e) => imp(e.target, ctx.getMainPgn());
  if (can('study:write')) $('#st-imp-view', box).onclick = (e) => {
    const c = new Chess(viewer.fens[0]);
    for (const m of viewer.moves) { try { c.move(m.san); } catch { break; } }
    imp(e.target, c.pgn());
  };
  $('#st-mine', box).click();
}
async function openStudy(id) {
  const r = await L.api(`/api/study/${id}.pgn`, { query: { comments: true, variations: false } });
  const list = $('#st-list');
  if (!r.ok) return list ? fail(list, r) : ctx.toast(`⚠️ ${r.error}`);
  const pgns = L.splitPgn(r.text);
  const head = (p) => Object.fromEntries([...p.matchAll(/\[(\w+) "([^"]*)"\]/g)].map((m) => [m[1], m[2]]));
  list.innerHTML = _t('h.c457029d', pgns.length) + pgns.map((p, i) => { const h = head(p); const chId = (h.ChapterURL || '').split('/').pop(); return _t('h.121332f3', i + 1, esc(h.ChapterName || h.Event), i, chId && can('study:write') ? _t('h.2b532bd8', esc(chId)) : ''); }).join('');
  list.querySelectorAll('[data-chi]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); viewer.load({ pgn: pgns[+a.dataset.chi], goEnd: false }); }));
  list.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { if (!confirmAct(_t('h.614f6618'))) return; await act(b, () => L.api(`/api/study/${id}/${b.dataset.del}`, { method: 'DELETE' }), _t('h.f1141728')); openStudy(id); }));
}

// ── 🔬 분석 ──
function tabAnalysis() {
  const box = setMain(_t('h.d5466410'));
  const open = (o) => { viewer.load(o); viewer.analysing = true; $('#vw-analysis').hidden = false; viewer.analyse(); };
  $('#an-main', box).onclick = () => open({ pgn: ctx.getMainPgn() || undefined, fen: ctx.getMainPgn() ? undefined : ctx.getMainFen() });
  $('#an-start', box).onclick = () => open({});
  $('#an-fengo', box).onclick = () => { try { new Chess($('#an-fen', box).value.trim()); open({ fen: $('#an-fen', box).value.trim() }); } catch { ctx.toast(_t('h.a413eb51')); } };
  $('#an-pgngo', box).onclick = () => open({ pgn: $('#an-pgn', box).value, goEnd: false });
  $('#an-mine', box).onclick = async () => {
    const out = $('#an-out', box);
    busy(out, _t('h.75f8a971'));
    const fen = viewer.fens?.[viewer.idx] || new Chess().fen();
    let last = null;
    const s = L.stream('/player', (j) => { if (j && typeof j === 'object') last = j; }, { host: EXPLORER_HOST, query: { player: ctx.me(), color: $('#an-col', box).value, fen, moves: 8, recentGames: 4 } });
    track(s);
    await s.done;
    if (!last) { out.innerHTML = _t('h.630ab58c'); return; }
    const tot = (m) => m.white + m.draws + m.black;
    out.innerHTML = _t('h.94fa001d', (last.moves || []).map((m) => `<tr><td><b>${esc(m.san)}</b></td><td>${tot(m)}</td><td>${m.white}</td><td>${m.draws}</td><td>${m.black}</td></tr>`).join(''), (last.recentGames || []).map((g) => `<div><a href="#" data-game="${esc(g.id)}">${esc(g.white?.name)} – ${esc(g.black?.name)}</a></div>`).join(''));
  };
}

// ── 🛠 API 탐색기: 리체스 공식 API 전체 ──
let EP = null;
let puzzleSession = 0;
async function tabApi() {
  const box = setMain(_t('h.27a0f8d9'));
  if (!EP) EP = (await import('./lichess-endpoints.js?v=20261229085707')).default;
  const tags = [...new Set(EP.map((e) => e.tagKo))];
  box.innerHTML = _t('h.995472bf', EP.length, tags.map((t) => `<option>${esc(t)}</option>`).join(''));
  const renderList = () => {
    const tg = $('#ap-tag', box).value, q = $('#ap-q', box).value.trim().toLowerCase();
    const items = EP.map((e, i) => ({ e, i })).filter(({ e }) => (!tg || e.tagKo === tg) && (!q || `${e.path} ${e.summary} ${e.tagKo} ${e.tag}`.toLowerCase().includes(q)));
    $('#ap-list', box).innerHTML = items.map(({ e, i }) => `<div class="ap-item ${allowed(e) ? '' : 'locked'}" data-ep="${i}">${allowed(e) ? '' : '🔒 '}<span class="m ${e.method}">${e.method}</span> <code>${esc(e.path)}</code> <span class="muted small">${esc(e.summary)}</span> ${e.scopes.length ? `<span class="scope">${esc(e.scopes.join(', '))}</span>` : ''}</div>`).join('');
    $('#ap-list', box).querySelectorAll('[data-ep]').forEach((x) => (x.onclick = () => apiForm(EP[+x.dataset.ep])));
  };
  $('#ap-tag', box).onchange = renderList;
  $('#ap-q', box).oninput = renderList;
  renderList();
}
// 필요한 권한 중 하나라도 있으면 실행 가능 (권한이 없어도 되는 기능은 항상 가능)
const allowed = (e) => !e.scopes.length || e.scopes.some((x) => can(x));
function fieldInput(f, prefix) {
  const id = `${prefix}-${f.name.replace(/[^\w]/g, '_')}`;
  const label = `<label class="row" title="${esc(f.desc)}"><span class="fname">${esc(f.name)}${f.required ? ' *' : ''}</span>`;
  if (f.enum) return `${label}<select id="${id}" data-name="${esc(f.name)}"><option value=""></option>${f.enum.map((v) => `<option>${esc(v)}</option>`).join('')}</select></label>`;
  if (f.type === 'boolean') return `${label}<select id="${id}" data-name="${esc(f.name)}"><option value=""></option><option>true</option><option>false</option></select></label>`;
  return `${label}<input id="${id}" data-name="${esc(f.name)}" placeholder="${esc(f.desc.slice(0, 60))}"></label>`;
}
function apiForm(e) {
  const box = $('#ap-form');
  const pp = e.params.filter((p) => p.in === 'path'), qp = e.params.filter((p) => p.in === 'query');
  const bodyFields = e.body?.fields || [];
  const rawBody = e.body && !bodyFields.length;
  const meVal = ctx.me();
  box.innerHTML = _t('h.d136274f', e.method, e.method, esc(e.host.replace('https://', '')), esc(e.path), esc(e.summary), esc(e.tagKo), esc(e.desc), e.scopes.length ? _t('h.fa530272', esc(e.scopes.join(', '))) : '', pp.length ? _t('h.0484f01e', pp.map((f) => fieldInput(f, 'pp')).join('')) : '', qp.length ? _t('h.94b124cf', qp.map((f) => fieldInput(f, 'qp')).join('')) : '', bodyFields.length ? _t('h.3532fe47', esc(e.body.ct), bodyFields.map((f) => fieldInput(f, 'bp')).join('')) : '', rawBody ? _t('h.73486471', esc(e.body.ct)) : '', allowed(e) ? '' : _t('h.58f81df6'), allowed(e) ? '' : 'disabled', esc(e.resp.join(', ') || '-'));
  // 내 아이디 자동 채우기
  box.querySelectorAll('[data-name="username"],[data-name="user"],[data-name="player"]').forEach((i) => { if (!i.value) i.value = meVal; });
  box.scrollIntoView({ behavior: 'smooth' });
  let st = null;
  $('#ap-run', box).onclick = async () => {
    const vals = (sel) => Object.fromEntries([...box.querySelectorAll(sel)].map((i) => [i.dataset.name, i.value.trim()]).filter(([, v]) => v !== ''));
    const pv = vals('[id^="pp-"]'), qv = vals('[id^="qp-"]'), bv = vals('[id^="bp-"]');
    let path = e.path;
    for (const p of pp) {
      if (!pv[p.name]) return ctx.toast(_t('h.db3098e3', p.name));
      path = path.replace(`{${p.name}}`, encodeURIComponent(pv[p.name]));
    }
    if (e.method !== 'GET' && !confirmAct(_t('h.86d4fd27', e.method, path))) return;
    const out = $('#ap-out', box);
    out.textContent = _t('h.7478c0a9');
    const streaming = e.resp.some((r) => r.includes('ndjson')) && /stream|feed|seek|event/.test(e.path);
    let body = {};
    if (e.body?.ct?.includes('json')) body.json = bodyFields.length ? Object.fromEntries(Object.entries(bv).map(([k, v]) => { try { return [k, JSON.parse(v)]; } catch { return [k, v]; } })) : (() => { try { return JSON.parse($('#ap-raw', box)?.value || '{}'); } catch { return {}; } })();
    else if (e.body?.ct?.includes('form')) body.form = bv;
    else if (rawBody) body.text = $('#ap-raw', box).value;
    if (streaming) {
      out.textContent = '';
      $('#ap-stop', box).hidden = false;
      let n = 0;
      st = track(L.stream(path, (j) => { if (n++ < 200) out.textContent += (typeof j === 'string' ? j : JSON.stringify(j)) + '\n'; }, { method: e.method, query: qv, form: body.form, host: e.host, onEnd: (r) => { out.textContent += r.ok ? _t('h.7c30e694') : `\n⚠️ ${r.error}`; $('#ap-stop').hidden = true; } }));
      $('#ap-stop', box).onclick = () => { st?.close(); $('#ap-stop', box).hidden = true; out.textContent += _t('h.7b179ff7'); };
      return;
    }
    const accept = e.resp.includes('application/x-ndjson') && !e.resp.includes('application/json') ? 'application/x-ndjson' : e.resp.includes('application/json') ? 'application/json' : undefined;
    const r = await L.api(path, { method: e.method, query: qv, host: e.host, accept, ...body });
    const shown = r.data != null ? JSON.stringify(r.data, null, 2) : r.text;
    out.textContent = `HTTP ${r.status}${r.ok ? ' ✅' : ' ⚠️'}\n\n${(shown || '').slice(0, 60000)}`;
    // 결과가 PGN이면 보기 보드로
    if (r.ok && /^\s*\[Event /.test(r.text || '')) viewer.load({ pgn: L.splitPgn(r.text)[0], goEnd: false });
  };
}
