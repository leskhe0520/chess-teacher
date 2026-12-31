// 강의 번역 점검: node tools/check_lesson_i18n.mjs <lang>
// 그 언어로 불러온 강의에 한글이 남아 있는지 센다 (navigator 없이 localStorage 로 언어 지정)
const lang = process.argv[2] || 'en';
globalThis.localStorage = { getItem: (k) => (k === 'ct-lang' ? lang : null), setItem() {}, removeItem() {} };
// 웹 환경의 동적 import 경로(./i18n/lessons-xx.js?v=..)를 파일로 읽을 수 있게
const root = new URL('../js/', import.meta.url).href;
const m = await import(root + 'lessons.js');
const HAN = /[\u3130-\u318F\uAC00-\uD7AF]/;
let n = 0, left = [];
const walk = (o) => {
  if (typeof o === 'string') { n++; if (HAN.test(o)) left.push(o); return; }
  if (Array.isArray(o)) return o.forEach(walk);
  if (o && typeof o === 'object') Object.values(o).forEach(walk);
};
walk(m.COURSE);
console.log(lang, 'strings', n, 'korean left', left.length);
left.slice(0, 5).forEach((s) => console.log('  ', s.slice(0, 100)));
