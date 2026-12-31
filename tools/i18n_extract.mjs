// JS 파일 속 한국어 문자열을 t('키', ...) 호출로 바꾸고 원문을 js/i18n/ko.js에 모은다 (acorn으로 정확히 파싱).
// 사용: NODE_PATH=/home/claude/deps/node_modules node tools/i18n_extract.mjs js/main.js ...
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
const require = createRequire('/home/claude/deps/node_modules/');
const acorn = require('acorn');
const walk = require('acorn-walk');

const HANGUL = /[가-힣]/;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const kofile = path.join(root, 'js/i18n/ko.js');
let KO = {};
if (fs.existsSync(kofile)) { const s = fs.readFileSync(kofile, 'utf8'); KO = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); }
const PREFIX = { main: 'm', hub: 'h', coach: 'c', info: 'i', home: 'ho', report: 'r', store: 's', lichess: 'l', 'lichess-endpoints': 'le', engine: 'e', board: 'b', facts: 'f', opponent: 'o', speech: 'sp', 'puzzle-bank': 'pb', art: 'a', korean: 'k' };
const keyFor = (pre, text) => `${pre}.${crypto.createHash('sha1').update(text).digest('hex').slice(0, 8)}`;
const report = [];

for (const rel of process.argv.slice(2)) {
  const file = path.join(root, rel);
  const src = fs.readFileSync(file, 'utf8');
  const pre = PREFIX[path.basename(file, '.js')];
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', allowAwaitOutsideFunction: true });
  const targets = [];
  walk.fullAncestor(ast, (node, ancestors) => {
    const parent = ancestors[ancestors.length - 2];
    if (node.type === 'Literal' && typeof node.value === 'string' && HANGUL.test(node.value)) {
      if (parent && parent.type === 'Property' && parent.key === node && !parent.computed) { report.push(`${rel}: 객체 키 ${node.raw.slice(0, 40)}`); return; }
      if (parent && (parent.type === 'ImportDeclaration' || parent.type === 'ExportNamedDeclaration')) return;
      targets.push({ node, kind: 'lit' });
    } else if (node.type === 'TemplateLiteral' && node.quasis.some((q) => HANGUL.test(q.value.cooked ?? q.value.raw))) {
      if (parent && parent.type === 'TaggedTemplateExpression') { report.push(`${rel}: 태그 템플릿`); return; }
      targets.push({ node, kind: 'tpl' });
    }
  });
  // 바깥 대상만 남기고, 안쪽은 재귀로 처리
  const rebuild = (start, end, list) => {
    // [start,end) 구간 소스를 list 안의 대상으로 바꿔서 돌려줌
    const inside = list.filter((x) => x.node.start >= start && x.node.end <= end);
    const outer = inside.filter((x) => !inside.some((y) => y !== x && y.node.start <= x.node.start && y.node.end >= x.node.end));
    outer.sort((a, b) => a.node.start - b.node.start);
    let out = '', pos = start;
    for (const x of outer) {
      out += src.slice(pos, x.node.start);
      if (x.kind === 'lit') {
        const k = keyFor(pre, x.node.value); KO[k] = x.node.value; out += `t('${k}')`;
      } else {
        const q = x.node.quasis, ex = x.node.expressions;
        let text = '';
        q.forEach((qq, i) => { text += (qq.value.cooked ?? qq.value.raw); if (i < ex.length) text += `{${i}}`; });
        const k = keyFor(pre, text); KO[k] = text;
        const args = ex.map((e) => rebuild(e.start, e.end, inside.filter((y) => y !== x)));
        out += `t('${k}'${args.map((a) => ', ' + a).join('')})`;
      }
      pos = x.node.end;
    }
    return out + src.slice(pos, end);
  };
  let out = rebuild(0, src.length, targets);
  if (out !== src && !out.includes("from './i18n.js")) {
    const m = out.match(/^import .*$/m);
    const line = "import { t } from './i18n.js?v=1';\n";
    out = m ? out.slice(0, m.index) + line + out.slice(m.index) : line + out;
  }
  // 정규식 속 한국어 보고
  walk.simple(ast, { Literal(n) { if (n.regex && HANGUL.test(n.regex.pattern)) report.push(`${rel}: 정규식 ${n.raw}`); } });
  fs.writeFileSync(file, out);
}
fs.mkdirSync(path.dirname(kofile), { recursive: true });
const sorted = Object.fromEntries(Object.entries(KO).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(kofile, '// 화면 문구 원본(한국어). tools/i18n_extract.mjs 가 만든 파일\nexport default ' + JSON.stringify(sorted, null, 0).replace(/","/g, '",\n"') + ';\n');
console.log('keys', Object.keys(KO).length);
for (const r of report) console.log('  ', r);
