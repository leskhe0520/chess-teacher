// 강의 검증: 합법성 + 메이트 + 엔진(스톡피시) 확인
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const mkSf = require('./sf.cjs');
const { COURSE, buildLesson } = await import('../js/lessons.js');
const { Chess } = await import('../js/lib/chess.js');
const sf = await mkSf();
const only = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
const secs = (process.argv.find((a) => a.startsWith('--sec=')) || '').slice(6).split(',').filter(Boolean);
const sc = (l) => l.mate != null ? (l.mate > 0 ? 100000 - l.mate * 100 : -100000 - l.mate * 100) : l.cp;
const toUci = (fen, san) => { const c = new Chess(fen); const m = c.move(san); return m.from + m.to + (m.promotion || ''); };
let bad = 0, checked = 0;
for (const sec of COURSE) for (const L of sec.lessons) {
  if (only && L.id !== only) continue;
  if (secs.length && !secs.includes(sec.id)) continue;
  let steps; try { steps = buildLesson(L); } catch (e) { console.log('BUILD', e.message); bad++; continue; }
  for (const [i, st] of steps.entries()) {
    // 둘 차례가 아닌 쪽 킹이 체크당한 불가능한 국면 검사
    for (const f of [st.start, st.askFen]) {
      const parts = f.split(' '); parts[1] = parts[1] === 'w' ? 'b' : 'w'; parts[3] = '-';
      let bad2 = false; try { bad2 = new Chess(parts.join(' ')).inCheck(); } catch {}
      if (bad2) { console.log(`IMPOSSIBLE ${L.t} ${i + 1}: ${f}`); bad++; }
    }
    if (!st.seq) continue;
    const c = new Chess(st.askFen);
    for (let k = 0; k < st.seq.length; k++) {
      const opts = st.seq[k].split('/');
      const fen = c.fen();
      const mine = k % 2 === 0;
      for (const o of opts) { const t = new Chess(fen); let m; try { m = t.move(o); } catch { m = null; } if (!m) { console.log(`ILLEGAL ${L.t} ${i + 1}: ${o} @ ${fen}`); bad++; } else if (st.mate && k === st.seq.length - 1 && !t.isCheckmate()) { console.log(`NOMATE ${L.t} ${i + 1}: ${o}`); bad++; } }
      if (st.book) {
        // 오프닝 수순: 정답 유일성 대신 "큰 실수가 없는지"만 검사 (양쪽 수 모두)
        checked++;
        const before = sc((await sf.go(fen, 12, 1))[0]);
        const t = new Chess(fen); t.move(opts[0]);
        const r = t.isGameOver() ? null : (await sf.go(t.fen(), 12, 1))[0];
        const after = r ? -sc(r) : before;
        if (before - after > 150) { console.log(`BOOKDROP ${L.t} ${i + 1}: ${opts[0]} ${before}→${after} @ ${fen}`); bad++; }
      } else if (mine && sec.id !== 'basics') {
        checked++; if (process.env.DBG) console.log("CHK", L.id, i + 1, fen);
        const top = await sf.go(fen, 15, 3);
        const best = sc(top[0]);
        const tol = ['tactics', 'mates', 'tactics2', 'mates2', 'patterns', 'practice'].includes(sec.id) ? 40 : 70;
        for (const o of opts) {
          const u = toUci(fen, o);
          const [r] = await sf.go(fen, 15, 1, u);
          const s = sc(r);
          const bestUci = top[0].pv[0];
          const ok = u === bestUci || best - s <= tol || (best > 90000 && s > 90000) || (best > 300 && s > 300);
          if (!ok) { console.log(`WEAK ${L.t} ${i + 1}: ${o} ${s} vs best ${new Chess(fen).move({ from: top[0].pv[0].slice(0, 2), to: top[0].pv[0].slice(2, 4), promotion: top[0].pv[0][4] }).san} ${best}  ${fen}`); bad++; }
        }
        const topSan = top.filter((l) => best - sc(l) <= 15).map((l) => { const t = new Chess(fen); return t.move({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), promotion: l.pv[0][4] }).san; });
        const missing = topSan.filter((s) => !opts.some((o) => o.replace(/[+#]/g, '') === s.replace(/[+#]/g, '')));
        if (missing.length && !st.mate) console.log(`  note ${L.t} ${i + 1}: 엔진 동급 수 ${missing.join(', ')} (정답: ${opts.join('/')})`);
      }
      c.move(opts[0]);
    }
  }
}
console.log(`검사 ${checked}곳, 문제 ${bad}개`);
process.exit(0);
