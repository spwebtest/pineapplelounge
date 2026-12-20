/** Server-side immutable roster contract; not authentication or member lookup.
 * A future trusted host adapter must supply verified player IDs and fictional aliases.
 * The existing browser PinePal selector returns names only and cannot establish identity. */
function label(value,name){
  if(typeof value!=='string'||!value.trim()||value!==value.trim()||value.length>128)
    throw new TypeError('Invalid '+name);
  return value;
}
const key=value=>value.normalize('NFKC').toLowerCase();
export function buildQuizRoster(players){
  if(!Array.isArray(players)||!players.length||players.length>1000)throw new RangeError('Invalid roster');
  const ids=new Set(),aliases=new Set();
  return Object.freeze(players.map(p=>{
    if(!p||typeof p!=='object')throw new TypeError('Invalid player');
    const playerId=label(p.playerId,'player ID'),alias=label(p.alias,'PinePal alias');
    if(ids.has(playerId)||aliases.has(key(alias)))throw new Error('Duplicate player or alias');
    ids.add(playerId);aliases.add(key(alias));
    return Object.freeze({playerId,alias});
  }));
}
/** Explicit, fixed equal-size teams: every participant exactly once, no unassigned players.
 * Equal roster sizes avoid an automatic numerical advantage in sum scoring. */
export function buildQuizTeams(players,teams){
  const roster=buildQuizRoster(players),ids=new Set(roster.map(p=>p.playerId));
  if(!Array.isArray(teams)||teams.length<2||teams.length>16)throw new RangeError('Invalid team count');
  const teamIds=new Set(),names=new Set(),assigned=new Set();
  let size=null;
  const result=teams.map(t=>{
    if(!t||typeof t!=='object')throw new TypeError('Invalid team');
    const teamId=label(t.teamId,'team ID'),alias=label(t.alias,'team name');
    if(teamIds.has(teamId)||names.has(key(alias)))throw new Error('Duplicate team ID or name');
    teamIds.add(teamId);names.add(key(alias));
    if(!Array.isArray(t.playerIds)||!t.playerIds.length)throw new RangeError('Empty team');
    if(size===null)size=t.playerIds.length;
    if(t.playerIds.length!==size)throw new Error('Teams must have equal numbers of players');
    const playerIds=t.playerIds.map(id=>{
      if(!ids.has(id)||assigned.has(id))throw new Error('Unknown or duplicate team player');
      assigned.add(id);return id;
    });
    return Object.freeze({teamId,alias,playerIds:Object.freeze(playerIds)});
  });
  if(assigned.size!==roster.length)throw new Error('Every player must belong to one team');
  return Object.freeze(result);
}
