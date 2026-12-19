/* Shared, optional game presentation components. Existing PineMedia assignments remain authoritative. */
window.PineShow = function ({game, title, host, enter, winners}) {
  const slots = ['opening-poster','intro','welcome-voice','background','winner-video',
    'victory-music','closing-poster','closing-announcer','closing-video'];
  const key = 'pineapple.show.settings.v2.' + game;
  const defaults = {volume:.2, clipVolume:1, hold:0, fade:0};
  const clamp = (value,min,max,fallback) => Number.isFinite(Number(value)) ? Math.max(min,Math.min(max,Number(value))) : fallback;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)||'{}') || {}; } catch {}
  const settings = {volume:clamp(saved.volume,0,1,.2),clipVolume:clamp(saved.clipVolume,0,1,1),
    hold:clamp(saved.hold,0,60,0),fade:clamp(saved.fade,0,5,0)};
  const audio = new Audio();
  audio.loop = true;
  let urls = {}, checkedAt = 0, checking = null, generation = 0, overlay = null;
  let sceneTimer = null, fadeFrame = null, musicGeneration=0;
  const panel = document.createElement('details');
  panel.className = 'pine-show-media';
  panel.innerHTML = '<summary>Game show media</summary><p data-status role="status">Check saved media before playing or previewing.</p>';
  const status = panel.querySelector('[data-status]');
  function button(parent,label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;parent.append(b);return b;}
  function store(){try{localStorage.setItem(key,JSON.stringify(settings));}catch{}}
  function clearFade(){if(fadeFrame!==null)cancelAnimationFrame(fadeFrame);fadeFrame=null;}
  function haltMusic(){musicGeneration++;clearFade();audio.pause();audio.removeAttribute('src');audio.load();}
  function fadeMusic(to,seconds,done){
    clearFade();const from=audio.volume;
    if(!seconds){audio.volume=to;done?.();return;}
    const start=performance.now();
    function tick(now){let t=Math.min(1,(now-start)/(seconds*1000));audio.volume=from+(to-from)*t;
      if(t<1)fadeFrame=requestAnimationFrame(tick);else{fadeFrame=null;done?.();}}
    fadeFrame=requestAnimationFrame(tick);
  }
  function music(cue){
    haltMusic();if(!urls[cue])return;
    const token=musicGeneration;
    audio.src=urls[cue];audio.volume=settings.fade?0:settings.volume;
    audio.play().then(()=>{if(token===musicGeneration)fadeMusic(settings.volume,settings.fade);}).catch(()=>{
      if(token===musicGeneration){haltMusic();status.textContent='Music could not start. Check the saved media or browser playback permissions.';}
    });
  }
  function stopMusic(){const token=++musicGeneration;if(audio.paused||!settings.fade){haltMusic();return;}
    fadeMusic(0,settings.fade,()=>{if(token===musicGeneration)haltMusic();});
  }
  function close(){
    generation++;clearTimeout(sceneTimer);sceneTimer=null;
    if(overlay){const d=overlay;overlay=null;d.querySelectorAll('video,audio').forEach(x=>{x.pause();x.removeAttribute('src');x.load();});d.remove();}
  }
  async function check(){
    if(checking)return checking;
    checkedAt=0;urls={};status.textContent='Checking saved media…';
    checking=(async()=>{let failures=0;const result={};
      for(const k of slots){try{const state=await window.PineMedia.status(game,k);
        if(state.state==='saved'||state.state==='shared')result[k]=await window.PineMedia.url(game,k);
      }catch{failures++;}}
      urls=result;checkedAt=Date.now();
      status.textContent=Object.keys(urls).length+' media files found'+(failures?' · '+failures+' checks failed':'')+'. Select Play or Preview.';
    })();
    try{await checking;}finally{checking=null;}
  }
  const scenes={
    intro:()=>({video:'intro',poster:'opening-poster',voice:'welcome-voice',heading:title,next:()=>{enter();music('background');}}),
    winner:()=>({video:'winner-video',heading:'Winner celebration',detail:winners?.()||'',next:()=>{enter();music('victory-music');}}),
    outro:()=>({video:'closing-video',poster:'closing-poster',voice:'closing-announcer',heading:'Thanks for playing!',next:()=>{enter();haltMusic();}})
  };
  function screen({video,poster,voice,heading,detail,next},preview=false){
    close();haltMusic();const token=generation;
    const priorFocus=document.activeElement;
    const d=document.createElement('div');overlay=d;d.className='pine-show-overlay';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-label',heading);
    d.style.cssText='position:fixed;inset:0;z-index:10000;background:#10102b;color:white;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;text-align:center;overflow:auto;box-sizing:border-box';
    const h=document.createElement('h1');h.textContent=heading;h.style.cssText='font-size:clamp(22px,5vw,42px);margin:0';d.append(h);
    if(detail){const p=document.createElement('p');p.textContent=detail;d.append(p);}
    const note=document.createElement('p');note.setAttribute('role','status');note.style.cssText='margin:0;font-size:14px';
    const finish=()=>{if(token!==generation)return;close();if(preview){priorFocus?.focus();return;}next();};
    const cancel=()=>{if(token!==generation)return;close();priorFocus?.focus();};
    const controls=document.createElement('div');controls.style.cssText='display:flex;gap:8px;flex-wrap:wrap;justify-content:center';
    const skip=button(controls,preview?'Close preview':'Continue / skip',finish);
    button(controls,'Cancel',cancel);
    d.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();}else if(e.key==='Tab'){const items=[...d.querySelectorAll('button,video[controls],audio[controls]')];if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0]?.focus();}}});
    const area=document.createElement('div');area.style.cssText='width:100%;min-width:0;display:grid;justify-items:center;gap:8px';d.append(area,note,controls);document.body.append(d);
    function safePlay(el){try{el.volume=settings.clipVolume;el.play().catch(()=>{if(token===generation&&!note.textContent)note.textContent='Tap the media play control, or continue.';});}catch{if(token===generation&&!note.textContent)note.textContent='Tap the media play control, or continue.';}}
    function still(){
      if(token!==generation)return;
      if(urls[poster]){const img=new Image();img.alt='Game artwork';img.style.cssText='max-width:100%;max-height:50dvh;object-fit:contain';img.onerror=()=>{img.remove();note.textContent='Artwork unavailable. Continue when ready.';};img.src=urls[poster];area.append(img);}
      if(urls[voice]){const a=new Audio();a.controls=true;a.src=urls[voice];a.style.maxWidth='100%';a.onended=()=>{if(!preview&&settings.hold===0)finish();};a.onerror=()=>{note.textContent='Audio unavailable. Continue when ready.';};area.append(a);safePlay(a);}
      else if(!urls[poster])note.textContent='No media assigned. Continue when ready.';
      if(!preview&&settings.hold>0)sceneTimer=setTimeout(finish,settings.hold*1000);
    }
    if(urls[video]){
      const v=document.createElement('video');v.playsInline=true;v.controls=true;v.src=urls[video];v.style.cssText='max-width:100%;max-height:55dvh;object-fit:contain';
      v.onended=()=>{if(!preview)finish();};
      v.onerror=()=>{if(token!==generation)return;v.pause();v.remove();note.textContent='Video unavailable. Showing fallback if assigned.';still();};
      area.append(v);safePlay(v);
    }else still();
    skip.focus();
  }
  function launch(kind,preview=false){
    if(checking||!checkedAt||Date.now()-checkedAt>45*60*1000){status.textContent='Check saved media first (links expire).';return;}
    if(kind==='winner'&&!winners?.()){status.textContent='Add players before showing results.';return;}
    screen(scenes[kind](),preview);
  }
  button(panel,'Check saved media',check);
  button(panel,'Play opening intro',()=>launch('intro'));
  button(panel,'Winner celebration',()=>launch('winner'));
  button(panel,'Closing screen',()=>launch('outro'));
  button(panel,'Stop music',stopMusic);
  const advanced=document.createElement('details');advanced.innerHTML='<summary>Preview and playback settings</summary>';
  button(advanced,'Preview intro',()=>launch('intro',true));button(advanced,'Preview outro',()=>launch('outro',true));
  function field(label,name,min,max,step){
    const wrapper=document.createElement('label');wrapper.textContent=label+' ';
    const input=document.createElement('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=settings[name];
    const value=document.createElement('output');value.textContent=input.value;
    input.oninput=()=>{settings[name]=Number(input.value);value.textContent=input.value;if(name==='volume'&&!audio.paused){clearFade();audio.volume=settings.volume;}store();};
    wrapper.append(input,value);wrapper.style.display='block';advanced.append(wrapper);
  }
  field('Background music volume','volume',0,1,.05);field('Clip volume','clipVolume',0,1,.05);
  field('Poster hold (seconds; 0 = manual)','hold',0,60,1);field('Background music fade (seconds)','fade',0,5,.25);
  button(advanced,'Reset playback settings',()=>{Object.assign(settings,defaults);store();for(const [i,name] of [...advanced.querySelectorAll('input')].map((x,i)=>[x,['volume','clipVolume','hold','fade'][i]])){i.value=settings[name];i.nextElementSibling.textContent=i.value;}if(!audio.paused){clearFade();audio.volume=settings.volume;}});
  panel.append(advanced);
  const link=document.createElement('a');link.href='game-media-lab.html?game='+encodeURIComponent(game)+'#savedMediaPanel';link.textContent='Manage uploads';panel.append(link);
  const audioLink=document.createElement('a');audioLink.href='game-media-lab.html?workspace=audio';audioLink.textContent='Audio editor';audioLink.style.marginInlineStart='12px';panel.append(audioLink);
  host.prepend(panel);
  function stop(){close();haltMusic();}
  window.addEventListener('pagehide',stop);
  return {stop,panel};
};
