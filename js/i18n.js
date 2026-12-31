// 다국어 지원: 기기 언어를 기본으로, 설정에서 바꿀 수 있음(바꾸면 새로고침)
// 문자열 원본은 한국어(i18n/ko.js). 다른 언어 파일에 없는 키는 영어 → 한국어 순서로 대신 보여 줌.
export const LANGS = [
  ['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh', '简体中文'], ['es', 'Español'], ['pt', 'Português'],
  ['fr', 'Français'], ['de', 'Deutsch'], ['ru', 'Русский'], ['it', 'Italiano'], ['tr', 'Türkçe'], ['vi', 'Tiếng Việt'],
];
const CODES = LANGS.map((l) => l[0]);
export const LOCALES = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN', es: 'es-ES', pt: 'pt-BR', fr: 'fr-FR', de: 'de-DE', ru: 'ru-RU', it: 'it-IT', tr: 'tr-TR', vi: 'vi-VN' };

export function detectLang() {
  try {
    const saved = localStorage.getItem('ct-lang');
    if (saved && CODES.includes(saved)) return saved;
  } catch {}
  if (typeof navigator === 'undefined') return 'ko'; // 노드 검사 도구: 원문(한국어) 그대로
  const prefs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']);
  for (const p of prefs) {
    const c = String(p).toLowerCase().split('-')[0];
    if (CODES.includes(c)) return c;
  }
  return 'en';
}

export const LANG = detectLang();
export const LOCALE = LOCALES[LANG];
const V = '?v=20261229085707';
const load = async (l) => { try { return (await import(`./i18n/${l}.js${V}`)).default; } catch { return {}; } };
const KO = await load('ko');
const EN = LANG === 'ko' ? {} : await load('en');
const CUR = LANG === 'ko' || LANG === 'en' ? {} : await load(LANG);

// t('key', a, b) → 문자열의 {0} {1} 자리에 값을 넣음
export function t(key, ...args) {
  let s = CUR[key] ?? (LANG === 'ko' ? KO[key] : EN[key]) ?? KO[key] ?? key;
  if (args.length) s = s.replace(/\{(\d+)\}/g, (m, i) => (args[+i] ?? ''));
  return s;
}
export const has = (key) => key in KO;

export function setLang(code) {
  try { localStorage.setItem('ct-lang', code); } catch {}
  location.reload();
}

// index.html 안의 고정 문구를 번역: 한국어 원문 → 키 역참조
export function translateDom(root = document) {
  if (LANG === 'ko') return;
  const rev = new Map(Object.entries(KO).map(([k, v]) => [v.trim(), k]));
  const tr = (txt) => { const k = rev.get(txt.trim()); return k ? txt.replace(txt.trim(), t(k)) : null; };
  const walker = document.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) { if (/[가-힣]/.test(n.nodeValue)) { const r = tr(n.nodeValue); if (r != null) n.nodeValue = r; } }
  for (const el of (root.body || root).querySelectorAll('[title],[placeholder],[aria-label]')) {
    for (const a of ['title', 'placeholder', 'aria-label']) {
      const v = el.getAttribute(a);
      if (v && /[가-힣]/.test(v)) { const r = tr(v); if (r != null) el.setAttribute(a, r); }
    }
  }
  const tt = rev.get(document.title.trim()); if (tt) document.title = t(tt);
  document.documentElement.lang = LANG;
}
