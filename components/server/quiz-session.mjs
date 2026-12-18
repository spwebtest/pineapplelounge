import { SecretGuessRound } from './secret-guess.mjs';

/** In-memory server-side prototype. No authorisation, persistence, I/O or scheduled jobs.
 * Only trusted server time and verified event identities may be supplied by a future adapter.
 * Never expose the instance/configuration; use publicView() for public output. */
const MAX_ROUND_MS = 24 * 60 * 60 * 1000;
function time(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid server time');
  return value;
}
function text(value, name, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new TypeError('Invalid ' + name);
  return value.trim();
}
export class SecretQuizSession {
  #rounds; #index = -1; #round = null; #deadline = null; #clueCount = 0;
  #phase = 'ready'; #lastTime = 0; #history = new Map();
  constructor({ rounds }) {
    if (!Array.isArray(rounds) || !rounds.length || rounds.length > 100) throw new RangeError('Invalid rounds');
    const ids = new Set();
    this.#rounds = rounds.map(definition => {
      if (!definition || typeof definition !== 'object') throw new TypeError('Invalid round');
      const { id, clues, answer, variants = [], attemptLimit = 1, suspense = true, allowPass = true, durationMs = null } = definition;
      const roundId = text(id,'round ID',128);
      if (ids.has(roundId)) throw new Error('Duplicate round ID');
      ids.add(roundId);
      if (!Array.isArray(clues) || !clues.length || clues.length > 20) throw new TypeError('Invalid clues');
      const safeClues = clues.map(c => text(c,'clue',4000));
      if (durationMs !== null && (!Number.isSafeInteger(durationMs) || durationMs < 1 || durationMs > MAX_ROUND_MS))
        throw new RangeError('Invalid duration');
      const options = {id:roundId,clue:safeClues[0],answer,variants,attemptLimit,suspense,allowPass};
      new SecretGuessRound(options); // Validate every private definition before a game starts.
      return {options:{...options,variants:[...variants]},clues:safeClues,durationMs};
    });
  }
  #now(value) {
    this.#lastTime=Math.max(this.#lastTime,time(value));
    return this.#lastTime;
  }
  #assertCurrent(id) {
    if (this.#phase !== 'active' || this.#round.publicView().roundId !== id) throw new Error('Round is not current');
  }
  #open(index,now) {
    const next=this.#rounds[index];
    const deadline=next.durationMs===null?null:now+next.durationMs;
    if (deadline!==null) time(deadline);
    this.#round=new SecretGuessRound({...next.options,deadline});
    this.#index=index; this.#clueCount=1; this.#deadline=deadline; this.#phase='active';
  }
  #tick(now) {
    const current=this.#now(now);
    if (this.#phase==='active' && this.#deadline!==null && current>=this.#deadline && this.#round.publicView().phase==='open')
      this.#round.close(); // Timeout closes entries, never reveals answers or advances automatically.
    return current;
  }
  start(now) {
    if (this.#phase!=='ready') throw new Error('Session already started');
    this.#open(0,this.#now(now));
    return this.publicView(now);
  }
  submit(event) {
    const now=this.#tick(event.now);
    if(this.#phase!=='active'||event.roundId!==this.#round.publicView().roundId) return Object.freeze({status:'wrong-round'});
    return this.#round.submit({...event,now});
  }
  nextClue(id,now) {
    this.#assertCurrent(id); this.#tick(now);
    if(this.#round.publicView().phase!=='open') throw new Error('Round is closed');
    this.#clueCount=Math.min(this.#clueCount+1,this.#rounds[this.#index].clues.length);
    return this.publicView(now);
  }
  close(id,now) {
    this.#assertCurrent(id); this.#tick(now); this.#round.close();
    return this.publicView(now);
  }
  reveal(id,now) {
    this.#assertCurrent(id); this.#tick(now); this.#round.reveal();
    if(!this.#history.has(id)) this.#history.set(id,this.#round.results());
    return this.publicView(now);
  }
  advance(id,now) {
    this.#assertCurrent(id); const current=this.#tick(now);
    if(this.#round.publicView().phase!=='revealed') throw new Error('Reveal the current answer before advancing');
    if(this.#index+1===this.#rounds.length) {this.#phase='complete';this.#round=null;this.#deadline=null;}
    else this.#open(this.#index+1,current);
    return this.publicView(now);
  }
  publicView(now) {
    const current=this.#tick(now);
    const base={phase:this.#phase,roundNumber:this.#index+1,totalRounds:this.#rounds.length,round:null};
    if(this.#phase!=='active') return Object.freeze(base);
    const round=this.#round.publicView();
    const clues=Object.freeze(this.#rounds[this.#index].clues.slice(0,this.#clueCount));
    return Object.freeze({...base,round:Object.freeze({...round,clues,remainingMs:this.#deadline===null?null:round.phase==='open'?Math.max(0,this.#deadline-current):0})});
  }
  hostCounts(id,now) {
    this.#assertCurrent(id); this.#tick(now); return this.#round.hostCounts();
  }
  /** Authorised host only; excludes unrevealed rounds and raw guesses. No scoring policy yet. */
  revealedResults() {
    return [...this.#history].map(([roundId,results])=>Object.freeze({roundId,results:Object.freeze([...results])}));
  }
}
