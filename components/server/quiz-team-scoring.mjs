import {QuizScoring} from './quiz-scoring.mjs';
import {buildQuizRoster,buildQuizTeams} from './quiz-roster.mjs';

/** Optional, host-only score projection for a single synthetic quiz session.
 * No group/global/team-history scoring; never consumes client-provided totals.
 * Uses the same points and speed rules as the individual quiz scorer. */
export class QuizTeamScoring{
  #score;#teams;#aliases;
  constructor(session,{roster,teams,correctPoints=1,speedBonus=0,doubleRounds=[]}={}){
    const players=buildQuizRoster(roster);
    this.#teams=buildQuizTeams(players,teams);
    this.#aliases=new Map(players.map(p=>[p.playerId,p.alias]));
    this.#score=new QuizScoring(session,{roster:players,correctPoints,speedBonus,doubleRounds});
  }
  leaderboard(){
    const snapshot=this.#score.leaderboard();
    if(!snapshot.revealedRounds)return Object.freeze({revealedRounds:0,rows:Object.freeze([])});
    const byAlias=new Map(snapshot.rows.map(r=>[r.alias,r]));
    const rows=this.#teams.map(t=>{
      const scores=t.playerIds.map(id=>byAlias.get(this.#aliases.get(id)));
      return {alias:t.alias,points:scores.reduce((n,r)=>n+r.points,0),
        correctAnswers:scores.reduce((n,r)=>n+r.correct,0),players:scores.length};
    }).sort((a,b)=>b.points-a.points||(a.alias<b.alias?-1:a.alias>b.alias?1:0));
    let previous=null,rank=0;
    return Object.freeze({revealedRounds:snapshot.revealedRounds,rows:Object.freeze(rows.map((r,i)=>{
      if(r.points!==previous)rank=i+1;
      previous=r.points;return Object.freeze({rank,...r});
    }))});
  }
}
