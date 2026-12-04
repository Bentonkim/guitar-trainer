import {STRINGS,FRETS,MAX_FRET,BOARD,name} from './music.js';

const markers = new Set([3,5,7,9,12]);
const scaleLength = 650;
const nutX = 34;
const fretX = f => nutX + scaleLength * (1 - 2 ** (-f / 12));
const endX = fretX(MAX_FRET) + 8;
const nutWidth = 48;
const endWidth = 51;
const widthAt = x => nutWidth + (endWidth - nutWidth) * Math.max(0, x - nutX) / (endX - nutX);
const stringY = (s,x) => (s - 3.5) / 5 * (widthAt(x) - 8);
const xPercent = x => 100 * x / endX;
const yPercent = y => 50 + 100 * y / 65;
const point = (x,y) => xPercent(x) + '% ' + yPercent(y) + '%';
const polygon = (...points) => 'polygon(' + points.map(([x,y])=>point(x,y)).join(',') + ')';
const positionX = f => f === 0 ? nutX : (fretX(f-1) + fretX(f)) / 2;
const fretEdges = [nutX-11,...FRETS.slice(1).map(f=>f===1?nutX+11:fretX(f-1)),endX];

function art(stringActive) {
  const nutTop=-nutWidth/2, endTop=-endWidth/2;
  const neck=polygon([nutX,nutTop],[endX,endTop],[endX,-endTop],[nutX,-nutTop]);
  const head=polygon([0,-27],[nutX*.63,-26],[nutX,nutTop],[nutX,-nutTop],[nutX*.63,26],[0,27]);
  return `<div class="neck-shape" style="clip-path:${head}"></div>
    <div class="fretboard-wood" style="clip-path:${neck}"></div>
    ${FRETS.map(f=>{
      const x=fretX(f), y=-widthAt(x)/2;
      return `<span class="fret-bar ${f===0?'nut':''}" style="left:${xPercent(x)}%;top:${yPercent(y)}%;height:${100*widthAt(x)/65}%"></span>`;
    }).join('')}
    ${FRETS.filter(f=>markers.has(f)).flatMap(f=>(f===12?[-.22,.22]:[0]).map(offset=>
      `<span class="fret-inlay" style="left:${xPercent(positionX(f))}%;top:${yPercent(widthAt(positionX(f))*offset)}%"></span>`
    )).join('')}
    ${STRINGS.map(s=>{
      const thickness=.12+s*.07;
      const left=stringY(s,0), right=stringY(s,endX);
      const band=(top,bottom)=>polygon(
        [0,left+thickness*top],[nutX,left+thickness*top],[endX,right+thickness*top],
        [endX,right+thickness*bottom],[nutX,left+thickness*bottom],[0,left+thickness*bottom]
      );
      return `<span data-string="${s}" class="guitar-string${s>=3?' wound':''}${stringActive(s)?'':' dimmed'}" style="--string-profile:${band(-1,1)};--string-glint:${band(-.67,-.04)}"></span>`;
    }).join('')}`;
}
export function board({cfg, highlight, found, missed, reveal, heat, interactive=false, preview=false, flat=false, onlyString=null}={}) {
  const stringActive = s => (!cfg || cfg.strings.includes(s)) && (!onlyString || onlyString===s);
  return `<div class="board-scroll" tabindex="0" aria-label="기타 지판"><div class="neck">
    <div class="fingerboard" aria-label="6현 기타 지판, 개방현부터 ${MAX_FRET}프렛까지">
    <div class="neck-art" aria-hidden="true">${art(stringActive)}</div>
    ${STRINGS.map(s=>`<span data-string="${s}" class="tuning-label${stringActive(s)?'':' dimmed'}" style="top:${yPercent(stringY(s,0))}%">${name(BOARD[(s-1)*FRETS.length].n,flat)}</span>`).join('')}
    ${BOARD.map(p=>{
      const inRange=stringActive(p.s) && (!cfg || (p.f>=cfg.from && p.f<=cfg.to));
      const selected=highlight===p.id;
      const correct=found?.has(p.id);
      const wrong=missed?.has(p.id) && !correct;
      const answer=reveal?.has(p.id) && !correct;
      const available=preview&&inRange&&cfg.notes.includes(p.n);
      const classes=['position',p.f===0?'open':'',selected?'selected':'',correct?'correct':'',wrong?'wrong':'',answer?'reveal':'',available?'available':'',heat?.(p)??''].join(' ');
      const x=positionX(p.f), y=stringY(p.s,x);
      const left=xPercent(fretEdges[p.f]), width=xPercent(fretEdges[p.f+1]-fretEdges[p.f]);
      const style=`left:${left}%;width:${width}%;top:${yPercent(y)}%;--pin-x:${100*(xPercent(x)-left)/width}%`;
      const label=`${p.s}번 줄 ${p.f===0?'개방현':p.f+'프렛'}${correct?' 정답':wrong?' 오답':''}`;
      const pin='<span class="pin"></span>';
      return interactive&&inRange ? `<button type="button" class="${classes}" style="${style}" data-pos="${p.id}" aria-label="${label}">${pin}</button>`
        : `<span data-preview-position="${p.id}" class="${classes}" style="${style}" ${selected?`role="img" aria-label="${label}"`:''}>${pin}</span>`;
    }).join('')}</div>
    <div class="frets">${FRETS.map(f=>`<span style="left:${xPercent(positionX(f))}%">${f}</span>`).join('')}</div>
    </div></div>`;
}
