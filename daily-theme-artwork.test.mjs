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
