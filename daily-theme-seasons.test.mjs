import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const window={}
runInNewContext(readFileSync(new URL('./daily-theme-seasons.js',import.meta.url),'utf8'),{window})
const {today,validMD,tags,validVersion,versionArt,label,matches,activeArt,cover,occasionWindow}=window.PineThemeSeasons
const theme={name:'Torso Tuesday',register:'Regular',owner_id:'one',artwork:['media:one/default.jpg']}
const photo=(tag,file)=>({...tag,art:['media:one/'+file+'.jpg']})
const row=(...versions)=>({...theme,seasonal_artwork:versions})
const inSeason=(r,date)=>matches(r,'now','',date)

test('London civil day handles midnight during summer time and GMT',()=>{
  assert.equal(today(new Date('2026-05-31T23:00:00Z')),'2026-06-01')
  assert.equal(today(new Date('2026-12-31T23:59:59Z')),'2026-12-31')
  assert.equal(today(new Date('2027-01-01T00:00:00Z')),'2027-01-01')
})

test('the four UK seasons meet without gaps and plain regular themes stay all year',()=>{
  assert.ok(matches(theme,'all-year','none'))
  assert.ok(!inSeason(theme,'2026-06-01'))
  for(const [season,first,last,next] of [
    ['spring','03-01','05-31','06-01'],['summer','06-01','08-31','09-01'],
    ['autumn','09-01','11-30','12-01'],['winter','12-01','02-29','03-01']
  ]) {
    const r={...theme,theme_season:season}
    assert.ok(inSeason(r,'2024-'+first)&&inSeason(r,'2024-'+last))
    assert.ok(!inSeason(r,'2024-'+next))
  }
})

test('existing seasonal dates infer filters, respect explicit overrides and never guess missing dates',()=>{
  const r={...theme,register:'Seasonal',season_start:'12-01',season_end:'12-25'}
  assert.ok(matches(r,'winter','christmas'))
  assert.ok(!matches({...r,theme_occasion:'none'},'winter','christmas'))
  assert.equal(tags({...theme,name:'Hogmanay'}).occasion,'new-year')
  assert.ok(inSeason(r,'2026-12-25')&&!inSeason(r,'2026-12-26'))
  const missing={...r,season_end:null}
  assert.ok(!inSeason(missing,'2026-12-24'))
  assert.match(label(tags(missing)),/Dates needed/)
  assert.ok(validMD('02-29')&&!validMD('02-30')&&!validMD('2-20'))
})

test('custom windows wrap the new year and support single dates and multiple seasons',()=>{
  const custom={occasion:'other',start:'11-28',end:'01-05'}
  assert.ok(validVersion(custom)&&!validVersion({occasion:'other'}))
  assert.ok(!validVersion({...custom,end:'02-31'}))
  const r=row(photo(custom,'winter'))
  assert.ok(matches(r,'winter','other')&&matches(r,'autumn','other'))
  for(const date of ['2026-11-28','2026-12-31','2027-01-05'])assert.ok(inSeason(r,date))
  assert.ok(!inSeason(r,'2027-01-06'))
  const one=row(photo({...custom,start:'01-25',end:'01-25'},'burns'))
  assert.ok(inSeason(one,'2027-01-25')&&!inSeason(one,'2027-01-26'))
})

test('Good Friday to Easter Monday moves annually and handles a month boundary',()=>{
  assert.deepEqual([...occasionWindow('easter',2026)],['04-03','04-06'])
  assert.deepEqual([...occasionWindow('easter',2027)],['03-26','03-29'])
  assert.deepEqual([...occasionWindow('easter',2024)],['03-29','04-01'])
  const r=row(photo({occasion:'easter'},'eggs'))
  assert.ok(matches(r,'spring','easter','2024-03-05'))
  assert.ok(inSeason(r,'2024-04-01')&&!inSeason(r,'2024-04-02'))
})

test('occasion wins over dated art then season, with deduplication and default fallback',()=>{
  const r=row(photo({season:'winter'},'snow'),photo({start:'12-15',end:'12-31'},'lights'),
    photo({occasion:'christmas'},'tree'),photo({season:'winter'},'tree'))
  assert.deepEqual(Array.from(activeArt(r,'2026-12-22'),v=>v.ref),['media:one/tree.jpg','media:one/lights.jpg','media:one/snow.jpg'])
  assert.equal(cover(r,'','','2026-12-27').ref,'media:one/lights.jpg')
  assert.equal(cover(r,'','','2027-02-15').ref,'media:one/snow.jpg')
  assert.equal(cover(r,'','','2027-05-18'),null)
  assert.equal(cover(r,'','','2027-02-29'),null)
  assert.deepEqual(r.artwork,['media:one/default.jpg'])
})

test('browse pairs season and occasion on one version and previews out of season',()=>{
  const r=row(photo({season:'summer'},'beach'),photo({occasion:'halloween'},'pumpkin'))
  assert.ok(!matches(r,'summer','halloween'))
  assert.ok(matches(r,'autumn','halloween'))
  assert.equal(cover(r,'autumn','halloween','2026-04-12').ref,'media:one/pumpkin.jpg')
  assert.ok(inSeason(r,'2026-10-31')&&!inSeason(r,'2026-11-01'))
})

test('only valid owned image references may be selected',()=>{
  const v={season:'summer',art:['media:two/other.jpg','media:one/../other.jpg','media:one/clip.MP4','media:one/','https://example.org/picture.jpg',null]}
  const r=row(v,photo({season:'unknown'},'test'),photo({occasion:'none'},'test'),null)
  assert.equal(versionArt(r).length,0)
  assert.ok(!matches(r,'summer',''))
  assert.equal(versionArt({...row(photo({season:'winter'},'snow')),owner_id:null}).length,0)
})
