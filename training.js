export class Training {
  constructor(mode, cfg, picker, now = () => performance.now()) {
    Object.assign(this, {mode, cfg, picker, now, records:[], active:0, phase:'loading', paused:false});
    this.origin = now();
  }
  elapsed() { return this.active + (this.paused || this.phase === 'done' ? 0 : this.now() - this.origin); }
  pause() { if (!this.paused && this.phase !== 'done') { this.active = this.elapsed(); this.paused = true; } }
  resume() { if (this.paused) { this.origin = this.now(); this.paused = false; } }
  prepare() {
    this.question = this.picker();
    this.phase = 'loading';
    this.started = null;
    this.first = null;
    this.wrong = 0;
    this.found = new Map();
    this.missed = new Map();
    this.attempts = [];
  }
  show(at = this.elapsed()) { if (this.phase === 'loading') { this.started = at; this.phase = 'answer'; } }
  timeLeft() { return this.cfg.minutes ? Math.max(0, this.cfg.minutes * 60000 - this.elapsed()) : Infinity; }
  stop() {
    this.active = this.elapsed();
    this.phase = 'done';
  }
  advance() {
    if (this.timeLeft() === 0 || (this.cfg.count && this.records.length >= this.cfg.count)) this.stop();
    else this.prepare();
  }
  tick() {
    if (this.paused || this.phase === 'done') return;
    if (this.timeLeft() === 0) {
      if (this.phase === 'answer' && this.first !== null) this.finish('timeout');
      this.stop();
    } else if (this.phase === 'answer' && this.cfg.limit && this.elapsed() - this.started >= this.cfg.limit * 1000) {
      this.finish('timeout');
    } else if (this.phase === 'feedback' && this.elapsed() >= this.nextAt && (!this.manual || (this.cfg.count && this.records.length >= this.cfg.count))) this.advance();
  }
  answer(input) {
    this.tick();
    if (this.paused || this.phase !== 'answer') return false;
    const reverse = this.mode === 'reverse';
    if (reverse && this.found.has(input.id)) return false;
    const correct = reverse ? this.question.targets.some(p => p.id === input.id) : input === this.question.n;
    const ms = this.elapsed() - this.started;
    if (this.first === null) {
      this.first = ms;
      this.firstCorrect = correct;
    }
    this.attempts.push({input:reverse ? input.id : input, correct, ms});
    if (!correct) this.wrong++;
    if (reverse) {
      if (correct) this.found.set(input.id, ms);
      else this.missed.set(input.id, ms);
      if (!correct || (this.cfg.reverse === 'all' && this.found.size < this.question.targets.length)) return true;
    }
    this.finish(this.wrong ? 'wrong' : 'correct');
    return true;
  }
  finish(status) {
    const ms = this.elapsed() - this.started;
    this.records.push({
      n:this.question.n, status, firstMs:this.first, firstCorrect:this.first !== null && this.firstCorrect,
      solveMs:status === 'timeout' ? null : ms, wrong:this.wrong, attempts:this.attempts,
      locations:this.mode !== 'reverse' ? this.question.targets.map(p => ({...p, correct:status === 'correct', ms:this.first}))
        : [...this.question.targets.filter(p => this.found.has(p.id) || this.cfg.reverse === 'all' || !this.found.size)
          .map(p => ({...p, correct:this.found.has(p.id), ms:this.found.get(p.id) ?? null})),
          ...[...this.missed].map(([id,ms]) => { const [s,f]=id.split(':').map(Number); return {s,f,id,correct:false,ms}; })]
    });
    this.phase = 'feedback';
    this.manual = status === 'correct' && !this.cfg.auto && !(this.mode === 'reverse' && this.cfg.reverse === 'all');
    this.nextAt = this.elapsed() + (this.cfg.gap + (status === 'correct' ? 0 : this.cfg.correction)) * 1000;
  }
}
