// Batch assignment test using fake DOM and storage; no real uploads.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
class El{
  constructor(tag){this.tag=tag;this.children=[];this.style={};this.value='';this.disabled=false;this.checked=false;this.files=[];this.textContent='';}
  append(...nodes){this.children.push(...nodes);}
  add(o){this.children.push(o);if(!this.value)this.value=o.value;}
  setAttribute(){}
  all(tag){return this.children.flatMap(c=>typeof c==='object'?[...(c.tag===tag?[c]:[]),...(c.all?.(tag)||[])]:[]);}
}
const root=new El('section');
const document={getElementById:id=>id==='savedMediaPanel'?root:null,createElement:t=>new El(t),createTextNode:t=>t};
const uploaded=[],rows=new Map([['polo-game','saved']]);let failures=false;
const PineMedia={status:async(g)=>({state:rows.get(g)||'missing'}),upload:async(g,c,f)=>{if(failures&&g==='pineapple-fortunes')throw Error('Fixture failure');uploaded.push([g,c,f.name]);rows.set(g,'saved');}};
const window={PineMedia};
const candidates=[path.join(__dirname,'game-component-assignments.js'),path.join(__dirname,'../game-component-assignments.js')];
vm.runInNewContext(fs.readFileSync(candidates.find(fs.existsSync),'utf8'),{document,window,PineMedia,Option:class{constructor(text,value){this.text=text;this.value=value;}}});
const [file,...checks]=root.all('input'),select=root.all('select')[0],button=root.all('button')[0],status=root.all('p').at(-1);
(async()=>{
 await button.onclick();assert.match(status.textContent,/Choose a file/);
 select.value='closing-video';select.onchange();file.files=[{name:'outro.mp4',size:500}];checks.forEach(c=>c.checked=true);
 failures=true;
 await button.onclick();
 assert.deepEqual(uploaded,[['pineapple-catchphrase','closing-video','outro.mp4']]);
 assert.match(status.textContent,/existing assignment retained/);assert.match(status.textContent,/Catchphrase: saved/);assert.match(status.textContent,/Fixture failure/);
 assert.equal(button.disabled,false);failures=false;
 await button.onclick();assert.deepEqual(uploaded,[['pineapple-catchphrase','closing-video','outro.mp4'],['pineapple-fortunes','closing-video','outro.mp4']]);
 file.files=[{name:'bad.exe',size:1}];await button.onclick();assert.match(status.textContent,/supported file/);
 console.log('PASS batch mock: existing kept, selected games, partial error, retry, unsupported file');
})().catch(e=>{console.error(e);process.exitCode=1;});
