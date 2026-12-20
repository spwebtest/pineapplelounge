/* Read-only rendering of an explicitly supplied, already-authorised score projection.
 * No data fetching, scoring, private guess processing, storage or publishing. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.PineResultsBoard=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const validInt=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
  function project(snapshot){
    if(!snapshot||!validInt(snapshot.revealedRounds,100)||!Array.isArray(snapshot.rows)||snapshot.rows.length>1000||
      (snapshot.revealedRounds===0&&snapshot.rows.length))throw new TypeError('Invalid results projection');
    let previous=null,rank=0;const aliases=new Set();
    const rows=snapshot.rows.map((r,i)=>{
      if(!r||typeof r.alias!=='string'||!r.alias.trim()||r.alias.length>128||!validInt(r.points,4000000)||!validInt(r.correct,snapshot.revealedRounds)||
         (previous!==null&&r.points>previous))throw new TypeError('Invalid result row');
      const key=r.alias.normalize('NFKC').trim().toLowerCase();
      if(aliases.has(key))throw new TypeError('Duplicate alias');
      aliases.add(key);
      if(r.points!==previous)rank=i+1;
      previous=r.points;
      if(r.rank!==rank)throw new TypeError('Invalid rank');
      return Object.freeze({alias:r.alias,rank,points:r.points,correct:r.correct});
    });
    return Object.freeze({revealedRounds:snapshot.revealedRounds,rows:Object.freeze(rows)});
  }
  function projectTeams(snapshot){
    if(!snapshot||!validInt(snapshot.revealedRounds,100)||!Array.isArray(snapshot.rows)||snapshot.rows.length>16||
      (snapshot.revealedRounds===0&&snapshot.rows.length)||
      (snapshot.revealedRounds>0&&snapshot.rows.length<2))throw new TypeError('Invalid team results projection');
    let previous=null,rank=0,size=null;const aliases=new Set();
    const rows=snapshot.rows.map((r,i)=>{
      if(!r||typeof r.alias!=='string'||!r.alias.trim()||r.alias.length>128||
        !validInt(r.players,500)||r.players===0||!validInt(r.points,4000000*r.players)||
        !validInt(r.correctAnswers,snapshot.revealedRounds*r.players)||
        (previous!==null&&r.points>previous))throw new TypeError('Invalid team result row');
      if(size===null)size=r.players;
      if(size!==r.players||size*snapshot.rows.length>1000)throw new TypeError('Invalid team sizes');
      const key=r.alias.normalize('NFKC').trim().toLowerCase();
      if(aliases.has(key))throw new TypeError('Duplicate team alias');
      aliases.add(key);
      if(r.points!==previous)rank=i+1;
      previous=r.points;
      if(r.rank!==rank)throw new TypeError('Invalid team rank');
      return Object.freeze({alias:r.alias,rank,points:r.points,correctAnswers:r.correctAnswers,players:r.players});
    });
    return Object.freeze({revealedRounds:snapshot.revealedRounds,rows:Object.freeze(rows)});
  }
  function render(target,snapshot,{final=false,mode='individual'}={}){
    if(mode!=='individual'&&mode!=='team')throw new TypeError('Invalid results mode');
    const team=mode==='team',data=team?projectTeams(snapshot):project(snapshot);
    const doc=target.ownerDocument;
    const el=(tag,cls,value)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n};
    const frag=doc.createDocumentFragment();
    frag.append(el('p','results-summary',data.revealedRounds+' revealed round'+(data.revealedRounds===1?'':'s')));
    if(!data.rows.length)frag.append(el('p','results-empty','Scores appear after the first answer is revealed.'));
    else{
      const leaders=data.rows.filter(r=>r.rank===1&&r.points>0);
      if(final&&leaders.length){
        const winner=el('section','results-winner');
        winner.append(el('h2','',leaders.length===1?'🏆 Winner':'🏆 Joint winners'));
        for(const r of leaders)winner.append(el('p','',r.alias+' · '+r.points+' pts'));
        frag.append(winner);
      }
      const table=el('table','results-table'),head=el('thead'),tr=el('tr');
      for(const label of ['Rank',team?'Team':'PinePal','Correct','Points']){const th=el('th','',label);th.scope='col';tr.append(th)}
      head.append(tr);table.append(head);
      const body=el('tbody');
      for(const r of data.rows){
        const row=el('tr',r.rank===1&&r.points>0?'results-leader':'');
        row.append(el('td','',String(r.rank)),el('th','results-alias',r.alias),el('td','',String(team?r.correctAnswers:r.correct)),el('td','results-points',String(r.points)));
        row.children[1].scope='row';body.append(row);
      }
      table.append(body);frag.append(table);
    }
    target.replaceChildren(frag);
    return data;
  }
  return Object.freeze({project,projectTeams,render});
});
