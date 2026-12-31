import { t as _t } from './i18n.js?v=20261229085707';
// 홈 화면: 오늘 할 일과 모든 기능의 입구
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DOW = [_t('ho.06cf3e90'), _t('ho.75448692'), _t('ho.adb4a282'), _t('ho.c04eb2ef'), _t('ho.5664a634'), _t('ho.cf5632c7'), _t('ho.b9e40662')];

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return _t('ho.b30f5be4');
  if (h < 12) return _t('ho.69c40d10');
  if (h < 18) return _t('ho.a3ebae78');
  return _t('ho.c626e85b');
}

// m: 화면에 보일 데이터, act: 버튼 동작
export function renderHome(root, m, act) {
  const tiles = [
    ['play', '♟', _t('ho.4facc59c'), m.loggedIn ? _t('ho.0fa30c5f') : _t('ho.23b31f2c'), ''],
    ['lessons', '📚', _t('ho.f6575de2'), _t('ho.c4f6cb7f', m.lessonsDone, m.lessonsTotal, m.exams, m.sections), ''],
    ['mistakes', '🔁', _t('ho.ef93f794'), m.mistakesTotal ? _t('ho.db13d6f2', m.mistakesDue) : _t('ho.522d3ac0'), m.mistakesDue ? String(m.mistakesDue) : ''],
    ['puzzles', '🧩', _t('ho.cf69a135'), m.loggedIn ? _t('ho.daf9230d', m.localPuzzles) : _t('ho.56abdcb3', m.localPuzzles), ''],
    ['records', '📊', _t('ho.9dd50365'), m.games ? _t('ho.25f180b6', m.games, m.wins) : _t('ho.e2b8eef4'), ''],
    ['openings', '📖', _t('ho.508983a9'), _t('ho.97f92dd2', m.openings.toLocaleString()), ''],
    ['coords', '🎯', _t('ho.5b07ee6f'), m.coordBest ? _t('ho.79830a2c', m.coordBest) : _t('ho.1ee3d86c'), ''],
    ['hub', '♞', _t('ho.cb267e51'), m.loggedIn ? `${esc(m.user)}` : _t('ho.671935f9'), ''],
  ];
  const cont = [];
  if (m.saved) cont.push(['resume', _t('ho.641dd9e8'), m.saved]);
  if (m.lessonLast) cont.push(['continueLesson', _t('ho.a87e524c'), m.lessonLast]);
  const today = [];
  if (m.mistakesDue) today.push(['mistakes', '🔁', _t('ho.aca0d8c2', m.mistakesDue), _t('ho.623e4fbe')]);
  if (m.nextLesson) today.push(['nextLesson', '📚', _t('ho.f0f2567d', esc(m.nextLesson.t)), _t('ho.661108c3', esc(m.nextLesson.sec))]);
  today.push(['play', '♟', _t('ho.ebd6cac1', m.localLevel), _t('ho.57a0f0ad')]);
  if (!m.placement && m.localPuzzles) today.unshift(['placement', '🧭', _t('ho.0dc83897'), _t('ho.38c754a6')]);
  today.push(['puzzles', '🧩', _t('ho.3069ae36'), _t('ho.2d68c9cb')]);
  if (!m.coordBest) today.push(['coords', '🎯', _t('ho.893db702'), _t('ho.accec67e')]);

  root.innerHTML = _t('ho.cd0e0ca3', greeting(), m.user ? _t('ho.e479421d', esc(m.user)) : '', m.placement ? `<span class="pl-badge">🧭 ${esc(m.placement.level)}</span> ` : '', m.streak ? _t('ho.2613d030', m.streak) : _t('ho.53ab9382'), m.streak, m.last7.map((d) => `<i class="${d.done ? 'on' : ''}" title="${d.key}"><em>${DOW[d.dow]}</em></i>`).join(''), cont.length ? `<div class="home-cont">${cont.map(([k, t, sub]) => `<button class="hc" data-act="${k}"><b>${t}</b><span>${esc(sub)}</span></button>`).join('')}</div>` : '', today.map(([k, ic, t, sub]) => `<button class="ht" data-act="${k}"><span class="ht-ic">${ic}</span><span class="ht-tx"><b>${t}</b><small>${sub}</small></span><span class="ht-go">›</span></button>`).join(''), tiles.map(([k, ic, t, sub, badge]) => `<button class="tile" data-act="${k}"><span class="tile-ic">${ic}</span><b>${t}</b><small>${sub}</small>${badge ? `<em class="badge">${badge}</em>` : ''}</button>`).join(''), m.loggedIn ? _t('ho.4b986cd2', esc(m.user)) : _t('ho.1f5e130e'));
  root.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (b && act[b.dataset.act]) act[b.dataset.act]();
  };
}

// 첫 실행 안내: 실력에 맞춰 시작점을 정함
export const SKILLS = [
  { id: 'new', t: _t('ho.cdb82c34'), d: _t('ho.1f88875c'), level: 1, lesson: 'board' },
  { id: 'rules', t: _t('ho.b86bff57'), d: _t('ho.fae21188'), level: 1, lesson: 'backrank' },
  { id: 'casual', t: _t('ho.7a6669ec'), d: _t('ho.c9585fb5'), level: 2, lesson: 'fork' },
  { id: 'club', t: _t('ho.c37ed31a'), d: _t('ho.cb576580'), level: 4, lesson: 'principles' },
  { id: 'strong', t: _t('ho.f9e8349b'), d: _t('ho.ebdadd0e'), level: 6, lesson: 'lucena' },
];

export function showOnboarding(dlg, { onDone }) {
  let step = 0;
  let skill = null;
  let voice = true;
  const render = () => {
    const dots = `<div class="ob-dots">${[0, 1, 2].map((i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>`;
    if (step === 0) {
      dlg.innerHTML = _t('ho.9ee62875', dots);
    } else if (step === 1) {
      dlg.innerHTML = _t('ho.f46004e3', dots, SKILLS.map((s) => `<button class="ob-skill${skill === s.id ? ' on' : ''}" data-skill="${s.id}"><b>${s.t}</b><small>${s.d}</small></button>`).join(''), skill ? '' : 'disabled');
    } else {
      const s = SKILLS.find((x) => x.id === skill);
      dlg.innerHTML = _t('ho.1f1e1a0d', dots, s.level, voice ? 'checked' : '');
    }
  };
  dlg.onclick = (e) => {
    const sk = e.target.closest('[data-skill]');
    if (sk) { skill = sk.dataset.skill; render(); return; }
    const b = e.target.closest('[data-ob]');
    if (!b) return;
    const a = b.dataset.ob;
    const v = dlg.querySelector('#ob-voice');
    if (v) voice = v.checked;
    if (a === 'next') { step++; render(); return; }
    if (a === 'back') { step--; render(); return; }
    dlg.close();
    onDone({ skill: SKILLS.find((x) => x.id === skill) || null, voice, go: a });
  };
  render();
  dlg.showModal();
}
