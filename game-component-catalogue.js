/* Read-only draft registry projection from the existing website master list.
 * Only explicit source-audited game IDs are runtime candidates. Unmapped entries stay
 * in the catalogue: namespace; no engine, database, auth or Telegram calls. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.PineComponentCatalogue=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const pilots=[
    ['polo-game','Polo – Kiss or Miss','Tested presentation adapter',['The Polo Game – Kiss or Miss']],
    ['pineapple-catchphrase','Pineapple Catchphrase','Tested presentation adapter',[]],
    ['pineapple-fortunes','Pineapple Fortunes','Tested presentation adapter',[]],
    ['deal-or-no-deal','Deal or No Deal','Existing dedicated playback',[]],
    ['wheel-of-misfortune','Wheel of Misfortune','Existing dedicated playback',[]],
    ['horse-race','Pineapple Park','Existing dedicated playback',['Horse Racing / Sweepstake']],
    ['concept-toybox','Christmas Toybox','Proposed quiz integration',[]],
    ['lock-in-movie','Movie Lock-In','Proposed quiz integration',['Guess the Movie — Lock In or Pass']]
  ];
  // Explicit ID/name pairs audited against Admin Hub and Media Lab, not derived slugs.
  const known=[
    ['lock-in-mystery-monday','Mystery Monday'],['lock-in-mystery-member','Mystery Member'],
    ['lock-in-scotty','Where’s Scotty Lock-In'],['wheres-scotty-hot-cold','Where’s Scotty? Hot or Cold'],
    ['the-missing-notes','The Missing Notes'],['transformation-thursday','Transform Thursday'],
    ['roll-the-dice','Throw the Dice Thursday'],['thank-gif-its-friday','Thank GIF It’s Friday'],
    ['insult-generator','Sunday Roast'],['who-am-i','Who Am I?'],['memory-mayhem','Memory Mayhem'],
    ['whats-missing','What’s Missing?'],['code-cracker','Crack the Code'],['wordle','Wordle'],
    ['word-ladder','Word Ladder'],['word-scramble','Word Scramble'],['missing-letters','Missing Letters'],
    ['murder-mystery','Pineapple Murder Mystery'],['mr-mrs','Mr & Mrs'],
    ['the-million-pound-question-ladder','The Million Pound Question / Ladder'],
    ['deal-or-no-deal-chaos','Deal or No Deal Chaos'],['deal-or-no-deal-battle','Deal or No Deal Battle'],
    ['noel-or-no-noel','Noel or No Noel Classic'],['noel-or-no-noel-chaos','Noel or No Noel Chaos'],
    ['lock-in-custom','Custom Lock-In'],['lock-in-song','Guess the Song'],['lock-in-celebrity','Guess the Celebrity'],
    ['versus-game','Versus Battle'],['pineapple-match','Pineapple Match'],['pineapple-wheel','Pineapple Wheel']
  ];
  const norm=s=>String(s).normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');
  const planningId=s=>'catalogue:'+encodeURIComponent(s.normalize('NFC').trim());
  function build(master){
    const rows=new Map(),aliases=new Map();
    for(const [id,name,kind,alt] of pilots){
      rows.set(id,{id,name,kind,pilot:true,canonical:id!=='concept-toybox',historical:false,status:'',searchNames:[name,...alt]});
      for(const x of [name,...alt])aliases.set(norm(x),id);
    }
    for(const [id,name] of known){
      rows.set(id,{id,name,kind:'Existing ID · compatibility unverified',pilot:false,canonical:true,historical:false,status:'',searchNames:[name]});
      aliases.set(norm(name),id);
    }
    const ready=Array.isArray(master?.data)&&master.data.length>0;
    let sourceCount=0,skipped=0;
    if(ready) for(const item of master.data){
      if(!Array.isArray(item)||typeof item[0]!=='string'||!item[0].trim()||item[0].length>300){skipped++;continue;}
      const name=item[0].trim(),status=typeof item[2]==='string'?item[2]:'Status unconfirmed',historical=/^historical/i.test(status);
      const id=aliases.get(norm(name))??planningId(name);
      sourceCount++;
      if(rows.has(id)){
        const row=rows.get(id);if(!row.searchNames.includes(name))row.searchNames.push(name);
        // A current explicit ID is never reclassified as historical by an alias.
        if(!row.status)row.status=status;
      }else rows.set(id,{id,name,kind:'Catalogue planning entry · ID unverified',pilot:false,canonical:false,historical,status,searchNames:[name]});
    }
    return {ready,sourceCount,skipped,excludedSuggestions:Array.isArray(master?.ideas)?master.ideas.length:0,
      games:[...rows.values()].map(r=>Object.freeze({...r,searchNames:Object.freeze([...r.searchNames])}))};
  }
  return Object.freeze({build});
});
