import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const window={}
runInNewContext(readFileSync(new URL('./daily-theme-batch.js',import.meta.url),'utf8'),{window})
const {preview,save}=window.PineThemeBatch
const rows=(text,settings={},existing=[])=>preview(text,settings,'one',existing)
const drafts=()=>rows('Warm Wednesday\nSmile Saturday').map(x=>x.draft)

test('pasted names infer days, honour overrides and recognise headings and blank columns',()=>{
  const out=rows('\nTheme title\tWeekday\tDescription\tCaption\r\n  Warm Wednesday\r\nWeekend | Fri | Out and about | Show us your plans\nRoses\t\tYour posy\nSunday supper | Monday\n\t\t\t', {fallback:'Saturday'})
  assert.deepEqual(Array.from(out,v=>v.day),['Wednesday','Friday','Saturday','Monday'])
  assert.equal(out[1].draft.telegram_caption,'Show us your plans')
  assert.equal(out[2].draft.telegram_caption,'🍍 ROSES 🍍\n\nYour posy')
  for(const {draft:d} of out) {
    assert.equal(d.owner_id,'one')
    assert.equal(d.is_ready,false)
    assert.equal(d.type,'Photo theme')
    assert.equal(d.register,'Regular')
    assert.equal('artwork' in d,false)
  }
})
test('skip ambiguous entries and existing or repeated titles in the same register only',()=>{
  const current=[
    {owner_id:'one',name:'Self-care Sunday',register:'Regular'},
    {owner_id:'two',name:'Warm Wednesday',register:'Regular'},
    {owner_id:'one',name:'Smile Saturday',register:'Seasonal'}
  ]
  const out=rows('Self Care Sunday\nWarm Wednesday\nWARM wednesday!\nSmile Saturday\nLost\nOops | Next\nFriday and Saturday\n | Fri\nToo|Mon|long|caption|extra',{},current)
  assert.deepEqual(Array.from(out.filter(x=>x.draft),x=>x.name),['Warm Wednesday','Smile Saturday'])
  assert.ok(out.every(x=>!!x.draft!==!!x.reason))
  assert.equal(out[0].line,1)
  assert.equal(out[8].line,9)
})
test('annual windows support a whole season, a single day or dates left blank for draft',()=>{
  const settings={register:'Seasonal',category:'Lifestyle',season:'winter',occasion:'christmas',start:'12-01',end:'02-28'}
  const seasonal=override=>rows('Festive Friday',{...settings,...override})[0].draft
  const d=seasonal()
  assert.equal(d.season_start,'12-01')
  assert.equal(d.season_end,'02-28')
  assert.equal(d.theme_season,'winter')
  assert.equal(d.theme_occasion,'christmas')
  assert.equal(d.type,'Lifestyle')
  assert.equal(seasonal({start:'02-29',end:'02-29'}).season_start,'02-29')
  assert.equal(seasonal({start:'',end:''}).season_start,null)
  assert.equal(seasonal({register:'Regular'}).season_end,null)
  assert.throws(()=>seasonal({start:'02-30'}),/MM-DD/)
  assert.throws(()=>seasonal({end:''}),/MM-DD/)
  assert.throws(()=>seasonal({occasion:'unknown'}),/settings/)
  assert.throws(()=>preview('Saturday',settings,null),/Sign in/)
})
test('writes one array of confirmed drafts via POST and checks for intervening additions',async()=>{
  const batch=drafts(),calls=[]
  const db=async(path,method='GET',body)=>{
    calls.push(method)
    if(method==='GET'){
      assert.match(path,/owner_id=eq.one/)
      return [batch[0]]
    }
    assert.equal(path,'')
    assert.deepEqual(Array.from(body,x=>x.name),['Smile Saturday'])
    return body
  }
  assert.equal(await save(batch,{getUser:()=> 'one',db}),1)
  assert.deepEqual(calls,['GET','POST'])
  assert.equal(await save(batch,{getUser:()=> 'one',db:async(p,m)=>{assert.ok(!m);return batch}}),0)
})
test('changing account, invalid data and save failure never cause an automatic retry',async()=>{
  let user='one',writes=0
  const services={getUser:()=>user,db:async(path,method)=>{
    if(method){writes++;throw Error('conflict')}
    user='two'
    return []
  }}
  const batch=drafts()
  await assert.rejects(save(batch,services),/changed/)
  await assert.rejects(save(batch,services),/own library/)
  user='one'
  await assert.rejects(save([{...batch[0],is_ready:true}],services),/own library/)
  assert.equal(writes,0)
  await assert.rejects(save(batch,{...services,db:(p,m)=>m?services.db(p,m):[]}),/conflict/)
  assert.equal(writes,1)
})
