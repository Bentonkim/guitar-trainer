import {pitchFrequency} from './music.js';

export function pluckedString(position, sampleRate) {
  const fundamental=pitchFrequency(position);
  const samples=new Float32Array(Math.round(1.3*sampleRate));
  const pluckPoint=.17 + position.s*.011;
  const loss=2.7 + position.f*.035;
  const partials=Math.min(18,Math.floor(sampleRate*.45/fundamental));
  const body=(hz,center,width)=>1/(1+((hz-center)/width)**2);
  for(let partial=1;partial<=partials;partial++) {
    const hz=fundamental*partial;
    const step=2*Math.PI*hz/sampleRate;
    const cos=Math.cos(step), sin=Math.sin(step);
    const resonance=.66+.55*body(hz,110,45)+.50*body(hz,220,95)+.28*body(hz,410,120);
    const amplitude=Math.sin(Math.PI*partial*pluckPoint)*resonance/partial**1.3;
    const decay=Math.exp(-(loss+.83*(partial-1)+.16*(partial-1)**1.55)/sampleRate);
    let x=0, y=amplitude;
    for(let i=0;i<samples.length && Math.abs(x)+Math.abs(y)>.00004;i++) {
      samples[i]+=x;
      [x,y]=[(x*cos+y*sin)*decay,(y*cos-x*sin)*decay];
    }
  }
  let noise=0, seed=7123+position.s*37+position.f, peak=0;
  for(let i=0;i<samples.length;i++){
    const time=i/sampleRate;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const next=seed/2147483648-1;
    const attack=Math.min(1,time/.004);
    const release=Math.min(1,(samples.length-i)/(sampleRate*.045));
    samples[i]=(samples[i]*attack + .085*(next-noise)*Math.exp(-time*205))*release;
    noise=next;
    peak=Math.max(peak,Math.abs(samples[i]));
  }
  if(peak) for(let i=0;i<samples.length;i++)samples[i]*=.71/peak;
  return samples;
}

export class GuitarSound {
  constructor(context) {
    this.context=context;
    this.buffers=new Map();
    this.voices=new Map();
    this.output=context.createGain();
    this.output.connect(context.destination);
  }
  setVolume(volume) {
    this.output.gain.setTargetAtTime(volume*.65,this.context.currentTime,.012);
    this.volume=volume;
  }
  prepare(position) {
    if(!this.buffers.has(position.id)) {
      const {sampleRate}=this.context;
      const samples=pluckedString(position,sampleRate);
      const buffer=this.context.createBuffer(1,samples.length,sampleRate);
      buffer.copyToChannel(samples,0);
      this.buffers.set(position.id,buffer);
    }
    return this.buffers.get(position.id);
  }
  play(position) {
    if(!this.volume || !position)return;
    const buffer=this.prepare(position);
    this.stop(position.s);
    const at=this.context.currentTime;
    const source=this.context.createBufferSource(), gain=this.context.createGain();
    source.buffer=buffer;
    source.connect(gain).connect(this.output);
    const voice={source,gain};
    this.voices.set(position.s,voice);
    source.onended=()=>{
      source.disconnect();
      gain.disconnect();
      if(this.voices.get(position.s)===voice)this.voices.delete(position.s);
    };
    source.start(at);
  }
  stop(string) {
    for(const [s,voice] of this.voices){
      if(string!==undefined&&s!==string)continue;
      const at=this.context.currentTime;
      voice.gain.gain.setTargetAtTime(.001,at,.012);
      voice.source.stop(at+.06);
      this.voices.delete(s);
    }
  }
}
