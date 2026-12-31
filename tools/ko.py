"""한국어 조사 도우미 (생성 스크립트용)"""
DIGIT = {'0': 21, '1': 8, '2': 0, '3': 16, '4': 0, '5': 0, '6': 1, '7': 8, '8': 8, '9': 0}
PK = {'Q': '퀸', 'R': '룩', 'B': '비숍', 'N': '나이트'}
def jong(w):
    ch = str(w).strip()[-1]
    if '가' <= ch <= '힣': return (ord(ch) - 0xac00) % 28
    return DIGIT.get(ch, 0)
def j(w, p):
    b = jong(w); has = b != 0
    if p in ('을', '를'): return w + ('을' if has else '를')
    if p in ('이', '가'): return w + ('이' if has else '가')
    if p in ('은', '는'): return w + ('은' if has else '는')
    if p in ('과', '와'): return w + ('과' if has else '와')
    if p in ('으로', '로'): return w + ('으로' if has and b != 8 else '로')
    return w + p
def js(san, p):
    core = san.rstrip('+#!?')
    r = '캐슬링' if core.startswith('O-O') else (PK[core[-1]] if '=' in core else core)
    return san + j(r, p)[len(r):]
