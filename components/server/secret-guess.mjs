/** Server-side domain prototype. Do not import into public pages or serialize the instance.
 * Caller must authenticate host/player, validate membership, persist events transactionally,
 * and supply trusted server timestamps. No Telegram, storage or network dependency. */
const normalise = value => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
function string(value, label, max = 256) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new TypeError(`Invalid ${label}`);
  return value.trim();
}
function timestamp(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid server timestamp');
  return value;
}
const ack = status => Object.freeze({ status });
export class SecretGuessRound {
  #id; #clue; #answer; #answers; #limit; #deadline; #notice; #allowPass;
  #phase = 'open'; #players = new Map(); #events = new Map(); #hasCorrect = false;
  constructor({ id, clue, answer, variants = [], attemptLimit = 1, deadline = null, suspense = true, allowPass = true }) {
    this.#id = string(id, 'round id', 128);
    this.#clue = string(clue, 'public clue', 4000);
    this.#answer = string(answer, 'answer');
    if (!Array.isArray(variants) || variants.length > 100) throw new TypeError('Invalid answer variants');
    this.#answers = new Set([this.#answer, ...variants.map(v => string(v, 'variant'))].map(normalise));
    if (!Number.isSafeInteger(attemptLimit) || attemptLimit < 1 || attemptLimit > 20) throw new RangeError('Invalid attempt limit');
    if (typeof suspense !== 'boolean' || typeof allowPass !== 'boolean') throw new TypeError('Invalid settings');
    this.#limit = attemptLimit; this.#deadline = deadline === null ? null : timestamp(deadline);
    this.#notice = suspense; this.#allowPass = allowPass;
  }
  /** Call only from a verified member's private chat, using server-owned player/event IDs. */
  submit({ roundId, playerId, eventId, guess, pass = false, now }) {
    timestamp(now);
    if (roundId !== this.#id) return ack('wrong-round');
    string(playerId, 'player id', 128); string(eventId, 'event id', 128);
    const prior = this.#events.get(eventId);
    if (prior) return prior.playerId === playerId ? prior.response : ack('event-conflict');
    if (this.#phase !== 'open' || (this.#deadline !== null && now >= this.#deadline)) return ack('closed');
    if (typeof pass !== 'boolean' || (pass && guess !== undefined)) return ack('invalid');
    if (pass && !this.#allowPass) return ack('pass-disabled');
    let value;
    if (!pass) {
      try { value = normalise(string(guess, 'guess')); } catch { return ack('invalid'); }
    }
    const entry = this.#players.get(playerId) ?? { attempts: 0, passed: false, correct: false, firstCorrectAt: null };
    // Correctness must never change the acknowledgement or remaining-attempt behaviour.
    if (entry.passed || entry.attempts >= this.#limit) return ack('locked');
    if (pass) entry.passed = true;
    else {
      entry.attempts++;
      if (this.#answers.has(value) && !entry.correct) {
        entry.correct = true; entry.firstCorrectAt = now; this.#hasCorrect = true;
      }
    }
    this.#players.set(playerId, entry);
    const response = ack(pass ? 'passed' : 'recorded');
    this.#events.set(eventId, { playerId, response });
    return response;
  }
  close() { if (this.#phase === 'open') this.#phase = 'closed'; return this.#phase; }
  reveal() {
    if (this.#phase === 'open') throw new Error('Close the round before revealing');
    this.#phase = 'revealed'; return this.publicView();
  }
  publicView() {
    const result = { roundId: this.#id, clue: this.#clue, phase: this.#phase, deadline: this.#deadline };
    if (this.#notice) result.suspense = this.#hasCorrect;
    if (this.#phase === 'revealed') result.answer = this.#answer;
    return Object.freeze(result);
  }
  /** Authorised host only. No player IDs or raw guesses in this aggregate. */
  hostCounts() {
    const players = [...this.#players.values()];
    return Object.freeze({ answered: players.filter(p => p.attempts > 0).length, passed: players.filter(p => p.passed).length, correct: players.filter(p => p.correct).length, attempts: players.reduce((n,p) => n+p.attempts,0) });
  }
  /** Authorised host only; explicit reveal required. Scoring is a separate component. */
  results() {
    if (this.#phase !== 'revealed') throw new Error('Results are private until reveal');
    return [...this.#players].map(([playerId, entry]) => Object.freeze({ playerId, correct: entry.correct, attempts: entry.attempts, passed: entry.passed, firstCorrectAt: entry.firstCorrectAt }));
  }
}
