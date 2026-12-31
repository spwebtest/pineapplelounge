// Times are displayed in the group's timezone even when the host travels.
const uk=opts=>new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',...opts});
const clock=uk({hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const stamp=uk({day:'numeric',month:'short',weekday:'short'});
const calendar=uk({year:'numeric',month:'2-digit',day:'2-digit'});
const dayKey=t=>calendar.format(t).split('/').reverse().join('-');
const valid=t=>Number.isSafeInteger(t)&&t>0&&t<8640000000000000;
const time=t=>valid(t)?clock.format(t):'';
const hm=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?s:'';
const dateMs=s=>typeof s==='string'?Date.parse(s+'T12:00:00Z'):NaN;
const join=(...items)=>items.filter(Boolean).join(' · ');
const day=(t,now)=>valid(t)?(dayKey(t)===dayKey(now)?'Today':stamp.format(t)):'';
const node=(tag,name,value='')=>{
 const el=document.createElement(tag);
 el.className='bo-'+name;
 el.textContent=value;
 return el;
};
const on='On',off='Off',check='Check',empty='No booking';
const states={true:on,false:off};
// These senders only have a test route. A running test clock says nothing
// about release. New senders default to Check until their route is known.
const testOnly='Test only';
const chatSetup='bot-personality.html#telegram';
const testRoutes=new Set(['teaser','paper','announcement','games','quickie','polls','attendance','welcome','faq']);
const releaseFor=feature=>feature==='review'?'—':testRoutes.has(feature)?testOnly:check;
const themeSetup='daily-theme-picker.html?posting=rules#postControls';
export function themeRoute(settings){
 if(typeof settings?.enabled!=='boolean')return null;
 if(settings.destination==='test'&&settings.main_enabled===false)return 'test';
 if(settings.destination==='main'&&settings.main_enabled===true)return 'main';
 return null;
}
function photoStatus(main,settings,now){
 const route=themeRoute(settings);
 const clockOn=main?.jobs?.themes;
 const defaultTime=settings?.timezone==='Europe/London'&&typeof settings.posting_time==='string'?
   hm(settings.posting_time.slice(0,5)):'';
 const value={at:defaultTime,state:check,live:check,link:themeSetup,note:'Check the photo theme destination'};
 if(!route)return value;
 const active=!settings.enabled||clockOn===false?off:clockOn!==true||!defaultTime?check:on;
 if(route==='main'){
   // The hub supplies a seven-day preview for the test group only. Never
   // present a test booking (or a missing test booking) as a live result.
   return {...value,state:off,live:active,note:active===on?'Live group · Daily check':
     active===off?'Live group selected · Posting paused':'Check the live theme clock'};
 }
 const photo=main?.overview?.photo;
 const state=active!==on?active:!main?.overview?check:photo?on:empty;
 return {...value,at:hm(photo?.time)||defaultTime,live:off,state,link:'daily-theme-picker.html?plan=week',
   note:photo?join(day(dateMs(photo.day),now),photo.title):state===empty?'Nothing planned in the next seven days':
     state===off?'Test group selected · Posting paused':'Check the weekly plan'};
}
// Use fixed destinations. Delivery records supply text, never a URL or markup.
const reviewLinks={
 themes:['daily-theme-picker.html?posting=rules#postHistory','Posting history'],
 teasers:['bot-teaser-week.html','Morning Glory planner'],
 daily:['bot-management.html#edition','Daily Pineapple'],
 games:['bot-game-week.html#queue','Scheduled games'],
 announcements:['bot-sunday.html','Sunday Review'],
 polls:['telegram-poll-builder.html?view=results','Poll history'],
 attendance:['attendance-weekly-test.html#attendanceMonitor','Attendance batches'],
 quickie:['bot-management.html#quickie','Quickie settings'],
 sunday:['bot-sunday.html','Sunday Review']
};
function deliveryChecks(m,g,teaserClock){
 const alerts=[];
 let unchecked=false;
 for(const source of [m,g]){
   if(!source)continue; // An offline schedule already has its own warning.
   if(!Array.isArray(source.alerts)){unchecked=true;continue;}
   for(const x of source.alerts){
     if(x?.area==='teasers'&&teaserClock===false)continue;
     if(x&&valid(x.due)&&typeof x.area==='string'&&Object.hasOwn(reviewLinks,x.area)&&
        typeof x.label==='string'&&x.label.trim()&&typeof x.reason==='string'&&x.reason.trim())alerts.push(x);
     else unchecked=true;
   }
 }
 alerts.sort((a,b)=>b.due-a.due);
 return {alerts,unchecked};
}
function scheduleState(running,item){
 if(running!==true)return states[running]||check;
 if(item===null)return empty;
 if(!item||!valid(item.opensAt))return check;
 if(item.phase==='paused')return 'Paused';
 if(item.phase==='held')return check;
 if(item.phase==='open')return 'Live';
 return on;
}
function pollResultStatus(result,now){
 if(!result)return '';
 const posted=result.phase==='posted';
 const at=Date.parse(posted?result.at:result.due);
 if(!valid(at))return '';
 const when=day(at,now).replace(/^Today$/,'today')+' at '+time(at);
 switch(result.phase){
   case 'waiting':return 'Results due '+when;
   case 'closing':return 'Closing poll';
   case 'ready':return 'Results ready to post';
   case 'posting':return 'Posting results';
   case 'posted':return at<=now&&now-at<86400000?'Results posted '+when:'';
   default:return '';
 }
}
function reviewState(m,g){
 const names=['Photo themes','Morning Glory','Games'];
 const modes=[m?.modes?.themes,g?.modes?.teasers,g?.modes?.games];
 if(!m||!g||modes.some(x=>!['manual','review','auto'].includes(x)))return [check,'Open Sunday Review to check the plan'];
 if(modes.every(x=>x==='manual'))return [off,'Weekly planning is manual'];
 if(!m.reviewClock||!g.reviewClock)return [check,'Check the Sunday schedules'];
 if(modes.every(x=>x==='review'))return [on,'Drafts the week for your approval'];
 if(modes.every(x=>x==='auto'))return [on,'Schedules eligible drafts automatically'];
 const modeText={auto:'automatic',review:'for approval',manual:'manual'};
 return ['Mixed',modes.map((v,i)=>names[i]+' '+modeText[v]).join(' · ')];
}
export function overviewData(main,games,now=Date.now(),themeSettings=main?.themeSettings){
 const jobs=main?.jobs||{}, gameOn=games?.jobs?.games;
 const m=main?.overview,g=games?.overview;
 const rows=[];
 function row(at,label,note,state,link,feature,live=releaseFor(feature)){
   rows.push({at:at||'—',label,note,state,link,feature,live});
 }
 const photo=photoStatus(main,themeSettings,now);
 row(photo.at,'Photo theme',photo.note,photo.state,photo.link,'photo',photo.live);
 const teaser=g?.teaser;
 const hint=time(teaser?.hintAt),reveal=time(teaser?.closesAt);
 let teaserState=scheduleState(jobs.teasers,teaser);
 if(jobs.teasers&&g?.timer==='review')teaserState=check;
 row(time(teaser?.opensAt),'Morning Glory',teaserState===check?'Check the teaser schedule':
   teaser?join(day(teaser.opensAt,now),hint&&'Hint '+hint,reveal&&'Reveal '+reveal):'No upcoming teaser',teaserState,'bot-teaser-week.html','teaser');
 const paper=main?.paper,next=Date.parse(paper?.next);
 const issues=Array.isArray(paper?.issues)?paper.issues:[];
 const once=issues.filter(x=>['approved','queued','preparing','sending'].includes(x.phase)&&valid(Date.parse(x.due))).map(x=>Date.parse(x.due)).sort((a,b)=>a-b)[0];
 const nextSlot=valid(once)&&(!valid(next)||once<=next)?once:next;
 const draft=valid(nextSlot)&&issues.some(x=>x.issue===dayKey(nextSlot)&&x.phase==='draft');
 const paperState=jobs.daily===false?off:!paper||jobs.daily!==true?check:draft?'Draft':valid(next)?on:valid(once)?'Once':empty;
 row(time(nextSlot)||hm(paper?.time),'Daily Pineapple',draft?'Saved draft blocks the automatic edition':
   join(valid(next)?'Daily':valid(once)?day(once,now):'','Test Main Chat'),paperState,'bot-management.html#edition','paper');
 const game=g?.game,notice=game?.notice;
 const title=game?join(day(game.opensAt,now),game.title):'No upcoming game';
 const playing=scheduleState(gameOn,game);
 const noticeState=gameOn===false||g?.noticeClock===false?off:
   gameOn!==true||!g?.noticeClock?check:!notice?empty:
   ({pending:on,sent:'Sent',updating:'Updating',sending:'Sending',missed:'Missed',held:check})[notice]||check;
 row('10:00','Game announcement',notice?join(day(game.opensAt,now),'Artwork, description and time'):
   noticeState===empty?'No weekly game awaiting a post':'Check the game schedule',noticeState,'bot-sunday.html','announcement');
 row(time(game?.opensAt)||hm(g?.gameTime),'Game starts',game?title:
   g?.gameTime?'Default time · No game booked':'Check the games planner',playing,'bot-sunday.html','games');
 rows.sort((a,b)=>(a.at==='—'?'99':a.at).localeCompare(b.at==='—'?'99':b.at));
 const q=main?.quickie,w=q?.window,due=Date.parse(q?.due);
 const quickState=q?.phase==='held'?check:!q||typeof jobs.quickie!=='boolean'||jobs.quickie!==(q.mode==='auto'||q.mode==='once')?check:
   q.mode==='off'?off:q.phase==='open'?'Live':q.mode==='once'?'Once':on;
 const window=hm(w?.start)&&hm(w?.end)?w.start+'–'+w.end:'';
 const quickInfo=q?.mode==='once'?'One test':w?.frequency==='daily'?'Daily':w?.frequency==='surprise'?'Every 2–5 days':'';
 const nextInfo=valid(due)&&quickState!==off&&quickState!==check?
   (q.phase==='open'?'Reveal ':'Next ')+day(due,now).replace(/^Today$/,'today')+' at '+time(due):'';
 row(q?.mode==='once'?time(due):'Random','Scotty’s Quickie',
   join(quickInfo,q?.mode==='once'?'':window,nextInfo),quickState,'bot-management.html#quickie','quickie');
 const [review,explain]=reviewState(m,g);
 row('Sun 06:00','Sunday Review',explain,review,'bot-sunday.html','review');
 const drafts=[...(Array.isArray(m?.drafts)?m.drafts:[]),...(Array.isArray(g?.drafts)?g.drafts:[])]
   .filter(x=>x&&Number.isSafeInteger(x.total)&&x.total>0&&valid(dateMs(x.week))&&['themes','teasers','games'].includes(x.area))
   .sort((a,b)=>a.week.localeCompare(b.week));
 const poll=Date.parse(m?.nextPoll);
 const result=pollResultStatus(m?.pollResult,now);
 const manual=Number.isSafeInteger(m?.manualPolls)&&m.manualPolls>0?m.manualPolls+' open · End manually':'';
 const polls=jobs.polls===false||main?.pollsEnabled===false?off:jobs.polls!==true||!m?check:
   valid(poll)?day(poll,now)+' '+time(poll):result||manual?'':'None queued';
 return {rows,drafts,...deliveryChecks(m,g,jobs.teasers),others:[
   ['Game polls',join(polls,manual,result),manual||result||valid(poll)?reviewLinks.polls[0]:'telegram-poll-builder.html',releaseFor('polls')],
   ['Attendance polls',!m?check:Array.isArray(m.alerts)&&m.alerts.some(a=>a?.area==='attendance')?'Needs review · Stay open':'Stay open','attendance-weekly-test.html',releaseFor('attendance')],
   ['Welcome',states[main?.community?.enabled]||check,'bot-welcome.html',releaseFor('welcome')],
   ['FAQ',states[main?.community?.faqEnabled]||check,'bot-welcome.html#faq',releaseFor('faq')]],partial:!m||!g};
}
function attention(alerts,localLink){
 const box=node('div','alerts');
 box.append(node('h3','alerts-title','Needs attention'));
 const limit=2,more=node('details','alerts-more');
 if(alerts.length>limit){
   const count=alerts.length-limit;
   more.append(node('summary','alerts-toggle',count+' more '+(count===1?'alert':'alerts')));
 }
 alerts.forEach(({area,label,due,reason},i)=>{
   const [url,action]=reviewLinks[area],link=node('a','alert');
   link.href=localLink(url);
   const at=node('time','alert-due',join(stamp.format(due),time(due)+' UK'));
   at.dateTime=new Date(due).toISOString();
   link.append(node('strong','alert-label',label),at,node('span','alert-reason',reason),node('span','alert-link',action+' →'));
   (i<limit?box:more).append(link);
 });
 if(alerts.length>limit)box.append(more);
 return box;
}
function approvals(drafts){
 const byWeek=new Map();
 for(const x of drafts){
  const rows=byWeek.get(x.week)||[];
  rows.push(x);
  byWeek.set(x.week,rows);
 }
 const links=[];
 for(const [week,items] of byWeek){
  const count=items.reduce((s,x)=>s+x.total,0);
  const labels={themes:'photo theme',games:'game',teasers:'teaser'};
  const what=items.length===1?labels[items[0].area]:'draft';
  const a=node('a','review');
  a.href='bot-sunday.html?week='+week;
  a.append(node('strong','action',count+' '+what+(count===1?' needs':'s need')+' approval'),
    node('span','action-link','Review week of '+uk({day:'numeric',month:'short'}).format(dateMs(week))+' →'));
  links.push(a);
 }
 return links;
}

function environmentStatus(environment,state,release=false){
 const slot=node('div','environment');
 const name=node('span','environment-name',environment);
 const display=state==='Live'?'Running':state;
 const badge=node('span',release?'release-state':'state',display);
 badge.dataset.tone=release?(state===on?'on':state===check?'warn':'neutral'):
   [on,'Live','Running','Sent','Once'].includes(state)?'on':[check,'Missed','Draft','Mixed'].includes(state)?'warn':'neutral';
 if(release&&state==='—')badge.setAttribute('aria-label','Internal planning only; no live posting destination');
 slot.append(name,badge);
 return slot;
}
function telegramGuide(community,route){
 const guide=node('details','guide');
 const grid=node('div','guide-grid');
 const topics=node('div','topics'),commands=node('div','commands');
 guide.append(node('summary','guide-toggle','Where the bot posts & member commands'),grid);
 grid.append(topics,commands);
 topics.append(node('h3','guide-title','Telegram topics'));
 function topic(name,scope,description,url,action){
   const item=node('div','topic'),link=node('a','guide-link',action);
   link.href=url;
   item.append(node('strong','topic-name',name),node('span','topic-scope',' · '+scope),
     node('div','topic-info',description),link);
   topics.append(item);
 }
 const photoGroup=route==='test'?'Test group':route==='main'?'Live group':'Check destination';
 topic('Daily Themes',photoGroup,'Daily photo prompts follow the saved weekday rules and date overrides.',themeSetup,'Theme settings');
 topic('Main Chat',testOnly,'Welcomes with an optional FAQ button and the Daily Pineapple. When chat replies are on, tag @PineappleLoungeBot or reply directly to it. The bot ignores general chat.',chatSetup,'Chat settings');
 topic('Pineapple Games',testOnly,'Morning Glory, Scotty’s Quickie, announcements, lobbies, rounds and Showdown votes.','bot-game-week.html','Game schedule');
 topic('Game polls',testOnly,'Poll Builder sends standalone polls, quizzes and results here.','telegram-poll-builder.html','Poll Builder');
 topic('Clubs & socials',testOnly,'Event posts and attendance polls go to the matching topic for CJ’s, Afterdark, Ecclesia or Independent socials.','attendance-weekly-test.html','Attendance settings');
 commands.append(node('h3','guide-title','Member commands · Test group'),
  node('div','guide-note','Send one command at a time. The bot answers in the same topic.'));
 const manage=node('a','guide-link','Command Manager →');
 manage.href='bot-commands.html';
 commands.append(manage);
 function commandHeading(text){
   const heading=node('div','topic-info');
   heading.append(node('strong','topic-name',text));
   commands.append(heading);
 }
 function command(keys,description,scope){
   const line=node('div','command'),labels=node('div','command-keys');
   for(const key of keys.split(' '))labels.append(node('code','command-key',key));
   const info=node('div','command-description',description);
   if(scope)info.append(node('div','guide-note',scope));
   line.append(labels,info);
   commands.append(line);
 }
 const custom=community?.customCommands;
 const validCustom=c=>typeof c?.name==='string'&&/^[a-z0-9_]{1,32}$/.test(c.name)&&
   typeof c.description==='string'&&Array.isArray(c.topics)&&c.topics.length>0&&
   c.topics.every(topic=>typeof topic==='string'&&topic.trim());
 if(!Array.isArray(custom)||!custom.every(validCustom)){
   commands.append(node('div','guide-note','Check custom commands in Command Manager.'));
 }else if(!custom.length){
   commands.append(node('div','guide-note','No custom commands are active for members in Test.'));
 }else{
   commandHeading('Active custom commands');
   for(const c of custom)command('/'+c.name,c.description,c.topics.join(' · '));
 }
 commandHeading('Built-in commands');
 const faq=community?.faqEnabled;
 for(const [keys,description] of [
   ['/help /commands','Show member commands'],
   ['/topics','See where the bot posts'],
   ['/menu /start /heypineapple','Open the main menu'],
   ['/rules','Read the group rules'],
   ['/links','Find useful links'],
   ['/forms','Open group forms'],
   ['/events','Open the events menu'],
   ['/schedule','List upcoming events'],
   ['/weekend','This weekend’s events'],
   ['/nextweekend','Next weekend’s events'],
   ['/clubs','Browse events by club'],
   ['/clubwebsites','Find club websites'],
   ['/faq',faq===true?'Open the FAQ in Pineapple Games only':faq===false?'Off in Pineapple Games':'Check FAQ settings for Pineapple Games']
 ])command(keys,description);
 const game=node('div','private');
 game.append(node('strong','topic-name','Lock In · Private chat only'),
   node('div','topic-info','Open the link during an active round. Send your answer privately, use /lock followed by your answer or send /pass to skip.'));
 commands.append(game);
 return guide;
}
export function renderOverview(root,main,games,opts={}){
 if(!root)return;
 const guideWasOpen=root.querySelector?.('.bo-guide')?.open;
 root.replaceChildren();
 if(!main&&!games){
   root.append(node('p','fallback','Schedule unavailable. Refresh to check.'));
   return;
 }
 const {rows,drafts,alerts,unchecked,others,partial}=overviewData(main,games,Date.now(),opts.themeSettings);
 const localLink=link=>opts.refresh?link:link.replace(/^bot-management\.html#/,'#');
 const top=node('div','head'),title=node('h2','title','Automation at a glance');
 const meta=node('span','meta','UK time');
 top.append(title,meta);
 if(opts.refresh){
   const btn=node('button','refresh','Refresh');
   btn.type='button';btn.onclick=opts.refresh;
   top.append(btn);
 }
 root.append(top);
 const rollout=node('div','rollout');
 const themeLive=rows.find(r=>r.feature==='photo')?.live;
 const summary=themeLive===on?'Photo themes on':themeLive===off?'Photo themes off':'Check photo themes';
 rollout.append(node('span','rollout-test','Test group · UK schedules'),
  node('span','rollout-live','Live group · '+summary));
 const chat=main?.community?.chatEnabled;
 const chatLink=node('a','rollout-chat','Test chat replies · '+(chat===true?on:chat===false?off:check));
 chatLink.href=chatSetup;
 rollout.append(chatLink);
 root.append(rollout);
 if(alerts.length)root.append(attention(alerts,localLink));
 if(unchecked)root.append(node('div','unchecked','Delivery checks unavailable for some schedules.'));
 root.append(...approvals(drafts));
 if(partial)root.append(node('p','fallback','Some schedules could not be checked. Refresh to try again.'));
 const route=themeRoute(opts.themeSettings===undefined?main?.themeSettings:opts.themeSettings);
 const guide=telegramGuide(main?.community,route);
 guide.open=!!guideWasOpen;
 root.append(guide);
 const topics={photo:route?'Daily Themes':'',teaser:'Pineapple Games',games:'Pineapple Games',
   announcement:'Pineapple Games',quickie:'Pineapple Games',review:'Planning only'};
 const list=node('ul','list');
 for(const {at,label,note,state,link,live,feature} of rows){
   const li=node('li','item'),body=node('div','text');
   const a=node('a','name',label);
   a.href=localLink(link);
   body.append(a,node('span','note',join(topics[feature],note)));
   const env=node('div','environments');
   env.append(environmentStatus('Test group',state),environmentStatus('Live group',live||check,true));
   li.dataset.feature=feature;
   li.append(node('span','time',at),body,env);
   list.append(li);
 }
 const other=node('div','others');
 for(const [name,status,link,live] of others){
  const item=node('div','other-row'),test=node('div','other-test');
  const label=node(link?'a':'span','other');
  if(link)label.href=localLink(link);
  label.append(node('strong','other-name',name+' '),document.createTextNode(status));
  test.append(node('span','environment-name','Test group'),label);
  item.append(test,environmentStatus('Live group',live||check,true));
  other.append(item);
 }
 root.append(list,other);
}
