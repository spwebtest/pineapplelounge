import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const storage = readFileSync(new URL('./game-media-storage.js', import.meta.url), 'utf8')
const catalogue = readFileSync(new URL('./game-matching.js', import.meta.url), 'utf8')

function setup(folders = {}) {
  const reads = [], signed = []
  const localStorage = { getItem: () => '{"refreshToken":"test"}', setItem: () => {} }
  const ok = body => ({ok:true, json:async () => body})
  const fetch = async (url, options) => {
    // Reject writes and every endpoint outside this test's mock storage.
    assert.equal(options.method,'POST')
    if (url.includes('/auth/v1/token?')) return ok({access_token:'test',expires_at:Date.now()/1000+3600})
    assert.equal(options.headers.Authorization,'Bearer test')
    const data = JSON.parse(options.body)
    if (url.endsWith('/object/list/game-media')) {
      reads.push(data.prefix)
      const file = folders[data.prefix]
      if (file instanceof Error) throw file
      return ok(file ? [{name:file}] : [])
    }
    const file = url.split('/object/sign/game-media/')[1]
    assert.ok(file, 'only list and sign are allowed')
    assert.equal(data.expiresIn,3600)
    signed.push(file)
    return ok({signedURL:'/signed/'+file})
  }
  const context = {window:{},fetch,localStorage}
  runInNewContext(storage,context)
  runInNewContext(catalogue,context)
  return {media:context.window.PineMedia,registry:context.window.PineGameMatch,reads,signed}
}

test('a direct poster takes priority even when an alias is newer', async () => {
  const {media,reads,signed} = setup({
    'lock-in-movie/thumbnail':'1-direct.png',
    'guess-the-movie-lock-in-or-pass/thumbnail':'9-legacy.png'
  })
  const result = await media.posterMatch('lock-in-movie')
  assert.equal(result.state,'saved')
  assert.equal(result.source,'lock-in-movie')
  assert.equal(result.name,'1-direct.png')
  assert.equal(result.url,undefined)
  assert.equal(signed.length,0)
  assert.match(await media.url('lock-in-movie','thumbnail'), /1-direct\.png$/)
  assert.deepEqual(reads,['lock-in-movie/thumbnail','lock-in-movie/thumbnail'])
  assert.deepEqual(signed,['lock-in-movie/thumbnail/1-direct.png'])
})

test('legacy artwork is visible without extending the writable game folders', async () => {
  for (const [game,legacy] of [
    ['word-scramble','word-scramble-unscramble-letters-to-identify-a-word-or-phrase-existing-import-formatrules-info'],
    ['filth-or-innocent','filth-or-innocent-friday'],
    ['closest-wins','the-closest-wins'],
    ['pineapple-murder-mystery','murder-mystery'],
    ['mystery-celebrity','celebrity-guess-by-squares']
  ]) {
    const {media,reads,signed} = setup({[legacy+'/thumbnail']:'4-poster.png'})
    assert.deepEqual(Array.from(media.posterSources(game)),[game,legacy])
    const match = await media.posterMatch(game,{url:true})
    assert.equal(match.game,game)
    assert.equal(match.source,legacy)
    assert.equal(match.cue,'thumbnail')
    assert.ok(match.url.endsWith('/'+legacy+'/thumbnail/4-poster.png'))
    assert.equal((await media.status(game,'thumbnail')).state,'saved')
    assert.deepEqual(signed,[legacy+'/thumbnail/4-poster.png'])
    reads.length=0
    assert.equal((await media.artworkFiles(game,'thumbnail')).length,0)
    assert.deepEqual(reads,[game+'/thumbnail'])
  }
})

test('weekly artwork honours the umbrella folder first and supports older headings', async () => {
  const {media,registry,reads,signed} = setup({
    'umbrella-movie-monday/thumbnail':'1-current.png',
    'movie-monday/thumbnail':'2-legacy.png',
    'showdown-saturday/thumbnail':'3-poster.png',
    'transformation-thursday/thumbnail':'4-older.png'
  })
  for (const [,label] of registry.weekly()) {
    const [primary,legacy] = media.themePosterSources(label)
    assert.equal(primary,'umbrella-'+legacy)
    assert.match(legacy,/^[a-z0-9-]+$/)
  }
  assert.equal((await media.themePosterMatch('Movie Monday')).source,'umbrella-movie-monday')
  assert.deepEqual(reads,['umbrella-movie-monday/thumbnail'])
  assert.equal((await media.themePosterMatch('Transform Thursday')).source,'transformation-thursday')
  const found=await media.themePosterMatch('Showdown Saturday',{url:true})
  assert.equal(found.game,'umbrella-showdown-saturday')
  assert.equal(found.source,'showdown-saturday')
  assert.deepEqual(signed,['showdown-saturday/thumbnail/3-poster.png'])
  assert.equal((await media.posterMatch('classic-showdown')).state,'missing')
})

test('unrelated names, archived posters and separate versions cannot supply a default', async () => {
  const {media,signed} = setup({
    'guess-the-songs/thumbnail':'3-music.png',
    'lock-in-song/thumbnail':'0000000000000-archive.jpg',
    'lock-in-song/thumbnail-alternative':'2-alt.png',
    'lock-in-song/thumbnail-christmas':'1-snow.png',
    'classic-showdown/thumbnail':'.emptyFolderPlaceholder'
  })
  assert.equal((await media.posterMatch('lock-in-song',{url:true})).state,'missing')
  assert.equal((await media.posterMatch('classic-showdown')).state,'missing')
  assert.equal(signed.length,0)
  assert.equal((await media.posterMatch('lock-in-song',{cue:'thumbnail-alternative'})).name,'2-alt.png')
  assert.equal((await media.posterMatch('lock-in-song',{cue:'thumbnail-christmas'})).name,'1-snow.png')
})

test('lookup failures cannot silently replace a game poster or sign an invalid path', async () => {
  const {media,reads,signed} = setup({
    'lock-in-song/thumbnail':new Error('unavailable'),
    'guess-the-song/thumbnail':'9-alias.png',
    'classic-showdown/thumbnail':'outside/unsafe.png'
  })
  await assert.rejects(media.posterMatch('../other'))
  await assert.rejects(media.posterMatch('quiz-battle',{cue:'intro'}))
  await assert.rejects(media.themePosterMatch(''))
  await assert.rejects(media.posterMatch('lock-in-song',{url:true}),/unavailable/)
  await assert.rejects(media.posterMatch('classic-showdown',{url:true}),/Invalid poster name/)
  assert.deepEqual(reads,['lock-in-song/thumbnail','classic-showdown/thumbnail'])
  assert.equal(signed.length,0)
})

test('Who Am I? uses only the verified existing inbox illustration after a direct miss', async () => {
  const hash='f692054f478876e5abd6226a667f62054e6712f74a88f40ba10553004a22d043'
  const name=hash+'-example.PNG'
  const {media,signed,reads}=setup({'artwork-inbox':name})
  assert.equal(media.hasPosterFallback('who-am-i'),true)
  assert.equal(media.hasPosterFallback('classic-showdown'),false)
  const found=await media.posterMatch('who-am-i',{url:true})
  assert.equal(found.game,'who-am-i')
  assert.equal(found.source,'artwork-inbox')
  assert.deepEqual(reads,['who-am-i/thumbnail','artwork-inbox'])
  assert.deepEqual(signed,['artwork-inbox/'+name])
  assert.ok(found.url.endsWith('/artwork-inbox/'+name))
  assert.equal((await media.posterMatch('who-am-i',{cue:'thumbnail-christmas'})).state,'missing')
  assert.equal((await media.posterMatch('classic-showdown')).state,'missing')
  assert.equal((await media.artworkFiles('who-am-i','thumbnail')).length,0)
  assert.equal(reads.filter(id=>id==='artwork-inbox').length,1)
  const own=setup({'who-am-i/thumbnail':'1-own.png','artwork-inbox':name})
  assert.equal((await own.media.posterMatch('who-am-i')).source,'who-am-i')
  assert.deepEqual(own.reads,['who-am-i/thumbnail'])
  for (const invalid of ['other-'+name,hash+'0.png',hash+'-wrong/file.png',hash+'.html','who-am-i.png']) {
    const inbox=setup({'artwork-inbox':invalid})
    assert.equal((await inbox.media.posterMatch('who-am-i',{url:true})).state,'missing')
    assert.equal(inbox.signed.length,0)
  }
})
