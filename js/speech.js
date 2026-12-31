// 음성 선생님: 문장 단위로 끊어 읽기(긴 문장 끊김 버그 방지), 즉시 중단, 목소리 선택
import { LANG, LOCALE } from './i18n.js?v=20261229085707';
import { toSpeech } from './korean.js?v=20261229085707';

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

export class Voice {
  constructor(settings) {
    this.settings = settings;
    this.voices = [];
    this.token = 0;
    if (synth) {
      const load = () => { this.voices = synth.getVoices().filter((v) => v.lang && v.lang.toLowerCase().replace('_', '-').startsWith(LANG === 'zh' ? 'zh-cn' : LANG) || (LANG === 'zh' && /^zh/i.test(v.lang))); this.onVoices?.(this.voices); };
      load();
      synth.addEventListener?.('voiceschanged', load);
    }
  }

  get available() { return !!synth; }

  // 'female' / 'male' 선호에 맞는 한국어 목소리 고르기 (Edge의 SunHi / InJoon 우선)
  pickVoice() {
    const s = this.settings.get();
    if (s.voiceName) {
      const v = this.voices.find((x) => x.name === s.voiceName);
      if (v) return v;
    }
    const female = /SunHi|Heami|Yuna|female|여성|Seoyeon|Jimin|SoonBok/i;
    const male = /InJoon|Hyunsu|male|남성|BongJin|GookMin/i;
    const want = s.voiceGender === 'male' ? male : female;
    const natural = this.voices.filter((v) => /Natural|Online/i.test(v.name));
    return natural.find((v) => want.test(v.name)) || this.voices.find((v) => want.test(v.name)) || natural[0] || this.voices[0] || null;
  }

  hasNaturalVoice() {
    return this.voices.some((v) => /Natural|Online/i.test(v.name));
  }

  stop() {
    this.token++;
    if (synth) synth.cancel();
  }

  // lines: 문장 배열. interrupt=true면 이전 말을 끊고, false면 이어서 말한다.
  speak(lines, { interrupt = true } = {}) {
    if (interrupt) { this.stop(); this.chain = Promise.resolve(); }
    const my = this.token;
    this.chain = (this.chain || Promise.resolve()).then(() => (my === this.token ? this._say(lines, my) : null));
    return this.chain;
  }

  _say(lines, my) {
    const s = this.settings.get();
    if (!synth || s.textOnly) return Promise.resolve();
    const voice = this.pickVoice();
    const sentences = lines
      .flatMap((l) => toSpeech(l).split(/(?<=[.!?])\s+/))
      .map((x) => x.trim())
      .filter(Boolean);
    return new Promise((resolve) => {
      const next = (i) => {
        if (my !== this.token || i >= sentences.length) return resolve();
        const u = new SpeechSynthesisUtterance(sentences[i]);
        u.lang = LOCALE;
        if (voice) u.voice = voice;
        u.rate = s.rate || 1;
        let done = false;
        const fin = () => { if (!done) { done = true; next(i + 1); } };
        u.onend = fin;
        u.onerror = fin;
        // 일부 브라우저에서 onend가 안 오는 경우 대비
        setTimeout(fin, 1500 + sentences[i].length * 180 / (s.rate || 1));
        synth.speak(u);
      };
      next(0);
    });
  }
}
