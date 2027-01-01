/* Pure scoring rules shared by the Games dashboard and the existing checklist.
   A catalogue label or an uploaded intro is never a launch approval. */
window.PineCompletionModel = (() => {
  'use strict';
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g,'');
  const legacy = {art:'Artwork',rules:'Rules',content:'Prepared content',host:'Host controls',test:'Tested presentation'};
  const manual = {...legacy,media:'completion:media:yes'};
  const approval = 'completion:approved';
  const labels = {
    engine:'Game engine', art:'Artwork', rules:'Rules', content:'Questions or content',
    host:'Host controls', media:'Audio or video', bot:'Bot integration', test:'Test round'
  };
  const variants = {
    '60-second round':'Quickie', 'Five-poll collection':'Poll Builder', 'Weekly single poll':'Weekly poll',
    'Poll collection':'Poll Builder', 'Lock In':'Lock-In', 'Daily teaser':'Daily teaser',
    'Weekly six-clue round':'Weekly clues', 'Thank GIF It’s Friday':'none'
  };
  function withFormats(games, formats) {
    const rows = [...games];
    for (const {name,variant,mode,row} of formats) {
      const k=norm(name), v=norm(variant);
      if (games.some(g => g.key===k+v || (g.key===k && g.variant===variant) ||
          (k==='gifchallenge' && [k,v].includes(g.key)))) continue;
      // Keep references out of the catalogue editor. Each format owns its
      // own readiness record, including the two versions of Showdown Saturday.
      rows.push({key:'format-'+k+'-'+v,name,variant,mode,reference:true,assigned:true,
        engine:variants[variant]||'',href:row.querySelector('a')?.getAttribute('href')});
    }
    return rows.sort((a,b)=>a.name.localeCompare(b.name,'en-GB') || a.variant.localeCompare(b.variant,'en-GB'));
  }
  function decode(list=[]) {
    const choices={};
    for(const [id,positive] of Object.entries(manual)){
      choices[id]=list.includes(positive)?'yes':list.includes('completion:'+id+':no')?'no':
        list.includes('completion:'+id+':skip')?'skip':'';
    }
    return {choices,approved:list.includes(approval)};
  }
  function encode(draft, old=[]) {
    const values=old.filter(v=>!Object.values(manual).includes(v) && v!==approval &&
      !/^completion:(art|rules|content|host|test|media):(no|skip)$/.test(v));
    for(const [id,positive] of Object.entries(manual)){
      const choice=draft.choices[id];
      if (choice==='yes') values.push(positive);
      if (choice==='no' || choice==='skip') values.push('completion:'+id+':'+choice);
    }
    if(draft.approved) values.push(approval);
    return values;
  }
  function mergeLegacy(previous=[], values) {
    const draft=decode(previous);
    for(const [id,name] of Object.entries(legacy)){
      if (values.includes(name)===previous.includes(name)) continue;
      draft.choices[id]=values.includes(name)?'yes':'no';
      draft.approved=false;
    }
    return encode(draft,previous);
  }
  function report(g,draft) {
    const bot=['bot','test'].includes(g.mode), tested=g.mode==='bot';
    const free=g.engine==='none', video=g.key==='guessthesongs';
    const media=window.PineGameTraits?.(g.name,g.variant)?.media||[];
    const audio=media.length===1 && media[0]==='audio';
    const checks=[];
    function add(id,passed,note,{optional=false,skip=false,locked=false,exclude=false}={}) {
      const choice=draft.choices[id];
      let state=passed?'done':'todo';
      if (exclude) state='skip';
      else if(!locked && choice==='yes'){state='done';note='Confirmed by host'}
      else if(!locked && choice==='no'){state='todo';note='Needs work'}
      else if(!locked && ((skip && choice==='skip') || optional)){state='skip';note='Optional'}
      checks.push({id,label:id==='media' && (audio||video)?(audio?'Round audio':'Round video'):labels[id],state,note,locked:locked||exclude,skip,optional});
    }
    add('engine',!!g.engine,free?'No engine needed':g.engine?(g.assigned?g.engine:g.engine+' · default'):'Assign an engine or choose none',{locked:true,exclude:free});
    const art=g.art||g.tile?.dataset.artworkState;
    add('art',art==='saved',({draft:'Confirm the cover in Poll Builder',saved:g.posterNote||'Poster found',missing:'No poster found',unknown:'Could not check',checking:'Checking poster…'})[art]||'Poster unchecked',{skip:true});
    add('rules',g.rules,g.ruleWarning?'Check the response format':g.rules?'Instructions found':g.rulesUnknown?'Could not check rules':'Confirm the rules');
    add('content',g.packs>0,g.packs>0?g.packs+' ready '+(g.packs===1?'pack':'packs'):g.packUnknown?'Could not check content':'Confirm the content',{skip:!video&&!audio});
    add('host',false,bot?'Bot runs the game':free?'No host controls needed':'Check the controls',{exclude:free||bot});
    add('media',false,video?'Confirm the video members watch':audio?'Confirm the clip members hear':'Optional',{optional:!video&&!audio});
    add('bot',tested,tested?'Bot Ready':bot?'Bot test outstanding':'No bot needed',{exclude:!bot,locked:true});
    add('test',tested,tested?'Bot round verified':'Confirm a full test round',{locked:bot});
    const required=checks.filter(c=>c.state!=='skip');
    const pending=required.filter(c=>c.state!=='done');
    const held=['On hold','Needs fixing'].includes(g.stage);
    const canApprove=!held&&!pending.length;
    const ready=canApprove&&draft.approved;
    const done=required.length-pending.length+Number(ready);
    const total=required.length+1;
    return {checks,pending,canApprove,ready,held,done,total,score:Math.round(100*done/total),
      next:held?g.stage:ready?'Ready to launch':canApprove?'Awaiting approval':pending[0].label,
      state:held?'hold':ready?'ready':canApprove?'approval':'work'};
  }
  // Match the same host AND variant as Games Manager. A generic category,
  // a draft or a similarly named format is not evidence of a ready pack.
  function linkEvidence(g,rows,packs,ids) {
    const route=window.PineGameMatch.route(g.name);
    const title=norm(g.name);
    const specific=!g.reference || g.variant==='Lock In';
    const candidates=(rows||[]).filter(r=>!/^Artwork classification:/i.test(r.description||''));
    const exact=specific && candidates.find(r=>norm(r.title)===title);
    const rule=exact || (specific && candidates.find(r=>ids.includes(r.game_id)));
    // The older song-list game asked members for a number and withheld titles.
    // An intro or a set of instructions for that format cannot verify this video round.
    g.ruleWarning=g.key==='guessthesongs' && /leave the titles out|reply with just the number/i.test(rule?.rules||'');
    g.rules=!g.ruleWarning && !!(g.inline||rule?.rules?.trim());
    g.rulesUnknown=!rows&&!g.rules;
    g.perDraft=g.reference && title==='crimeratings';
    if(g.perDraft)g.art='draft';
    if(g.reference && title==='morningglory')ids.unshift('daily-teaser');
    if(g.reference && title==='ratetheflirt')ids.unshift('flirt-or-divert');
    g.ids=[...new Set(ids)];
    g.packs=0;
    g.packUnknown=!packs&&!!route.kind;
    if(!specific || !route.kind || route.draft || route.demo || route.sample) return;
    g.packs=(packs||[]).filter(p=>p.stage==='Ready' && !/(?:^|-)(?:sample|demo|test)(?:-|$)/i.test(p.game_id||'')
      && window.PineGameMatch.prepared(g.name,route.kind,{game:p.kind,variant:p.variant})).length;
  }
  return Object.freeze({withFormats,decode,encode,mergeLegacy,report,linkEvidence,norm,labels});
})();
