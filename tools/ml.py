"""여러 언어 문장을 한 번에 만드는 도우미 (강의 생성 스크립트용).

M  : 언어별 문자열 묶음 {'ko': ..., 'en': ..., ...}. 문자열·M끼리 + 로 이어 붙일 수 있다.
T(id, **값) : TEMPLATES[id] 의 언어별 틀에 값을 넣어 M 을 만든다. 값이 M 이면 언어에 맞는 것을 쓴다.
            한국어 틀에서는 {이름|을} 처럼 쓰면 조사를 자동으로 붙인다 (ko.j).
overlay(): 지금까지 만든 M 중 '실제로 강의에 들어간 한국어 문장' → 언어별 번역 표를 만든다.
"""
import json, re, os
from ko import j as kj, js as kjs

LANGS = ['ko', 'en', 'ja', 'zh', 'es', 'pt', 'fr', 'de', 'ru', 'it', 'tr', 'vi']


def lhash(s):
    h = 0x811c9dc5
    for b in s.encode('utf-8'):
        h ^= b
        h = (h * 0x01000193) & 0xffffffff
    d = '0123456789abcdefghijklmnopqrstuvwxyz'
    if h == 0: return '0'
    out = ''
    while h: out = d[h % 36] + out; h //= 36
    return out


class M(dict):
    def __init__(self, d=None, **kw):
        super().__init__()
        d = dict(d or {}, **kw)
        for l in LANGS:
            if l in d: self[l] = d[l]
        if 'en' in self:
            for l in LANGS:
                self.setdefault(l, self['en'])  # 틀이 없는 언어는 영어로
        elif 'ko' in self:
            for l in LANGS: self.setdefault(l, self['ko'])

    @staticmethod
    def of(x):
        if isinstance(x, M): return x
        return M({l: str(x) for l in LANGS})

    def __add__(self, o):
        o = M.of(o)
        return M({l: self[l] + o[l] for l in LANGS})

    def __radd__(self, o):
        return M.of(o) + self

    def map(self, fn, langs=None):
        return M({l: (fn(self[l]) if (langs is None or l in langs) else self[l]) for l in LANGS})

    def strip(self):
        return self.map(lambda s: s.strip())

    @property
    def ko(self): return self['ko']


def join(sep, items):
    items = [M.of(x) for x in items]
    if not items: return M.of('')
    sep = M.of(sep)
    return M({l: sep[l].join(x[l] for x in items) for l in LANGS})


def pick(v, l):
    if isinstance(v, M): return v[l]
    if isinstance(v, dict) and l in v: return v[l]
    return v


_PART = re.compile(r'\{(\w+)(?:\|([^}]+))?\}')


def fill(tpl, kw, l):
    def rep(m):
        name, part = m.group(1), m.group(2)
        v = pick(kw[name], l)
        v = str(v)
        if part and l == 'ko':
            if part.startswith('s:'): return kjs(v, part[2:])
            return kj(v, part)
        return v
    return _PART.sub(rep, tpl)


TEMPLATES = {}


def add_templates(d):
    TEMPLATES.update(d)


def T(tid, **kw):
    tt = TEMPLATES[tid]
    out = {}
    for l in LANGS:
        tpl = tt.get(l) or tt.get('en') or tt['ko']
        out[l] = fill(tpl, kw, l)
    return M(out)


# 언어별 기본 낱말
PIECES = {
    'ko': {'p': '폰', 'n': '나이트', 'b': '비숍', 'r': '룩', 'q': '퀸', 'k': '킹'},
    'en': {'p': 'pawn', 'n': 'knight', 'b': 'bishop', 'r': 'rook', 'q': 'queen', 'k': 'king'},
    'ja': {'p': 'ポーン', 'n': 'ナイト', 'b': 'ビショップ', 'r': 'ルーク', 'q': 'クイーン', 'k': 'キング'},
    'zh': {'p': '兵', 'n': '马', 'b': '象', 'r': '车', 'q': '后', 'k': '王'},
    'es': {'p': 'peón', 'n': 'caballo', 'b': 'alfil', 'r': 'torre', 'q': 'dama', 'k': 'rey'},
    'pt': {'p': 'peão', 'n': 'cavalo', 'b': 'bispo', 'r': 'torre', 'q': 'dama', 'k': 'rei'},
    'fr': {'p': 'pion', 'n': 'cavalier', 'b': 'fou', 'r': 'tour', 'q': 'dame', 'k': 'roi'},
    'de': {'p': 'Bauer', 'n': 'Springer', 'b': 'Läufer', 'r': 'Turm', 'q': 'Dame', 'k': 'König'},
    'ru': {'p': 'пешка', 'n': 'конь', 'b': 'слон', 'r': 'ладья', 'q': 'ферзь', 'k': 'король'},
    'it': {'p': 'pedone', 'n': 'cavallo', 'b': 'alfiere', 'r': 'torre', 'q': 'donna', 'k': 're'},
    'tr': {'p': 'piyon', 'n': 'at', 'b': 'fil', 'r': 'kale', 'q': 'vezir', 'k': 'şah'},
    'vi': {'p': 'tốt', 'n': 'mã', 'b': 'tượng', 'r': 'xe', 'q': 'hậu', 'k': 'vua'},
}
SIDES = {
    'w': {'ko': '백', 'en': 'White', 'ja': '白', 'zh': '白方', 'es': 'las blancas', 'pt': 'as brancas', 'fr': 'les Blancs', 'de': 'Weiß', 'ru': 'белые', 'it': 'il Bianco', 'tr': 'Beyaz', 'vi': 'Trắng'},
    'b': {'ko': '흑', 'en': 'Black', 'ja': '黒', 'zh': '黑方', 'es': 'las negras', 'pt': 'as pretas', 'fr': 'les Noirs', 'de': 'Schwarz', 'ru': 'чёрные', 'it': 'il Nero', 'tr': 'Siyah', 'vi': 'Đen'},
}


def piece(t):
    """t: 'p','n',... 또는 python-chess 숫자(1~6)"""
    if isinstance(t, int): t = ' pnbrqk'[t]
    return M({l: PIECES[l][t] for l in LANGS})


def side(c):
    """c: True/'w' 백, False/'b' 흑"""
    k = 'w' if c in (True, 'w') else 'b'
    return M(SIDES[k])


_OV = {}


def record(m):
    """강의에 넣을 문장 M 을 기록하고 한국어 문자열을 돌려준다"""
    if isinstance(m, M):
        _OV[lhash(m['ko'])] = m
        return m['ko']
    return m


def finalize(obj):
    """강의 객체 안의 M 을 모두 한국어 문자열로 바꾸며 기록한다"""
    if isinstance(obj, M): return record(obj)
    if isinstance(obj, dict): return {k: finalize(v) for k, v in obj.items()}
    if isinstance(obj, list): return [finalize(v) for v in obj]
    return obj


def save_overlay(name):
    """tools/i18n/lessons/gen-<name>.json 에 {lang: {hash: text}} 저장 (한국어 제외, 원문과 같으면 생략)"""
    out = {l: {} for l in LANGS if l != 'ko'}
    for h, m in _OV.items():
        for l in out:
            if m[l] and m[l] != m['ko']: out[l][h] = m[l]
    os.makedirs('tools/i18n/lessons', exist_ok=True)
    json.dump(out, open(f'tools/i18n/lessons/gen-{name}.json', 'w'), ensure_ascii=False, indent=0, sort_keys=True)
    return len(_OV)


# 정관사·목적격이 붙은 기물 이름 (문장 안에서 목적어로 쓸 때)
PDEF = {
    'en': {'p': 'the pawn', 'n': 'the knight', 'b': 'the bishop', 'r': 'the rook', 'q': 'the queen', 'k': 'the king'},
    'es': {'p': 'el peón', 'n': 'el caballo', 'b': 'el alfil', 'r': 'la torre', 'q': 'la dama', 'k': 'el rey'},
    'pt': {'p': 'o peão', 'n': 'o cavalo', 'b': 'o bispo', 'r': 'a torre', 'q': 'a dama', 'k': 'o rei'},
    'fr': {'p': 'le pion', 'n': 'le cavalier', 'b': 'le fou', 'r': 'la tour', 'q': 'la dame', 'k': 'le roi'},
    'de': {'p': 'den Bauern', 'n': 'den Springer', 'b': 'den Läufer', 'r': 'den Turm', 'q': 'die Dame', 'k': 'den König'},
    'it': {'p': 'il pedone', 'n': 'il cavallo', 'b': "l'alfiere", 'r': 'la torre', 'q': 'la donna', 'k': 'il re'},
    'ru': {'p': 'пешку', 'n': 'коня', 'b': 'слона', 'r': 'ладью', 'q': 'ферзя', 'k': 'короля'},
    'tr': {'p': 'piyonu', 'n': 'atı', 'b': 'fili', 'r': 'kaleyi', 'q': 'veziri', 'k': 'şahı'},
}


def pdef(t):
    """목적어로 쓰는 기물 이름 (관사·격 포함). 없는 언어는 기본 이름"""
    if isinstance(t, int): t = ' pnbrqk'[t]
    return M({l: (PDEF[l][t] if l in PDEF else PIECES[l][t]) for l in LANGS})


def moves_n(n):
    """'n수' — 언어별 수 세기(러시아어 복수형 포함)"""
    def ru(n):
        if n % 10 == 1 and n % 100 != 11: w = 'ход'
        elif 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14: w = 'хода'
        else: w = 'ходов'
        return f'{n} {w}'
    return M({'ko': f'{n}수', 'en': f'{n} move' + ('' if n == 1 else 's'), 'ja': f'{n}手', 'zh': f'{n}步',
              'es': f'{n} jugada' + ('' if n == 1 else 's'), 'pt': f'{n} lance' + ('' if n == 1 else 's'),
              'fr': f'{n} coup' + ('' if n == 1 else 's'), 'de': f'{n} Zug' if n == 1 else f'{n} Zügen',
              'ru': ru(n), 'it': f'{n} mossa' if n == 1 else f'{n} mosse', 'tr': f'{n} hamle', 'vi': f'{n} nước'})
