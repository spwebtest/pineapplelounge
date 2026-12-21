/* Shared optional presentation media. Host controls remain manual. */
window.PineShow=function({game,title,host,enter,winners}){
const slots=['opening-poster','intro','welcome-voice','background','winner-video','victory-music','closing-poster','closing-announcer'];
const urls={}, audio=new Audio();audio.loop=true;audio.volume=.2;
let generation=0, overlay=null, ready=false;
const panel=document.createElement('details');panel.innerHTML='<summary>Game show media</summary><p data-status>Not checked yet</p><label>Music volume <input type="range" min="0" max="1" step=".05" value=".2"></label>';
const status=panel.querySelector('[data-status]');panel.querySelector('input').oninput=e=>audio.volume=Number(e.target.value);
function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;panel.append(b);return b}
async function check(){ready=false;status.textContent='Checking saved media…';let failures=0;for(const k of slots){delete urls[k];try{const state=await PineMedia.status(game,k);if(state.state==='saved'||state.state==='shared')urls[k]=await PineMedia.url(game,k)}catch{failures++}}ready=true;status.textContent=Object.keys(urls).length+' media files found'+(failures?' · '+failures+' checks failed':'')+'. Playback not yet tested.'}
function close(){generation++;if(overlay){overlay.querySelectorAll('video,audio').forEach(x=>x.pause());overlay.remove();overlay=null}}
function music(k){audio.pause();if(urls[k]){audio.src=urls[k];audio.play().catch(()=>{})}}
function screen({video,poster,voice,heading,detail,next}){close();audio.pause();const token=generation;const d=document.createElement('div');overlay=d;d.style.cssText='position:fixed;inset:0;z-index:10000;background:#10102b;color:white;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:20px;text-align:center;overflow:auto';const h=document.createElement('h1');h.textContent=heading;d.append(h);if(detail){const p=document.createElement('p');p.textContent=detail;d.append(p)}const finish=()=>{if(token!==generation)return;close();next()};const b=document.createElement('button');b.textContent='Continue / skip';b.onclick=finish;if(urls[video]){const v=document.createElement('video');v.src=urls[video];v.playsInline=true;v.controls=true;v.style.cssText='max-width:100%;max-height:65dvh';v.onended=finish;v.onerror=()=>{v.remove();h.textContent=heading+' — video unavailable'};d.append(v);v.play().catch(()=>{})}else if(urls[poster]){const img=new Image();img.src=urls[poster];img.style.cssText='max-width:100%;max-height:60dvh;object-fit:contain';d.append(img)}if(!urls[video]&&urls[voice]){const a=new Audio(urls[voice]);a.controls=true;d.append(a);a.play().catch(()=>{})}d.append(b);document.body.append(d)}
button('Check saved media',check);button('Play opening intro',()=>{if(!ready){status.textContent='Check saved media first, or use normal presentation mode.';return}screen({video:'intro',poster:'opening-poster',voice:'welcome-voice',heading:title,next:()=>{enter();music('background')}})});button('Winner celebration',()=>{const names=winners();if(!names){status.textContent='Add players before showing results.';return}screen({video:'winner-video',heading:'Winner celebration',detail:names,next:()=>{enter();music('victory-music')}})});button('Closing screen',()=>screen({poster:'closing-poster',voice:'closing-announcer',heading:'Thanks for playing!',next:()=>{enter();audio.pause()}}));button('Stop music',()=>audio.pause());const link=document.createElement('a');link.href='game-media-lab.html?game='+encodeURIComponent(game)+'#savedMediaPanel';link.textContent='Manage uploads';panel.append(link);host.prepend(panel);return {stop(){close();audio.pause()}}};

// Optional media for manual rounds. The original PineShow API above remains
// available to hosts that own their presentation flow.
(() => {
 'use strict';
 function init(){
  const mount=document.getElementById('roundMedia'), registry=window.PineGameMatch;
  if(!mount||!registry?.presentation||window.PineRound)return;
  const page=location.pathname.split('/').pop(), query=new URLSearchParams(location.search);
  const byId=id=>document.getElementById(id);
  const initial=()=>{
    switch(page){
      case 'screenshot-game-host.html':return byId('sample')?.value;
      case 'memory-game-host.html':return byId('mode')?.value;
      case 'pineapple-match-lab.html':return byId('game')?.selectedOptions[0]?.textContent;
      case 'the-missing-notes.html':return 'The Missing Notes';
      case 'strategy-engine-host.html':return ({bluff:'The Bluff',connections:'Pineapple Connections'})[query.get('engine')]||
        (query.get('engine')==='prediction'&&query.get('variant')==='What Happens Next'?'What Happens Next':null);
      default:{
        const requested=query.get('variant');
        return registry.presentation(requested)?.title===requested &&
          registry.route(requested).href?.split('?')[0]===page ? requested : mount.dataset.default;
      }
    }
  };
  const el=(tag,content,cls)=>{
    const n=document.createElement(tag);
    if(content)n.textContent=content;
    if(cls)n.className=cls;
    return n;
  };
  const btn=(label,action)=>{
    const n=el('button',label);n.type='button';n.onclick=action;return n;
  };
  const wrap=el('div',null,'pr-bar'), tools=el('details'), advanced=el('div',null,'pr-extra');
  const summary=el('summary','Media settings'), msg=el('small');
  msg.setAttribute('role','status');
  const intro=btn('Intro',()=>screen('intro')),outro=btn('Outro',()=>screen('outro'));
  const sound=btn('Sound off',()=>setSound(!enabled));
  const stopButton=btn('Stop',()=>{stop();msg.textContent='Playback stopped.'});
  const check=btn('Check saved media',()=>load(true)),manage=el('a','Edit in Media Lab');
  const gainLabel=el('label','Volume '),volume=el('input');
  volume.type='range';volume.min='0';volume.max='1';volume.step='.05';volume.value='.55';gainLabel.append(volume);
  const durationLabel=el('label','Title card '),duration=el('select');
  for(const seconds of [3,4,5,6,0])duration.add(new Option(seconds?seconds+' seconds':'Until I skip',seconds));
  duration.value='4';durationLabel.append(duration);
  const cueNames={correct:'Correct',wrong:'Wrong',reveal:'Reveal',countdown:'Countdown',elimination:'Elimination',win:'Winner'};
  const sample=el('select');sample.setAttribute('aria-label','Sound effect');
  for(const [id,label] of Object.entries(cueNames))sample.add(new Option(label,id));
  const preview=btn('Play cue',()=>{if(!enabled)setSound(true);cue(sample.value)});
  const musicButton=btn('Play music',()=>playMusic()),winner=btn('Winner screen',()=>screen('winner'));
  const artLabel=el('label','Intro artwork · this session'),artChoice=el('select');
  artLabel.style.gridColumn='1 / -1';
  artLabel.hidden=true;artLabel.append(artChoice);
  const artChoices=new Map();
  artChoice.onchange=()=>{if(active&&!artLabel.hidden)artChoices.set(active.id,artChoice.value)};
  const controls=el('div',null,'pr-controls');
  controls.append(gainLabel,durationLabel,sample,preview,musicButton,winner,check,manage,artLabel);
  advanced.append(controls,msg);
  tools.append(summary,advanced);
  wrap.append(intro,outro,sound,stopButton);
  mount.replaceChildren(wrap,tools);
  manage.target='_blank';manage.rel='noopener';
  const voices={intro:'welcome-voice',outro:'closing-announcer',winner:'victory-music'};
  const poster={intro:'opening-poster',outro:'closing-poster'};
  const slots={correct:'correct-answer',wrong:'wrong-answer',reveal:'answer-reveal',countdown:'countdown',elimination:'elimination',win:'victory-music'};
  const themes={
    poll:['#77215e','#ff94d5','VOTE',0], tournament:['#583894','#ffcc74','CUP',2],
    fight:['#762036','#ff957d','VS',-3], quiz:['#254087','#6ce4ff','QUIZ',4],
    match:['#7a2866','#ffa9d6','PAIR',5], puzzle:['#473592','#a3e8ff','PLAY',2],
    music:['#61277c','#f6a1ff','♫',7], memory:['#263b82','#b5adff','RECALL',4],
    live:['#78384a','#ffbe91','LIVE',-1], clue:['#5c2589','#ffc3ff','CLUE',3],
    strategy:['#46338b','#acb2ff','PLAY',0]
  };
  const scores={
    intro:[0,7,12,16,14,12,19,null,12,16,19,24],
    outro:[19,16,12,7,9,12,4,null,7,4,0],
    win:[0,4,7,12,null,7,12,16,19],correct:[7,12,16],wrong:[5,1,-4],
    countdown:[7,null,7,null,7,null,19],elimination:[12,9,7,2,-5],reveal:[0,3,7,14,12]
  };
  let active=null,enabled=false,context=null,session=0,pending=null,urls={},stamp=0,loadId=0;
  let artPending=null,themeArt=new Map();
  let media=null,music=null,effect=null,screenNode=null,auto=0,cutoff=0,oscillators=[],cueId=0;
  const level=()=>Number(volume.value);
  const halt=n=>{if(!n)return;n.onended=n.onerror=null;n.pause();n.removeAttribute('src');n.load()};
  function stopTones(){
    for(const osc of oscillators){try{osc.stop();osc.disconnect()}catch{}}
    oscillators=[];
  }
  function stopEffects(){cueId++;clearTimeout(cutoff);halt(effect);effect=null;stopTones()}
  function stop(){
    session++;clearTimeout(auto);stopEffects();
    halt(media);media=null;halt(music);music=null;
    if(screenNode){screenNode.close?.();screenNode.remove();screenNode=null}
    stopButton.hidden=true;
  }
  function setSound(on){
    enabled=on;
    sound.textContent=on?'Sound on':'Sound off';sound.setAttribute('aria-pressed',String(on));
    if(!on)stop();
    else {unlock();tone('correct');load()}
  }
  function unlock(){
    if(!enabled)return;
    try{
      const AC=window.AudioContext||window.webkitAudioContext;
      if(!AC)return;
      context??=new AC();
      if(context.state==='suspended')context.resume().catch(()=>{});
    }catch{}
  }
  function tone(kind){
    if(!enabled||!active||!scores[kind])return;
    unlock();stopTones();
    if(!context){msg.textContent='Audio is unavailable on this device.';return}
    const start=context.currentTime+.018,notes=scores[kind];
    const beat=kind==='countdown'?.39:['intro','outro'].includes(kind)?.26:.115;
    const root=220*Math.pow(2,themes[active.theme][3]/12);
    notes.forEach((offset,i)=>{
      if(offset===null)return;
      const t=start+beat*i, len=i===notes.length-1?.53:Math.min(beat*1.45,.26);
      const osc=context.createOscillator(),env=context.createGain();
      osc.type=['wrong','elimination','fight'].includes(kind)?'triangle':'sine';
      osc.frequency.value=root*Math.pow(2,offset/12);
      env.gain.setValueAtTime(0,t);
      env.gain.linearRampToValueAtTime(.20*level(),t+.012);
      env.gain.exponentialRampToValueAtTime(.0001,t+len);
      osc.connect(env);env.connect(context.destination);
      osc.start(t);osc.stop(t+len+.01);oscillators.push(osc);
    });
  }
  function play(n,onFail){
    const current=session;
    let failed=false;
    const fail=()=>{
      if(failed||current!==session||![effect,music,media].includes(n))return;
      failed=true;onFail();
    };
    n.onerror=fail;
    try{n.play()?.catch(fail)}catch{fail()}
  }
  function refresh(){
    if(pending)return pending;
    if(stamp&&Date.now()-stamp<45*60*1000)return;
    try{if(stamp||localStorage.getItem('pineapple.community.auth.v1'))return load()}catch{}
  }
  function waitForMedia(task,ms){
    return new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(false),ms);
      task.then(()=>{clearTimeout(timer);resolve(true)});
    });
  }
  async function cue(key){
    if(!enabled||!active||screenNode||!Object.hasOwn(slots,key))return;
    stopEffects();
    const id=cueId,task=refresh();
    if(task){
      const ready=await waitForMedia(task,450);
      if(id!==cueId)return;
      if(!ready){tone(key);return}
    }
    const src=urls[slots[key]];
    if(!src){tone(key);return}
    const a=new Audio(src);effect=a;a.volume=level();
    play(a,()=>{if(effect!==a)return;stopEffects();tone(key)});
    if(effect===a)cutoff=setTimeout(()=>{if(effect===a)stopEffects()},6000);
  }
  async function playMusic(){
    if(!urls.background)return;
    if(!enabled)setSound(true);
    stop();window.PineNotes?.stop?.();
    const token=session,task=refresh();
    stopButton.hidden=false;
    if(task)await task;
    if(token!==session)return;
    if(!urls.background){stopButton.hidden=true;return}
    const a=new Audio(urls.background);music=a;a.loop=true;a.volume=level()*.45;
    play(a,()=>{stop();msg.textContent='Could not play the background track. Check the recording and try again.'});
  }
  volume.oninput=()=>{
    if(music)music.volume=level()*.45;
    if(media)media.volume=level();
    if(effect)effect.volume=level();
  };
  async function screen(kind){
    if(!active)return;
    stop();window.PineNotes?.stop?.();unlock();
    const token=session,theme=themes[active.theme],opening=kind==='intro',winning=kind==='winner';
    const dialog=el('dialog',null,'pr-cover');
    screenNode=dialog;
    dialog.setAttribute('aria-label',active.title+' '+kind);
    dialog.style.setProperty('--pr-colour',theme[0]);dialog.style.setProperty('--pr-light',theme[1]);
    const frame=el('div',null,'pr-frame'),panel=el('div',null,'pr-poster');
    const badge=el('div',winning?'WINNER':opening?theme[2]:'FINISH','pr-badge');
    const heading=el('h1',opening?active.title:winning?'We have a winner!':'Thanks for playing!');
    const sub=el('p',opening?'Get ready':active.title,'pr-subtitle');
    const skip=btn('Continue / skip',stop),hint=el('p',null,'pr-hint');
    frame.append(el('div','🍍  PINEAPPLE GAMES','pr-brand'),panel,heading,sub,hint,skip);
    dialog.append(frame);document.body.append(dialog);
    dialog.oncancel=e=>{e.preventDefault();stop()};
    if(dialog.showModal)dialog.showModal();else dialog.open=true;
    skip.focus();
    const finish=()=>{if(token===session)stop()};
    const mediaTask=refresh();
    const task=opening&&mediaTask?mediaTask.then(()=>token===session?artPending:null):mediaTask||(opening&&artPending);
    let ready=true;
    if(task){
      hint.textContent='Checking saved media…';
      ready=await waitForMedia(task,3000);
      if(token!==session)return;
      hint.textContent=ready?'':'Still loading. Using the title card this time.';
    }
    const files=ready?urls:{};
    const weekly=opening&&ready&&!artLabel.hidden?themeArt.get(artChoice.value):null;
    function still(){
      if(token!==session)return;
      clearTimeout(auto);
      panel.replaceChildren(badge);
      const src=files[poster[kind]]||(opening?(files.thumbnail||files.header||weekly):'');
      if(src){
        const img=new Image();img.alt=(weekly&&src===weekly?artChoice.value:active.title)+' artwork';img.onerror=()=>img.replaceWith(badge);
        img.src=src;panel.replaceChildren(img);
      }
      const seconds=Number(duration.value);
      if(seconds)auto=setTimeout(finish,seconds*1000);
      const musicName=winning?'win':kind;
      if(enabled&&files[voices[kind]]){
        const a=new Audio(files[voices[kind]]);media=a;a.volume=level();
        play(a,()=>{halt(a);media=null;tone(musicName)});
      }else tone(musicName);
    }
    const src=files[winning?'winner-video':kind];
    if(!src){still();return}
    const video=el('video');media=video;
    video.controls=true;video.playsInline=true;video.volume=level();video.muted=!enabled;
    panel.append(video);video.src=src;video.onended=finish;
    const failed=()=>{
      if(token!==session||media!==video)return;
      halt(video);media=null;hint.textContent='Video unavailable. Using the title card.';still();
    };
    video.onerror=failed;
    try{video.play()?.catch(()=>{if(token===session&&media===video)hint.textContent='Tap play, or use Continue to skip.'})}catch{failed()}
  }
  function clearArt(){
    artPending=null;themeArt=new Map();artLabel.hidden=true;
    artChoice.replaceChildren();
  }
  // Never turn a weekly theme into a saved game assignment. In particular,
  // the photo prompt library and seasonal or alternative slots are separate.
  async function suggestArt(show,id){
    const media=window.PineMedia;
    if(media.hasPosterFallback?.(show.id)&&media.posterMatch){
      const older=await media.posterMatch(show.id,{url:true});
      if(id!==loadId)return;
      if(older.url){
        urls.thumbnail=older.url;
        msg.textContent+=' Using the game’s existing poster.';
        return;
      }
    }
    if(!media.weeklyAssignments||!media.themePosterMatch||!registry.assignments)return;
    const rows=await media.weeklyAssignments();
    if(id!==loadId)return;
    const groups=registry.assignments(rows).forGame({id:show.id,name:show.title,aliases:registry.labels?.(show.id)});
    const names=[...new Set(groups.map(group=>group[1]))];
    const matches=await Promise.allSettled(names.map(name=>media.themePosterMatch(name,{url:true})));
    if(id!==loadId)return;
    matches.forEach((item,i)=>{
      if(item.status==='fulfilled'&&item.value.url)themeArt.set(names[i],item.value.url);
    });
    if(matches.some(item=>item.status==='rejected'))msg.textContent+=' Some weekly artwork could not be checked.';
    if(!themeArt.size)return;
    artChoice.add(new Option('Built-in title card',''));
    for(const label of themeArt.keys())artChoice.add(new Option(label,label));
    const choice=artChoices.get(show.id)??(names.length===1?names[0]:'');
    artChoice.value=themeArt.has(choice)?choice:'';
    artLabel.hidden=false;
    msg.textContent+=' Weekly game posters are optional. Your saved artwork stays unchanged.';
  }
  async function load(force=false){
    if(!active||!window.PineMedia?.presentationSlots)return;
    if(!force&&(pending||(stamp&&Date.now()-stamp<45*60*1000)))return pending;
    const id=++loadId,game=active.id;
    clearArt();
    check.disabled=true;
    msg.textContent='Checking media for '+active.title+'…';
    pending=(async()=>{
      try{
        const available=await window.PineMedia.presentationSlots(game);
        const keys=[...new Set(['intro','outro','thumbnail','header','winner-video','background',...Object.values(voices),...Object.values(poster),...Object.values(slots)])];
        const found=keys.filter(k=>available.includes(k));
        const items=await Promise.allSettled(found.map(k=>window.PineMedia.url(game,k)));
        if(id!==loadId)return;
        const loaded={};
        items.forEach((r,i)=>{if(r.status==='fulfilled'&&r.value)loaded[found[i]]=r.value});
        urls=loaded;stamp=Date.now();
        musicButton.hidden=!urls.background;
        const total=Object.keys(urls).length;
        msg.textContent=(total?total+' saved media items available. ':'')+'Built-in cards and cues cover empty slots.'+(total<found.length?' Some files could not load.':'');
        if(!found.some(key=>['intro','opening-poster','thumbnail','header'].includes(key))){
          // Optional art must not hold up sound effects or outro playback.
          artPending=suggestArt(active,id).catch(()=>{
            if(id===loadId)msg.textContent+=' Weekly artwork unavailable. Check saved media to try again.';
          });
        }
      }catch{
        if(id===loadId){
          urls={};stamp=0;musicButton.hidden=true;
          msg.textContent='Using built-in media. Sign in to Media Lab to check saved files.';
        }
      }finally{
        if(id===loadId){check.disabled=false;pending=null}
      }
    })();
    return pending;
  }
  function select(title){
    const candidate=registry.presentation(title);
    const next=candidate&&registry.route(candidate.title).href?.split('?')[0]===page?candidate:null;
    if(next===active&&mount.dataset.game)return;
    stop();loadId++;pending=null;active=next;urls={};stamp=0;clearArt();
    check.disabled=false;musicButton.hidden=true;
    wrap.hidden=tools.hidden=!next;
    if(!next){delete mount.dataset.game;manage.removeAttribute('href');return}
    mount.dataset.game=next.id;
    manage.href='game-media-lab.html?workspace=av&game='+encodeURIComponent(next.id)+'&cue=intro#savedMediaPanel';
    msg.textContent='Built-in title cards and sound cues. Saved files take priority when loaded.';
    try{if(localStorage.getItem('pineapple.community.auth.v1'))load()}catch{}
  }
  tools.ontoggle=()=>{if(tools.open)load()};
  window.addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else if(active)refresh()});
  window.PineRound=Object.freeze({select,cue,stop});
  setSound(false);
  select(initial());
  if(page==='memory-game-host.html')byId('mode')?.addEventListener('change',e=>select(e.target.value));
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
 else init();
})();
