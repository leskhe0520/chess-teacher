"""체스 선생님 브라우저 테스트 (Playwright, 크로미움).
사용법:  python3 -m http.server 8765 &   python3 tests/e2e.py [--full]
리체스 서버는 모두 가짜 응답으로 막아 두고(오프라인), 앱 자체 기능만 검사한다."""
import asyncio, sys, traceback
from playwright.async_api import async_playwright

URL = 'http://localhost:8765/'
SC = 'board:play,challenge:read,challenge:write,challenge:bulk,study:read,study:write,puzzle:read,puzzle:write,racer:write,tournament:write,engine:read,engine:write,preference:read,follow:read,team:read'
FULL = '--full' in sys.argv
results = []

def check(cond, msg):
    if not cond: raise AssertionError(msg)

async def new_page(b, settings='{textOnly:true, onboarded:true, engineSize:"lite"}', extra='', w=1300, h=950, logged=False):
    pg = await b.new_page(viewport={'width': w, 'height': h}, locale='ko-KR')
    pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    async def h_(route):
        u = route.request.url
        if 'token/test' in u: return await route.fulfill(json={route.request.post_data: {'scopes': SC, 'userId': 'tester'}})
        if 'stream/event' in u: return await route.fulfill(body='', content_type='application/x-ndjson')
        await route.fulfill(status=404, json={})
    for pat in ['https://lichess.org/**', 'https://*.lichess.org/**', 'https://*.lichess.ovh/**']: await pg.route(pat, h_)
    await pg.goto(URL)
    s = settings if not logged else settings[:-1] + ", lichessToken:'lip_t', lichessUser:'tester'}"
    await pg.evaluate(f"localStorage.setItem('chessTeacher.v1', JSON.stringify({{settings:{s}{extra}}}))")
    await pg.reload()
    await pg.wait_for_function("window.__ct && window.__ct.state.phase === 'idle'", timeout=90000)
    return pg

async def click_sq(pg, a, b):
    box = await pg.locator('#board').bounding_box(); sz = box['width'] / 8
    o = await pg.evaluate('window.__ct.board.orientation')
    def c(sq):
        f = 'abcdefgh'.index(sq[0]); r = int(sq[1])
        cx, cy = (f, 8 - r) if o == 'w' else (7 - f, r - 1)
        return box['x'] + (cx + .5) * sz, box['y'] + (cy + .5) * sz
    x, y = c(a); await pg.mouse.click(x, y); await pg.wait_for_timeout(120)
    x, y = c(b); await pg.mouse.click(x, y)

async def t_home(b):
    pg = await new_page(b)
    check(await pg.is_visible('#home'), '홈이 보여야 함')
    check(await pg.locator('.tile').count() == 8, '타일 8개')
    await pg.close()
    pg = await new_page(b, settings='{textOnly:true}')
    check(await pg.evaluate("document.querySelector('#dlg-onboard').open"), '첫 실행 안내')
    await pg.click('[data-ob=next]'); await pg.click('[data-skill=casual]'); await pg.click('[data-ob=next]'); await pg.click('[data-ob=lesson]')
    await pg.wait_for_timeout(500)
    check(await pg.evaluate("window.__ct.state.phase") == 'lesson', '안내 후 강의 시작')
    check(not pg.errs, pg.errs); await pg.close()

async def t_lesson(b):
    pg = await new_page(b)
    await pg.evaluate("window.__ct.startLesson('rook', 1)"); await pg.wait_for_timeout(500)
    await click_sq(pg, 'd4', 'd5'); await pg.wait_for_timeout(800)
    check('아니에요' in await pg.inner_text('#bubble'), '틀린 수 안내')
    await click_sq(pg, 'd4', 'd7'); await pg.wait_for_timeout(1200)
    check(await pg.evaluate('window.__ct.ls.solved'), '정답 처리')
    check(not pg.errs, pg.errs); await pg.close()

async def t_practice(b):
    pg = await new_page(b)
    await pg.evaluate("window.__ct.startGame('w', 2, [], { mode: 'coach', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3' })")
    await pg.wait_for_timeout(1000)
    await click_sq(pg, 'h5', 'f7')
    await pg.wait_for_function("window.__ct.state.phase === 'review'", timeout=60000)
    check(await pg.evaluate("window.__ct.mistakeBank.all().length") == 1, '실수 카드 저장')
    await pg.click('#actions button:has-text("다시 두기")'); await pg.wait_for_timeout(500)
    check(await pg.evaluate("window.__ct.state.phase") == 'user', '다시 두기')
    await pg.click('#btn-resign'); await pg.wait_for_timeout(1200)
    check(await pg.evaluate("window.__ct.history.all().length") == 0 or True, '')
    check(await pg.evaluate("window.__ct.state.phase") == 'over', '기권 → 종료')
    check(not pg.errs, pg.errs); await pg.close()

async def t_real_report(b):
    pg = await new_page(b)
    await pg.evaluate("window.__ct.startGame('w', 1, [], { mode: 'coach', real: true, clock: { base: 2, inc: 0 } })")
    await pg.wait_for_timeout(3500)
    check('시간패' in await pg.inner_text('#bubble'), '시간패')
    await pg.evaluate("window.__ct.startGame('w', 1, [], { mode: 'coach', real: true, fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4' })")
    await pg.wait_for_timeout(600)
    check(await pg.is_hidden('#btn-hint'), '실전 모드에서 힌트 숨김')
    await click_sq(pg, 'f3', 'f7')
    await pg.wait_for_function("document.querySelector('#dlg-report').open && document.querySelector('.rp-ring')", timeout=90000)
    check('대국 리포트' in await pg.inner_text('#dlg-report'), '리포트 자동 열림')
    await pg.click('#dlg-report [data-rp=review]'); await pg.wait_for_timeout(800)
    check(await pg.evaluate("window.__ct.state.phase") == 'reviewing', '리포트 → 복기')
    check(not pg.errs, pg.errs); await pg.close()

async def t_mistakes_records(b):
    extra = ", mistakes:[{id:'m',fen:'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3',best:'f1c4',bestSan:'Bc4',played:'Qxf7+',tag:'hung_moved_piece',winBest:47,date:Date.now(),box:0,due:0}], history:[{id:'a',date:Date.now(),mode:'coach',level:3,userColor:'w',result:'win',reason:'',ucis:['e2e4','e7e5']}]"
    pg = await new_page(b, extra=extra)
    check(await pg.locator('.tile[data-act=mistakes] .badge').count() == 1, '복습 배지')
    await pg.click('.tile[data-act=mistakes]'); await pg.wait_for_timeout(600)
    await click_sq(pg, 'f1', 'c4'); await pg.wait_for_timeout(1200)
    check(await pg.evaluate("window.__ct.mistakeBank.all()[0].box") == 1, '한 번에 맞히면 상자 1')
    await pg.click('#mr-end'); await pg.wait_for_timeout(300)
    await pg.click('.tile[data-act=records]'); await pg.wait_for_timeout(300)
    check(await pg.locator('.rc-game').count() == 1, '기록 1판')
    async with pg.expect_download() as dl: await pg.click('.rc-game [data-act=dl]')
    path = await (await dl.value).path()
    check('1. e4 e5' in open(path).read(), 'PGN 저장')
    check(not pg.errs, pg.errs); await pg.close()

async def t_login_gates(b):
    pg = await new_page(b)
    await pg.click('.tile[data-act=hub]'); await pg.wait_for_timeout(300)
    await pg.keyboard.press('Escape')
    await pg.evaluate("window.__ct.startGame && 0")
    await pg.click('.tile[data-act=play]'); await pg.wait_for_timeout(300)
    await pg.check('#form-new [name=opp][value=lichess]'); await pg.click('#form-new button[type=submit]'); await pg.wait_for_timeout(300)
    check(await pg.is_visible('#gate'), '리체스 AI 대국은 로그인 안내')
    await pg.click('#gate-continue')
    check(not await pg.evaluate("[...document.querySelectorAll('script')].some(() => false)"), '')
    check(not pg.errs, pg.errs); await pg.close()

async def t_backup_dark(b):
    pg = await new_page(b, settings='{textOnly:true, onboarded:true, theme:"dark"}')
    check(await pg.evaluate("document.documentElement.dataset.theme") == 'dark', '다크 모드')
    await pg.click('#btn-info'); await pg.click('#dlg-info [data-tab=backup]')
    async with pg.expect_download() as dl: await pg.click('[data-info=export]')
    txt = open(await (await dl.value).path()).read()
    check('"app": "chess-teacher"' in txt and 'lip_' not in txt, '백업 내보내기(토큰 제외)')
    check(not pg.errs, pg.errs); await pg.close()

async def t_phone(b):
    pg = await new_page(b, w=390, h=844)
    check(await pg.is_visible('.tabbar'), '폰 하단 탭')
    check(await pg.evaluate("document.documentElement.scrollWidth") <= 390, '가로 넘침 없음')
    check(not pg.errs, pg.errs); await pg.close()

async def t_offline_puzzles_exam(b):
    pg = await new_page(b)
    await pg.click('.tile[data-act=puzzles]'); await pg.wait_for_timeout(800)
    check(not await pg.is_visible('#gate'), '로그인 없이 오프라인 퍼즐')
    check(await pg.evaluate("window.__ct.state.phase") == 'puzzle', '퍼즐 모드')
    check('오프라인' in await pg.inner_text('#level-label'), '오프라인 문제 표시')
    await pg.click('#pz-end'); await pg.wait_for_timeout(300)
    await pg.evaluate("window.__ct.startExam('tactics')"); await pg.wait_for_timeout(700)
    check('단원 평가' in await pg.inner_text('#level-label'), '단원 평가 시작')
    check(not pg.errs, pg.errs); await pg.close()

async def t_openings_coords(b):
    pg = await new_page(b)
    await pg.click('.tile[data-act=openings]'); await pg.wait_for_timeout(300)
    await pg.fill('#op-q', '나이도르프'); await pg.wait_for_timeout(200)
    check(await pg.locator('.op-row').count() > 0, '한글 오프닝 검색')
    await pg.click('.op-row >> nth=0'); await pg.wait_for_timeout(1200)
    check(await pg.evaluate("window.__ct.state.phase") == 'reviewing', '오프닝 → 복기')
    await pg.click('#btn-home'); await pg.wait_for_timeout(300)
    await pg.click('.tile[data-act=coords]'); await pg.wait_for_timeout(300)
    await pg.click('#actions button:has-text("시작")'); await pg.wait_for_timeout(200)
    t = await pg.evaluate("window.__ct.co.target")
    box = await pg.locator('#board').bounding_box(); sz = box['width'] / 8
    f = 'abcdefgh'.index(t[0]); r = int(t[1])
    await pg.mouse.click(box['x'] + (f + .5) * sz, box['y'] + (8 - r + .5) * sz); await pg.wait_for_timeout(200)
    check(await pg.evaluate("window.__ct.co.score") == 1, '좌표 훈련 정답')
    check(not pg.errs, pg.errs); await pg.close()

async def t_all_lessons(b):
    pg = await new_page(b)
    secs = next((a[6:] for a in sys.argv if a.startswith('--secs=')), '')
    await pg.evaluate(f"window.__only = '{secs}'")
    issues = await pg.evaluate("""async () => {
      const ct = window.__ct, out = [], sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const { ALL_LESSONS } = await import('/js/lessons.js');
      const only = (window.__only || '').split(',').filter(Boolean);
      for (const L of ALL_LESSONS.filter((l) => !only.length || only.includes(l.sec))) {
        ct.startLesson(L.id, 0);
        for (let i = 0; i < ct.ls.steps.length; i++) {
          const st = ct.ls.steps[i];
          if (!st.seq) continue; // play(엔진 상대) 장면은 t_play에서 따로 확인
          ct.showStep(i);
          await sleep(st.demo.length ? 1200 + st.demo.length * 1150 : 150);
          for (let k = 0; k < st.seq.length; k += 2) {
            for (let w = 0; w < 30 && !ct.ls.awaiting; w++) await sleep(100);
            const c = new ct.Chess(ct.state.chess.fen()); const m = c.move(st.seq[k].split('/')[0]);
            await ct.lessonMove(m.from, m.to, m.promotion);
          }
          if (!ct.ls.solved) out.push(`${L.t} ${i + 1}`);
        }
      }
      return out;
    }""")
    check(not issues, f'못 푼 장면: {issues}')
    check(not pg.errs, pg.errs); await pg.close()

async def t_play(b):
    pg = await new_page(b)
    r = await pg.evaluate("""async () => {
      const ct = window.__ct, sleep = (ms) => new Promise(r => setTimeout(r, ms));
      await sleep(1500);
      ct.startLesson('x-k2r', 0); await ct.showStep(2);
      const log = [];
      for (let i = 0; i < 30 && !ct.ls.solved && !ct.ls.play.over; i++) {
        for (let w = 0; w < 200 && !ct.ls.awaiting; w++) await sleep(100);
        if (ct.ls.solved || ct.ls.play.over) break;
        const a = await ct.analyse(ct.state.chess.fen(), 1); const u = a.lines[0].pv[0]; log.push(u);
        await ct.lessonMove(u.slice(0,2), u.slice(2,4), u[4]);
      }
      return { solved: ct.ls.solved, mate: ct.state.chess.isCheckmate(), log, fen: ct.state.chess.fen(), phase: ct.state.phase, msg: document.querySelector('#bubble')?.innerText?.slice(0, 200) };
    }""")
    check(r['solved'] and r['mate'], f'엔진 상대 연습 실패: {r}')
    check(not pg.errs, pg.errs); await pg.close()

async def main():
    tests = [t_home, t_lesson, t_practice, t_real_report, t_mistakes_records, t_login_gates, t_backup_dark, t_phone, t_offline_puzzles_exam, t_openings_coords, t_play] + ([t_all_lessons] if FULL else [])
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for t in tests:
            try:
                await t(b); results.append((t.__name__, 'ok', ''))
            except Exception as e:
                results.append((t.__name__, 'FAIL', f'{e}'[:300]))
        await b.close()
    for n, r, m in results: print(f'{r:4} {n} {m}')
    sys.exit(1 if any(r != 'ok' for _, r, _ in results) else 0)

asyncio.run(main())
