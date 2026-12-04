import {MAX_FRET, BOARD, newConfig, modes, strategies} from './music.js';

const KEY = 'guitar-lab';
const CONFIG_KEY = 'guitar-lab-training-config';
export const initial = () => ({
  version:1, theme:'auto', goalMs:800, goalAccuracy:90, guitarVolume:0.55,
  configs:Object.fromEntries(Object.keys(modes).map(mode => [mode,newConfig()])), sessions:[]
});
const number = (value, min, max, fallback) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
const list = (value, min, max, fallback) => Array.isArray(value) ? [...new Set(value.filter(n => Number.isInteger(n) && n >= min && n <= max))].sort((a,b)=>a-b) : fallback;
const validMs = value => value === null || (Number.isFinite(value) && value >= 0);
export function normalize(raw) {
  if (!raw || ![0,1].includes(raw.version) || !Array.isArray(raw.sessions)) throw Error('지원되는 Guitar Lab 백업 파일을 선택하세요.');
  const result = initial();
  result.guitarVolume = number(raw.guitarVolume,0,1,result.guitarVolume);
  result.theme = ['auto','light','dark'].includes(raw.theme) ? raw.theme : 'auto';
  result.goalMs = number(raw.goalMs,1,60000,result.goalMs);
  result.goalAccuracy = number(raw.goalAccuracy,0,100,result.goalAccuracy);
  for (const mode of Object.keys(modes)) {
    const cfg = result.configs[mode];
    const input = raw.configs?.[mode] ?? {};
    for (const key of Object.keys(cfg).filter(k => typeof cfg[k] === 'boolean')) {
      if (typeof input[key] === 'boolean') cfg[key] = input[key];
    }
    for (const [key, min, max] of [['count',0,10000],['minutes',0,600],['limit',0,120],['block',1,100],['correction',0,30],['gap',0,30]]) {
      cfg[key] = number(input[key],min,max,cfg[key]);
    }
    for (const key of ['from','to']) cfg[key] = Math.min(MAX_FRET, Math.floor(number(input[key],0,22,cfg[key])));
    cfg.recent = Math.min(BOARD.length, Math.floor(number(input.recent,1,138,cfg.recent)));
    for (const key of ['count','block']) cfg[key] = Math.floor(cfg[key]);
    cfg.to = Math.max(cfg.to,cfg.from);
    cfg.strings = list(input.strings,1,6,cfg.strings);
    cfg.notes = list(input.notes,0,11,cfg.notes);
    for (const [key, options] of Object.entries({strategy:Object.keys(strategies),display:['board','text','both'],reverse:['free','string','all'],order:['number','random']})) {
      if (options.includes(input[key])) cfg[key] = input[key];
    }
  }
  for (const s of raw.sessions) {
    if (!s || typeof s.id !== 'string' || !Object.hasOwn(modes,s.mode) || !Number.isFinite(Date.parse(s.date)) ||
      !s.config || !Array.isArray(s.config.strings) || !Array.isArray(s.config.notes) || !validMs(s.duration) || s.duration === null ||
      !Array.isArray(s.records) || s.records.some(r => !r || !['correct','wrong','timeout'].includes(r.status) ||
        !validMs(r.firstMs) || !validMs(r.solveMs) || !Array.isArray(r.locations) || r.locations.some(p =>
          !p || !Number.isInteger(p.s) || p.s < 1 || p.s > 6 || !Number.isInteger(p.f) || p.f < 0 || p.f > 22 || !validMs(p.ms)))) {
      throw Error('백업 파일에 읽을 수 없는 연습 기록이 있습니다.');
    }
  }
  result.sessions = raw.sessions;
  return result;
}
export function load(storage = localStorage) {
  const saved = storage.getItem(KEY);
  const state = saved ? JSON.parse(saved) : initial();
  const configs = storage.getItem(CONFIG_KEY);
  if (configs && state) {
    try { state.configs = JSON.parse(configs); } catch {}
  }
  return normalize(state);
}
export function saveConfigs(configs, storage = localStorage) {
  storage.setItem(CONFIG_KEY, JSON.stringify(configs));
}
export function save(state, storage = localStorage) {
  storage.setItem(KEY, JSON.stringify(state));
  storage.removeItem(CONFIG_KEY);
}
export function csv(sessions) {
  const rows = [['날짜','모드','출제 방식','문제','음','결과','첫 시도 정답','오답 횟수','최초 반응시간(ms)','해결시간(ms)','위치','시도(JSON)']];
  for (const s of sessions) s.records.forEach((r,i) => rows.push([
    s.date,modes[s.mode],strategies[s.mode === 'adaptive' ? 'weak' : s.config.strategy],i+1,r.n,r.status,r.firstCorrect,r.wrong,
    r.firstMs,r.solveMs,r.locations.map(p => p.s + '줄 ' + p.f + '프렛').join(' / '),JSON.stringify(r.attempts ?? [])
  ]));
  return '\uFEFF' + rows.map(row => row.map(v=> '"' + String(v ?? '').replaceAll('"','""') + '"').join(',')).join('\r\n');
}
