"""강의 번역 합치기: tools/i18n/lessons/*.json → js/i18n/lessons-<lang>.js
gen-*.json  : 생성 스크립트가 만든 번역 {lang: {hash: text}}
hand-<lang>.json : 손으로 옮긴 번역 {hash: text}
현재 강의에 실제로 있는 문장만 넣고, 언어별 번역 비율을 알려 준다."""
import json, glob, os, subprocess, sys
sys.path.insert(0, 'tools')
from ml import LANGS
cat = json.loads(subprocess.check_output(['node', 'tools/lesson_catalog.mjs']))
H = {x['h']: x for x in cat}
tot = sum(len(x['ko']) for x in cat)
res = {l: {} for l in LANGS if l != 'ko'}
for f in sorted(glob.glob('tools/i18n/lessons/gen-*.json')):
    d = json.load(open(f))
    for l, m in d.items():
        if l in res: res[l].update({h: t for h, t in m.items() if h in H})
for l in res:
    p = f'tools/i18n/lessons/hand-{l}.json'
    if os.path.exists(p):
        res[l].update({h: t for h, t in json.load(open(p)).items() if h in H})
for l, m in res.items():
    body = json.dumps(dict(sorted(m.items())), ensure_ascii=False, indent=0)
    open(f'js/i18n/lessons-{l}.js', 'w').write(f'// 강의 번역 ({l}) — tools/build_lesson_i18n.py 로 만든 파일\nexport default {body};\n')
    cov = sum(len(H[h]['ko']) for h in m)
    print(f'{l}: {len(m)}/{len(cat)} 문장, 글자 {cov * 100 // tot}%')
if '-missing' in sys.argv:
    l = sys.argv[sys.argv.index('-missing') + 1]
    miss = [x for x in cat if x['h'] not in res[l]]
    json.dump(miss, open(f'/tmp/missing-{l}.json', 'w'), ensure_ascii=False, indent=0)
    print('missing', len(miss), '→', f'/tmp/missing-{l}.json')
