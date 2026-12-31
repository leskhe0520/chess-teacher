#!/usr/bin/env python3
"""배포 전에 실행: 모든 JS/CSS 주소에 같은 버전 번호(?v=...)를 붙여,
브라우저가 예전 파일과 새 파일을 섞어 쓰지 않게 한다."""
import re, sys, time, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
ver = sys.argv[1] if len(sys.argv) > 1 else time.strftime('%Y%m%d%H%M%S')
pat = re.compile(r"""((?:from\s+|import\s*\(\s*)['"]\.{1,2}/[^'"?]+\.js)(\?v=[^'"]*)?(['"])""")
for f in list((root / 'js').glob('*.js')) + list((root / 'js' / 'i18n').glob('*.js')):
    s = f.read_text(encoding='utf-8')
    n = pat.sub(lambda m: f"{m.group(1)}?v={ver}{m.group(3)}", s)
    n = re.sub(r"const V = '\?v=[^']*';", f"const V = '?v={ver}';", n)
    if n != s: f.write_text(n, encoding='utf-8')
idx = root / 'index.html'
s = idx.read_text(encoding='utf-8')
s = re.sub(r'(src="js/main\.js)(\?v=[^"]*)?"', rf'\1?v={ver}"', s)
s = re.sub(r'(href="css/style\.css)(\?v=[^"]*)?"', rf'\1?v={ver}"', s)
idx.write_text(s, encoding='utf-8')
sw = root / 'sw.js'
s = sw.read_text(encoding='utf-8')
s = re.sub(r"const VERSION = '[^']*';", f"const VERSION = 'ct-{ver}';", s)
sw.write_text(s, encoding='utf-8')
print('stamped', ver)
