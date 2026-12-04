const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
export function describe(samples) {
  const x = samples.filter(Number.isFinite).sort((a,b)=>a-b);
  const avg = mean(x);
  return {avg, median:x.length ? (x[Math.floor((x.length-1)/2)]+x[Math.floor(x.length/2)])/2 : null,
    fast:x[0] ?? null, slow:x.at(-1) ?? null, sd:x.length ? Math.sqrt(mean(x.map(v=>(v-avg)**2))) : null};
}
export function summarize(records, goalMs, goalAccuracy) {
  const total = records.length;
  const correct = records.filter(r=>r.status==='correct');
  const wrong = records.filter(r=>r.status==='wrong');
  const times = [...correct,...wrong].map(r=>r.firstMs);
  const accuracy = total ? 100*correct.length/total : null;
  const hit = total ? 100*correct.filter(r=>Number.isFinite(r.firstMs)&&r.firstMs<=goalMs).length/total : null;
  let streak=0, maxStreak=0;
  for (const r of records) { streak = r.status==='correct' ? streak+1 : 0; maxStreak=Math.max(streak,maxStreak); }
  const boundaries=[0,250,500,1000,2000,3000,Infinity];
  return {total, correct:correct.length, wrong:wrong.length, timeout:total-correct.length-wrong.length, accuracy, hit,
    both:accuracy === null ? null : accuracy>=goalAccuracy ? hit : 0, streak,maxStreak,...describe(times),
    correctMs:mean(correct.map(r=>r.firstMs).filter(Number.isFinite)), wrongMs:mean(wrong.map(r=>r.firstMs).filter(Number.isFinite)),
    solveMs:mean(records.map(r=>r.solveMs).filter(Number.isFinite)),
    firstAccuracy:total ? 100*records.filter(r=>r.firstCorrect).length/total : null,
    bands:boundaries.slice(0,-1).map((lo,i)=>times.filter(v=>Number.isFinite(v)&&v>=lo&&v<boundaries[i+1]).length)};
}
export function locationStats(sessions, goal, now = Date.now()) {
  const groups = new Map();
  for (const session of [...sessions].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))) for (const r of session.records) {
    for (const p of r.locations) {
      const key = p.s + ':' + p.f;
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push({...p, date:Date.parse(session.date)});
    }
  }
  return new Map([...groups].map(([key, samples])=>{
    const count=samples.length;
    const error=samples.filter(p=>!p.correct).length/count;
    const times=samples.filter(p=>p.correct).map(p=>p.ms).filter(Number.isFinite);
    const speed=mean(times);
    const recent=mean(times.slice(-5));
    const hit=samples.filter(p=>p.correct&&Number.isFinite(p.ms)&&p.ms<=goal).length/count;
    const age=Math.max(0,now-samples.at(-1).date)/86400000;
    const weight=0.8+3*error+Math.min(2,(recent??goal)/goal)*0.9+Math.min(2,(speed??goal)/goal)*0.5+
      Math.min(1,age/14)+1.5/Math.sqrt(count)+(1-hit);
    return [key,{count, accuracy:100*(1-error), speed, weight}];
  }));
}
export function comparable(a,b) {
  const x=a.config, y=b.config;
  return a.mode===b.mode && (a.mode!=='reverse'||x.reverse===y.reverse) &&
    ['from','to','limit','display'].every(k=>x[k]===y[k]) &&
    ['strings','notes'].every(k=>[...x[k]].sort().join() === [...y[k]].sort().join()) &&
    (a.mode==='adaptive'||x.strategy===y.strategy);
}
export function localDay(date) {
  const d=new Date(date);
  return [d.getFullYear(),('0'+(d.getMonth()+1)).slice(-2),('0'+d.getDate()).slice(-2)].join('-');
}
export function period(date, unit) {
  const d=new Date(date);
  if (unit==='week') d.setDate(d.getDate()-(d.getDay()+6)%7);
  return unit==='month' ? localDay(d).slice(0,7) : localDay(d);
}
