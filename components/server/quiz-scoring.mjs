import { SecretQuizSession } from './quiz-session.mjs';

/** Host-only, in-memory scoring projection. Never imported by a live/public route.
 * Recompute only from a trusted session's revealed results; no writable totals.
 * The caller owns authentication, session/roster binding and persistence. */
function id(value, label) {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > 128)
    throw new TypeError('Invalid '+label);
  return value;
}
function points(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 10000) throw new RangeError('Invalid points');
  return value;
}
export class QuizScoring {
  #session; #roster; #base; #speed; #double;
  constructor(session, { roster, correctPoints = 1, speedBonus = 0, doubleRounds = [] } = {}) {
    if (!(session instanceof SecretQuizSession)) throw new TypeError('Trusted quiz session required');
    if (!Array.isArray(roster) || !roster.length || roster.length > 1000) throw new RangeError('Invalid roster');
    this.#session = session; this.#base = points(correctPoints); this.#speed = points(speedBonus);
    this.#roster = new Map();
    const aliases = new Set();
    for (const player of roster) {
      const playerId = id(player.playerId, 'player ID'), alias = id(player.alias, 'PinePal alias');
      const key = alias.normalize('NFKC').toLowerCase();
      if (this.#roster.has(playerId) || aliases.has(key)) throw new Error('Duplicate player or alias');
      aliases.add(key); this.#roster.set(playerId, alias);
    }
    if (!Array.isArray(doubleRounds) || doubleRounds.length > 100) throw new RangeError('Invalid double rounds');
    this.#double = new Set(doubleRounds.map(r => id(r,'round ID')));
    if (this.#double.size !== doubleRounds.length) throw new Error('Duplicate double round');
  }
  /** Authorised host only. Raw player IDs and timestamps never enter this projection.
   * Speed bonus is awarded to ALL tied earliest correct registered players.
   * Double points multiply both base and speed bonus; passes and wrong guesses earn zero.
   * Not-yet-revealed rounds contribute nothing; no unanswered player is singled out. */
  leaderboard() {
    const rounds = this.#session.revealedResults();
    if (!rounds.length) return Object.freeze({ revealedRounds: 0, rows: Object.freeze([]) });
    const totals = new Map([...this.#roster].map(([playerId,alias]) =>
      [playerId,{alias,points:0,correct:0}]));
    for (const {roundId,results} of rounds) {
      const correct = results.filter(r => r.correct && totals.has(r.playerId));
      const fastest = correct.reduce((min,r)=>Math.min(min,r.firstCorrectAt),Infinity);
      const multiplier = this.#double.has(roundId) ? 2 : 1;
      for (const r of correct) {
        const row = totals.get(r.playerId);
        row.correct++;
        row.points += multiplier * (this.#base + (r.firstCorrectAt === fastest ? this.#speed : 0));
      }
    }
    const sorted = [...totals.values()].sort((a,b)=>b.points-a.points || (a.alias < b.alias ? -1 : a.alias > b.alias ? 1 : 0));
    let rank=0, previous=null;
    const rows=sorted.map((r,i)=>{
      if(r.points!==previous)rank=i+1;
      previous=r.points;
      return Object.freeze({rank,...r});
    });
    return Object.freeze({revealedRounds:rounds.length,rows:Object.freeze(rows)});
  }
}
