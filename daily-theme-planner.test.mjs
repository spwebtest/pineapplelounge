// Run with node --test using only local scripts and an in-memory calendar.
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import vm from 'node:vm'
const root=path.dirname(fileURLToPath(import.meta.url))
const pageSource=fs.readFileSync(path.join(root,'community-planning.html'),'utf8');
const marker='media:test-user/artwork/';
const fixture={id:'tuesday',name:'Torso Tuesday',owner_id:'test-user',register:'Regular',day:'Tuesday',type:'Body confidence',description:'First',telegram_caption:'Caption',is_ready:true,
 artwork:[marker+'base.jpg',marker+'base.jpg'],variations:[{name:'Another',art:[marker+'another.jpg']}],
 seasonal_artwork:[{occasion:'christmas',art:[marker+'christmas.jpg',marker+'base.jpg','media:other/invalid.jpg']}]};
const script=fs.readFileSync(path.join(root,'daily-theme-seasons.js'),'utf8');
const extract=(begin,end)=>{
 const i=pageSource.indexOf(begin),j=pageSource.indexOf(end,i+1);
 assert(i>=0&&j>i,begin);
 return pageSource.slice(i,j);
};
assert.match(pageSource,/<script src="daily-theme-seasons.js\?v=1"><\/script>/);
const source=[
 script, 'let expiry,readOnly,plan,rows,request,refresh,loadThemes,preview;',
 extract('function button(label,fn)','function card(r,actions)'),
 extract('const el=(tag,t)','const modes='),
 extract('const iso=d=>','function prefSave()'),
 extract('function themeWindow(r)','async function loadThemes()'),
 extract("const themeOwner=el('select');",'const priorRender=render;')
].join('\n');
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.style={}}
 before(){}
 add(x){this.append(x)}
 append(...xs){this.children.push(...xs)}
 replaceChildren(...xs){this.children=xs}
 setAttribute(k,v){this[k]=v}
 removeAttribute(k){delete this[k]}
 querySelector(sel){
  if(this.tag===sel||sel==='[aria-label="'+this['aria-label']+'"]')return this;
  for(const child of this.children){const x=child.querySelector(sel);if(x)return x}
 }
 get options(){return this.children}
 get selectedOptions(){return this.options.filter(o=>o.value===this.value)}
}
class Option extends Element{constructor(text,value){super('option');this.text=text;this.value=value}}
const document={createElement:tag=>new Element(tag),querySelectorAll:()=>[]};
const dom={}, $=key=>dom[key]??=new Element('div');
const days='Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.split(' ');
const fetch=async url=>{assert(url.startsWith('mock/storage/'));return new Response(new Blob(['ok']),{headers:{'content-type':'image/png','content-length':'2'}})};
const context={URL:{createObjectURL:()=>'',revokeObjectURL(){}},window:{},Option,$,document,days,fetch,api:'mock',key:'',token:'',today:()=> '2026-12-21',fixture,marker,structuredClone};
const run=async()=>{
 const out={};themeOwner.value='Both';themeOwner.add(new Option('Test','Both'));themeOwner.value='Both';expiry=Date.now()+3600000;readOnly=false;
 $('weekSeason').value='regular';$('weekMode').value='Regular';
 const chooseDate=date=>{themeDate.value=date;themeDate.onchange()};
 const activeSelect=()=>$('week').querySelector('[aria-label="Artwork for Torso Tuesday"]');
 const snapshot=()=>({date:plan[1]?.artworkDate,ref:plan[1]?.chosenArt,selected:activeSelect()?.value,labels:[...(activeSelect()?.options||[])].map(x=>x.text),saveEnabled:!themeSave.disabled});
 const chooseArt=i=>{const sel=activeSelect();sel.value=i;sel.onchange()};
 rows=[fixture];themeDate.value='2026-12-21';generate();out.initial=snapshot();
 chooseArt('1');showWeek();out.manual=snapshot();
 chooseArt('');showWeek();out.noArt=snapshot();
 chooseDate('2026-12-28');out.fallback=snapshot();
 chooseDate('2026-12-21');out.back=snapshot();
 chooseDate('');out.invalid=snapshot();
 chooseDate('2026-12-21');
 const only={...fixture,artwork:[],variations:[]};
 out.missingDefaultEligible=themeApproved(only);
 const current={...fixture,chosenArt:marker+'previous.jpg'};
 const draftPicker=preview(current,false,'2026-11-30');
 out.preserved=current.chosenArt;
 out.preservedLabel=draftPicker.querySelector('select').selectedOptions[0]?.text;
 draftPicker.selectArtwork(marker+'another.jpg','Original');
 out.switchedLabel=draftPicker.querySelector('select').selectedOptions[0]?.text;
 const oneOff='data:image/jpeg;base64,YQ==';
 draftPicker.selectArtwork(oneOff,'One-off');
 draftPicker.selectArtwork(oneOff,'One-off');
 out.oneOffLabel=draftPicker.querySelector('select').selectedOptions[0]?.text;
 out.oneOffCount=draftPicker.querySelector('select').options.filter(o=>o.text==='One-off').length;
 const calls=[];
 request=async (url,method,body)=>{
  if(url.startsWith('/rest/v1/daily_themes?'))return [structuredClone(fixture)];
  if(url.startsWith('/rest/v1/community_events?'))return [];
  if(url==='/rest/v1/community_events'&&method==='POST'){calls.push(body);return [body]}
  return [];
 };
 refresh=async()=>{};
 await themeSave.onclick();
 out.shots=calls;
 out.result=$('weekStatus').textContent;

 request=async (url,method,body)=>{
  if(url.startsWith('/rest/v1/daily_themes?'))return [{...fixture,seasonal_artwork:[]}];
  if(url.startsWith('/rest/v1/community_events'))throw Error('Unexpected calendar write');
  return [];
 };
 await themeSave.onclick();out.changed=$('weekStatus').textContent;
 return out;
};
test('community planner suggests the matching version, keeps manual choices and checks for changes',async()=>{
const actual=await vm.runInNewContext(source+'\n('+run.toString()+')()',context);
assert.equal(actual.initial.date,'2026-12-22');
assert.equal(actual.initial.ref,marker+'christmas.jpg');
assert.equal(actual.initial.labels.length,4);
assert.equal(actual.initial.saveEnabled,true);
assert.equal(actual.manual.ref,marker+'base.jpg');
assert.equal(actual.manual.selected,'1');
assert.equal(actual.noArt.saveEnabled,false);
assert.equal(actual.noArt.ref,null);
assert.equal(actual.fallback.ref,marker+'base.jpg');
assert.equal(actual.back.ref,marker+'christmas.jpg');
assert.equal(actual.invalid.saveEnabled,false);
assert.equal(actual.missingDefaultEligible,false);
assert.equal(actual.preserved,marker+'previous.jpg');
assert.equal(actual.preservedLabel,'Current scheduled artwork');
assert.equal(actual.switchedLabel,'Another 1');
assert.equal(actual.oneOffLabel,'One-off');
assert.equal(actual.oneOffCount,1);
assert.equal(actual.shots.length,1);
assert.equal(actual.shots[0].event_date,'2026-12-22');
assert.equal(actual.shots[0].schedule_artwork,marker+'christmas.jpg');
assert.match(actual.changed,/changed/);
});
