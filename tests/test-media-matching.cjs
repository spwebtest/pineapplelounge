// No account, Telegram or external storage. Exercise current files in isolation.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
const html=read('game-media-lab.html');
const fixture={window:{}};
vm.runInNewContext(html.match(/<script id="pine-media-match">([\s\S]+?)<\/script>/)[1],fixture);
const api=fixture.window.PineGameMatch;
const locks=['Mystery Monday','Mystery Member','Guess the Movie','Guess the Song','Guess the Celebrity','Where’s Scotty?','Custom Lock-In'];
const games=['mystery-monday','mystery-member','movie','song','celebrity','scotty','custom'];
for(const [i,part] of games.entries()){
 const id='lock-in-'+part,r=api.route(id);
 assert.equal(r.href,'game-format-builder.html?variant='+encodeURIComponent(locks[i]));
 assert.equal(!!r.bank,![1,6].includes(i));
 if(r.bank)assert.equal(r.bank,'bot-lock-in.html?host=manual&game='+id);
 for(const [j,variant] of locks.entries()){
  assert.equal(api.prepared(id,r.kind,{game:'lockin',variant}),i===j);
  assert.equal(api.prepared(id,r.kind,{game:'square',variant}),false);
 }
}
for(const [alias,canonical] of Object.entries({
 'guess-the-movie-lock-in-or-pass':'lock-in-movie','celebrity-lock-in':'lock-in-celebrity',
 'wheres-scotty-lock-in':'lock-in-scotty','the-polo-game-kiss-or-miss':'polo-game',
 'crack-the-code':'code-cracker','horse-racing-sweepstake':'horse-race'
}))assert.equal(api.route(alias).href,api.route(canonical).href);
assert.equal(api.route('guess-the-songs').href,undefined);
assert.equal(api.route('family-fortunes-friday').href,'pineapple-fortunes.html');
assert.equal(api.route('catchphrase').href,'pineapple-catchphrase.html');
assert.equal(api.route('mystery-celebrity').href,'square-reveal-host.html?variant=Mystery%20Celebrity');
assert.equal(api.route('wheres-scotty-wednesday').href,undefined);
assert.equal(api.route('wheres-scotty-hot-or-cold').href,'wheres-scotty-hot-cold.html');
assert.equal(api.route('guess-the-movie-by-squares').href,'square-reveal-host.html?variant=Guess%20the%20Movie');
assert.equal(api.prepared('guess-the-movie-by-squares','square',{game:'square',variant:'Guess the Movie'}),true);
assert.equal(api.prepared('guess-the-movie-by-squares','square',{game:'square',variant:'Mystery Celebrity'}),false);
assert.equal(api.prepared('square-reveal','square',{game:'square',variant:"Where's Scotty"}),true);
assert.equal(api.prepared('lock-in-scotty','lockin',{game:'lockin',variant:"Where's Scotty"}),true);
assert.equal(api.prepared('word-scramble','wordplay',{game:'wordplay',variant:'Missing Letters'}),false);
assert.equal(api.prepared('memory-mayhem','memory',{game:'memory',variant:'Memory Mayhem'}),true);
assert.equal(api.prepared('pineapple-fortunes','fortunes',{game:'fortunes'}),true);
for(const name of ['Your Perfect Match','Sisters from Another Mister','Brothers from Another Mother','Opposites Attract','My Nemesis']){
 const r=api.route(name.toLowerCase().replaceAll(' ','-'));
 assert.equal(r.href,'pineapple-match-lab.html?variant='+encodeURIComponent(name));
 assert.equal(r.demo,true);
}
assert.equal(api.route('lock-in-mystery-member').alternative,'pineapple-match-lab.html?variant=Mystery%20Member');
console.log('PASS mapped Lock In, Square Reveal, Match Lab, Word Play, Memory, Fortunes and legacy aliases');

for(const [id,kind] of [['wheel-of-misfortune','wheel'],['deal-or-no-deal','deal'],['noel-or-no-noel','noel'],['polo-game','polo']]){
 const r=api.route(id);
 assert.equal(r.kind,kind);
 assert.equal(r.setup,true);
 assert.equal(api.prepared(id,r.kind,{game:kind}),true);
 assert.equal(api.prepared(id,r.kind,{game:'lockin'}),false);
}
for(const variant of ['Rebus Riddles','Emoji Decoder','Numbers & Letters','Word Bridge',"What's Next?",'Drop a Letter','Vowel Vanish','Maths Mayhem']){
 const id=variant.toLowerCase().replaceAll("'",'').replace(/[^a-z0-9]+/g,'-').replace(/-$/,'');
 const r=api.route(id);
 assert.equal(r.href,'screenshot-game-host.html?variant='+encodeURIComponent(variant));
 assert.equal(r.kind,'screenshot');
 assert.equal(api.prepared(id,r.kind,{game:'screenshot',variant}),true);
 assert.equal(api.prepared(id,r.kind,{game:'screenshot',variant:'Wrong'}),false);
}
console.log('PASS all eight puzzle variants and four setup-only hosts');
const queries=[],links=[];
const byPrefix={
 'lock-in-movie/thumbnail':'1710000000000-old.png',
 'guess-the-movie-lock-in-or-pass/thumbnail':'1790000000000-new.png',
 'guess-the-movie-lock-in-or-pass/thumbnail-alternative':'1791000000000-alternative.png',
 'celebrity-lock-in/thumbnail':'0000000000000-archive.png',
 'family-fortunes/thumbnail':'1710000000000-family.png',
 'wheres-scotty-hot-and-cold/thumbnail':'1710000000000-hot.png',
 'wheres-scotty-lock-in/thumbnail':'1710000000000-lock.png'
};
const fetch=async (url,opts)=>{
 const reply=obj=>({ok:true,json:async()=>obj});
 if(url.includes('/auth/v1/token?'))return reply({refresh_token:'fixture',access_token:'test',expires_at:Date.now()/1000+3600});
 if(url.endsWith('/object/list/game-media')){
  const {prefix}=JSON.parse(opts.body);queries.push(prefix);
  return reply(byPrefix[prefix]?[{name:byPrefix[prefix]}]:[]);
 }
 if(url.includes('/object/sign/game-media/')){
  links.push(url.split('/game-media/')[1]);return reply({signedURL:'/fixture'});
 }
 assert.fail('Unexpected write or storage call');
};
const context={window:{},localStorage:{getItem:()=>'{"refreshToken":"fixture"}',setItem(){}},fetch};
vm.runInNewContext(read('game-media-storage.js'),context);
const media=context.window.PineMedia;
(async()=>{
 for(const [id,file] of [['lock-in-movie','1790000000000-new.png'],['pineapple-fortunes','1710000000000-family.png'],
  ['lock-in-scotty','1710000000000-lock.png'],['wheres-scotty-hot-cold','1710000000000-hot.png']]){
  assert.equal((await media.status(id,'thumbnail')).name,file);
  await media.url(id,'thumbnail');assert.ok(links.at(-1).endsWith('/'+file));
 }
 assert.equal((await media.status('lock-in-celebrity','thumbnail')).state,'missing');
 assert.equal((await media.status('lock-in-movie','thumbnail-alternative')).name,'1791000000000-alternative.png');
 assert.equal((await media.status('lock-in-song','thumbnail')).state,'missing');
 assert.ok(!queries.some(x=>x.startsWith('guess-the-songs/')));
 queries.length=0;
 for(const cue of ['intro','header','header-christmas','background'])await media.status('lock-in-movie',cue);
 assert.deepEqual(queries,['lock-in-movie/intro','lock-in-movie/header','lock-in-movie/header-christmas','lock-in-movie/background']);
 // Management operations on a folder must retain their previous scope.
 queries.length=0;
 await media.artworkFiles('lock-in-movie','thumbnail');
 assert.deepEqual(queries,['lock-in-movie/thumbnail']);
 console.log('PASS original and alternative poster reads, category isolation, archive exclusion and unchanged assignment boundaries');
})().catch(e=>{console.error(e);process.exitCode=1});
