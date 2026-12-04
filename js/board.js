// 체스판 UI: 클릭/드래그 이동, 하이라이트, 화살표, 이동 애니메이션
const FILES = 'abcdefgh';
const PIECE_SPRITE = 'assets/pieces.svg';

function parseFen(fen) {
  const map = {};
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, ri) => {
    let fi = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) fi += +ch;
      else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        map[FILES[fi] + (8 - ri)] = color + ch.toLowerCase();
        fi++;
      }
    }
  });
  return map;
}

export class Board {
  constructor(el, opts) {
    this.el = el;
    this.opts = opts; // { canSelect(sq), targets(sq) -> [sq], onMove(from,to), onInteract() }
    this.orientation = 'w';
    this.position = {};
    this.selected = null;
    this.marks = [];
    this.arrows = [];
    this.lastMove = null;
    this.checkSq = null;
    this.locked = false;
    this.build();
  }

  build() {
    this.el.classList.add('board');
    this.el.innerHTML = `
      <div class="sq-layer"></div>
      <div class="mark-layer"></div>
      <div class="piece-layer"></div>
      <svg class="arrow-layer" viewBox="0 0 800 800">
        <defs>
          ${['green', 'red', 'blue', 'orange'].map((c) => `<marker id="ah-${c}" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" class="ah ${c}"/></marker>`).join('')}
        </defs>
        <g class="arrows"></g>
      </svg>`;
    this.sqLayer = this.el.querySelector('.sq-layer');
    this.markLayer = this.el.querySelector('.mark-layer');
    this.pieceLayer = this.el.querySelector('.piece-layer');
    this.arrowG = this.el.querySelector('.arrows');
    this.el.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMoveEvt(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    this.drawSquares();
  }

  // 화면상의 (col,row) <-> 칸 이름
  xy(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = +sq[1] - 1;
    return this.orientation === 'w' ? { c: f, r: 7 - r } : { c: 7 - f, r };
  }
  sqAt(c, r) {
    return this.orientation === 'w' ? FILES[c] + (8 - r) : FILES[7 - c] + (r + 1);
  }

  setOrientation(color) {
    this.orientation = color;
    this.drawSquares();
    this.render();
  }

  drawSquares() {
    let html = '';
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const sq = this.sqAt(c, r);
      const light = (FILES.indexOf(sq[0]) + +sq[1]) % 2 === 1;
      let coord = '';
      if (c === 0) coord += `<span class="coord rank">${sq[1]}</span>`;
      if (r === 7) coord += `<span class="coord file">${sq[0]}</span>`;
      html += `<div class="sq ${light ? 'light' : 'dark'}" style="left:${c * 12.5}%;top:${r * 12.5}%">${coord}</div>`;
    }
    this.sqLayer.innerHTML = html;
  }

  pieceHtml(code) {
    return `<svg viewBox="0 0 40 40"><use href="${PIECE_SPRITE}#${code}"/></svg>`;
  }

  render() {
    this.pieceLayer.innerHTML = '';
    this.pieceEls = {};
    for (const [sq, code] of Object.entries(this.position)) {
      const d = document.createElement('div');
      d.className = 'piece';
      d.dataset.sq = sq;
      d.innerHTML = this.pieceHtml(code);
      this.placeEl(d, sq);
      this.pieceLayer.appendChild(d);
      this.pieceEls[sq] = d;
    }
    this.renderMarks();
  }

  placeEl(d, sq) {
    const { c, r } = this.xy(sq);
    d.style.left = c * 12.5 + '%';
    d.style.top = r * 12.5 + '%';
  }

  // fen으로 배치. move가 있으면 이동 애니메이션
  async setPosition(fen, move = null, ms = 260) {
    const next = parseFen(fen);
    if (move && this.pieceEls && this.pieceEls[move.from]) {
      const el = this.pieceEls[move.from];
      const victim = this.pieceEls[move.to];
      el.style.transition = `left ${ms}ms ease, top ${ms}ms ease`;
      el.style.zIndex = 5;
      this.placeEl(el, move.to);
      if (move.flags && (move.flags.includes('k') || move.flags.includes('q'))) {
        const rank = move.from[1];
        const [rf, rt] = move.flags.includes('k') ? ['h' + rank, 'f' + rank] : ['a' + rank, 'd' + rank];
        const rook = this.pieceEls[rf];
        if (rook) { rook.style.transition = el.style.transition; this.placeEl(rook, rt); }
      }
      await new Promise((r) => setTimeout(r, ms));
      if (victim) victim.remove();
    }
    this.position = next;
    this.render();
  }

  setLastMove(m) { this.lastMove = m ? [m.from, m.to] : null; this.renderMarks(); }
  setCheck(sq) { this.checkSq = sq; this.renderMarks(); }
  setMarks(marks) { this.marks = marks || []; this.renderMarks(); }
  setArrows(arrows) { this.arrows = arrows || []; this.renderArrows(); }
  clearAnnotations() { this.marks = []; this.arrows = []; this.renderMarks(); this.renderArrows(); }

  renderMarks() {
    const items = [];
    if (this.lastMove) this.lastMove.forEach((s) => items.push([s, 'last']));
    if (this.checkSq) items.push([this.checkSq, 'check']);
    if (this.selected) {
      items.push([this.selected, 'selected']);
      for (const t of this.opts.targets(this.selected)) items.push([t, this.position[t] ? 'capture-dot' : 'dot']);
    }
    for (const m of this.marks) items.push(m);
    this.markLayer.innerHTML = items.map(([sq, cls]) => {
      const { c, r } = this.xy(sq);
      return `<div class="mark ${cls}" style="left:${c * 12.5}%;top:${r * 12.5}%"></div>`;
    }).join('');
  }

  renderArrows() {
    const center = (sq) => { const { c, r } = this.xy(sq); return [c * 100 + 50, r * 100 + 50]; };
    this.arrowG.innerHTML = this.arrows.map(([from, to, color = 'green', width]) => {
      const [x1, y1] = center(from);
      const [x2, y2] = center(to);
      const len = Math.hypot(x2 - x1, y2 - y1);
      const ex = x2 - ((x2 - x1) / len) * 32;
      const ey = y2 - ((y2 - y1) / len) * 32;
      const st = width ? ` style="stroke-width:${width}"` : '';
      return `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" class="arrow ${color}"${st} marker-end="url(#ah-${color})"/>`;
    }).join('');
  }

  // ── 입력 처리 ──
  pointToSq(e) {
    const rect = this.el.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * 8);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * 8);
    if (c < 0 || c > 7 || r < 0 || r > 7) return null;
    return this.sqAt(c, r);
  }

  onDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    this.opts.onInteract?.();
    if (this.locked) return;
    const sq = this.pointToSq(e);
    if (!sq) return;
    // 선택된 기물의 목적지를 클릭
    if (this.selected && this.selected !== sq && this.opts.targets(this.selected).includes(sq)) {
      const from = this.selected;
      this.selected = null;
      this.renderMarks();
      this.opts.onMove(from, sq);
      return;
    }
    if (this.opts.canSelect(sq)) {
      e.preventDefault();
      this.selected = sq;
      this.renderMarks();
      const el = this.pieceEls[sq];
      if (el) {
        const rect = this.el.getBoundingClientRect();
        this.drag = { from: sq, el, startX: e.clientX, startY: e.clientY, size: rect.width / 8, rect, moved: false };
      }
    } else {
      this.selected = null;
      this.renderMarks();
    }
  }

  onMoveEvt(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
    d.moved = true;
    d.el.classList.add('dragging');
    d.el.style.transition = 'none';
    d.el.style.left = ((e.clientX - d.rect.left - d.size / 2) / d.rect.width) * 100 + '%';
    d.el.style.top = ((e.clientY - d.rect.top - d.size / 2) / d.rect.height) * 100 + '%';
  }

  onUp(e) {
    const d = this.drag;
    this.drag = null;
    if (!d || !d.moved) return;
    d.el.classList.remove('dragging');
    const to = this.pointToSq(e);
    if (to && to !== d.from && this.opts.targets(d.from).includes(to)) {
      this.placeEl(d.el, to);
      this.selected = null;
      this.renderMarks();
      this.opts.onMove(d.from, to, true);
    } else {
      this.placeEl(d.el, d.from);
    }
  }
}
