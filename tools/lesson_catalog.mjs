// 강의 문장 목록 뽑기: node tools/lesson_catalog.mjs > catalog.json
// 각 항목: { h: 해시, ko: 원문, ctx: '구역/강의/필드' }
globalThis.localStorage = { getItem: (k) => (k === 'ct-lang' ? 'ko' : null), setItem() {}, removeItem() {} };
const root = new URL('../js/', import.meta.url).href;
const m = await import(root + 'lessons.js');
const HAN = /[\u3131-\uD79D]/;
const seen = new Map();
const add = (s, ctx) => { if (!HAN.test(s)) return; const h = m.lessonHash(s); if (!seen.has(h)) seen.set(h, { h, ko: s, ctx }); };
const walk = (o, ctx) => {
  if (typeof o === 'string') return add(o, ctx);
  if (Array.isArray(o)) return o.forEach((v, i) => walk(v, ctx));
  if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], ctx + '.' + k);
};
for (const sec of m.COURSE) {
  add(sec.title, sec.id + '.title'); if (sec.desc) add(sec.desc, sec.id + '.desc');
  for (const l of sec.lessons) walk(l, sec.id + '/' + l.id);
}
console.log(JSON.stringify([...seen.values()], null, 0));
