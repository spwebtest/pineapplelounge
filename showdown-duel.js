// Showdown host v1. Only #stage is exported. Contestants, artwork and scores are local.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const make = (tag,text='') => {const node=document.createElement(tag);node.textContent=text;return node};
  const fight = document.body.dataset.showdown==='fight';
  const standard = fight?'Pineapple Fight Night':'Quiz Battle';
  const quizRounds = [
    ['Capital of Scotland?','Edinburgh'],['7 × 8?','56'],['Largest planet?','Jupiter'],
    ['How many sides has a hexagon?','6'],['Who wrote Matilda?','Roald Dahl']
  ];
  const challenges = {
    'Quiz Battle':quizRounds,
    'Showdown Quiz':[
      ['What colour do you get by mixing blue and yellow paint?','Green'],
      ['Which month is between April and June?','May'],
      ['How many minutes are in three quarters of an hour?','45'],
      ['Which ocean lies between Scotland and Canada?','Atlantic Ocean'],
      ['What is the smallest prime number?','2']
    ],
    'Word Battle':[
      ['Rearrange LISTEN to mean “making no noise”.','SILENT'],
      ['What word comes after “foot” and “snow”?','BALL'],
      ['Change one letter in COLD to make a metal.','GOLD'],
      ['Find a fruit hiding across the words “stop early”.','PEAR'],
      ['Unscramble P E A P P L I N E.','PINEAPPLE']
    ],
    'Puzzle Showdown':[
      ['Complete the pattern. 2, 6, 12, 20, 30, …','42 · Add 4, 6, 8, 10, then 12.'],
      ['I get wetter as I dry. What am I?','A towel'],
      ['A race has ten runners. You overtake the runner in second. Where are you now?','Second place'],
      ['Three pairs of socks and two loose socks. How many individual socks?','8'],
      ['A clock strikes six in five seconds. At the same pace, how many seconds for twelve strikes?','11 seconds · Twelve strikes have eleven gaps.']
    ]
  };
  const battles = {
    'Pineapple Fight Night':'A poll or challenge win earns a hit. Each side starts with 100 HP. Ten damage per hit. First to zero loses.',
    'Showdown Fight':'Award a hit for each challenge won. Ten damage per hit. First to zero loses.',
    'PinePal Showdown':'Two consenting PinePals start with 50 HP each. Each can arm one shield to block the next hit. Otherwise hits cost 10 HP.',
    'Couples Clash':'Two PinePals per side. Each has 50 HP. A hit costs 10 HP. The second partner tags in when the first runs out.',
    'Team Showdown':'Each challenge win earns a 10 HP hit. Team members take turns attacking in your chosen order. Both teams start on 100 HP.'
  };
  const requested=new URLSearchParams(location.search).get('variant');
  const title=Object.hasOwn(fight?battles:challenges,requested)?requested:standard;
  const shield=title==='PinePal Showdown', couples=title==='Couples Clash', team=title==='Team Showdown';
  const baseKey='pineapple.showdown.showdown-'+(fight?'fight':'quiz')+'-host.html';
  const key=title===standard?baseKey:baseKey+'.'+title;
  const notice=text=>$('status').textContent=text;
  const cue=event=>{try{window.PineRound?.cue(event)?.catch?.(()=>{})}catch{}};
  const trim=text=>text.trim().replace(/\s+/g,' ');
  const names=['a','b'];
  const points=['x','y'];
  let game, saved=null;
  document.title=title+' · Pineapple Games';
  $('title').textContent=$('gameTitle').textContent=title;
  const task=title==='Word Battle'?'word challenge':title==='Puzzle Showdown'?'puzzle':'question';
  $('intro').textContent=fight?battles[title]+' Replay tied challenges.':
    'Award one point to the first team to solve each '+task+'. Most points wins. Equal scores finish in a draw.';
  const label=shield?'PinePal':couples?'couple':team||!fight?'team':'contestant';
  $('labelA').textContent='Blue '+label;
  $('labelB').textContent='Red '+label;

  function refreshSaved() {
    $('resume').hidden=$('reset').hidden=!saved;
    $('savedInfo').textContent=saved?'Saved here · '+saved.a+' vs '+saved.b+' · '+saved.x+' – '+saved.y:'';
  }
  function persist(){
    try{
      localStorage.setItem(key,JSON.stringify(game));
      saved=JSON.parse(JSON.stringify(game));
      refreshSaved();
    }catch{notice('Storage unavailable. Continue here while the tab is open.')}
  }
  function load() {
    try{
      const old=JSON.parse(localStorage.getItem(key));
      if(!old) return;
      if(!names.every(n=>typeof old[n]==='string'&&old[n].trim()) ||
         !points.every(k=>Number.isFinite(old[k])&&old[k]>=0)) throw Error();
      if(!fight){
        old.rounds=old.rounds||quizRounds;
        if(!Number.isInteger(old.i)||!Array.isArray(old.rounds)||!old.rounds[old.i]||
           !old.rounds.every(row=>Array.isArray(row)&&row.length===2&&row.every(s=>typeof s==='string')))throw Error();
        old.award??=null;
      } else {
        old.history??=[];
        old.pics??=['gold','berry'];
        old.shields??=['ready','ready'];
        old.turns??=[0,0];
        if(![old.history,old.pics,old.shields,old.turns].every(Array.isArray)||
           ((team||couples)&&!names.every((n,i)=>Array.isArray(old.crews?.[i])&&old.crews[i].length)))throw Error();
      }
      saved=old;
    }catch{notice('The last game could not be loaded. You can still host a new game.')}
    refreshSaved();
  }
  function draw() {
    names.forEach((side,i)=>{
      $(side+'n').textContent=game[side];
      $(side+'s').textContent=game[points[i]]+(fight?' HP':'');
    });
    $('result').textContent=game.result||'';
    if(fight) drawFight(); else drawQuiz();
    persist();
  }
  function show() {
    notice('');
    $('setup').hidden=true;
    $('stage').hidden=$('controls').hidden=false;
    draw();
    $('stage').scrollIntoView({block:'nearest'});
  }
  $('launch').onclick=()=>{
    const a=trim($('a').value),b=trim($('b').value);
    if(!a||!b||a.toLowerCase()===b.toLowerCase())return notice('Give the two sides different names.');
    const details=fight?configureFight():configureQuiz();
    if(!details)return;
    if(saved&&!confirm('Start a new game and replace this variant’s saved progress?'))return;
    game={a,b,...details};
    show();
  };
  $('resume').onclick=()=>{
    if(!saved)return;
    game=JSON.parse(JSON.stringify(saved));
    names.forEach(n=>$(n).value=game[n]);
    if(!fight) edit(game.rounds);
    show();
  };
  $('reset').onclick=()=>{
    if(!confirm('Clear this saved game from the device?'))return;
    try{localStorage.removeItem(key)}catch{return notice('Unable to clear storage.')}
    saved=game=null;
    refreshSaved();
    notice('Saved game cleared.');
  };
  $('back').onclick=()=>{
    $('setup').hidden=false;
    $('stage').hidden=$('controls').hidden=true;
    $('setup').scrollIntoView({block:'start'});
  };
  $('present').onclick=()=>{document.body.classList.add('present');$('stage').scrollIntoView({block:'start'})};
  $('exit').onclick=()=>{document.body.classList.remove('present');$('present').focus()};
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && document.body.classList.contains('present'))$('exit').click()});

  // The host marks one result per round. Reveal never implies an award.
  function roundCount() {
    const length=$('bank').childElementCount;
    $('editTitle').textContent='Edit '+length+(length===1?' round':' rounds');
    $('add').disabled=length>=24;
    Array.from($('bank').children).forEach((item,i)=>{
      item.querySelector('h3').textContent='Round '+(i+1);
      item.querySelector('button').disabled=length===1;
    });
  }
  function addRound([question='',answer='']){
    const row=make('article'),bar=make('div'),del=make('button','Remove');
    bar.className='row';
    del.className='subtle';
    del.onclick=()=>{if($('bank').childElementCount>1){row.remove();roundCount()}};
    bar.append(make('h3'),del);
    row.append(bar);
    for(const [label,value,tag,limit] of [['Challenge',question,'textarea',400],['Answer',answer,'input',180]]){
      const field=make('label',label),input=make(tag);
      input.maxLength=limit;
      input.autocomplete='off';
      input.value=value;
      field.append(input);
      row.append(field);
    }
    $('bank').append(row);
    roundCount();
  }
  function edit(rows){$('bank').replaceChildren();rows.forEach(addRound)}
  function configureQuiz(){
    const rounds=Array.from($('bank').children,row=>[row.querySelector('textarea').value.trim(),row.querySelector('input').value.trim()]);
    if(!rounds.length||rounds.some(([q,a])=>!q||!a)){
      $('editor').open=true;
      notice('Fill in each challenge and answer, or remove unfinished rounds.');
      return;
    }
    return {x:0,y:0,i:0,rounds,answered:false,award:null};
  }
  function drawQuiz(){
    const [question,answer]=game.rounds[game.i];
    $('round').textContent='Round '+(game.i+1)+' / '+game.rounds.length;
    $('question').textContent=question;
    $('solution').textContent=game.answered?answer:'';
    const awarded=game.award!==null;
    $('pa').textContent='Blue +1';
    $('pb').textContent='Red +1';
    $('pa').disabled=$('pb').disabled=$('pass').disabled=awarded||!!game.result;
    $('undo').disabled=!awarded||!!game.result;
    $('reveal').disabled=game.answered||!!game.result;
    $('next').hidden=game.i===game.rounds.length-1||!!game.result;
    $('next').disabled=!game.answered||!awarded;
    $('win').hidden=game.i!==game.rounds.length-1||!!game.result;
    $('win').disabled=!game.answered||!awarded;
    $('hint').textContent=game.result?'Game complete.':!awarded?'Award the point or choose No score. Reveal the answer to continue.':
      (game.award==='pass'?'No point this round.':game[game.award]+' earns the point.')+(game.answered?'':' Reveal the answer to continue.');
  }
  function award(side) {
    if(game.award!==null||game.result)return;
    game.award=side;
    if(side!=='pass')game[side==='a'?'x':'y']++;
    cue(side==='pass'?'wrong':'correct');
    draw();
  }
  function quizControls(){
    edit(challenges[title]);
    $('add').onclick=()=>{
      if($('bank').childElementCount>=24)return;
      addRound([]);
      $('bank').lastElementChild.querySelector('textarea').focus();
    };
    $('defaults').onclick=()=>{if(confirm('Replace edits with the original examples?'))edit(challenges[title])};
    $('pa').onclick=()=>award('a');
    $('pb').onclick=()=>award('b');
    $('pass').onclick=()=>award('pass');
    $('undo').onclick=()=>{
      if(game.result||game.award===null)return;
      if(game.award!=='pass')game[game.award==='a'?'x':'y']--;
      game.award=null;
      draw();
    };
    $('reveal').onclick=()=>{
      if(game.result||game.answered)return;
      game.answered=true;
      cue('reveal');
      draw();
    };
    $('next').onclick=()=>{
      if(game.result||game.award===null||!game.answered||game.i>=game.rounds.length-1)return;
      game.i++;game.answered=false;game.award=null;
      draw();
    };
    $('win').onclick=()=>{
      if(game.result||game.award===null||!game.answered||game.i!==game.rounds.length-1)return;
      game.result=game.x===game.y?'Draw · '+game.x+' each':'🏆 '+(game.x>game.y?game.a:game.b)+' wins';
      cue(game.x===game.y?'reveal':'win');
      draw();
    };
  }

  // Local fictional avatars. Drop file metadata and store only a small raster copy.
  const art={
    gold:['Goldie','#ffd55b','#fc9146','#80d778'],
    berry:['Berry','#ff91bb','#d94d86','#68dbba'],
    lime:['Zest','#dafa7c','#92c854','#33bb89'],
    ice:['Frost','#89f7f2','#428ae0','#cda6ff']
  };
  const selected=['gold','berry'];
  const loading=[false,false];
  function avatar(choice){
    if(typeof choice==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(choice))return choice;
    const [,fill,shadow,leaf]=art[Object.hasOwn(art,choice)?choice:'gold'];
    const shades=choice==='berry'||choice==='ice';
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 152">'+
      '<g stroke="#180b34" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">'+
      '<path fill="'+leaf+'" d="M58 52Q25 49 18 17Q46 18 57 27L65 4Q82 12 85 29Q99 13 120 13Q116 39 86 53Z"/>'+
      '<path fill="'+shadow+'" d="M70 40Q120 40 122 97Q126 146 70 147Q14 146 18 97Q20 40 70 40Z"/>'+
      '<ellipse cx="66" cy="90" rx="46" ry="47" fill="'+fill+'" stroke="none"/>'+
      '<path opacity=".26" d="m41 60 16 9m-3-16-9 16m43-9 16 9m-3-16-9 16M27 107l14 8m-2-13-9 14m65 4 13 7m1-12-10 15" stroke-width="3"/>'+
      (shades?'<path fill="#231239" d="M27 77h85l-6 17Q91 110 76 93l-6-8-6 8Q46 110 33 93Z"/><path d="m42 88 5-5m36 5 5-5" stroke="#fff" stroke-width="3"/>':
      '<path d="M46 89v5m45-5v5" stroke-width="10"/><path d="m38 74 15 6m30 0 15-6"/>')+
      '<path fill="#ff6994" d="M55 107h29Q70 134 55 107Z"/><path stroke="#fff" d="M33 74q4-13 16-18"/></g></svg>';
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  }
  async function shrink(file){
    if(!['image/png','image/jpeg','image/webp'].includes(file?.type)||file.size>8*1024*1024)throw Error();
    const url=URL.createObjectURL(file);
    try{
      const img=new Image();
      img.src=url;
      await img.decode();
      const side=192,scale=side/Math.max(img.width,img.height);
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=side;
      const width=img.width*scale,height=img.height*scale;
      canvas.getContext('2d').drawImage(img,(side-width)/2,(side-height)/2,width,height);
      return canvas.toDataURL('image/png');
    }finally{URL.revokeObjectURL(url)}
  }
  function picker(side,i){
    const box=make('div'),color=i?'Red':'Blue';
    const choose=make('label',color+' avatar'),menu=make('select'),pic=make('img');
    for(const [id,entry] of Object.entries(art))menu.add(new Option(entry[0],id));
    menu.value=selected[i];
    pic.alt=color+' artwork preview';
    pic.src=avatar(selected[i]);
    choose.append(menu);
    const caption=make('label','Or choose artwork'),file=make('input');
    file.type='file';
    file.accept='image/png,image/jpeg,image/webp';
    caption.append(file);
    menu.onchange=()=>{
      if(!menu.value)return;
      file.value='';
      selected[i]=menu.value;
      pic.src=avatar(selected[i]);
      if(menu.lastElementChild.value==='')menu.lastElementChild.remove();
    };
    file.onchange=async()=>{
      if(!file.files.length)return;
      loading[i]=true;
      menu.disabled=file.disabled=$('launch').disabled=true;
      try{
        selected[i]=await shrink(file.files[0]);
        if(menu.lastElementChild.value!=='')menu.add(new Option('My artwork',''));
        menu.value='';
        pic.src=selected[i];
        notice('');
      }catch{file.value='';notice('Choose a PNG, JPG or WebP under 8 MB. Previous artwork kept.')}
      finally{loading[i]=false;menu.disabled=file.disabled=false;$('launch').disabled=loading.some(Boolean)}
    };
    box.append(choose,pic,caption);
    $('avatars').append(box);
  }
  function fresh(){
    return {x:shield?50:100,y:shield?50:100,turns:[0,0],shields:['ready','ready'],history:[],result:'',message:''};
  }
  function configureFight(){
    if(loading.some(Boolean))return;
    const crews=['teamA','teamB'].map(id=>$(id).value.split(',').map(trim).filter(Boolean));
    if(team||couples){
      if(crews.some(group=>group.length<2||group.length>(couples?2:8)||group.some(n=>n.length>32))||
         new Set(crews.flat().map(name=>name.toLowerCase())).size!==crews.flat().length) {
        notice((couples?'Use two':'Use two to eight')+' distinct PinePals per side, each up to 32 characters.');
        return;
      }
    }
    return {...fresh(),pics:[...selected],crews};
  }
  function active(i){
    if(team)return game.crews[i][game.turns[i]%game.crews[i].length];
    if(couples)return game.crews[i][game[points[i]]>50?0:1];
    return game[names[i]];
  }
  function drawFight(){
    const max=shield?50:100;
    $('round').textContent=game.result?'Final result':shield?'One shield per side':couples?'Tag match · 50 HP per partner':team?'Team relay · 10 HP per hit':'Fight night · 10 HP per hit';
    names.forEach((side,i)=>{
      const hp=game[points[i]],pic=$(side+'pic'),src=avatar(game.pics[i]);
      if(pic.getAttribute('src')!==src)pic.src=src;
      $(side+'member').textContent=shield?({ready:'Shield ready',armed:'Shield armed',spent:'Shield used'}[game.shields[i]]):
        team||couples?(hp?active(i):'Out'):'';
      $(side+'hp').style.width=(hp*100/max)+'%';
      $('p'+side).textContent=(i?'Red':'Blue')+' hits';
      $('p'+side).disabled=!!game.result;
      $('g'+side).disabled=!!game.result||game.shields[i]!=='ready';
    });
    $('question').textContent=game.message||'Which side wins the first challenge?';
    $('undo').disabled=!game.history.length;
    $('again').hidden=!game.result;
  }
  function snapshot(){
    const {x,y,message,result,shields,turns}=game;
    game.history.push({x,y,message,result,shields:[...shields],turns:[...turns]});
  }
  function animate(i,blocked){
    const from=$(i?'red':'blue'),to=$(i?'blue':'red');
    for(const el of [from,to])el.classList.remove('strike','hit');
    const fx=to.querySelector('.fx');
    fx.querySelector('b').textContent=blocked?'BLOCK':'−10';
    void to.offsetWidth;
    from.classList.add('strike');
    to.classList.add('hit');
  }
  function attack(i){
    if(game.result)return;
    snapshot();
    const opponent=1-i,key=points[opponent],player=active(i),defender=active(opponent);
    const blocked=shield && game.shields[opponent]==='armed';
    if(blocked){
      game.shields[opponent]='spent';
      game.message=defender+' blocks the hit!';
    }else{
      game[key]=Math.max(0,game[key]-10);
      game.message=player+' lands a hit!';
      if(!game[key])game.result='🏆 '+game[names[i]]+' wins by KO';
      else if(couples && game[key]===50)game.message+=' '+active(opponent)+' tags in.';
    }
    game.turns[i]++;
    draw();
    animate(i,blocked);
    cue(game.result?'win':blocked?'wrong':'correct');
  }
  function fightControls(){
    $('lineup').hidden=$('lineupNote').hidden=!(couples||team);
    $('lineupNote').textContent=couples?'Enter two different PinePals for each couple, separated by a comma.':
      'Add two to eight different PinePals per team, separated by commas. They take turns in this order.';
    names.forEach(picker);
    $('guards').hidden=!shield;
    names.forEach((side,i)=>{
      const fx=$(i?'red':'blue').querySelector('.fx');
      fx.append(make('b'));
      for(let j=0;j<12;j++){
        const spark=make('i');
        spark.style.setProperty('--angle',j*30+'deg');
        fx.append(spark);
      }
      $('p'+side).onclick=()=>attack(i);
      $('g'+side).onclick=()=>{
        if(!shield||game.result||game.shields[i]!=='ready')return;
        snapshot();
        game.shields[i]='armed';
        game.message=game[side]+' arms a shield!';
        draw();
      };
    });
    $('undo').onclick=()=>{
      if(!game.history.length)return;
      Object.assign(game,game.history.pop());
      $('blue').classList.remove('hit','strike');
      $('red').classList.remove('hit','strike');
      draw();
    };
    $('again').onclick=()=>{if(game.result){Object.assign(game,fresh());draw()}};
  }
  if(fight)fightControls();else quizControls();
  load();
})();
