import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const window={}
const script=readFileSync(new URL('./daily-theme-artwork.js',import.meta.url),'utf8')
runInNewContext(script,{window})
const {queue}=window.PineThemeArt
const row=(id,name,register='Regular',owner_id='one')=>({id,name,register,owner_id,artwork:[],variations:[]})
const file=(name,id='image')=>({id,name})
const hash='a'.repeat(64)

test('precise title suggestions keep same-named collections separate and never preselect',()=>{
 const themes=[row(1,'Title Friday'),row(2,'Title Friday','Adults-only'),row(3,'Title Friday','Regular','two')]
 const [x]=queue('one',themes,[file(hash+'-Title_Friday.png')],[])
 assert.deepEqual(Array.from(x.candidates,t=>t.id),[1,2])
 assert.equal(x.linked.size,0)
 assert.equal(x.local,false)
 assert.equal(x.path,'daily-theme-artwork/'+hash+'-Title_Friday.png')
 assert.equal(queue('one',themes,[file('My Title Friday.png')],[])[0].candidates.length,0)
 assert.ok(themes.every(t=>t.artwork.length===0))
})

test('saved originals, matching resized copies and variants share one review card',()=>{
 const [original,copy,title]=['235aee4b1896b579462f','be19ba6662c8ad99534c','Sunday Confessions']
 const user=row(1,title),other=row(2,title,'Regular','two')
 const name=original.padEnd(64,'b')+'.png'
 const reduced=copy.padEnd(64,'c')+'-picture.png.jpg'
 user.variations=[{art:['media:one/artwork/1/'+name+'.jpg']}]
 other.artwork=['media:two/unassigned/loose/'+reduced]
 const results=queue('one',[user,other],[file(name)],[file(reduced)])
 assert.equal(results.length,1)
 const [x]=results
 assert.equal(x.entry.name,reduced)
 assert.equal(x.copies,2)
 assert.equal(x.local,true)
 assert.equal(x.candidates[0].name,title)
 assert.deepEqual([...x.linked],[1])
})

test('unrelated uploads stay separate, even with similar filenames',()=>{
 const loose=[file(hash+'-IMG_0040.jpg'),file('b'.repeat(64)+'-IMG_0040.jpg'),file(hash+'-other.jpg')]
 const skip=[file('preview.mp4'),file('folder/picture.png'),file('no-id.png',null)]
 const results=queue('one',[],skip,loose)
 assert.equal(results.length,2)
 assert.ok(results.every(x=>x.local&&x.path.startsWith('one/unassigned/loose/')))
 assert.ok(results.some(x=>x.copies===2))
})

const {stage,regularPhoto,ruleChoices}=window.PineThemeArt
const complete=(changes={})=>({...row(1,'Mono Monday'),day:'Monday',description:'Black and white',telegram_caption:'Black and white',is_ready:true,artwork:['media:one/artwork/test.jpg'],...changes})
test('review stages separate missing, incomplete, pending and approved themes',()=>{
 assert.equal(stage(complete({artwork:[]})),'missing')
 assert.equal(stage(complete({artwork:['media:two/artwork/other.jpg']})),'missing')
 assert.equal(stage(complete({telegram_caption:'  '})),'details')
 assert.equal(stage(complete({is_ready:false})),'review')
 assert.equal(stage(complete({artwork:[],variations:[{art:['media:one/variants/photo.png']}]})),'ready')
 assert.equal(stage(complete({register:'Seasonal',season_start:'02-30',season_end:'03-20'})),'details')
 assert.equal(stage(complete({register:'Seasonal',season_start:'12-01',season_end:'02-28'})),'ready')
})
test('automatic weekday choices keep draft, social and fixed-date entries out of rotation',()=>{
 const rows=[complete(),complete({id:2,is_ready:false}),complete({id:3,type:'Social / mixed format'}),complete({id:4,day:'Sunday'}),complete({id:5,register:'Adults-only'}),complete({id:6,register:'Seasonal',season_start:'12-25',season_end:'12-25'}),complete({id:7,register:'Seasonal',season_start:'12-01',season_end:'12-25'})]
 assert.deepEqual(rows.filter(r=>regularPhoto(r,'Monday')).map(r=>r.id),[1])
 assert.deepEqual(Array.from(ruleChoices(rows,'one','Monday',false),r=>r.id),[1,7])
 assert.deepEqual(Array.from(ruleChoices(rows,'one','Monday',true),r=>r.id),[1,5,7])
 assert.equal(ruleChoices(rows,'two','Monday',true).length,0)
})
test('a titled poster cannot silently cross days or substitute a similar title',()=>{
 const [x]=queue('one',[row(1,'Throwback Thursday')],[],[file('2f07ec2943f3dcf06d80'.padEnd(64,'a')+'-image.jpg')])
 assert.equal(x.label,'Throwback Sunday')
 assert.equal(x.identified,true)
 assert.equal(x.candidates.length,0)
 assert.equal(x.linked.size,0)
})
