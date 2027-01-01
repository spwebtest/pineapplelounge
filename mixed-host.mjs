// Manual play and rehearsals are entirely local. The builder supplies validated
// round copies. Never fetch, post, reserve a game or persist names here.
const labels = {open:'Open question', poll:'Poll', 'true-false':'True or false'};
const letter = i => String.fromCharCode(65 + i);
function node(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = 'mh-' + cls;
  if (text != null) n.textContent = text;
  return n;
}
function button(title, action, cls='quiet') {
  const b = node('button',cls,title);
  b.type='button';
  b.addEventListener('click',action);
  return b;
}

export function questionCopy(title, round, number, total) {
  const lines = [title, 'Round ' + number + ' of ' + total + ' · ' + labels[round.type], '', round.question];
  if (round.type !== 'open') lines.push('', ...round.options.map((o,i)=>letter(i)+'. '+o));
  return lines.join('\n');
}

// A clock that ticks only while the host wants it to. Background tabs may
// throttle the display interval, so elapsed time comes from the deadline.
export function roundClock(seconds, now=Date.now) {
  const duration = seconds * 1000;
  let remaining = duration, end = null;
  function read() {
    if (end!==null) {
      remaining=Math.max(0,Math.min(remaining,end-now()));
      if (!remaining) end=null;
    }
    const phase=!remaining?'expired':end!==null?'running':remaining===duration?'ready':'paused';
    const sec=Math.ceil(remaining/1000);
    return {phase,remaining,duration,display:Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')};
  }
  return {
    read,
    reset(){end=null;remaining=duration;},
    pause(){read();end=null;},
    play(){if(end===null&&remaining>0)end=now()+remaining;}
  };
}

let closePrevious;
export function openMixedHost(game,{preview=false,start=0,onClose}={}) {
  if (!game?.rounds?.length || !Number.isInteger(start) || !game.rounds[start])
    throw Error('Choose a round to preview.');
  closePrevious?.();
  const title=game.title, rounds=game.rounds.map(r=>({...r,options:[...r.options]}));
  let index=start, reading, timer, dismissed=false, epoch=0;
  const panel=node('dialog','host');
  panel.setAttribute('aria-label',preview?'Game preview':'Manual host');
  const body=node('div','wrap'), top=node('div','top'), heading=node('div','identity');
  const exit=button('← Builder',close,'exit');
  heading.append(node('span','mode',preview?'Preview':'Manual host'),node('h2','title',title));
  top.append(heading,exit);
  const note=node('p','note',preview?'Rehearsal only. Nothing is sent or scheduled.':'Copy each question to share it yourself. The timer waits for you to reveal the answer.');
  const area=node('div','rounds'), feedback=node('p','feedback');
  feedback.setAttribute('role','status');
  const fallback=node('div','fallback');
  const scores = new Map(), points=[];
  const scorePanel=node('details','scores'), scoreSummary=node('summary');
  const scoreList=node('div','leaderboard'), scoreForm=node('form','scoreform');
  const name=node('input');
  name.type='text';name.maxLength=45;name.autocomplete='off';name.placeholder='Player or team';
  name.setAttribute('aria-label','Player or team');
  const add=node('button','primary','+1 point');add.type='submit';
  const undo=button('Undo last point',()=>{
    const who=points.pop();
    if(!who)return;
    const left=scores.get(who)-1;
    if(left)scores.set(who,left);else scores.delete(who);
    updateScores();
    report('Removed one point from '+who+'.');
  });
  const copyScores=button('Copy scores',()=>copyText([title,'Scores','',...ranked().map(([who,n])=>who+' · '+n)].join('\n'),'Scores'));
  const scoreActions=node('div','scoreactions');
  scoreActions.append(undo,copyScores);
  scorePanel.append(scoreSummary,scoreForm,scoreList,scoreActions,
    node('p','small','Tap a name to award another point. Scores clear when you leave the host.'));
  const ranked=()=>[...scores].sort((a,b)=>b[1]-a[1]);
  function award(who){
    if(!who)return;
    const known=[...scores.keys()].find(k=>k.toLowerCase()===who.toLowerCase())||who;
    scores.set(known,(scores.get(known)||0)+1);
    points.push(known);
    updateScores();
    report('One point for '+known+'.');
  }
  function updateScores(){
    scoreSummary.textContent=points.length?'Scores · '+points.length+(points.length===1?' point':' points'):'Keep score';
    scoreList.replaceChildren();
    for(const [who,n] of ranked()){
      const b=button(who,()=>award(who),'player');
      b.append(node('strong',null,String(n)));
      b.setAttribute('aria-label','Award another point to '+who+' · '+n+' so far');
      scoreList.append(b);
    }
    scoreActions.hidden=!points.length;
  }
  scoreForm.append(name,add);
  scoreForm.addEventListener('submit',e=>{
    e.preventDefault();
    const who=name.value.trim().replace(/\s+/g,' ');
    if(!who){name.focus();return;}
    award(who);name.value='';
  });
  body.append(top,note,area,feedback,fallback);
  if(!preview){updateScores();body.append(scorePanel);}
  panel.append(body);

  function report(message){
    feedback.textContent=message;
    fallback.replaceChildren();
  }
  async function copyText(text,what){
    const current=++epoch;
    report('');
    try{
      await navigator.clipboard.writeText(text);
      if(current===epoch)report(what+' copied.');
    } catch {
      if(current!==epoch)return;
      report('Select the text below and copy it manually.');
      const field=node('textarea');
      field.readOnly=true;
      field.setAttribute('aria-label',what+' to copy');
      field.value=text;
      fallback.append(field);
      field.focus();field.select();
    }
  }

  function stop(){
    clearInterval(timer);timer=null;
    reading=null;
  }
  function close(){
    if(dismissed)return;
    dismissed=true;epoch++;
    stop();
    document.removeEventListener('visibilitychange',refresh);
    window.removeEventListener('pagehide',close);
    if(panel.open)panel.close();
    panel.replaceChildren();
    panel.remove();
    points.length=0;
    scores.clear();
    closePrevious=null;
    onClose?.();
  }
  function refresh(){reading?.();}
  function show(next){
    stop();
    epoch++;
    index=next;
    report('');
    area.replaceChildren();
    panel.scrollTop=0;
    if(index===rounds.length){
      panel.setAttribute('aria-label',preview?'Preview complete':'End of game');
      const board=node('div','board');
      board.append(node('span','badge',preview?'Preview complete':'End of game'),
        node('h3','prompt',title),node('p','end',rounds.length+(rounds.length===1?' round':' rounds')));
      const actions=node('div','pair');
      actions.append(button('Last round',()=>show(index-1)),button('Back to builder',close,'primary'));
      area.append(board,actions);
      if(points.length)scorePanel.open=true;
      actions.lastChild.focus({preventScroll:true});
      return;
    }
    const r=rounds[index], count='Round '+(index+1)+' of '+rounds.length;
    let revealed=false;
    const clock=roundClock(r.seconds);
    const board=node('div','board'), meta=node('div','meta'), tags=node('div','tags');
    const counter=node('span','count',count);
    panel.setAttribute('aria-label',(preview?'Game preview':'Manual host')+' · '+count);
    tags.append(counter,node('span','badge',r.type==='poll'&&!r.answer?'Opinion poll':labels[r.type]));
    const time=node('div','time'), digits=node('strong','digits'), progress=node('progress','progress');
    digits.setAttribute('role','timer');
    digits.setAttribute('aria-label','Time remaining');
    const phase=node('span','phase');
    phase.setAttribute('role','status');
    time.append(digits,phase);
    meta.append(tags,time);
    progress.setAttribute('aria-label','Round time remaining');
    progress.max=r.seconds*1000;
    const prompt=node('h3','prompt',r.question);
    prompt.tabIndex=-1;
    prompt.dataset.size=r.question.length>240?'long':r.question.length>100?'medium':'short';
    board.append(meta,progress,prompt);
    const choices=node('ol','options');
    if(r.type!=='open'){
      choices.dataset.size=r.options.length>6?'many':'few';
      r.options.forEach((option,i)=>{
        const row=node('li','choice');
        row.append(node('b','letter',letter(i)),node('span',null,option));
        choices.append(row);
      });
      board.append(choices);
    }
    const answer=node('div','reveal');
    answer.setAttribute('role','status');
    board.append(answer);
    const controls=node('div','controls');
    const play=button('Start timer',()=>{
      if(timer!==null){clock.pause();clearInterval(timer);timer=null;}
      else{clock.play();timer=setInterval(refresh,200);}
      refresh();
    },'primary');
    const reset=button('Reset',()=>{
      clearInterval(timer);timer=null;clock.reset();refresh();
    });
    const copyQuestion=button('Copy question',()=>copyText(questionCopy(title,r,index+1,rounds.length),'Question'));
    const copyAnswer=button('Copy answer',()=>revealed&&r.answer&&copyText(title+'\n'+count+' · Answer\n\n'+r.answer,'Answer'));
    copyAnswer.hidden=true;
    controls.append(play,reset,copyQuestion,copyAnswer);
    const nav=node('div','nav');
    const previous=button('Previous',()=>show(index-1));previous.disabled=index===0;
    const reveal=button(r.answer?'Reveal answer':'End poll',()=>{
      epoch++;
      report('');
      revealed=!revealed;
      if(revealed){
        clearInterval(timer);timer=null;clock.pause();
        if(r.answer){
          answer.append(node('strong',null,'Answer'),node('span',null,r.answer));
          const match=r.options.indexOf(r.answer);
          if(match>=0)choices.children[match]?.classList.add('mh-correct');
        }else{
          answer.append(node('span',null,'Voting finished. This poll has no correct answer.'));
        }
      }else{
        answer.replaceChildren();
        for(const row of choices.children)row.classList.remove('mh-correct');
      }
      copyAnswer.hidden=!revealed||!r.answer;
      reveal.textContent=r.answer?(revealed?'Hide answer':'Reveal answer'):(revealed?'Reopen poll':'End poll');
      refresh();
      if(revealed)answer.scrollIntoView({block:'nearest'});
    },'revealbutton');
    nav.append(previous,reveal,button(index===rounds.length-1?'Finish':'Next',()=>show(index+1),'primary'));
    area.append(board,controls,nav);
    if(r.type!=='open')area.append(node('p','small','Copy question includes all choices as text. Use Telegram’s poll editor for voting.'));
    reading=()=>{
      const v=clock.read();
      if(v.phase==='expired'){clearInterval(timer);timer=null;}
      const state= revealed?'revealed':v.phase;
      const indicator={ready:'Ready',running:'Running',paused:'Paused',expired:'Time’s up',revealed:r.answer?'Revealed':'Closed'}[state];
      const playTitle=v.phase==='running'?'Pause':v.phase==='paused'?'Resume':'Start timer';
      if(phase.textContent!==indicator)phase.textContent=indicator;
      if(play.textContent!==playTitle)play.textContent=playTitle;
      if(digits.textContent!==v.display)digits.textContent=v.display;
      progress.value=v.remaining;
      board.dataset.clock=state;
      play.disabled=revealed||v.phase==='expired';
      reset.disabled=revealed||v.phase==='ready';
    };
    refresh();
    if(panel.open)prompt.focus({preventScroll:true});
  }

  panel.addEventListener('cancel',e=>{e.preventDefault();close();});
  panel.addEventListener('close',close);
  document.body.append(panel);
  closePrevious=close;
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('pagehide',close);
  try{show(index);panel.showModal();}
  catch(e){close();throw e;}
  return close;
}
