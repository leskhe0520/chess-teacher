"""번역 조각(/tmp/<lang>_*.json)을 합쳐 js/i18n/<lang>.js를 만들고 검사한다.
검사: 빠진 키, 자리표시자({0}..) 개수, HTML 태그 수 불일치."""
import json, re, sys, glob
lang = sys.argv[1]
s = open('js/i18n/ko.js').read(); KO = json.loads(s[s.index('{'):s.rindex('}') + 1])
T = {}
for f in sorted(glob.glob(f'/tmp/{lang}_*.json')): T.update(json.load(open(f)))
miss = [k for k in KO if k not in T]
extra = [k for k in T if k not in KO]
bad = []
for k, v in T.items():
    if k not in KO: continue
    ph = lambda x: sorted(set(re.findall(r'\{\d+\}', x)))
    if ph(KO[k]) != ph(v): bad.append((k, 'placeholder', ph(KO[k]), ph(v)))
    tags = lambda x: sorted(re.findall(r'<(/?[a-z0-9]+)', x))
    if tags(KO[k]) != tags(v): bad.append((k, 'tags'))
print(lang, 'keys', len(T), 'missing', len(miss), 'extra', len(extra), 'bad', len(bad))
for b in bad[:30]: print('  ', b)
for m in miss[:20]: print('  missing', m, KO[m][:50])
out = {k: T[k] for k in sorted(T) if k in KO}
open(f'js/i18n/{lang}.js', 'w').write(f'// 화면 문구 ({lang}). tools/i18n_merge.py 로 만든 파일\nexport default ' + json.dumps(out, ensure_ascii=False, indent=0) + ';\n')
