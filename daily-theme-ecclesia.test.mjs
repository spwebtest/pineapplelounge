import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const window={}
for(const file of ['daily-theme-seasons.js','daily-theme-ecclesia.js']){
  runInNewContext(readFileSync(new URL('./'+file,import.meta.url),'utf8'),{window})
}
const {eligible,caption,ready,status,fits,cover}=window.EcclesiaThemes
const base={title:'Sunrise Saturday',weekday:'Saturday',concept_type:'Daily theme',publication_status:null,
  description:'Show us an early morning view.',media:[]}
const standard={type:'image/png',path:'one/standard.png'}
const xmas={type:'image/png',path:'one/santa.png',theme_occasion:'christmas'}
const winter={type:'image/png',path:'one/snow.png',theme_season:'winter'}
const done={...base,media:[standard,winter,xmas],publication_status:'Ready'}
test('previous themes are eligible, new drafts and events stay out of weekly choices',()=>{
  assert.ok(eligible(base))
  assert.ok(eligible(done))
  assert.ok(!eligible({...done,publication_status:'Draft'}))
  assert.ok(!eligible({...done,concept_type:'Club event'}))
  assert.ok(!eligible({...done,media:[]}))
  assert.ok(!ready({...done,description:' '}))
  assert.ok(status({...done,publication_status:'Draft'},'review'))
  assert.ok(status(base,'missing'))
  assert.ok(status(done,'ready'))
  assert.ok(!status(done,'draft'))
})
test('captions use the title and description unless there is a custom caption',()=>{
  assert.equal(caption(base),'SUNRISE SATURDAY\n\nShow us an early morning view.')
  assert.equal(caption({...base,telegram_caption:'A different angle'}),'A different angle')
})
test('filters pair season and occasion on the same version and select the right picture',()=>{
  assert.ok(fits(done,'all-year',''))
  assert.ok(fits(done,'winter','christmas'))
  assert.ok(!fits(done,'summer','christmas'))
  assert.equal(cover(done,'','','2026-12-22'),xmas)
  assert.equal(cover(done,'','','2027-01-11'),winter)
  assert.equal(cover(done,'','','2027-08-20'),standard)
  assert.equal(cover(done,'','christmas','2027-08-20'),xmas)
  assert.ok(!fits(done,'now','','2027-07-02'))
  assert.equal(cover(base),undefined)
})
