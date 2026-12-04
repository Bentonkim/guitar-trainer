export const STRINGS = [1, 2, 3, 4, 5, 6];
export const MAX_FRET = 13;
export const FRETS = Array.from({length: MAX_FRET + 1}, (_, i) => i);
export const NOTES = Array.from({length: 12}, (_, i) => i);
export const NATURAL = [0, 2, 4, 5, 7, 9, 11];
export const ACCIDENTALS = NOTES.filter(n => !NATURAL.includes(n));
const OPEN = [64, 59, 55, 50, 45, 40];
export const pitchFrequency = ({s,f}) => 440 * 2 ** ((OPEN[s - 1] + f - 69) / 12);
const SHARP = 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ');
const FLAT = 'C D♭ D E♭ E F G♭ G A♭ A B♭ B'.split(' ');
export const name = (n, flat) => (flat ? FLAT : SHARP)[n];
export const BOARD = STRINGS.flatMap(s => FRETS.map(f => ({
  s, f, n: (OPEN[s - 1] + f) % 12, id: s + ':' + f
})));
export const positions = cfg => BOARD.filter(p =>
  cfg.strings.includes(p.s) && p.f >= cfg.from && p.f <= cfg.to && cfg.notes.includes(p.n)
);
export const newConfig = () => ({
  strings: [...STRINGS], from: 0, to: MAX_FRET, notes: [...NOTES], flat: false,
  display: 'both', reverse: 'free', showCount: true, strategy: 'random',
  block: 5, order: 'number', recent: 4, count: 30, minutes: 0, limit: 0,
  goodSound: false, badSound: false, auto: true, correction: 1.2, gap: 0.25,
  showAccuracy: true, showReaction: true, showStreak: true, showLeft: true, showTime: true
});
export const modes = {direct:'지판 음이름 맞히기', reverse:'역방향 훈련', adaptive:'취약 영역 집중 훈련'};
export const reverseNames = {free:'자유 위치 찾기', string:'지정된 줄에서 찾기', all:'모든 위치 찾기'};
export const strategies = {
  random:'완전 무작위', string:'동일 줄 집중', fret:'동일 프렛 집중', note:'동일 음이름 집중',
  weak:'취약 영역 집중', unique:'중복 방지'
};
export function unavailable(mode, cfg, strategy) {
  if (mode !== 'reverse' && strategy === 'note') return '정답 음이름이 반복되어 역방향 훈련에서 사용합니다.';
  if (mode === 'reverse' && cfg.reverse !== 'string' && ['string','note'].includes(strategy))
    return '지정된 줄에서 찾기에서 사용합니다.';
  if (mode === 'reverse' && strategy === 'fret') return '프렛을 미리 제한하는 방식은 음이름 맞히기에서 사용합니다.';
  return '';
}
export function questions(mode, cfg) {
  const pool = positions(cfg);
  if (mode !== 'reverse') return pool.map(p => ({key:p.id, n:p.n, s:p.s, f:p.f, targets:[p]}));
  const grouped = new Map();
  for (const p of pool) {
    const key = cfg.reverse === 'string' ? p.n + ':' + p.s : String(p.n);
    if (!grouped.has(key)) grouped.set(key, {key, n:p.n, s:cfg.reverse === 'string' ? p.s : null, targets:[]});
    grouped.get(key).targets.push(p);
  }
  return [...grouped.values()];
}
export function createPicker(mode, cfg, weakness, rng = Math.random) {
  const pool = questions(mode, cfg);
  const strategy = mode === 'adaptive' ? 'weak' : unavailable(mode,cfg,cfg.strategy) ? 'random' : cfg.strategy;
  const axis = {string:'s', fret:'f', note:'n'}[strategy];
  const groups = axis ? [...new Set(pool.map(q => q[axis]))].sort((a,b) => a-b) : [];
  const recent = [];
  let group, remaining = 0, last;
  const pick = list => list[Math.floor(rng() * list.length)];
  const weights = new Map(pool.map(q => [q.key, q.targets.reduce((sum,p) => sum + (weakness.get(p.id) ?? 2),0) / q.targets.length]));
  return () => {
    if (!pool.length) return null;
    let candidates = pool;
    if (axis) {
      if (!remaining) {
        const next = groups.filter(g => g !== group);
        group = group === undefined && strategy === 'string' && cfg.order === 'number' ? groups[0]
          : strategy === 'string' && cfg.order === 'number' ? groups[(groups.indexOf(group)+1)%groups.length]
          : pick(next.length ? next : groups);
        remaining = cfg.block;
      }
      remaining--;
      candidates = pool.filter(q => q[axis] === group);
    }
    if (strategy === 'unique') {
      for (let window = Math.min(recent.length, cfg.recent); window > 0; window--) {
        const allowed = candidates.filter(q => !recent.slice(-window).includes(q.key));
        if (allowed.length) { candidates = allowed; break; }
      }
    }
    if ((axis || strategy === 'weak') && candidates.length > 1) candidates = candidates.filter(q => q.key !== last);
    let question;
    if (strategy === 'weak' && rng() < 0.8) {
      let cursor = rng() * candidates.reduce((sum,q) => sum + weights.get(q.key),0);
      question = candidates.find(q => (cursor -= weights.get(q.key)) < 0) ?? candidates.at(-1);
    } else question = pick(candidates);
    last = question.key;
    recent.push(last);
    if (recent.length > cfg.recent) recent.shift();
    return question;
  };
}
