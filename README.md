# ♞ 체스 선생님

매 수마다 옆에서 코칭해 주는 개인 체스 선생님 웹앱(PWA)입니다. 설치 없이 브라우저에서 바로 쓸 수 있고, 바탕화면에 앱처럼 설치할 수도 있어요.

## 1단계 기능
- **선생님과 대국**: Stockfish 19(싱글 스레드 WASM) 기반. 레벨 1~5. 레벨이 낮을수록 사람 초보처럼 두지만, 퀸·룩을 공짜로 던지는 부자연스러운 수는 두지 않습니다.
- **매 수 코칭**: 상황 요약기가 보드에서 정확한 사실(공격받는 기물, 포크, 놓친 기회 등)만 뽑고, 승률 변화량으로 수를 판정해 선생님이 쉬운 말로 설명합니다.
- **실수하면**: 상대의 응징 수순을 보드에서 보여준 뒤 되감고, `다시 두기 / 정답 보기 / 그대로 진행` 중에서 고를 수 있어요.
- **3초 점검 경고**: 상대 수 뒤에 내 기물이 위험하면 두기 전에 알려줍니다.
- **힌트(2단계)**, **위협 레이더**, **무르기**, **승률 막대**, **보드 뒤집기**
- **음성**: 문장 단위로 끊어 읽기, 보드를 누르면 즉시 멈춤, 목소리(여자 SunHi / 남자 InJoon) 선택, 속도 조절, 글로만 보기
- 진행 중인 게임과 설정은 브라우저에 자동 저장

> 💡 **Microsoft Edge로 열면** 자연스러운 한국어 목소리(SunHi, InJoon)를 무료로 쓸 수 있어요.

## 다음 단계 예정
2단계: 프로필(Firebase) · 실수 오답노트(간격 반복) · 퍼즐/오프닝 DB
3단계: Gemini 무료 API + 지식 창고
4단계: 로컬 AI(Ollama) · Maia

## 로컬에서 실행
```
python -m http.server 8000
```
후 `http://localhost:8000` 접속 (파일을 직접 열면 엔진이 동작하지 않아요).

## 사용한 오픈소스
- [Stockfish.js](https://github.com/nmrugg/stockfish.js) — GPLv3 (`engine/STOCKFISH-LICENSE.txt`)
- [chess.js](https://github.com/jhlywa/chess.js) — BSD-2-Clause
- 기물 이미지: Wikimedia Commons (Cburnett) via [cm-chessboard](https://github.com/shaack/cm-chessboard) — CC BY-SA 3.0
