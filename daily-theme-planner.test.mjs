// Run with node --test. Calendar fixtures never contact storage or Telegram.
import test from 'node:test'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

const pageSource=fs.readFileSync(new URL('./community-planning.html',import.meta.url),'utf8');
const script=fs.readFileSync(new URL('./daily-theme-seasons.js',import.meta.url),'utf8');
const marker='media:test-user/artwork/';
const fixture={id:'tuesday',name:'Torso Tuesday',owner_id:'test-user',register:'Regular',day:'Tuesday',type:'Body confidence',description:'First',telegram_caption:'Caption',is_ready:true,
 artwork:[marker+'base.jpg',marker+'base.jpg'],variations:[{name:'Another',art:[marker+'another.jpg']}],
 seasonal_artwork:[{occasion:'christmas',art:[marker+'christmas.jpg',marker+'base.jpg','media:other/invalid.jpg']}]};
function extract(begin,end){
 const i=pageSource.indexOf(begin),j=pageSource.indexOf(end,i+1);
 assert(i>=0&&j>i,begin);
 return pageSource.slice(i,j);
}
class Element{
 constructor(){this.children=[];this.style={}}
 append(...xs){this.children.push(...xs)}
 setAttribute(k,v){this[k]=v}
 removeAttribute(k){delete this[k]}
 get selectedOptions(){return this.children.filter(o=>o.value===this.value)}
}
class Option extends Element{constructor(text,value){super();this.text=text;this.value=value}}
const source=[
 script,
 extract('const el=(tag,t)','const modes='),
 extract('function themeArtChoices(r,date)','let gamePools='),
 extract('function preview(r,date)','const filterRender=render;'),
 'preview'
].join('\n');
function edit(art,date='2026-12-22'){
 const calls=[];
 const fetch=async url=>{
  calls.push(url);
  return new Response(new Blob(['ok']),{headers:{'content-type':'image/png'}});
 };
 const context={URL:{createObjectURL:()=>'',revokeObjectURL(){}},window:{},Option,document:{createElement:()=>new Element()},
  fetch,api:'mock',key:'',token:'',expiry:Date.now()+3600000};
 const preview=vm.runInNewContext(source,context);
 const draft={...fixture,chosenArt:art};
 const panel=preview(draft,date);
 const selector=panel.children.find(x=>x['aria-label']==='Artwork for Torso Tuesday');
 return {panel,selector,draft,calls};
}

test('saved calendar editor offers seasonal artwork and keeps the scheduled choice',()=>{
 assert.match(pageSource,/<script src="daily-theme-seasons.js\?v=1"><\/script>/);
 assert.ok(pageSource.includes('preview(draft,r.date)'));
 const {draft,selector,calls}=edit(marker+'base.jpg');
 assert.equal(draft.chosenArt,marker+'base.jpg');
 assert.equal(selector.children.length,4);
 assert.equal(selector.selectedOptions[0].text,'Winter · Christmas · 2');
 assert.deepEqual(calls,['mock/storage/v1/object/authenticated/theme-media/test-user/artwork/base.jpg']);
 selector.value='0';
 selector.onchange();
 assert.equal(draft.chosenArt,marker+'christmas.jpg');
 selector.value='';
 selector.onchange();
 assert.equal(draft.chosenArt,null);
 const outside=edit(marker+'base.jpg','2026-12-29');
 assert.equal(outside.selector.children.length,3);
 assert.equal(outside.selector.selectedOptions[0].text,'Original 1');
});
test('legacy artwork, one-off uploads and library choices survive opening and switching',()=>{
 const {draft,selector,panel}=edit(marker+'previous.jpg','2026-11-30');
 assert.equal(draft.chosenArt,marker+'previous.jpg');
 assert.equal(selector.selectedOptions[0].text,'Current scheduled artwork');
 panel.selectArtwork(marker+'another.jpg','Original');
 assert.equal(selector.selectedOptions[0].text,'Another 1');
 const oneOff='data:image/jpeg;base64,YQ==';
 panel.selectArtwork(oneOff,'One-off');
 panel.selectArtwork(oneOff,'One-off');
 assert.equal(draft.chosenArt,oneOff);
 assert.equal(selector.selectedOptions[0].text,'One-off');
 assert.equal(selector.children.filter(o=>o.text==='One-off').length,1);
 assert.equal(edit(oneOff).draft.chosenArt,oneOff);
});
test('theme schedule links owners to the Hub and read-only visitors keep the calendar',()=>{
 const schedule=extract('<section id="planner"', '<section id="gamePlanner"');
 assert.equal(schedule.match(/href="daily-theme-picker.html\?plan=week"/g)?.length,1);
 assert.ok(!pageSource.includes('id="weekMode"'));
 assert.ok(!pageSource.includes('function generate()'));
 const manager=extract('const managerMode=',"if(managerMode==='games'){const central=");
 for(const readOnly of [true,false]){
  const controls={planner:{},gamePlanner:{},calendar:{}};
  const context={view:'Themes Schedule',readOnly,URLSearchParams,location:{search:'?view=themes'},$:id=>controls[id],
   gameLibrary:{},render(){controls.calendar.hidden=false}};
  vm.runInNewContext(manager+'render();',context);
  assert.equal(controls.planner.hidden,readOnly);
  assert.equal(controls.calendar.hidden,false);
  assert.equal(controls.gamePlanner.hidden,true);
 }
});
test('old generator bookmarks redirect before refreshing the calendar session',()=>{
 const redirects=[];
 const location={replace:url=>redirects.push(url)};
 vm.runInNewContext(extract("if(managerMode==='themes')location.replace(", '</script>'),{location,managerMode:'themes'});
 assert.deepEqual(redirects,['daily-theme-picker.html?plan=week']);
});
