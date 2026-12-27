// node scripts/bot-messages-test.cjs — in-memory UI only. No owner session or network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const html = read('bot-messages.html');
const source = read('bot-messages.js')
  .replace(/^import .*?;$/gm,'')
  // Substitute a synthetic chat and topics in the receipt whitelist only.
  .replace(/\d{10,12}\\\/\(\d+(?:\|\d+)+\)/g, '1000000000\\/(101|102)');
const approvedLink = 'https://t.me/c/1000000000/101/1';
require('../weekly-event-lists.js');
const pure = Promise.all(['personality-voices','welcome-kit','welcome-check','bot-game-voice','bot-lock-in-games','bot-message-text']
  .map(name => import('../'+name+'.mjs'))).then(parts => Object.assign({}, ...parts));
const clone = structuredClone;
class Element {
  constructor(tag, attrs=''){
    this.tag=tag; this.children=[]; this.value=''; this.text='';
    this.hidden=/\bhidden\b/.test(attrs); this.disabled=/\bdisabled\b/.test(attrs);
  }
  set textContent(value){ this.children=[]; this.text=String(value); }
  get textContent(){ return this.text+this.children.map(c=>typeof c==='string'?c:c.textContent).join(''); }
  replaceChildren(...items){ this.text=''; this.children=items; if(this.tag==='select')this.value=items[0]?.value||''; }
  append(...items){ this.children.push(...items); }
  setAttribute(k,v){ this[k]=v; }
  focus(){}
  setSelectionRange(a,b){ this.selectionStart=a; this.selectionEnd=b; }
  setRangeText(value,a,b){ this.value=this.value.slice(0,a)+value+this.value.slice(b); }
}
class Option extends Element {
  constructor(text,value){ super('option'); this.value=String(value); this.textContent=text; }
}
async function editor(hash='events', unavailable=[]){
  const helpers=await pure;
  const ui={},events={},writes=[],tests=[],prompts=[];
  for(const [,tag,attrs,id] of html.matchAll(/<(\w+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){
    assert(!ui[id],'Duplicate id '+id);
    ui[id]=new Element(tag,attrs);
  }
  for(const [id,el] of Object.entries(ui))if(['select','input','textarea'].includes(el.tag))
    assert(html.includes('for="'+id+'"'),'Missing label '+id);
  assert(ui.desk.hidden);
  const db={
    hub:{revision:7,preferences:{art:'fixture.webp',occasion:true,seed:51,lines:{box:'Original manual text'},messageText:{quiz:'Quiz scores'}}},
    community:{revision:2,config:{...helpers.defaults(),enabled:true,faqEnabled:false,ack:true,intro:'fixture.mp4',song:'fixture.mp3'}},
    banter:{ok:true,revision:4,lines:{cheeky:{last:['Last chance!']}}}
  };
  const state={accept:false,fail:'',link:approvedLink,db,writes,tests,prompts,ui};
  async function request(type,payload){
    const p=clone(payload), record=db[type];
    if(unavailable.includes(type))throw Error('unavailable');
    if(p.op==='banter'||p.action==='read'){
      assert.deepEqual(p,type==='banter'?{op:'banter'}:{action:'read'});
      return clone(record);
    }
    writes.push(p);
    assert.equal(p.revision,record.revision);
    if(state.fail==='conflict')throw Error('conflict');
    if(state.fail==='defer')await new Promise(resolve=>{state.resume=resolve;});
    if(state.fail==='stale')return clone(record);
    record.revision++;
    if(state.fail==='mismatch')return clone(record);
    if(type==='banter'){
      assert.deepEqual(p,{op:'saveBanter',revision:p.revision,lines:p.lines});
      record.lines=p.lines;
    }else if(type==='community'){
      assert.deepEqual(p,{action:'save',revision:p.revision,config:p.config});
      record.config=p.config;
    }else{
      assert.deepEqual(p,{action:'save',revision:p.revision,settings:p.settings});
      record.preferences=p.settings;
    }
    return clone(record);
  }
  const page={
    ...helpers,Option,structuredClone,PineappleEventLists:globalThis.PineappleEventLists,location:{hash:'#'+hash},
    document:{getElementById:id=>ui[id],createElement:tag=>new Element(tag)},
    window:{addEventListener:(name,fn)=>{events[name]=fn;}},
    confirm:question=>{prompts.push(question);return state.accept;},
    hubRequest:async(target,payload)=>{assert.equal(target,'main');return [await request('hub',payload),null];},
    lockRequest:p=>request('banter',p),welcomeRequest:p=>request('community',p),
    messageTest:async p=>{tests.push(clone(p));return {status:'sent',link:state.link};}
  };
  await vm.runInNewContext(source,page,{filename:'bot-messages.js',timeout:1500});
  state.fire=(name,e={})=>events[name](e);
  state.select=(id,value)=>{
    if(id!=='tone')assert(ui[id].children.some(c=>c.value===value),'Unknown choice '+value);
    ui[id].value=value;ui[id].onchange();
  };
  state.type=(value,id='wording')=>{ui[id].value=value;ui[id].setSelectionRange(value.length,value.length);ui[id].oninput();};
  state.save=async()=>{
    const n=writes.length;assert.equal(ui.save.disabled,false,ui.error.textContent);
    await ui.save.onclick();
    assert.equal(writes.length,n+1);assert.match(ui.notice.textContent,/Saved/);
    assert(ui.save.disabled);
  };
  return state;
}
test('All groups, every message and both tones save only the selected wording',async t=>{
  const {ui,db,select,type,save,writes,tests}=await editor();
  const groups=ui.group.children.map(o=>o.value);
  assert.deepEqual(groups.sort(),['announce','attendance','events','faq','games','hot','lobby','manual','morning','paper','polls','quick','theme','welcome','whats-on']);
  for(const group of groups.filter(g=>g!=='whats-on')){
    select('group',group);
    assert.equal(ui.toneRow.hidden,group!=='games');
    assert.equal(ui.labelRow.hidden,group!=='faq');
    for(const tone of group==='games'?['friendly','cheeky']:['friendly']){
      if(group==='games')select('tone',tone);
      for(const key of ui.message.children.map(o=>o.value)){
        select('message',key);
        const next=clone(db);
        const value='Edited '+group+' '+key+' '+(ui.wording.value.match(/\{\w+\}/g)||[]).join(' ');
        type(value.trim());
        const v=value.trim();
        if(group==='games'){
          next.banter.revision++;next.banter.lines[tone]??={};next.banter.lines[tone][key]=[v];
        }else if(group==='welcome'||group==='faq'){
          next.community.revision++;
          if(group==='welcome')next.community.config.messages[key]=v;
          else{
            type('Question '+key,'label');
            Object.assign(next.community.config.faq[key],{label:ui.label.value,answer:v});
          }
        }else{
          next.hub.revision++;
          next.hub.preferences[group==='manual'||key==='quick'?'lines':'messageText'][key]=v;
        }
        assert(ui.preview.textContent.includes('Edited '+group+' '+key),group+' '+key);
        await save();assert.deepEqual(db,next);assert.equal(ui.wording.value,v);
      }
    }
  }
  assert(writes.length>=50);assert.equal(tests.length,0);
  t.diagnostic(writes.length+' individual edits across '+groups.length+' features');
});
test('Invalid edits block saving and testing, token insert, discard prompt and undo work',async()=>{
  const {ui,type,select,writes,tests,prompts}=await editor('welcome');
  const before=ui.wording.value;
  type('Welcome ');
  assert(ui.save.disabled&&ui.sample.disabled);assert.match(ui.error.textContent,/name/);
  await ui.save.onclick();await ui.sample.onclick();
  ui.chips.children[0].onclick();
  assert.equal(ui.wording.value,'Welcome {name}');assert(!ui.save.disabled);
  assert.equal(ui.preview.textContent,'Welcome New PinePal');
  select('group','games');assert.equal(ui.group.value,'welcome');assert.equal(prompts.length,1);
  ui.undo.onclick();assert.equal(ui.wording.value,before);
  select('group','games');type('Same\nSame');assert(ui.save.disabled);type('One\nTwo');
  assert.equal(ui.preview.textContent,'One');ui.another.onclick();assert.equal(ui.preview.textContent,'Two');
  assert.equal(writes.length+tests.length,0);
});
test('Restore is local until saved and preserves unrelated customisations',async()=>{
  for(const group of ['events','games','faq','welcome','quick']){
    const {ui,type,db,save,writes}=await editor(group);
    const old=clone(db);
    type(group==='welcome'?'Hi {name}':group==='events'?'Events {group}':'Updated');
    if(group==='faq')type('New label','label');
    await save();ui.reset.onclick();assert.equal(writes.length,1);
    await save();
    const store=group==='games'?'banter':['faq','welcome'].includes(group)?'community':'hub';
    old[store].revision+=2;
    assert.deepEqual(db,old);
  }
});
test('Only a confirmed sample uses the mock transport. No automatic repeat or save',async()=>{
  const s=await editor('paper'),{ui,tests,writes,type,prompts}=s;
  type('Unsaved sample headline');await ui.sample.onclick();
  assert.equal(tests.length,0);assert.match(prompts[0],/test group/i);
  s.accept=true;await ui.sample.onclick();
  assert.deepEqual(tests,[{area:'paper',text:ui.preview.textContent}]);
  assert.equal(ui.receipt.children.at(-1).href,approvedLink);
  assert(ui.sample.disabled);await ui.sample.onclick();assert.equal(tests.length,1);
  type('Another headline');s.link='https://example.invalid/wrong';await ui.sample.onclick();
  assert.match(ui.receipt.textContent,/unconfirmed/i);assert(ui.sample.disabled);
  assert.equal(tests.length,2);assert.equal(writes.length,0);
});
test('Conflict, stale revision and mismatched acknowledgement lock writes until reload',async()=>{
  for(const [group,fail] of [['games','conflict'],['paper','stale'],['faq','mismatch']]){
    const s=await editor(group);s.fail=fail;s.type('Keep this draft');
    await s.ui.save.onclick();
    assert.match(s.ui.notice.textContent,/unconfirmed/i);assert.equal(s.ui.wording.value,'Keep this draft');
    assert(s.ui.save.disabled&&s.ui.sample.disabled);
    await s.ui.save.onclick();assert.equal(s.writes.length,1);
    s.accept=true;s.fail='';await s.ui.reload.onclick();s.type('Fresh wording');assert(!s.ui.save.disabled);
  }
});
test('Logout clears drafts and ignores an in-flight save. Unavailable sources stay hidden',async()=>{
  const {ui,fire,type}=await editor('games',['community']);
  assert(!ui.group.children.some(c=>['faq','welcome'].includes(c.value)));
  type('Unsaved reply');fire('storage',{key:null});assert(ui.desk.hidden);assert.equal(ui.wording.value,'');
  const s=await editor('paper');s.fail='defer';s.type('Transient draft');
  const pending=s.ui.save.onclick();s.fire('pagehide');s.resume();await pending;
  assert(s.ui.desk.hidden&&!s.ui.signin.hidden);assert.equal(s.ui.preview.textContent,'');
  assert.equal(s.ui.notice.textContent,'');assert.equal(s.ui.group.children.length,0);
});
test('Personality links only offer known drafts and never save, send or replace existing game replies automatically', async()=>{
  const s=await editor('studio/dad/winner/1/cheeky');
  const {ui}=s;
  assert.equal(ui.group.value,'games');assert.equal(ui.message.value,'winner');assert.equal(ui.tone.value,'cheeky');
  assert(!ui.studioPanel.hidden);assert(ui.save.disabled);
  const original=ui.wording.value;
  ui.useDraft.onclick();assert.equal(ui.wording.value,original+'\n'+ui.suggestion.textContent);
  assert(!ui.save.disabled);assert(ui.useDraft.disabled);
  ui.undo.onclick();assert.equal(ui.wording.value,original);
  s.type('1\n2\n3\n4\n5');assert(ui.useDraft.disabled);
  assert.equal(s.tests.length+s.writes.length,0);
  const w=await editor('studio/friendly/welcome/0/friendly');
  assert.equal(w.ui.group.value,'welcome');assert(w.ui.save.disabled);
  w.ui.useDraft.onclick();assert(!w.ui.save.disabled);assert.match(w.ui.wording.value,/\{name\}/);
  assert.equal(w.tests.length+w.writes.length,0);
  const bad=await editor('studio/__proto__/welcome/0/friendly');
  assert(bad.ui.studioPanel.hidden);
});

test('What’s On shares the first link and retains separate edits across clubs, saves and reloads',async()=>{
  const {ui,db,select,type,save,tests,fire}=await editor('whats-on');
  const old=clone(db.hub.preferences);
  assert.ok(!ui.clubEditor.hidden&&ui.textEditor.hidden&&ui.sample.hidden&&ui.sample.disabled);
  assert.equal(ui.preview.children.length,2);
  assert.equal(ui.preview.children[1].href,'https://cjsatthetownhouse.com/');
  type('🍍 Find more events','pineLabel');
  type('https://lounge.example/list','pineUrl');
  for(const topic of ['cjs','afterdark','ecclesia']){
    select('clubPicker',topic);
    type('Visit '+topic,'clubLabel');
    type('https://'+topic+'.example/book','clubUrl');
    assert.equal(ui.preview.children[0].textContent,'🍍 Find more events');
    assert.equal(ui.preview.children[1].href,'https://'+topic+'.example/book');
  }
  select('clubPicker','cjs');
  assert.equal(ui.clubLabel.value,'Visit cjs');
  await save();
  await ui.reload.onclick();
  assert.equal(ui.pineUrl.value,'https://lounge.example/list');
  const snapshot=require('./weekly-event-lists-test.cjs');
  const packs=globalThis.PineappleEventLists.fromSnapshot(snapshot,db.hub.preferences.whatsOn).packs;
  for(const p of packs.slice(0,3)){
    select('clubPicker',p.topic);
    assert.equal(p.announcement,ui.preview.children.map(a=>a.textContent+'\n'+a.href).join('\n\n'));
  }
  ui.reset.onclick();
  assert.equal(ui.clubUrl.value,'https://www.ecclesiaglasgow.com/');
  ui.undo.onclick();
  assert.equal(ui.clubLabel.value,'Visit ecclesia');
  ui.reset.onclick();await save();
  assert.deepEqual(db.hub.preferences,old);
  fire('pagehide');assert.equal(ui.pineUrl.value,'');assert.equal(ui.clubLabel.value,'');
  assert.equal(tests.length,0);
});
test('What’s On blocks invalid links, keeps drafts through failed saves and cannot send samples',async()=>{
  const s=await editor('whats-on'),{ui,type,select,tests,writes}=s;
  type('javascript:alert(1)','clubUrl');
  assert(ui.save.disabled&&ui.sample.disabled);
  assert.equal(ui.preview.children.length,0);
  select('clubPicker','afterdark');assert.match(ui.error.textContent,/CJ’s/);
  await ui.save.onclick();await ui.sample.onclick();assert.equal(writes.length+tests.length,0);
  ui.undo.onclick();type('  ','pineLabel');assert(ui.save.disabled);
  type('More events','pineLabel');
  select('group','welcome');assert.equal(ui.group.value,'whats-on');
  s.fail='mismatch';await ui.save.onclick();assert.match(ui.notice.textContent,/unconfirmed/i);
  assert(ui.save.disabled&&ui.sample.disabled);
  assert.equal(ui.pineLabel.value,'More events');assert.equal(tests.length,0);
});
