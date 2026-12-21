import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const window = {}
runInNewContext(readFileSync(new URL('./game-matching.js', import.meta.url), 'utf8'), {window})
const match = window.PineGameMatch
function labels(lookup, name, id) {
  return Array.from(lookup.forGame({name, id}), group => group[1])
}

test('game themes cover seven days and do not leak edits across views', () => {
  const groups = match.weekly()
  assert.equal(groups.length, 28)
  assert.equal(new Set(groups.map(g => g[0])).size, 7)
  assert.equal(new Set(groups.map(g => g[1])).size, groups.length)
  groups[0][2].length = 0
  assert.ok(match.weekly()[0][2].length)
  const lookup = match.assignments()
  assert.deepEqual(labels(lookup, 'Word Ladder'), ['Word Play Wednesday'])
  assert.ok(labels(lookup, 'Film Quiz').includes('Movie Monday'))
  assert.ok(labels(lookup, 'Film Quiz').includes('Film Friday'))
  assert.ok(labels(lookup, 'Where’s Scotty – Hot & Cold').includes('Where’s Scotty Wednesday'))
  assert.deepEqual(labels(lookup, 'Guess the Songs'), ['Tunes Tuesday'])
})

test('manual opt-outs override previous weekly assignments regardless of load order', () => {
  const rows = [
    {game_key:'guessthesong',field:'entry_classification',value:'{"kind":"game","umbrellas":[]}'},
    {game_key:'guessthesong',field:'weeklythemes',value:'["Tunes Tuesday"]'}
  ]
  for (const data of [rows, [...rows].reverse()]) {
    const lookup = match.assignments(data)
    assert.deepEqual(labels(lookup, 'Guess the Song', 'lock-in-song'), [])
    assert.deepEqual(labels(lookup, 'Guess the Songs'), ['Tunes Tuesday'])
  }
})

test('organiser additions are usable and unreadable rows are ignored', () => {
  const lookup = match.assignments([
    {game_key:'wordladder',field:'weeklythemes',value:'["Test night"]'},
    {game_key:'testnight',field:'entry_classification',value:'{"kind":"theme","day":"Tuesday","name":"Test night"}'},
    {game_key:'musicquiz',field:'weeklythemes',value:'broken'}
  ])
  assert.deepEqual(labels(lookup,'Word Play Ladder','word-ladder'), ['Test night'])
  assert.ok(labels(lookup,'Music Quiz').includes('Tunes Tuesday'))
})

test('host selection preserves the exact category, format and variant', () => {
  for (const [name, category] of match.quizzes()) {
    const host = new URL(match.route(name).href, 'https://example.test/')
    assert.equal(host.pathname, '/quiz-host.html')
    assert.equal(host.searchParams.get('category'), category)
  }
  for (const [label, page, variant] of [
    ['What’s Missing?', 'memory-game-host.html', "What's Missing?"],
    ['Guess the Movie by Squares', 'square-reveal-host.html', 'Guess the Movie'],
    ['Guess the Movie — Lock In or Pass', 'game-format-builder.html', 'Guess the Movie'],
    ['Missing Letters', 'game-format-builder.html', 'Missing Letters'],
    ['Snap It Saturday', 'telegram-creative-builder.html', 'Snap It Saturday'],
    ['What’s Next?', 'screenshot-game-host.html', "What's Next?"]
  ]) {
    const host = new URL(match.route(label).href, 'https://example.test/')
    assert.equal(host.pathname, '/' + page)
    assert.equal(host.searchParams.get('variant'), variant)
  }
  for (const [name, path] of [
    ['Classic Showdown','showdown-poll-host.html'],
    ['Word Bridge','screenshot-game-host.html'],
    ['Your Perfect Match','pineapple-match-lab.html']
  ]) {
    const dest = match.route(name)
    assert.equal(dest.href, path+'?variant='+encodeURIComponent(name))
    assert.ok(!dest.demo && !dest.sample && !dest.trial)
  }
  assert.equal(match.route('Guess the Song').kind, 'lockin')
  assert.equal(match.route('Guess the Songs').href, 'clue-round-host.html?variant=Guess%20the%20Songs')
})

test('each presentation belongs to one playable host and one saved media folder', () => {
  const shows = match.presentations()
  const groups = {}
  const files = new Map()
  const lookup = match.assignments()
  assert.equal(new Set(shows.map(s => s.id)).size, 54)
  assert.equal(new Set(shows.map(s => match.route(s.id).href)).size, 54)
  for (const show of shows) {
    const {id, title, theme} = show
    assert.match(id, /^[a-z0-9-]+$/)
    assert.equal(match.presentation(id), show)
    assert.equal(match.presentation(title), show)
    assert.ok(Object.isFrozen(show))
    assert.ok(labels(lookup, title, id).length, title)
    const route = match.route(title)
    assert.equal(match.route(id).href, route.href)
    assert.ok(!route.demo && !route.sample && !route.trial, title)
    const url = new URL(route.href, 'https://example.test/')
    if (['poll','quiz','fight','tournament','match','puzzle'].includes(theme)) {
      assert.equal(url.searchParams.get('variant'), title)
    }
    const file = '.' + url.pathname
    if (!files.has(file)) files.set(file, readFileSync(new URL(file, import.meta.url), 'utf8'))
    const html = files.get(file)
    for (const part of ['roundMedia', 'game-matching.js', 'game-media-storage.js', 'game-show-media.js', 'game-round-media.css']) {
      assert.ok(html.includes(part), title+' needs '+part)
    }
    groups[theme] = (groups[theme] || 0) + 1
  }
  assert.equal(files.size, 11)
  assert.deepEqual(groups, {poll:5,quiz:4,fight:5,tournament:7,match:5,puzzle:12,music:1,memory:5,live:3,clue:4,strategy:3})
  assert.equal(match.presentation('Not a registered game'), undefined)
  assert.equal(match.presentation('Mystery Member'), undefined)
  assert.equal(match.presentation('missing-notes'), match.presentation('The Missing Notes'))
})

test('presentation discovery lists the exact game and signs only supported files on request', async () => {
  const requests = []
  const store = {getItem:()=>JSON.stringify({refreshToken:'test'}), setItem:()=>{}}
  const mock = async (url, opts) => {
    const data = JSON.parse(opts.body)
    const response = (body) => ({ok:true, json:async()=>body})
    if (url.includes('/auth/v1/')) return response({access_token:'test', expires_at:Date.now()/1000+3600})
    requests.push([url, data])
    assert.equal(opts.headers.Authorization, 'Bearer test')
    if (url.endsWith('/object/list/game-media')) {
      if (data.prefix==='classic-showdown') return response(['intro','outro','answer-reveal','unknown'].map(name=>({name})))
      assert.equal(data.prefix,'classic-showdown/answer-reveal')
      return response([{name:'test.mp3'}])
    }
    assert.ok(url.endsWith('/object/sign/game-media/classic-showdown/answer-reveal/test.mp3'))
    return response({signedURL:'/signed/test.mp3'})
  }
  const box = {window:{}, fetch:mock, localStorage:store}
  runInNewContext(readFileSync(new URL('./game-media-storage.js',import.meta.url),'utf8'),box)
  const media = box.window.PineMedia
  await assert.rejects(media.presentationSlots('../other'))
  assert.deepEqual(Array.from(await media.presentationSlots('classic-showdown')),['intro','outro','answer-reveal'])
  assert.equal(requests.length,1)
  assert.match(await media.url('classic-showdown','answer-reveal'), /\/signed\/test\.mp3$/)
  assert.equal(requests.length,3)
})

test('prepared rounds cannot cross host families or game variants', () => {
  const movie = {game:'lockin',variant:'Guess the Movie'}
  assert.ok(match.prepared('lock-in-movie','lockin',movie))
  assert.ok(!match.prepared('lock-in-song','lockin',movie))
  assert.ok(!match.prepared('guess-the-movie-by-squares','square',movie))
  assert.ok(match.prepared('whats-missing','memory',{game:'memory',variant:'What’s Missing?'}))
  assert.ok(!match.prepared('whats-missing','memory',{game:'memory',variant:'Memory Mayhem'}))
})

test('weekly titles and media folder IDs open the same game-specific host', () => {
  const hosts = {
    'clue-round-host.html': ['Who Am I?', 'Zoom In!', 'Guess the Songs', 'Rewind Friday'],
    'live-round-host.html': ['Mr & Mrs', 'Blind Ranking', 'Saturday Survival'],
    'telegram-poll-builder.html': ['Flirt or Divert', 'Real or Ridiculous?', 'Filth or Innocent?'],
    'strategy-engine-host.html': ['The Bluff', 'Pineapple Connections', 'What Happens Next'],
    'memory-game-host.html': ['Memory Chain', 'Double Trouble'],
    'screenshot-game-host.html': ['Say What You See', 'Pineapple Puzzles', 'Odd One Out', 'Pineapple Countdown'],
    'telegram-creative-builder.html': ['Describe It', 'One Word', 'The Forbidden Word', 'Truth or Dare',
      'Member Takeover', 'Saturday Scavenger Hunt', 'Wrong ’Un Sunday', 'Wrong ’Un / What a Wrong ’Un / Wrong ’Un Monday']
  }
  const engines = {'The Bluff':'bluff', 'Pineapple Connections':'connections', 'What Happens Next':'prediction'}
  const seen = new Set()
  for (const [host, names] of Object.entries(hosts)) {
    for (const name of names) {
      const dest = match.route(name)
      const id = name.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')
      assert.equal(match.route(id).href, dest.href, name)
      assert.ok(labels(match.assignments(),name,id).length, name)
      const url = new URL(dest.href, 'https://example.test/')
      assert.equal(url.pathname, '/' + host)
      assert.equal(Boolean(dest.draft), name.startsWith('Wrong ’Un'))
      assert.equal(Boolean(dest.poll), host === 'telegram-poll-builder.html')
      if (engines[name]) assert.equal(url.searchParams.get('engine'), engines[name])
      if (!engines[name] || engines[name] === 'prediction') assert.equal(url.searchParams.get('variant'), name)
      seen.add(url.href)
    }
  }
  assert.equal(seen.size, 27)
})

test('new puzzle and memory presets keep prepared rounds separate', () => {
  for (const [id, kind, variant] of [
    ['double-trouble','memory','Double Trouble'], ['memory-chain','memory','Memory Chain'],
    ['odd-one-out','screenshot','Odd One Out'], ['pineapple-countdown','screenshot','Pineapple Countdown']
  ]) {
    assert.equal(match.route(id).kind,kind)
    assert.ok(match.prepared(id,kind,{game:kind,variant}))
    assert.ok(!match.prepared(id,kind,{game:kind,variant:'Memory Mayhem'}))
  }
})
