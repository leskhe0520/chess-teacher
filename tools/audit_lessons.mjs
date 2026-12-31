// 강의 설명·색 표시 감사: 표시 칸/화살표가 국면·설명과 맞는지
const { COURSE, buildLesson } = await import('../js/lessons.js');
const { Chess } = await import('../js/lib/chess.js');
const KO = { k: '킹', q: '퀸', r: '룩', b: '비숍', n: '나이트', p: '폰' };
const sp = (s) => (s || '').split(/\s+/).filter(Boolean);
const out = [];
const secs = (process.argv.find((a) => a.startsWith('--sec=')) || '').slice(6).split(',').filter(Boolean);
let n = 0;
for (const sec of COURSE) for (const L of sec.lessons) {
  if (secs.length && !secs.includes(sec.id)) continue;
  const steps = buildLesson(L);
  steps.forEach((st, i) => {
    n++;
    const tag = `${sec.id}/${L.id} ${i + 1}`;
    const S = new Chess(st.start), E = new Chess(st.askFen);
    const text = [st.x, st.ok, st.no].filter(Boolean).join(' ');
    const arrows = sp(st.a).map((t) => { const [c, u] = t.includes(':') ? t.split(':') : ['g', t]; return { c, from: u.slice(0, 2), to: u.slice(2, 4) }; });
    const hasDemo = st.demo.length > 0;
    // 1) 화살표: 시작 국면에 기물이 있어야 그려짐(시연 뒤에는 지워짐)
    const tos = new Set(arrows.map((a) => a.to));
    for (const a of arrows) {
      if (tos.has(a.from)) continue; // 계획 화살표 연결(f1→g3 처럼 앞 화살표의 도착 칸에서 출발)
      const ps = S.get(a.from), pe = E.get(a.from);
      if (!ps && pe && hasDemo) out.push(`ARROW-AFTER ${tag}: ${a.c}:${a.from}${a.to} 는 시연 뒤 국면 기준인데 시연 전에만 보임`);
      else if (!ps && !pe) out.push(`ARROW-EMPTY ${tag}: ${a.c}:${a.from}${a.to} 출발 칸이 비어 있음`);
    }
    // 2) 색 단어와 표시 종류
    const want = { 초록: st.h || arrows.some((a) => a.c === 'g'), 빨간: st.hr || arrows.some((a) => a.c === 'r'), 파란: st.hb || arrows.some((a) => a.c === 'b'), 주황: arrows.some((a) => a.c === 'o') };
    const words = { 초록: /초록|녹색/, 빨간: /빨간|빨강|붉은/, 파란: /파란|파랑|푸른/, 주황: /주황/ };
    for (const [k, re] of Object.entries(words)) if (re.test(st.x || '') && !want[k]) out.push(`COLOR-MISSING ${tag}: 설명에 "${k}" 이 있는데 그 색 표시가 없음`);
    // 3) 'e4의 나이트', 'f3 나이트' 같은 기물 언급 확인 (시작이나 시연 뒤 국면 중 하나에 있어야)
    for (const m of (st.x || '').matchAll(/([a-h][1-8])\s*(?:의|에 있는|에 선|에 서 있는)?\s*(?:흰 |검은 |백 |흑 )?(킹|퀸|룩|비숍|나이트|폰)/g)) {
      const sq = m[1], name = m[2];
      const ok = [S, E].some((c) => { const p = c.get(sq); return p && KO[p.type] === name; });
      if (!ok) {
        // 시연 중간 국면도 허용
        const c = new Chess(st.start); let mid = false;
        for (const d of st.demo) { c.move(d.san); const p = c.get(sq); if (p && KO[p.type] === name) mid = true; }
        if (!mid) out.push(`PIECE ${tag}: "${m[0]}" 인데 그 칸에 ${name} 없음 (${(S.get(sq) && KO[S.get(sq).type]) || '빈 칸'})`);
      }
    }
    // 4) 표시 칸이 설명에 전혀 언급되지 않음(색만 있고 설명 없음)
    const marked = [...sp(st.h), ...sp(st.hr), ...sp(st.hb)];
    if (marked.length && !marked.some((q) => (st.x || '').includes(q)) && !/칸|표시|초록|빨간|파란|색/.test(st.x || '')) out.push(`MARK-UNEXPLAINED ${tag}: ${marked.join(' ')}`);
    // 5) 설명 속 SAN 수가 어떤 국면에서든 합법인지
    const fens = [st.start]; { const c = new Chess(st.start); for (const d of st.demo) { c.move(d.san); fens.push(c.fen()); } }
    if (st.seq) { const c = new Chess(st.askFen); for (const s of st.seq) { try { c.move(s.split('/')[0]); fens.push(c.fen()); } catch {} } }
    for (const m of (st.x || '').matchAll(/(?<![A-Za-z0-9])((?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|O-O(?:-O)?)(?:=[QRBN])?[+#]?)(?![A-Za-z0-9])/g)) {
      const san = m[1];
      let legal = false;
      for (const f of fens) for (const flip of [false, true]) { let g = f; if (flip) { const pp = f.split(' '); pp[1] = pp[1] === 'w' ? 'b' : 'w'; pp[3] = '-'; g = pp.join(' '); } try { const c = new Chess(g); if (c.move(san.replace(/[+#]$/, ''))) legal = true; } catch {} }
      if (!legal) out.push(`SAN ${tag}: 설명의 "${san}" 이 이 장면 어느 국면에서도 둘 수 없음`);
    }
    // 6) 차례 언급
    const turn = new Chess(st.askFen).turn();
    if (st.seq && /백 차례/.test(st.x || '') && turn !== 'w') out.push(`TURN ${tag}: "백 차례" 인데 흑 차례`);
    if (st.seq && /흑 차례/.test(st.x || '') && turn !== 'b') out.push(`TURN ${tag}: "흑 차례" 인데 백 차례`);
    // 7) 시연 끝 메이트 언급
    if (!st.seq && st.demo.length && /체크메이트(예요|입니다|가 됐|로 끝)/.test(st.x || '') && !E.isCheckmate() && !/(위협|노려|막|하려|없으면|못 막|않으면)/.test(st.x || '')) out.push(`MATE? ${tag}: 메이트라 했지만 시연 끝 국면이 메이트 아님`);
    if (st.go && !S.get(st.go)) out.push(`GO ${tag}: go 칸 ${st.go} 비어 있음`);
  });
}
console.log(out.join('\n'));
console.log(`장면 ${n}개, 지적 ${out.length}개`);
