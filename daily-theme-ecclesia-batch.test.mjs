import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

class Element {
  constructor(tag,text='',value=''){
    Object.assign(this,{tag,textContent:text,value,children:[],style:{},dataset:{}})
  }
  append(el){
    if(this.tag==='select'&&!this.children.length)this.value=el.value
    this.children.push(el)
  }
  replaceChildren(){this.children=[]}
  setAttribute(k,v){this[k]=v}
  all(){return [this,...this.children.flatMap(child=>child.all())]}
  querySelector(){return this.all().find(el=>el.dataset.ecclesiaBatch!==undefined)}
}
class Option extends Element {
  constructor(label,value){super('option',label,value)}
}
const window={}, document={createElement:tag=>new Element(tag)}
for(const file of ['daily-theme-seasons.js','daily-theme-ecclesia-batch.js']){
  runInNewContext(readFileSync(new URL('./'+file,import.meta.url),'utf8'),{window,document,Option})
}
const {preview,mount}=window.EcclesiaBatch

test('pipe and spreadsheet lists infer the day or use an override, retaining caption and settings',()=>{
  const rows=preview(
    'Title | Day | Description | Caption\r\nWinter Wednesday | Fri | Warm outfits\nCity lights\tWeekend\tShow yours\tCustom\nSunrise Sunday\nBright blue\nBeach|Any day\nWeekend views',
    {fallback:'Tuesday',category:' Photo ',season:'winter',occasion:'christmas'})
  assert.deepEqual(Array.from(rows,x=>x.draft.weekday),['Friday','Weekend','Sunday','Tuesday',null,'Weekend'])
  assert.equal(rows[0].draft.telegram_caption,'WINTER WEDNESDAY\n\nWarm outfits')
  assert.equal(rows[1].draft.telegram_caption,'Custom')
  assert.equal(preview('Flexible')[0].draft.weekday,null)
  for(const {draft:r} of rows){
    assert.equal(r.category,'Photo')
    assert.equal(r.theme_season,'winter')
    assert.equal(r.theme_occasion,'christmas')
    assert.equal(r.concept_type,'Daily theme')
    assert.equal(r.used_or_unused_status,'Unused')
    assert.equal(r.publication_status,'Draft')
    assert.ok(!('owner_id' in r))
  }
})
test('normalised duplicate names include club events, invalid weekdays and malformed rows are skipped',()=>{
  const rows=preview('Club Night\nPhoto Walk\nphoto-walk\nMonday and Tuesday\nUnknown | Someday\n | Saturday\nOne|Monday|two|three|four',
    {},[{title:'Club-night',concept_type:'Club event'}])
  assert.deepEqual(Array.from(rows.filter(r=>r.draft),r=>r.title),['Photo Walk'])
  assert.equal(rows.filter(r=>r.reason).length,6)
  assert.throws(()=>preview('Test',{season:'invented'}),/settings/)
})
function ui(){
  const container=new Element('div')
  const state={user:'editor',existing:[],writes:[],requests:[],reloads:0}
  const services={
    getUser:()=>state.user,
    db:async(path,method='GET',body)=>{
      if(method==='GET'){
        if(!/^\?select=title&order=title&limit=500&offset=\d+$/.test(path))throw Error('Unexpected read')
        const offset=Number(new URLSearchParams(path).get('offset'))
        state.requests.push(offset)
        if(state.readHook)state.readHook()
        return state.existing.slice(offset,offset+500)
      }
      if(method!=='POST'||path!=='')throw Error('Unexpected edit')
      if(state.offline)throw Error('Offline')
      state.writes.push(body)
      return state.partial?body.slice(0,1):body
    },
    reloadRows:async()=>{state.reloads++}
  }
  mount(container,services)
  mount(container,services)
  const els=container.all()
  const buttons=els.filter(el=>el.tag==='button')
  assert.equal(buttons.length,2)
  const [check,save]=buttons
  const list=els.find(el=>el.tag==='textarea'),status=els.find(el=>el.role==='status')
  list.value='Fresh Friday\nLate night\nSunday stroll'
  return {state,list,status,check,save}
}
test('preview pages through all titles and checks again before inserting one batch',async()=>{
  const {state,status,check,save}=ui()
  state.existing=Array.from({length:500},(_,n)=>({title:'Previous '+n}))
  state.existing.push({title:'Late-Night'})
  await check.onclick()
  assert.match(status.textContent,/2 new · 1 skipped/)
  assert.equal(state.writes.length,0)
  state.existing.pop()
  state.existing.push({title:'Fresh Friday'})
  await save.onclick()
  assert.deepEqual(state.requests,[0,500,0,500])
  assert.equal(state.writes.length,1)
  assert.deepEqual(Array.from(state.writes[0],x=>x.title),['Sunday stroll'])
  assert.match(status.textContent,/1 draft saved · 1 already added/)
  assert.equal(state.reloads,1)
  assert.equal(save.hidden,true)
})
test('edited input, signed-out sessions and changed accounts cannot save a stale list',async()=>{
  const {state,check,save,status,list}=ui()
  await check.onclick()
  list.oninput()
  assert.ok(save.hidden)
  await save.onclick()
  state.user=null
  await check.onclick()
  assert.match(status.textContent,/Sign in/)
  state.user='editor'
  await check.onclick()
  state.user='another'
  await save.onclick()
  assert.match(status.textContent,/Sign in/)
  await check.onclick()
  state.readHook=()=>{state.user=null}
  await save.onclick()
  assert.match(status.textContent,/Editor changed/)
  assert.equal(state.writes.length,0)
})
test('on error list survives and partial confirmation is reported without automatic retry',async()=>{
  const {state,list,check,save,status}=ui()
  const original=list.value
  await check.onclick()
  state.offline=true
  await save.onclick()
  assert.equal(original,list.value)
  assert.match(status.textContent,/Offline/)
  assert.equal(save.hidden,true)
  state.offline=false
  state.partial=true
  await check.onclick()
  await save.onclick()
  assert.match(status.textContent,/1 draft saved · 2 unconfirmed/)
  assert.equal(state.writes.length,1)
})
