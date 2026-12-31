import { t as _t } from './i18n.js?v=20261229085707';
// 도움말 · 백업 · 개인정보 · 앱 정보(라이선스)
const FAQ = [
  [_t('i.352b96cc'), _t('i.1f1d6ba7')],
  [_t('i.a30189bf'), _t('i.139a39f9')],
  [_t('i.16b74725'), _t('i.97f33a4f')],
  [_t('i.6cef8426'), _t('i.8dbf99a1')],
  [_t('i.aeea987f'), _t('i.0d1d6ef7')],
  [_t('i.3ba93054'), _t('i.09599108')],
  [_t('i.69cbc14b'), _t('i.e22d9197')],
  [_t('i.2143e144'), _t('i.1ded0d1f')],
  [_t('i.bc2db5f8'), _t('i.3577a846')],
  [_t('i.4a2d4134'), _t('i.9a86780c')],
  [_t('i.d9cd2fc8'), _t('i.7c01e0be')],
  [_t('i.d76e8051'), _t('i.70c30895')],
];

export function renderInfo(root, tab, act) {
  const tabs = [['help', _t('i.e2654ac5')], ['backup', _t('i.16d88a94')], ['privacy', _t('i.d629d0b2')], ['about', _t('i.2c192809')]];
  let body = '';
  if (tab === 'help') {
    body = _t('i.eecce85d', FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join(''));
  } else if (tab === 'backup') {
    body = _t('i.e8232ac5');
  } else if (tab === 'privacy') {
    body = _t('i.1a03c942');
  } else {
    body = _t('i.82963c36', act.version);
  }
  root.innerHTML = _t('i.932539de', tabs.map(([k, t]) => `<button class="${k === tab ? 'on' : ''}" data-tab="${k}">${t}</button>`).join(''), body);
  root.onclick = (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) return renderInfo(root, t.dataset.tab, act);
    const b = e.target.closest('[data-info]');
    if (!b || b.tagName === 'INPUT') return;
    act[b.dataset.info]?.();
  };
  root.querySelector('[data-info=import]')?.addEventListener('change', (e) => { const f = e.target.files[0]; if (f) act.import(f); });
}
