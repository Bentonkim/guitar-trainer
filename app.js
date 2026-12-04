import {STRINGS,FRETS,MAX_FRET,NOTES,NATURAL,ACCIDENTALS,BOARD,name,positions,modes,reverseNames,strategies,unavailable,createPicker} from './music.js';
import {Training} from './training.js';
import {GuitarSound} from './guitar.js';
import {board} from './board.js';
import {initial,normalize,load,save,saveConfigs,csv} from './data.js';
import {summarize,locationStats,comparable,localDay,period} from './stats.js';

const app=document.querySelector('#app');
const notice=document.querySelector('#notice');
let state, storageError, page='home', mode='direct', run, sessionId, result, renderToken=0, timer, audio, guitar;
const filters={mode:'all',from:'',to:'',group:'string',heat:'accuracy',period:'day',metric:'accuracy',location:''};
try { state=load(); }
catch { state=initial(); storageError='기존 데이터를 읽지 못했습니다. 설정의 백업 복원 메뉴에서 복구할 수 있습니다.'; }
const config=()=>state.configs[mode];
function flash(message) {
  notice.textContent=message;
  clearTimeout(timer);
  timer=setTimeout(()=>notice.textContent='',5000);
}
function commit(next=state) {
  try { save(next); state=next; storageError=''; return true; }
  catch { flash('기기 저장 공간에 저장하지 못했습니다. 설정에서 JSON 백업을 내려받으세요.'); return false; }
}
const ms=v=>Number.isFinite(v)?(v/1000).toLocaleString('ko-KR',{minimumFractionDigits:2,maximumFractionDigits:3})+'초':'—';
const pct=v=>Number.isFinite(v)?v.toFixed(1)+'%':'—';
const duration=v=>Math.floor(v/60000)+'분 '+Math.floor(v/1000)%60+'초';
const safe=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const summarizeRows=rows=>summarize(rows,state.goalMs,state.goalAccuracy);
const button=(label,action,value='',cls='')=>`<button type="button" class="${cls}" data-action="${action}" data-value="${value}">${label}</button>`;
const choices=(label,key,options,value,scope='cfg')=>`<label class="field">${label}<select data-scope="${scope}" data-key="${key}">${Object.entries(options).map(([k,v])=>`<option value="${k}" ${String(value)===k?'selected':''}>${v}</option>`).join('')}</select></label>`;
const numeric=(label,key,value,min,max,step=1,scope='cfg')=>`<label class="field">${label}<input type="number" data-scope="${scope}" data-key="${key}" value="${value}" min="${min}" max="${max}" step="${step}" required></label>`;
const toggle=(label,key,value)=>`<label class="toggle"><input type="checkbox" data-scope="cfg" data-key="${key}" ${value?'checked':''}>${label}</label>`;
const guitarControl=()=>`<div class="guitar-control"><label class="field" for="guitar-volume">기타음 음량 <output id="guitar-volume-value" for="guitar-volume">${Math.round(state.guitarVolume*100)}%</output>
  <input id="guitar-volume" type="range" min="0" max="100" step="1" value="${Math.round(state.guitarVolume*100)}"></label>${button('소리 듣기','sample-guitar')}</div>`;
const chips=(items,current,action,label)=>items.map(v=>`<button class="chip" type="button" data-action="${action}" data-value="${v}" aria-pressed="${current.includes(v)}">${label(v)}</button>`).join('');
const tile=(label,value)=>`<div class="metric"><span>${label}</span><strong>${value}</strong></div>`;
const preset=(label,key,values,unit,max,step)=>`<div><span class="label">${label}</span><div class="chips">${values.map(v=>button(v?v+unit:key==='count'?'무제한':'제한 없음','preset',key+':'+v,config()[key]===v?'current':'')).join('')}</div>${numeric('직접 입력',key,config()[key],0,max,step)}</div>`;
const sections=[
  ['direct','◎','표시된 위치의 음이름을 맞힙니다.'],
  ['reverse','↳','제시된 음을 지판에서 찾습니다.'],
  ['adaptive','↗','기록을 바탕으로 느리거나 자주 틀리는 위치를 연습합니다.']
];
function header() {
  return `<header class="header"><div class="header-inner">${button('<span class="brand-icon" aria-hidden="true">≋</span><span>Guitar <b>Lab</b></span>','go','home','brand')}
  <nav aria-label="주 메뉴">${[['home','홈'],['stats','연습 통계'],['settings','설정']].map(([p,l])=>button(l,'go',p,page===p?'current':'')).join('')}</nav></div></header>`;
}
function home() {
  const recent=state.sessions.at(-1);
  const report=summarizeRows(recent?.records??[]);
  const today=state.sessions.filter(s=>localDay(s.date)===localDay(Date.now())).reduce((n,s)=>n+s.duration,0);
  return `<section class="hero"><div class="hero-copy"><p class="eyebrow">개인 기타 연습실</p><h1>Guitar Lab<span>.</span></h1><p>기타 지판 위에서 음이름을 바로 알아보는 연습.</p>${button('음이름 훈련 시작 <span aria-hidden="true">→</span>','setup','direct','primary')}</div>
  <div class="hero-board" aria-hidden="true">${board()}</div></section>
  <section class="metrics" aria-label="연습 요약">${tile('오늘의 연습시간',duration(today))}${tile('최근 정답률',pct(report.accuracy))}${tile('최근 평균 반응시간',ms(report.avg))}${tile('목표 달성률',pct(report.both))}</section>
  <section class="practice"><div class="section-title"><h2>훈련 선택</h2></div><div class="mode-grid">${sections.map(([id,icon,description])=>button(`<span class="mode-icon" aria-hidden="true">${icon}</span><span class="mode-copy"><strong>${modes[id]}</strong><span>${description}</span></span><span class="arrow" aria-hidden="true">↗</span>`,'setup',id,'mode-card')).join('')}</div></section>`;
}
function rangeReason(c, eligible) {
  return !c.strings.length?'줄을 하나 이상 선택하세요.':!c.notes.length?'음이름을 하나 이상 선택하세요.':!eligible.length?'이 범위에 선택한 음이 없습니다.':'';
}
function rangeLabel(c) {
  return (c.strings.join('·')||'—')+'번 줄 · '+c.from+'–'+c.to+'프렛 · '+(c.notes.map(n=>name(n,c.flat)).join(' ')||'선택한 음 없음');
}
function saveTrainingSettings() {
  try { saveConfigs(state.configs); }
  catch { flash('기기 저장 공간에 설정을 저장하지 못했습니다.'); }
}
function updateRange(c) {
  const eligible=positions(c);
  const reason=rangeReason(c,eligible);
  const ids=new Set(eligible.map(p=>p.id));
  for (const el of app.querySelectorAll('[data-action="string"],[data-action="note"]')) {
    const value=Number(el.dataset.value);
    const isNote=el.dataset.action==='note';
    el.setAttribute('aria-pressed',String((isNote?c.notes:c.strings).includes(value)));
    if(isNote && el.textContent!==name(value,c.flat)) el.textContent=name(value,c.flat);
  }
  app.querySelectorAll('[data-action="frets"]').forEach(el=>el.classList.toggle('current',el.dataset.value===c.from+':'+c.to));
  for (const key of ['from','to']) app.querySelector('[data-key="'+key+'"]').value=c[key];
  app.querySelectorAll('[data-preview-position]').forEach(el=>el.classList.toggle('available',ids.has(el.dataset.previewPosition)));
  app.querySelectorAll('.preview [data-string]').forEach(el=>el.classList.toggle('dimmed',!c.strings.includes(Number(el.dataset.string))));
  app.querySelector('.range-summary span').textContent=rangeLabel(c);
  app.querySelector('.range-summary strong').textContent=eligible.length+'개 위치';
  app.querySelector('.range-error').textContent=reason;
  app.querySelector('[data-action="start"]').disabled=Boolean(reason);
}
function setup() {
  const c=config(), eligible=positions(c);
  const reason=rangeReason(c,eligible);
  return `<div class="page-title"><p class="eyebrow">훈련 설정</p><h1>${modes[mode]}</h1></div>
  <section class="panel"><h2>지판 범위</h2><div class="scope-grid"><div><h3>줄 선택</h3><div class="chips">${chips(STRINGS,c.strings,'string',s=>s+'번 줄')}</div><div class="chips secondary">${[['전체','123456'],['전체 해제',''],['고음현','123'],['저음현','456'],['홀수현','135'],['짝수현','246']].map(([l,v])=>button(l,'strings',v)).join('')}</div></div>
  <div><h3>프렛 범위</h3><div class="fields">${choices('시작 프렛','from',Object.fromEntries(FRETS.map(f=>[f,f])),c.from)}${choices('종료 프렛','to',Object.fromEntries(FRETS.map(f=>[f,f])),c.to)}</div>
  <div class="chips secondary">${[[0,5],[5,9],[9,12],[0,12],[12,MAX_FRET],[0,MAX_FRET]].map(([a,b])=>button(a===0&&b===MAX_FRET?'전체 지판':a+'–'+b,'frets',a+':'+b,c.from===a&&c.to===b?'current':'')).join('')}${button('사용자 지정','custom','from')}</div></div>
  <div class="full"><h3>음이름 범위</h3><div class="chips">${chips(NOTES,c.notes,'note',n=>name(n,c.flat))}</div><div class="chips secondary">${button('모든 음','notes','all')}${button('자연음','notes','natural')}${button('반음계','notes','accidental')}${toggle('플랫 표기','flat',c.flat)}</div></div></div>
  <div class="preview">${board({cfg:c,preview:true,flat:c.flat})}</div>
  <div class="range-summary"><span>${rangeLabel(c)}</span><strong>${eligible.length}개 위치</strong></div>
  <p class="error range-error" role="status">${reason}</p></section>
  <section class="panel"><h2>출제와 진행</h2><div class="fields">
    ${mode==='reverse'?choices('찾기 방식','reverse',reverseNames,c.reverse):choices('문제 표시','display',{board:'지판 위치',text:'줄·프렛 번호',both:'지판과 줄·프렛 번호'},c.display)}
    ${mode==='adaptive'?'<p>누적 기록으로 출제 위치를 고릅니다.</p>':`<label class="field">출제 방식<select data-scope="cfg" data-key="strategy">${Object.entries(strategies).map(([k,v])=>`<option value="${k}" ${c.strategy===k?'selected':''} ${unavailable(mode,c,k)?'disabled':''}>${v}</option>`).join('')}</select></label>`}
    ${mode!=='adaptive'&&['string','fret','note'].includes(c.strategy)?numeric('묶음당 문제 수','block',c.block,1,100):''}
    ${mode!=='adaptive'&&c.strategy==='string'?choices('줄 이동 순서','order',{number:'번호순',random:'무작위'},c.order):''}
    ${mode!=='adaptive'&&c.strategy==='unique'?numeric('중복 방지 범위','recent',c.recent,1,BOARD.length):''}</div>
    ${mode!=='adaptive'?Object.entries(strategies).filter(([k])=>unavailable(mode,c,k)).map(([k,v])=>`<p class="hint">${v} · ${unavailable(mode,c,k)}</p>`).join(''):''}
    <div class="scope-grid timers">${preset('문제 수','count',[10,30,50,100,0],'문제',10000,1)}${preset('연습 시간','minutes',[1,3,5,10,15,0],'분',600,0.1)}${preset('문제별 시간','limit',[0,0.5,1,2,3,5],'초',120,0.1)}</div>
    <details><summary>효과음, 전환 및 진행 표시</summary><div class="fields">${numeric('오답 표시 시간 (초)','correction',c.correction,0,30,0.1)}${numeric('문제 사이 대기 (초)','gap',c.gap,0,30,0.05)}</div>
    <div class="checks">${[['정답 효과음','goodSound'],['오답 효과음','badSound'],['정답 후 자동 진행','auto'],['정답률','showAccuracy'],['평균 반응시간','showReaction'],['연속 정답','showStreak'],['남은 문제 수','showLeft'],['남은 시간','showTime'],...(mode==='reverse'&&c.reverse==='all'?[['전체 정답 위치 수','showCount']]:[])].map(([l,k])=>toggle(l,k,c[k])).join('')}</div></details></section>
  ${mode==='adaptive'?'':`<section class="panel"><h2>기타 소리</h2>${guitarControl()}</section>`}
  <div class="setup-footer">${button('홈으로','go','home')}<button type="button" class="primary" data-action="start" ${reason?'disabled':''}>훈련 시작 →</button></div>`;
}
function training() {
  const c=run.cfg, q=run.question, reverse=mode==='reverse', feedback=run.phase==='feedback';
  const last=run.records.at(-1);
  const report=summarizeRows(run.records);
  const title=reverse?name(q.n,c.flat)+(q.s?' · '+q.s+'번 줄':''):c.display==='board'?'이 위치의 음은?':q.s+'번 줄 · '+q.f+'프렛의 음은?';
  const keepBoard=reverse||c.display!=='text';
  const prompt=`<div class="question"><h1>${title}</h1>${reverse?`<p>${c.reverse==='all'?run.found.size+'개 찾음'+(c.showCount?' / '+q.targets.length+'개':''):'지판에서 올바른 위치를 터치하세요.'}</p>`:''}</div>`;
  return `<section class="training"><div class="training-top">
  <div><strong class="training-brand">Guitar Lab</strong><span class="training-mode">${modes[mode]}${reverse?' · '+reverseNames[c.reverse]:''}</span></div>
  ${c.showAccuracy?`<div class="training-score"><strong>${Math.round(report.accuracy??0)}%</strong><span>정답 ${report.correct} / ${report.total}</span></div>`:''}</div>
  <div ${run.paused?'inert':''}>
  ${reverse?prompt:''}
  ${keepBoard?board({cfg:c,highlight:reverse?null:q.key,found:reverse?run.found:null,missed:reverse?run.missed:null,
    reveal:reverse&&feedback?new Set(q.targets.map(p=>p.id)):null,interactive:reverse,flat:c.flat,onlyString:reverse?q.s:null}):''}
  ${!reverse?prompt:''}
  ${!reverse?`<div class="answer-grid">${c.notes.map((n,i)=>`<button type="button" data-action="answer" data-value="${n}" aria-keyshortcuts="${'1234567890-='[i]}" ${feedback?'disabled':''} class="${feedback&&n===q.n?'answer-correct':''}">${name(n,c.flat)}</button>`).join('')}</div>`:''}
  </div>
  <div class="feedback" role="status">${run.paused?'일시정지됨':feedback?(last.status==='correct'?'정답':(last.status==='timeout'?'시간 초과':'오답 포함')+' · 정답 '+name(q.n,c.flat)):(reverse&&run.wrong?'오답 '+run.wrong+'회 · 계속 찾아보세요.':'')}</div>
  ${feedback&&run.manual&&!run.paused?button('다음 문제','next','','training-next'):''}
  <div class="training-actions"><span>문제 ${run.records.length+(feedback?0:1)}${c.count?' / '+c.count:''}</span><div class="chips">${button(run.paused?'재개':'일시정지','pause')}${button('종료','stop')}</div></div>
  <div class="progress-info">${c.showReaction?'평균 <b>'+ms(report.avg)+'</b>':''}
  ${c.showStreak?'연속 정답 <b>'+report.streak+'</b>':''} ${c.showLeft?'남은 문제 <b>'+(c.count?Math.max(0,c.count-report.total):'무제한')+'</b>':''}
  ${c.showTime&&(c.minutes||c.limit)?'<span id="clock"></span>':''}</div></section>`;
}
function statsTiles(r) {
  return `<div class="metrics">${[['총 문제',r.total],['정답',r.correct],['오답',r.wrong],['시간 초과',r.timeout],['정답률',pct(r.accuracy)],['첫 시도 정답률',pct(r.firstAccuracy)],['평균 최초 반응',ms(r.avg)],['중앙값',ms(r.median)],['최고 반응속도',ms(r.fast)],['가장 느린 반응',ms(r.slow)],['표준편차',ms(r.sd)],['평균 해결시간',ms(r.solveMs)],['정답 평균 반응',ms(r.correctMs)],['오답 평균 반응',ms(r.wrongMs)],['목표 시간 내 정답',pct(r.hit)],['두 목표 동시 달성',pct(r.both)],['최대 연속 정답',r.maxStreak]].map(([l,v])=>tile(l,v)).join('')}</div>`;
}
function bands(r) {
  return `<div class="bands">${['0.25초 미만','0.25–0.5초','0.5–1초','1–2초','2–3초','3초 이상'].map((label,i)=>`<div><span>${label}</span><progress value="${r.bands[i]}" max="${Math.max(1,...r.bands)}"></progress><b>${r.bands[i]}</b></div>`).join('')}</div>`;
}
function results() {
  const r=summarizeRows(result.records);
  const previous=[...state.sessions].reverse().find(s=>s.id!==result.id&&comparable(s,result));
  const p=previous&&summarizeRows(previous.records);
  const weak=[...locationStats([result],state.goalMs)].sort((a,b)=>b[1].weight-a[1].weight)[0];
  const loc=weak?.[0].split(':');
  return `<div class="page-title"><p class="eyebrow">${modes[result.mode]}</p><h1>훈련 결과</h1><p>전체 연습시간 ${duration(result.duration)}</p></div>${statsTiles(r)}
  <section class="panel"><h2>반응시간 분포</h2>${bands(r)}</section>
  <section class="panel"><h2>복습</h2><p>이번 훈련에서 가장 취약한 위치 · ${loc?loc[0]+'번 줄 '+loc[1]+'프렛':'기록 없음'}</p>
  <p>${p?'이전 유사 훈련 ('+localDay(previous.date)+') · 정답률 '+pct(p.accuracy)+' → '+pct(r.accuracy)+' · 평균 '+ms(p.avg)+' → '+ms(r.avg):'같은 조건의 이전 훈련 기록이 없습니다.'}</p></section>
  <div class="setup-footer">${button('연습 통계','go','stats')}${button('다시 연습','setup',result.mode,'primary')}</div>`;
}
const metrics={accuracy:'정답률',avg:'평균 최초 반응',median:'중앙값 최초 반응',duration:'누적 연습시간',total:'누적 문제 수',hit:'목표 시간 내 정답',weak:'취약 위치 비율'};
function chart(sessions) {
  const buckets=new Map();
  for(const s of [...sessions].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))) {
    const key=period(s.date,filters.period);
    if(!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key).push(s);
  }
  let total=0, elapsed=0;
  const points=[...buckets].map(([label,ss])=>{
    const r=summarizeRows(ss.flatMap(s=>s.records));
    const locations=[...locationStats(ss,state.goalMs).values()];
    total+=r.total;
    elapsed+=ss.reduce((t,s)=>t+s.duration,0);
    const value={...r,total,duration:elapsed,weak:locations.length?100*locations.filter(p=>p.accuracy<state.goalAccuracy||p.speed===null||p.speed>state.goalMs).length/locations.length:null}[filters.metric];
    return {label,value};
  }).filter(p=>Number.isFinite(p.value));
  if(!points.length) return '<p class="hint">이 범위에 표시할 기록이 없습니다.</p>';
  const fmt=['avg','median'].includes(filters.metric)?ms:filters.metric==='duration'?duration:filters.metric==='total'?v=>v:pct;
  const max=Math.max(1,...points.map(p=>p.value));
  const coordinates=points.map((p,i)=>[points.length===1?50:4+92*i/(points.length-1),94-84*p.value/max]);
  return `<svg class="chart" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${metrics[filters.metric]} 변화"><path d="M4 94H96" class="baseline"/><polyline points="${coordinates.map(p=>p.join(',')).join(' ')}" />${coordinates.length===1?`<path class="point" d="M48 ${coordinates[0][1]}h4"/>`:''}</svg>
  <div class="chart-labels"><span>${points[0].label}</span><span>${points.at(-1).label} · ${fmt(points.at(-1).value)}</span></div>
  <details><summary>기간별 수치</summary><ul>${points.map(p=>`<li>${p.label} · ${fmt(p.value)}</li>`).join('')}</ul></details>`;
}
function statistics() {
  const sessions=state.sessions.filter(s=>(filters.mode==='all'||s.mode===filters.mode)&&(!filters.from||localDay(s.date)>=filters.from)&&(!filters.to||localDay(s.date)<=filters.to));
  const records=sessions.flatMap(s=>s.records);
  const loc=locationStats(sessions,state.goalMs);
  const selected=loc.get(filters.location), [string,fret]=filters.location.split(':');
  const heat=p=>{
    const l=loc.get(p.id);
    if (!l||l.count<2) return 'heat-gray';
    if (filters.heat==='count') return l.count>=8?'heat-blue':l.count>=4?'heat-yellow':'heat-red';
    if (filters.heat==='speed') return l.speed===null?'heat-gray':l.speed<=state.goalMs?'heat-blue':l.speed<=state.goalMs*1.65?'heat-yellow':'heat-red';
    return l.accuracy>=state.goalAccuracy?'heat-blue':l.accuracy>=Math.max(0,state.goalAccuracy-25)?'heat-yellow':'heat-red';
  };
  const groups=new Map();
  const groupOrder=filters.group;
  for(const s of sessions) for(const r of s.records) {
    const add=(key,correct,firstMs)=>{
      if(!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(correct===undefined?r:{...r,status:r.status==='timeout'?'timeout':correct?'correct':'wrong',firstMs});
    };
    if(['string','fret','location'].includes(groupOrder)) for(const p of r.locations) {
      add(groupOrder==='string'?p.s+'번 줄':groupOrder==='fret'?p.f+'프렛':p.s+'번 줄 · '+p.f+'프렛',p.correct,p.ms);
    }
    else add({note:name(r.n),mode:modes[s.mode],strategy:strategies[s.mode==='adaptive'?'weak':s.config.strategy],date:localDay(s.date)}[groupOrder]);
  }
  return `<div class="page-title"><p class="eyebrow">기록</p><h1>연습 통계</h1></div>
  <section class="panel"><div class="fields">${choices('훈련 모드','mode',{all:'전체',...modes},filters.mode,'filter')}
  ${['from','to'].map((k,i)=>`<label class="field">${i?'종료일':'시작일'}<input type="date" data-scope="filter" data-key="${k}" value="${filters[k]}"></label>`).join('')}${button('날짜 초기화','resetDates')}</div></section>
  ${statsTiles(summarizeRows(records))}
  <section class="panel"><h2>반응시간 분포</h2>${bands(summarizeRows(records))}</section>
  <section class="panel"><h2>지판 히트맵</h2><div class="fields">${choices('표시 기준','heat',{accuracy:'정답률',speed:'반응속도',count:'연습 횟수'},filters.heat,'filter')}</div>
  ${board({heat,interactive:true,highlight:filters.location})}
  <p class="hint">${filters.heat==='count'?'회색 0–1회 · 빨강 2–3회 · 노랑 4–7회 · 파랑 8회 이상':'회색 기록 부족 · 빨강 개선 필요 · 노랑 향상 중 · 파랑 목표 도달'}</p>
  <p aria-live="polite">${string?string+'번 줄 '+fret+'프렛 · '+(selected?selected.count+'회 · 정답률 '+pct(selected.accuracy)+' · 평균 정답 반응 '+ms(selected.speed):'연습 기록 없음'):'지판을 터치하면 위치별 기록이 표시됩니다.'}</p></section>
  <section class="panel"><h2>장기 성과</h2><div class="fields">${choices('집계 간격','period',{day:'일별',week:'주별',month:'월별'},filters.period,'filter')}${choices('지표','metric',metrics,filters.metric,'filter')}</div>${chart(sessions)}</section>
  <section class="panel"><h2>세부 통계</h2>${choices('집계 단위','group',{string:'줄별',fret:'프렛별',note:'음이름별',location:'줄·프렛별',mode:'훈련 모드별',strategy:'출제 방식별',date:'날짜별'},filters.group,'filter')}
  ${groups.size?`<div class="table-wrap"><table><thead><tr><th scope="col">구분</th><th scope="col">문제</th><th scope="col">정답률</th><th scope="col">평균 반응</th></tr></thead><tbody>${[...groups].sort(([a],[b])=>String(a).localeCompare(String(b),'ko',{numeric:true})).map(([label,rows])=>{const r=summarizeRows(rows);return `<tr><th scope="row">${safe(label)}</th><td>${r.total}</td><td>${pct(r.accuracy)}</td><td>${ms(r.avg)}</td></tr>`;}).join('')}</tbody></table></div>`:'<p>기록 없음</p>'}</section>
  <section class="panel"><h2>훈련 기록</h2>${sessions.length?[...sessions].reverse().map(s=>`<div class="history"><span>${safe(localDay(s.date))} · ${modes[s.mode]} · ${s.records.length}문제 · ${pct(summarizeRows(s.records).accuracy)}</span>${button('보기','view',safe(s.id))}${button('삭제','delete',safe(s.id),'danger')}</div>`).join(''):'<p>기록 없음</p>'}</section>`;
}
function settings() {
  return `<div class="page-title"><p class="eyebrow">환경설정</p><h1>설정</h1></div>
  <section class="panel"><h2>화면</h2>${choices('화면 모드','theme',{auto:'시스템 설정',light:'라이트 모드',dark:'다크 모드'},state.theme,'global')}</section>
  <section class="panel"><h2>기타 소리</h2>${guitarControl()}</section>
  <section class="panel"><h2>개인 목표</h2><div class="fields">${numeric('목표 최초 반응시간 (초)','goalMs',state.goalMs/1000,0.001,60,0.001,'global')}${numeric('목표 정답률 (%)','goalAccuracy',state.goalAccuracy,0,100,0.1,'global')}</div>
  <p class="hint">첫 답변까지의 시간에는 화면에서 답을 선택하는 동작이 포함됩니다. 두 목표 동시 달성률은 정답률 목표에 도달한 경우의 목표 시간 내 정답 비율입니다.</p></section>
  <section class="panel"><h2>기록과 백업</h2><p>설정과 연습 기록은 이 브라우저에 저장됩니다. 기기를 바꾸거나 브라우저 데이터를 지우기 전에 JSON 백업을 내려받으세요.</p>
  <div class="chips">${button('JSON 백업','backup','', 'primary')}${button('JSON 복원','restore')}${button('CSV 내보내기','csv')}${button('전체 기록 초기화','clear','','danger')}<input hidden type="file" id="restore" accept=".json,application/json"></div></section>
  <section class="panel"><h2>홈 화면 설치</h2><p>아이폰과 아이패드에서는 Safari의 공유 메뉴에서 ‘홈 화면에 추가’를 선택하세요. 설치한 앱을 온라인 상태에서 한 번 열고 오프라인 준비 상태를 확인하세요.</p><p id="offline" role="status">${offlineLabel}</p></section>`;
}
let offlineLabel='오프라인 캐시 확인 중';
function render() {
  const active=document.activeElement;
  const focus=active?.dataset ? [...Object.entries(active.dataset)] : [];
  const oldScroll=[...app.querySelectorAll('.board-scroll')].map(el=>el.scrollLeft);
  document.documentElement.dataset.theme=state.theme;
  const token=++renderToken;
  app.innerHTML=(page==='training'?'':header())+`<main class="${page==='training'?'training-main':'container'}">${storageError?`<p class="error">${storageError}</p>`:''}${({home,setup,training,result:results,stats:statistics,settings})[page]()}</main>`;
  if(focus.length) [...app.querySelectorAll('button,input,select')].find(el=>focus.every(([k,v])=>el.dataset[k]===v))?.focus({preventScroll:true});
  const boardElements=[...app.querySelectorAll('.board-scroll')];
  boardElements.forEach((el,i)=>{el.scrollLeft=oldScroll[i]??0;});
  if (page==='training'&&run.phase==='loading') {
    const target=mode==='reverse' ? (run.cfg.from+run.cfg.to)/2 : run.question.f;
    const cell=app.querySelectorAll('.frets span')[Math.round(target)];
    const el=boardElements[0];
    if(el&&cell) el.scrollLeft+=cell.getBoundingClientRect().left-el.getBoundingClientRect().left-el.clientWidth/2;
    const position=mode==='direct'&&state.guitarVolume ? run.question.targets[0] : null;
    if(position) guitar?.prepare(position);
    requestAnimationFrame(()=>{
      if(token!==renderToken||page!=='training'||run.paused||document.hidden)return;
      const displayed=run.elapsed();
      requestAnimationFrame(()=>{
        if(token!==renderToken||page!=='training'||run.paused||document.hidden)return;
        run.show(displayed);
        if(position) {
          guitar?.stop();
          guitar?.play(position);
        }
      });
    });
  }
  updateClock();
}
function updateClock() {
  const clock=document.querySelector('#clock');
  if(!clock||!run)return;
  const time=run.cfg.minutes?'연습 '+duration(run.timeLeft()):'';
  const limit=run.cfg.limit&&run.phase==='answer'?'문제 '+Math.max(0,run.cfg.limit-(run.elapsed()-run.started)/1000).toFixed(1)+'초':'';
  clock.textContent=[time,limit].filter(Boolean).join(' · ');
}
function go(target) { page=target; window.scrollTo(0,0); render(); }
function checkpoint() {
  const session={id:sessionId,date:new Date().toISOString(),mode,config:run.cfg,duration:run.elapsed(),records:run.records};
  if (session.records.length || run.phase==='done') {
    const index=state.sessions.findIndex(s=>s.id===sessionId);
    if(index===-1)state.sessions.push(session);
    else state.sessions[index]=session;
    commit();
  }
  return session;
}
function finish() {
  guitar?.stop();
  result=checkpoint();
  run=null;
  go('result');
}
function updateRun() {
  if (!run) return;
  if (run.phase==='done') { finish(); return; }
  if (run.phase==='feedback') checkpoint();
  render();
}
function sound(correct) {
  if (!audio||!(correct?run.cfg.goodSound:run.cfg.badSound)) return;
  const oscillator=audio.createOscillator(), gain=audio.createGain();
  const t=audio.currentTime;
  oscillator.frequency.value=correct?660:220;
  gain.gain.setValueAtTime(0.09,t);
  gain.gain.exponentialRampToValueAtTime(0.001,t+0.13);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(t);
  oscillator.stop(t+0.14);
}
function unlockAudio(reapplySession=false) {
  try {
    const session=navigator.audioSession;
    if(session) {
      if(reapplySession&&session.type==='playback')session.type='auto';
      session.type='playback';
    }
  } catch {}
  try {
    if(audio?.state==='closed') { audio=null; guitar=null; }
    audio??=new (window.AudioContext||window.webkitAudioContext)();
    guitar??=new GuitarSound(audio);
    guitar.setVolume(state.guitarVolume);
    if(audio.state!=='running')audio.resume().catch(()=>flash('기타 소리를 시작하지 못했습니다. 소리 듣기를 다시 눌러보세요.'));
    return true;
  } catch {
    flash('이 브라우저에서 기타 소리를 시작하지 못했습니다.');
    return false;
  }
}
function resumeTraining() {
  if((mode!=='adaptive'&&state.guitarVolume)||run.cfg.goodSound||run.cfg.badSound) unlockAudio(true);
  run.resume();
}
function answer(input) {
  if(!run||run.paused)return;
  const phase=run.phase;
  const accepted=run.answer(input);
  if(mode==='reverse'&&state.guitarVolume&&(accepted||run.phase==='answer')) {
    if(audio?.state!=='running')unlockAudio();
    guitar?.play(input);
  }
  if(accepted) {
    sound(run.attempts.at(-1).correct);
    updateRun();
  } else if(phase!==run.phase) updateRun();
}
function download(filename,content,type) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const link=document.createElement('a');
  link.href=url; link.download=filename; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}
const flip=(items,v)=>items.includes(v)?items.filter(item=>item!==v):[...items,v].sort((a,b)=>a-b);
app.addEventListener('click',event=>{
  const el=event.target.closest('button');
  if(!el)return;
  const {action,value,pos}=el.dataset, c=config();
  if(pos) {
    if(page==='training') answer(BOARD.find(p=>p.id===pos));
    else { filters.location=pos; render(); }
    return;
  }
  switch(action) {
    case 'go': return go(value);
    case 'setup': mode=value; return go('setup');
    case 'start': {
      if (!positions(c).length || ![...app.querySelectorAll('input[type=number]')].every(el=>el.reportValidity())) return;
      const snapshot=structuredClone(c);
      guitar?.stop();
      if((mode!=='adaptive'&&state.guitarVolume)||c.goodSound||c.badSound) unlockAudio(true);
      const weights=new Map([...locationStats(state.sessions,state.goalMs)].map(([id,data])=>[id,data.weight]));
      sessionId=crypto.randomUUID();
      run=new Training(mode,snapshot,createPicker(mode,snapshot,weights));
      run.prepare();
      return go('training');
    }
    case 'answer': return answer(Number(value));
    case 'next': if(run&&!run.paused) {run.manual=false;run.tick();updateRun();} return;
    case 'pause': if(run.paused) resumeTraining(); else {run.pause(); guitar?.stop();} return render();
    case 'stop': run.pause(); guitar?.stop(); if(confirm('훈련을 종료하고 지금까지 완료한 문제를 저장할까요?')) {run.stop(); finish();} else render(); return;
    case 'sample-guitar':
      if(!state.guitarVolume) flash('기타음 음량을 0%보다 높여주세요.');
      else if(unlockAudio(true)) guitar.play(BOARD.find(p=>p.id==='2:0'));
      return;
    case 'string': c.strings=flip(c.strings,Number(value)); break;
    case 'strings': c.strings=[...value].map(Number); break;
    case 'note': c.notes=flip(c.notes,Number(value)); break;
    case 'notes': c.notes=[...({all:NOTES,natural:NATURAL,accidental:ACCIDENTALS})[value]]; break;
    case 'frets': [c.from,c.to]=value.split(':').map(Number); break;
    case 'custom': return app.querySelector('[data-key="'+value+'"]').focus();
    case 'preset': {
      const [k,v]=value.split(':');
      c[k]=Number(v);
      app.querySelector('[data-key="'+k+'"]').value=v;
      for (const choice of el.parentElement.children) choice.classList.toggle('current',choice===el);
      saveTrainingSettings();
      return;
    }
    case 'resetDates': filters.from=''; filters.to=''; return render();
    case 'backup': return download('Guitar-Lab-'+localDay(Date.now())+'.json',JSON.stringify(state,null,2),'application/json');
    case 'csv': return download('Guitar-Lab-'+localDay(Date.now())+'.csv',csv(state.sessions),'text/csv;charset=utf-8');
    case 'restore': return document.querySelector('#restore').click();
    case 'clear': if(confirm('모든 연습 기록을 삭제할까요? 사용자 설정은 유지됩니다.')) {commit({...state,sessions:[]}); render();} return;
    case 'delete': if(confirm('선택한 훈련 기록을 삭제할까요?')) {commit({...state,sessions:state.sessions.filter(s=>s.id!==value)}); render();} return;
    case 'view': result=state.sessions.find(s=>s.id===value); return go('result');
    default: return;
  }
  updateRange(c);
  saveTrainingSettings();
});
app.addEventListener('input',event=>{
  if(event.target.id!=='guitar-volume')return;
  state.guitarVolume=event.target.valueAsNumber/100;
  guitar?.setVolume(state.guitarVolume);
  app.querySelector('#guitar-volume-value').textContent=event.target.value+'%';
});
app.addEventListener('change',async event=>{
  const el=event.target;
  if(el.id==='guitar-volume') { commit(); return; }
  if(el.id==='restore') {
    if(!el.files[0])return;
    try {
      const restored=normalize(JSON.parse(await el.files[0].text()));
      if(confirm('현재 설정과 기록을 백업 파일의 내용으로 교체할까요?')) {
        if(commit(restored)) flash('백업을 복원했습니다.');
        render();
      }
    } catch(e) { flash(e instanceof SyntaxError?'JSON 파일을 읽을 수 없습니다.':e.message); }
    el.value='';
    return;
  }
  const {scope,key}=el.dataset;
  if(!scope || !el.reportValidity()) return;
  const raw=el.type==='checkbox'?el.checked:el.type==='number'?el.valueAsNumber:el.value;
  if(scope==='filter') filters[key]=raw;
  else if(scope==='global') {state[key]=key==='goalMs'?raw*1000:raw; commit();}
  else {
    const c=config();
    c[key]=['from','to'].includes(key)?Number(raw):raw;
    if(key==='from'&&c.from>c.to)c.to=c.from;
    if(key==='to'&&c.to<c.from)c.from=c.to;
    if(unavailable(mode,c,c.strategy))c.strategy='random';
    saveTrainingSettings();
    if(['from','to','flat'].includes(key)) return updateRange(c);
  }
  if(el.type!=='number') render();
  else if(scope==='cfg') app.querySelectorAll('[data-action=preset]').forEach(button=>{
    const [presetKey,value]=button.dataset.value.split(':');
    if(presetKey===key) button.classList.toggle('current',Number(value)===raw);
  });
});
window.addEventListener('keydown',event=>{
  if(page!=='training'||event.repeat||event.ctrlKey||event.metaKey||event.altKey)return;
  if(event.key==='Escape') { if(run.paused)resumeTraining();else { run.pause(); guitar?.stop(); } render();return; }
  const index='1234567890-='.indexOf(event.key);
  if(mode!=='reverse'&&event.key.length===1&&index>=0&&index<run.cfg.notes.length) {event.preventDefault(); answer(run.cfg.notes[index]);}
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) {
    guitar?.stop();
    if(run&&!run.paused) {run.pause();checkpoint();render();}
  }
});
window.addEventListener('pagehide',()=>{if(run)checkpoint();});
setInterval(()=>{
  if(!run||run.paused)return;
  const phase=run.phase;
  run.tick();
  if(phase!==run.phase) { if(run.phase==='feedback')sound(false); updateRun(); } else updateClock();
},50);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(async ()=>{
    await navigator.serviceWorker.ready;
    offlineLabel='오프라인 준비 완료';
    const el=document.querySelector('#offline');
    if(el) el.textContent=offlineLabel;
  }).catch(()=>{offlineLabel='오프라인 준비에 실패했습니다. 온라인 상태에서 앱을 다시 여세요.'; if(page==='settings')render();});
} else offlineLabel='오프라인 설치를 사용하려면 HTTPS 또는 이 컴퓨터의 localhost에서 여세요.';
render();
