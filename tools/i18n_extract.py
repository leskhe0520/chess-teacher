"""JS 파일 속 한국어 문자열을 t('키') 호출로 바꾸고, 원문을 js/i18n/ko.js에 모은다.
- '...', "...", `...${식}...` 리터럴 중 한글이 든 것만 바꾼다(주석·정규식은 그대로).
- 템플릿의 ${식}은 {0},{1} 자리표시자가 되고 t('키', 식0, 식1)로 넘긴다(식 안의 한국어도 재귀로 바꿈).
- 키는 파일 접두어 + 원문 해시라서 다시 실행해도 같은 키가 나온다.
사용: python3 tools/i18n_extract.py js/main.js js/hub.js ...  (ko.js에 합쳐 씀)"""
import sys, re, json, hashlib, pathlib

HANGUL = re.compile(r'[가-힣]')
root = pathlib.Path(__file__).resolve().parent.parent
kofile = root / 'js' / 'i18n' / 'ko.js'
KO = {}
if kofile.exists():
    s = kofile.read_text(encoding='utf-8')
    KO = json.loads(s[s.index('{'):s.rindex('}') + 1])
report = []

def key_for(prefix, text):
    return f'{prefix}.{hashlib.sha1(text.encode()).hexdigest()[:8]}'

def regex_allowed(prev):
    # 직전 의미 있는 문자로 정규식 리터럴 시작 여부를 추정
    return prev == '' or prev in '(,=:[!&|?{};+-*%<>~^' or prev.endswith('return') or prev.endswith('typeof')

def transform(src, prefix):
    out = []; i = 0; n = len(src); prev = ''
    while i < n:
        c = src[i]
        if c == '/' and i + 1 < n and src[i + 1] == '/':
            j = src.find('\n', i); j = n if j < 0 else j
            out.append(src[i:j]); i = j; continue
        if c == '/' and i + 1 < n and src[i + 1] == '*':
            j = src.find('*/', i + 2); j = n if j < 0 else j + 2
            out.append(src[i:j]); i = j; continue
        if c == '/' and regex_allowed(prev):
            # 정규식 리터럴 건너뛰기
            j = i + 1; inclass = False
            while j < n:
                ch = src[j]
                if ch == '\\': j += 2; continue
                if ch == '[': inclass = True
                elif ch == ']': inclass = False
                elif ch == '/' and not inclass: break
                elif ch == '\n': break
                j += 1
            j += 1
            while j < n and src[j].isalpha(): j += 1
            seg = src[i:j]
            if HANGUL.search(seg): report.append(f'{prefix}: 정규식 속 한국어 {seg[:60]}')
            out.append(seg); i = j; prev = 'x'; continue
        if c in '\'"':
            j = i + 1
            while j < n and src[j] != c:
                if src[j] == '\\': j += 1
                j += 1
            lit = src[i:j + 1]
            body = lit[1:-1]
            if HANGUL.search(body):
                # 객체 키·case 라벨이면 그대로 두고 보고
                after = src[j + 1:j + 3].lstrip()
                before = ''.join(out)[-6:]
                if after.startswith(':') and not before.rstrip().endswith('?'):
                    # a ? '가' : '나' 의 앞쪽일 수도 있으니 삼항 연산자인지 확인
                    tail = ''.join(out).rstrip()
                    if not tail.endswith('?') and not re.search(r'\?\s*$', tail):
                        report.append(f'{prefix}: 객체 키/라벨 같은 한국어 {lit[:50]}'); out.append(lit); i = j + 1; prev = 'x'; continue
                text = body.encode('utf-8').decode('unicode_escape').encode('latin-1').decode('utf-8') if '\\' in body else body
                k = key_for(prefix, text); KO[k] = text
                out.append(f"t('{k}')")
            else:
                out.append(lit)
            i = j + 1; prev = 'x'; continue
        if c == '`':
            j, parts, exprs = i + 1, [], []
            buf = ''
            while j < n and src[j] != '`':
                if src[j] == '\\': buf += src[j:j + 2]; j += 2; continue
                if src[j] == '$' and j + 1 < n and src[j + 1] == '{':
                    depth = 1; k2 = j + 2
                    # 식 끝 찾기 (중첩 템플릿·문자열 고려)
                    while k2 < n and depth:
                        ch = src[k2]
                        if ch in '\'"`':
                            q = ch; k2 += 1
                            if q == '`':
                                d2 = 0
                                while k2 < n:
                                    if src[k2] == '\\': k2 += 2; continue
                                    if src[k2] == '`' and d2 == 0: break
                                    if src[k2] == '$' and src[k2 + 1] == '{': d2 += 1; k2 += 2; continue
                                    if src[k2] == '}' and d2: d2 -= 1
                                    k2 += 1
                            else:
                                while k2 < n and src[k2] != q:
                                    if src[k2] == '\\': k2 += 1
                                    k2 += 1
                        elif ch == '{': depth += 1
                        elif ch == '}': depth -= 1
                        k2 += 1
                    expr = src[j + 2:k2 - 1]
                    parts.append(buf); buf = ''; exprs.append(expr)
                    j = k2; continue
                buf += src[j]; j += 1
            parts.append(buf)
            whole = src[i:j + 1]
            texts = ''.join(parts)
            if HANGUL.search(texts):
                tpl = ''
                for idx, p in enumerate(parts):
                    tpl += p
                    if idx < len(exprs): tpl += '{' + str(idx) + '}'
                tpl = tpl.replace('\\`', '`').replace('\\$', '$')
                k = key_for(prefix, tpl); KO[k] = tpl
                args = ''.join(', ' + transform(e, prefix) for e in exprs)
                out.append(f"t('{k}'{args})")
            else:
                # 식 안에 한국어가 있으면 재귀 변환
                rebuilt = '`'
                for idx, p in enumerate(parts):
                    rebuilt += p
                    if idx < len(exprs): rebuilt += '${' + transform(exprs[idx], prefix) + '}'
                rebuilt += '`'
                out.append(rebuilt)
            i = j + 1; prev = 'x'; continue
        out.append(c)
        if not c.isspace():
            if c.isalnum() or c in '_$':
                # 단어 단위로 prev 갱신
                m = re.match(r'[A-Za-z0-9_$]+', src[i:])
                w = m.group(0); out.append(w[1:]); i += len(w); prev = w if w in ('return', 'typeof') else 'x'; continue
            prev = c if c in '(,=:[!&|?{};+-*%<>~^' else ('x' if c in ')]}' else c)
        i += 1
    return ''.join(out)

PREFIX = {'main': 'm', 'hub': 'h', 'coach': 'c', 'info': 'i', 'home': 'ho', 'report': 'r', 'store': 's', 'lichess': 'l', 'lichess-endpoints': 'le',
          'engine': 'e', 'board': 'b', 'facts': 'f', 'opponent': 'o', 'speech': 'sp', 'puzzle-bank': 'pb', 'art': 'a'}
for f in sys.argv[1:]:
    p = root / f
    src = p.read_text(encoding='utf-8')
    pre = PREFIX[p.stem]
    new = transform(src, pre)
    if new != src:
        if "from './i18n.js" not in new:
            # 첫 import 앞에 추가 (import가 없으면 맨 위)
            m = re.search(r'^import .*$', new, re.M)
            line = "import { t } from './i18n.js?v=1';\n"
            new = new[:m.start()] + line + new[m.start():] if m else line + new
        p.write_text(new, encoding='utf-8')
kofile.parent.mkdir(exist_ok=True)
kofile.write_text('// 화면 문구 원본(한국어). tools/i18n_extract.py 가 만든 파일\nexport default ' + json.dumps(KO, ensure_ascii=False, indent=0, sort_keys=True) + ';\n', encoding='utf-8')
print('keys', len(KO))
for r in report: print('  ', r)
