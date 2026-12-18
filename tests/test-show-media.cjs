// Dependency-free lifecycle test; media and DOM are mocked, not a browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
class El {
  constructor(tag){this.tag=tag;this.children=[];this.style={};this.attrs={};this.handlers={};this.paused=true;this.volume=1;this.textContent='';}
  append(...items){for(const x of items){x.parent=this;this.children.push(x);}}
  prepend(x){x.parent=this;this.children.unshift(x);}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this[k];}
  addEventListener(k,f){this.handlers[k]=f;}
  focus(){document.activeElement=this;}
  pause(){this.paused=true;}
  load(){}
  play(){this.paused=false;return Promise.resolve();}
  set innerHTML(s){if(s.includes('data-status')){const p=new El('p');p.attrs['data-status']='';this.append(p);}}
  querySelectorAll(sel){const tags=sel.split(',').map(x=>x.trim().split('[')[0]);return this.children.flatMap(c=>[...(tags.includes(c.tag)||sel==='[data-status]'&&'data-status'in c.attrs?[c]:[]),...c.querySelectorAll(sel)]);}
  querySelector(s){return this.querySelectorAll(s)[0];}
}
const document={body:new El('body'),createElement:t=>new El(t)};
const window={addEventListener(){}};let mode='full',calls=0,enters=0;
window.PineMedia={status:async(g,k)=>{calls++;return {state:mode==='missing'?'missing':['intro','closing-video','background'].includes(k)?'saved':'missing'};},url:async(g,k)=>k};
const memory={};const localStorage={getItem:k=>memory[k],setItem:(k,v)=>memory[k]=v};
const candidates=[path.join(__dirname,'game-show-media.js'),path.join(__dirname,'../game-show-media.js')];
vm.runInNewContext(fs.readFileSync(candidates.find(fs.existsSync),'utf8'),{document,window,localStorage,Audio:class extends El{constructor(){super('audio')}},Image:class extends El{constructor(){super('img')}},setTimeout,clearTimeout,performance,requestAnimationFrame:f=>setTimeout(()=>f(performance.now()),1),cancelAnimationFrame:clearTimeout});
const host=new El('section');const show=window.PineShow({game:'test',title:'Test',host,enter:()=>enters++,winners:()=> 'Winner'});
const button=(label,root=host)=>root.querySelectorAll('button').find(b=>b.textContent===label);
const overlay=()=>document.body.children.find(x=>x.className==='pine-show-overlay');
(async()=>{
  button('Play opening intro').onclick();assert(!overlay());
  await Promise.all([button('Check saved media').onclick(),button('Check saved media').onclick()]);assert.equal(calls,9);
  button('Preview intro').onclick();let v=overlay().querySelector('video');v.onended();assert.equal(enters,0);assert(overlay());button('Close preview',overlay()).onclick();assert(!overlay());assert(v.paused);
  button('Play opening intro').onclick();v=overlay().querySelector('video');const ended=v.onended;ended();ended();assert.equal(enters,1);assert(!overlay());
  button('Closing screen').onclick();assert.equal(overlay().querySelector('video').src,'closing-video');button('Continue / skip',overlay()).onclick();assert.equal(enters,2);
  mode='missing';await button('Check saved media').onclick();button('Play opening intro').onclick();assert(overlay());button('Cancel',overlay()).onclick();assert.equal(enters,2);
  mode='full';await button('Check saved media').onclick();button('Play opening intro').onclick();v=overlay().querySelector('video');v.onerror();assert(!overlay().querySelector('video'));assert(overlay().querySelectorAll('p').some(p=>p.textContent.includes('No media assigned')));show.stop();assert(!overlay());assert.equal(enters,2);
  const inputs=host.querySelectorAll('input');inputs[0].value='.6';inputs[0].oninput();assert.equal(JSON.parse(memory['pineapple.show.settings.v2.test']).volume,.6);
  console.log('PASS mocked lifecycle: check deduplication, preview, natural end, stale callbacks, closing video, skip, cancel, missing/broken media, stop, settings');
})().catch(e=>{console.error(e);process.exitCode=1;});
