import {hubRequest,lockRequest,welcomeRequest,messageTest} from './bot-calendar-session.js?v=messages1';
import {defaults} from './welcome-kit.mjs';
import {reviewText,visibleText} from './welcome-check.mjs';
import {defaultLines,validBanter} from './bot-game-voice.mjs?v=host1';
import {lockGames} from './bot-lock-in-games.mjs';
import {formats,lineError,formatLine} from './bot-message-text.mjs?v=1';

import './weekly-event-lists.js?v=whatson1';
import {studioDraft} from './personality-voices.mjs';
const $=id=>document.getElementById(id);
// The link carries a preset index only. Owner review, validation and saving
// still go through the usual editor. Never submit on entering from the studio.
let suggestion=studioDraft(location.hash);
const standard=defaults();
const groups={
 'whats-on':['What’s On','attendance-weekly-test.html?clubs=1','Edit the two links shown after the poster. You can switch clubs without losing your edits.'],
 events:['Independent socials','community-planning.html?view=clubs&packs=1','Edit the first line for independent socials. Dates, times, titles and the website link stay in the list.'],
 welcome:['Welcome messages','bot-welcome.html#editor','Use {name} once. The preview uses a sample name.'],
 faq:['FAQ answers','bot-welcome.html#faq','Edit the question button and the private reply.'],
 quick:['Scotty’s Quickie','bot-management.html#quickie','For future rounds. Questions and answers come from the game bank.'],
 games:['Game banter','bot-host-console.html','One reply per line, up to five. Applies to Lock In, Mystery Box and Showdown. Classic games use no banter.'],
 announce:['Game announcements','bot-game-week.html','The bot adds the game title, rules and UK start time.'],
 morning:['Morning Glory','bot-teaser-week.html','Add a line around the live question, hint or reveal. Keep {message} for the game content.'],
 hot:['Hot or Cold','bot-game-week.html','Keep {message} for the clues or reveal.'],
 theme:['Daily Themes','daily-theme-picker.html','Keep {caption} for the selected theme’s own description. Edit individual captions in Manage.'],
 paper:['Daily Pineapple','bot-management.html#edition','For automatic editions. Approved editions keep their original text.'],
 polls:['Poll results','telegram-poll-builder.html','Only the wording changes. The bot calculates the votes.'],
 attendance:['Attendance','attendance-weekly-test.html','For new weekly drafts. Keep {question} for the event details.'],
 lobby:['Games lobby','bot-lobby.html','Keep {places} for the player limit. Instructions and privacy information stay visible.'],
 manual:['Manual game intros','bot-management.html#quickie','For copying when you host a game yourself. These lines do not change automatic rounds.']
};
const stages={opening:'First clue',halfway:'Halfway',last:'Last clue',locked:'Guess locked',passed:'Pass',finalPass:'Last pass',reveal:'Reveal',winner:'One winner',joint:'Joint winners',none:'No guesses',missed:'No correct guesses',showdown:'Showdown poll'};
const stagesByGroup={
  'whats-on':{whatsOn:'Club links'},events:{events:'List heading'},quick:{quick:'Introduction',replyOnly:'Reply-only round',quickAnswer:'Answer',quickWon:'Correct guess',quickMiss:'No winner'},
  games:stages,announce:{announce:'Start time'},morning:{morning:'Opening',hint:'Hint',notice:'Correct guess',reveal:'Reveal'},
  hot:{hot:'Opening',found:'Reveal'},theme:{theme:'Photo caption'},paper:{paper:'Headline'},polls:{results:'Results heading',quiz:'Quiz heading',emptyPoll:'No votes'},
  attendance:{attendance:'Weekly question'},lobby:{invite:'Invitation'},
  manual:{teaser:'Morning Glory',hot:'Hot or Cold',box:'Mystery Box',showdown:'Showdown Saturday',...Object.fromEntries(Object.entries(lockGames).map(([k,v])=>[k,v.title]))}
};
const intros={quick:'First correct answer in the chat wins. You’ve got 60 seconds!',teaser:'Post your guess in the test topic. Watch for hints!',hot:'Guess the location and follow the hot and cold clues.',showdown:'Choose your favourite in the poll.',box:'Use the clues to guess what’s in the mystery box.',
  ...Object.fromEntries(Object.entries(lockGames).map(([key,g])=>[key,'Guess the '+g.answerLabel+' from up to six clues. Lock in your answer or pass.']))};
const routes={events:'Independent socials',attendance:'Independent socials',polls:'Game polls',theme:'Daily Themes',paper:'Main Chat',welcome:'Main Chat',faq:'Main Chat'};
const examples={group:'Independent socials',time:'7:30 pm',answer:'Glasgow',places:'8 players',question:'Who’s coming along on Saturday?',caption:'Show us something gold in your photo today.'};
const fragments={morning:'What gets wetter as it dries?',hint:'Hint · You might use one after a shower.',notice:'Someone has it! Keep guessing.',reveal:'The answer was a towel.',hot:'Where’s Scotty? Send a place name to play.',found:'Scotty was in Stirling!'};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const options=(id,items)=>$(id).replaceChildren(...Object.entries(items).map(([key,text])=>new Option(text,key)));
const lines=s=>s.split('\n').map(v=>v.trim()).filter(Boolean);
let records={},group='',key='',tone='friendly',row=null,version=0,busy=false,locked=false,sampleIndex=0,lastTest='';
const scope=g=>g==='games'?'banter':['welcome','faq'].includes(g)?'community':'hub';
const {whatsOn}=globalThis.PineappleEventLists;
const isClub=()=>group==='whats-on';
const linkFields=['pineLabel','pineUrl','clubLabel','clubUrl'];
let club='cjs',linkDraft={};
function showLinks(){
 for(const id of linkFields)$(id).value=linkDraft[id.replace('club',club)];
 $('clubPicker').value=club;
}
function drawLinks(error){
 const issue=whatsOn.issue(linkDraft);
 for(const id of linkFields)$(id).setAttribute('aria-invalid',String(issue?.key===id.replace('club',club)));
 $('previewTitle').textContent='Preview · '+whatsOn.clubNames[club];
 $('preview').replaceChildren();
 if(error){
   $('preview').textContent='Check the link details to see the preview.';
   return;
 }
 for(const {label,url} of whatsOn.clubLinks(club,linkDraft)){
   const a=document.createElement('a');
   a.href=url;a.textContent=label;a.target='_blank';a.rel='noopener noreferrer';
   $('preview').append(a);
 }
}
for(const id of linkFields)$(id).oninput=()=>{
 if(!isClub()||busy||!row)return;
 linkDraft[id.replace('club',club)]=$(id).value;
 change();
};
$('clubPicker').onchange=()=>{
 if(!isClub()||!row||busy)return;
 club=$('clubPicker').value;
 showLinks();change();
};
const isIntro=()=>group==='manual'||key==='quick';
function choices(){
  const c=records.community?.config;
  if(group==='welcome')return Object.fromEntries(c.messages.map((_,i)=>[i,'Greeting '+(i+1)]));
  if(group==='faq')return Object.fromEntries(c.faq.map((f,i)=>[i,f.label]));
  return stagesByGroup[group];
}
function fields(){
 const {config}=records.community||{};
 const prefs=records.hub?.preferences||{};
 if(isClub())return {links:whatsOn.values(prefs.whatsOn),value:'',original:'',max:0};
 if(group==='welcome')return {value:config.messages[key],original:standard.messages[key]??standard.messages[0],max:650};
 if(group==='faq'){
   const q=config.faq[key],def=standard.faq.find(f=>f.id===q.id)||q;
   return {value:q.answer,original:def.answer,label:q.label,defaultLabel:def.label,max:200};
 }
 if(group==='games'){
   const original=defaultLines(tone,key).join('\n');
   return {original,value:records.banter.lines[tone]?.[key]?.join('\n')??original,max:504};
 }
 if(isIntro())return {value:prefs.lines?.[key]??intros[key],original:intros[key],max:400};
 const [original,max]=formats[key];
 return {original,value:prefs.messageText?.[key]??original,max};
}
function dirty(){
 if(isClub())return !!row&&!same(linkDraft,row.links);
 return !!row&&($('wording').value!==row.value||$('label').value!==(row.label||''));
}
function payload(){
 const state=records[scope(group)],revision=state.revision;
 const text=$('wording').value.trim();
 if(scope(group)==='community'){
   const config=structuredClone(state.config);
   if(group==='welcome')config.messages[key]=text;
   else Object.assign(config.faq[key],{label:$('label').value.trim(),answer:text});
   return {action:'save',revision,config};
 }
 if(group==='games'){
   const saved=structuredClone(state.lines);
   if(same(lines(text),defaultLines(tone,key))){
     if(saved[tone]){delete saved[tone][key];if(!Object.keys(saved[tone]).length)delete saved[tone];}
   }else{saved[tone]??={};saved[tone][key]=lines(text)}
   return {op:'saveBanter',revision,lines:saved};
 }
 const settings=structuredClone(state.preferences||{});
 if(isClub()){
   const edits=whatsOn.overrides(linkDraft);
   if(Object.keys(edits).length)settings.whatsOn=edits;
   else delete settings.whatsOn;
   return {action:'save',settings,revision};
 }
 const prop=isIntro()?'lines':'messageText';
 if(text===row.original){
   if(settings[prop]){delete settings[prop][key];if(!Object.keys(settings[prop]).length)delete settings[prop]}
 }else{settings[prop]??={};settings[prop][key]=text}
 return {action:'save',settings,revision};
}
function problem(){
 const text=$('wording').value;
 if(isClub()){
   const issue=whatsOn.issue(linkDraft);
   if(issue)return issue.message;
   return JSON.stringify(payload().settings).length>15500?'Shorten the wording or web addresses before saving.':'';
 }
 if(!visibleText(text))return 'Type a message or restore the default.';
 if(text.length>row.max)return 'Shorten this message to '+row.max+' characters.';
 if(scope(group)==='community')return reviewText(payload().config).find(i=>!i.warning)?.text||'';
 if(group==='games')return validBanter(tone,{[key]:lines(text)})?'':'Use up to five different replies, each up to 100 characters.';
 if(!isIntro()){
   const error=lineError(key,text);
   if(error)return error;
 }
 if(JSON.stringify(payload().settings).length>15500)return 'These settings are too long. Shorten a message before saving.';
 return '';
}
function preview(){
 const v=$('wording').value.trim();
 if(group==='welcome')return v.replaceAll('{name}','New PinePal');
 if(group==='faq')return $('label').value.trim()+'\n\n'+v;
 if(group==='games'){const choices=lines(v);return choices[sampleIndex%choices.length]||''}
 if(group==='manual')return v;
 const fill=field=>formatLine({...records.hub?.preferences?.messageText,[key]:v},field,{...examples,message:fragments[field]});
 if(group==='quick'){
   if(['quick','replyOnly'].includes(key))return '⚡ Scotty’s Quickie · Word scramble\n\n'+v+'\n\nUnscramble this Scottish city · G L O W A S G';
   return fill('quickAnswer')+'\n'+fill(key==='quickMiss'?'quickMiss':'quickWon');
 }
 if(group==='events')return fill(key)+'\n\n• Sat 2 Jan · 6pm · Social — Meet for a chat\n\n• Sat 2 Jan · 9pm · Social — Fancy dress\n\nFull listings and updates\nhttps://thepineapplelounge.co.uk/schedule.html?tab=socials';
 if(group==='paper')return fill(key)+'\nSaturday, 2 January 2027\n\n📸 Photo theme\nColour hunt';
 if(group==='announce')return '🎯 Guess the Movie\n\n'+fill(key)+'\n\nHow many clues will you need?';
 if(group==='lobby')return '🍍 Sample game\n\n'+fill(key)+'\nTap Playing to join or take the next place on the waiting list.';
 if(group==='polls')return (key==='emptyPoll'?fill('results'):fill(key))+'\nSample poll\n\n'+(key==='emptyPoll'?fill(key):'Tea — 4\nCoffee — 3');
 return fill(key);
}
function draw(){
 for(const id of ['reload','group','message','tone','label','wording','another','clubPicker',...linkFields])$(id).disabled=busy;
 if(!row)return;
 showSuggestion();
 const error=problem();
 $('error').textContent=error;
 $('wording').setAttribute('aria-invalid',String(!!error));
 $('count').textContent=group==='games'?lines($('wording').value).length+' / 5 replies':$('wording').value.length+' / '+row.max;
 if(isClub())drawLinks(error);
 else $('preview').textContent=error?'Check the wording to see the preview.':preview();
 $('save').disabled=busy||locked||!!error||!dirty();
 $('undo').disabled=busy||!dirty();
 $('reset').disabled=busy||(isClub()?same(linkDraft,whatsOn.standard):$('wording').value===row.original&&$('label').value===(row.defaultLabel??''));
 $('another').hidden=group!=='games'||!!error||lines($('wording').value).length<2;
 $('sample').hidden=isClub();
 $('sample').disabled=isClub()||busy||locked||!!error||lastTest===group+'\n'+$('preview').textContent;
 for(const btn of $('chips').children)btn.disabled=busy;
}
function showSuggestion(){
 const active=suggestion && suggestion.group===group &&
   (group==='welcome'||suggestion.key===key&&suggestion.tone===tone);
 $('studioPanel').hidden=!active;
 if(!active)return;
 const greeting=group==='welcome', list=lines($('wording').value);
 const present=greeting?$('wording').value===suggestion.value:list.includes(suggestion.value);
 const full=!greeting&&list.length>=5;
 $('suggestion').textContent=suggestion.value;
 $('useDraft').textContent=greeting?'Replace draft greeting':'Add to replies';
 $('useDraft').disabled=busy||locked||present||full;
 $('studioHint').textContent=present?'Already in this draft.':full?'Remove a reply to make space for this line.':
   greeting?'Replaces the selected draft only. Review your group guidance before saving.':
   'Adds a line to this draft. You can review it before saving.';
}
$('useDraft').onclick=()=>{
 if(!suggestion||$('studioPanel').hidden||$('useDraft').disabled||busy||locked)return;
 if(group==='welcome'&&dirty()&&!leave())return;
 $('wording').value=group==='welcome'?suggestion.value:[...lines($('wording').value),suggestion.value].join('\n');
 change();
};
$('dismissDraft').onclick=()=>{suggestion=null;showSuggestion()};
function change(){
 sampleIndex=0;
 $('notice').textContent=locked?'Reload to confirm the saved version.':dirty()?'Unsaved changes.':'';
 $('receipt').replaceChildren();draw();
}
function display(g,k,t){
 group=g;tone=t;sampleIndex=0;
 $('group').value=g;$('tone').value=t;
 const items=choices();options('message',items);
 key=Object.hasOwn(items,k)?k:Object.keys(items)[0];
 $('message').value=key;
 $('messageRow').hidden=Object.keys(items).length<=1;
 $('toneRow').hidden=g!=='games';$('labelRow').hidden=g!=='faq';
 row=fields();
 $('clubEditor').hidden=!isClub();
 $('textEditor').hidden=isClub();
 $('more').textContent=isClub()?'Weekly previews':'More settings';
 $('previewTitle').textContent='Preview';
 $('reset').textContent=isClub()?'Restore all links':'Restore default';
 $('save').textContent=isClub()?'Save links':'Save changes';
 if(isClub()){
   linkDraft={...row.links};
   options('clubPicker',whatsOn.clubNames);
   showLinks();
 }
 $('more').hidden=false;$('more').href=groups[g][1];
 $('hint').textContent=groups[g][2];
 $('wordLabel').textContent=g==='faq'?'Private answer':g==='games'?'Replies':items[key];
 $('wording').maxLength=row.max;
 $('label').value=row.label||'';
 $('wording').value=row.value;
 $('chips').replaceChildren();
 const tokens=g==='welcome'?['{name}']:scope(g)==='hub'&&!isIntro()?row.original.match(/\{[a-zA-Z]+\}/g)||[]:[];
 for(const token of tokens){
   const b=document.createElement('button');b.className='secondary';b.type='button';b.textContent='+ '+token;
   b.onclick=()=>{const field=$('wording');field.focus();const pos=field.value.indexOf(token);
     if(pos>=0){field.setSelectionRange(pos,pos+token.length);return}
     field.setRangeText(token,field.selectionStart,field.selectionEnd,'end');change()};
   $('chips').append(b);
 }
 $('route').textContent=isClub()?'Open Weekly previews after saving to review each poster, both links and the poll.':'Text sample only · '+(routes[g]||'Pineapple Games')+' in the test group. No live game, vote or sign-up.';
 change();
}
function leave(){return !dirty()||confirm(isClub()?'Discard unsaved links for all clubs?':'Discard the unsaved wording?')}
for(const id of ['group','tone','message'])$(id).onchange=()=>{
 if(busy||!leave()){$('group').value=group;$('message').value=key;$('tone').value=tone;return}
 display($('group').value,id==='group'?'':$('message').value,$('tone').value);
};
$('label').oninput=$('wording').oninput=change;
$('undo').onclick=()=>display(group,key,tone);
$('reset').onclick=()=>{
 if(isClub()){linkDraft={...whatsOn.standard};showLinks()}
 else{$('wording').value=row.original;$('label').value=row.defaultLabel||''}
 change();
};
$('another').onclick=()=>{sampleIndex++;$('receipt').replaceChildren();draw()};
function scrub(){
 $('studioPanel').hidden=true;
 version++;records={};row=null;busy=false;locked=false;lastTest='';
 $('desk').hidden=true;
 linkDraft={};
 for(const id of ['label','wording',...linkFields])$(id).value='';
 for(const id of ['group','message','notice','receipt','preview','chips','error'])$(id).replaceChildren();
 $('signin').hidden=false;$('status').textContent='Sign in through Admin Hub as the owner, then reload.';
 $('reload').disabled=false;
}
async function call(type,request){
 if(type==='community')return welcomeRequest(request);
 if(type==='banter')return lockRequest(request);
 const [result]=await hubRequest('main',request);
 return result;
}
function valid(type,result){
 if(!Number.isSafeInteger(result?.revision)||result.revision<0)return false;
 if(type==='banter')return result.ok===true && result.lines && !Array.isArray(result.lines);
 if(type==='community')return result.config?.messages?.length>0&&result.config?.faq?.length>0;
 return result.preferences && !Array.isArray(result.preferences);
}
async function load(){
 if(busy||!leave())return;
 const previous=group,choice=key;
 scrub();const generation=version;
 busy=true;$('signin').hidden=true;$('reload').disabled=true;$('status').textContent='Loading saved wording…';
 const available={};
 for(const type of ['hub','community','banter']){
   if(generation!==version)return;
   try{
     const result=await call(type,type==='banter'?{op:'banter'}:{action:'read'});
     if(valid(type,result))available[type]=result;
   }catch(e){if(e.message==='signin'){scrub();return}}
 }
 if(generation!==version)return;
 const list=Object.entries(groups).filter(([id])=>available[scope(id)]);
 if(!list.length){scrub();$('status').textContent='Couldn’t load messages. Check the owner sign-in and reload.';return}
 records=available;busy=false;
 options('group',Object.fromEntries(list.map(([id,data])=>[id,data[0]])));
 const preferred=previous||suggestion?.group||location.hash.slice(1);
 const start=list.some(([g])=>g===preferred)?preferred:list[0][0];
 $('desk').hidden=false;
 $('status').textContent=list.length===Object.keys(groups).length?'Save to update future wording. Sending a test is separate.':'Some messages are unavailable. Reload to check again.';
 if(!previous&&suggestion&&start===suggestion.group)display(start,suggestion.key,suggestion.tone);
 else display(start,choice,tone);
}
$('reload').onclick=load;
$('save').onclick=async()=>{
 if(busy||!row||locked||problem()||!dirty())return;
 const id=version,type=scope(group),data=payload();
 busy=true;draw();$('notice').textContent='Saving…';
 try{
   const next=await call(type,data);
   if(id!==version)return;
   if(!valid(type,next)||next.revision!==data.revision+1)throw Error();
   const before=records[type];records[type]=next;
   const saved=fields();
   const wanted=group==='games'?lines($('wording').value).join('\n'):$('wording').value.trim();
   if((isClub()&&!same(saved.links,whatsOn.values(linkDraft)))||saved.value!==wanted||group==='faq'&&saved.label!==$('label').value.trim()){records[type]=before;throw Error()}
   display(group,key,tone);$('notice').textContent=isClub()?'Saved. Generate fresh weekly previews to use these links. Nothing was sent.':'Saved. Nothing was sent.';
 }catch{
   if(id!==version)return;
   locked=true;$('notice').textContent='Save unconfirmed. Copy your edits, then reload to check the saved text.';
 }finally{if(id===version){busy=false;draw()}}
};
$('sample').onclick=async()=>{
 if(busy||!row||locked||problem()||$('sample').disabled)return;
 const text=$('preview').textContent,area=group;
 if(!confirm('Send this text sample to '+(routes[group]||'Pineapple Games')+' in the TEST GROUP? Anyone there can see it. This will not save your edits.'))return;
 const id=version;lastTest=area+'\n'+text;busy=true;draw();$('receipt').textContent='Sending one test…';
 try{
   const result=await messageTest({area,text});
   if(id!==version)return;
   if(result.status!=='sent'||!/^https:\/\/t\.me\/c\/3721235759\/(722|753|781|806|926)\/[1-9]\d*$/.test(result.link))throw Error();
   const a=document.createElement('a');a.textContent='View test post';a.href=result.link;a.target='_blank';a.rel='noopener noreferrer';
   $('receipt').replaceChildren('Telegram confirmed. ',a);
 }catch{
   if(id===version)$('receipt').textContent='Delivery unconfirmed. Check the test topic before retrying.';
 }finally{if(id===version){busy=false;draw()}}
};
window.addEventListener('beforeunload',e=>{if(dirty()||busy&&row){e.preventDefault();e.returnValue=true}});
window.addEventListener('storage',e=>{if(!e.key||e.key==='pineapple.community.auth.v1')scrub()});
window.addEventListener('pagehide',scrub);
window.addEventListener('pageshow',e=>{if(e.persisted)load()});
load();
