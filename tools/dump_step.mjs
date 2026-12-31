const { ALL_LESSONS, buildLesson } = await import('../js/lessons.js');
const { Chess } = await import('../js/lib/chess.js');
for (const arg of process.argv.slice(2)) {
  const [id, n] = arg.split(':');
  const L = ALL_LESSONS.find((l) => l.id === id); const st = buildLesson(L)[n - 1];
  const raw = L.s[n - 1];
  console.log(`=== ${id} ${n} | h=${st.h||''} hr=${st.hr||''} hb=${st.hb||''} a=${st.a||''} m=${st.m||''} seq=${(st.seq||[]).join(' ')}`);
  console.log(st.x); if (st.ok) console.log('OK:', st.ok);
  const show = (f) => new Chess(f).ascii().split('\n').slice(0, 8).map((l) => l.slice(4, 28)).join('\n');
  console.log('start', st.start); if (st.demo.length) console.log('after', st.askFen);
}
