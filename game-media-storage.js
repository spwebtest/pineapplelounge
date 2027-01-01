window.PineMedia=(()=>{const api='https://gbmsovbnvokdqxvihyek.supabase.co',key='sb_publishable_atO5ihbyjaeLXHfHbAIY0w_a3RNnMsl',sessionKey='pineapple.community.auth.v1';let auth,pending;async function session(){if(auth&&auth.expires_at>Date.now()/1000+60)return auth;if(pending)return pending;pending=(async()=>{const saved=JSON.parse(localStorage.getItem(sessionKey)||'null');if(!saved?.refreshToken)throw Error('Sign in to your Pineapple account first.');const res=await fetch(api+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:saved.refreshToken})});if(!res.ok)throw Error('Sign in again to your Pineapple account.');auth=await res.json();localStorage.setItem(sessionKey,JSON.stringify({refreshToken:auth.refresh_token}));return auth})();try{return await pending}finally{pending=null}}async function request(path,options={}){const a=await session();const res=await fetch(api+'/storage/v1/'+path,{...options,headers:{apikey:key,Authorization:'Bearer '+a.access_token,...options.headers}});if(!res.ok)throw Error('Storage request failed ('+res.status+').');return res.json()}const standardSlots=[["header","Game header","image"],["opening-poster","Opening poster","image"],["intro","Opening intro","video"],["outro","Closing video","video"],["answer-reveal","Answer reveal","audio"],["welcome-voice","Welcome voiceover","audio"],["background","Background music","audio"],["ambience","Background ambience","audio"],["round-intro","Round introduction","video"],["round-transition","Round transition","video"],["correct-answer","Correct answer","audio"],["wrong-answer","Wrong answer","audio"],["countdown","Countdown","audio"],["elimination","Elimination sound","audio"],["elimination-video","Elimination video","video"],["bonus-intro","Bonus round intro","video"],["final-intro","Final round intro","video"],["winner-video","Winner celebration","video"],["victory-music","Victory music","audio"],["closing-announcer","Closing speech","audio"],["closing-poster","Closing poster","image"]];function prefix(game,cue){if(/^[a-z0-9-]+$/.test(game)&&standardSlots.some(x=>x[0]===cue))return game+'/'+cue;if(game==='horse-race'&&/^live-comment-(0[1-9]|1[0-9]|20)$/.test(cue))return game+'/'+cue;if(game==='horse-race'&&(/^((winner|second|third)-horse-(0[1-9]|1[0-2])|winner-announcer|closing-announcer)$/.test(cue)))return game+'/'+cue;if(game==='horse-race'&&['meet-announcer','meet-music'].includes(cue))return game+'/'+cue;if(game==='horse-race'&&["broadcast-backing","broadcast-spotlight","broadcast-halfway","broadcast-final","broadcast-victory","victory-music","final-music","crowd-roar","voice-opening","voice-start","voice-lead","voice-chase","voice-back","voice-middle","voice-final","voice-finish","voice-horse-01","voice-horse-02","voice-horse-03","voice-horse-04","voice-horse-05","voice-horse-06","voice-horse-07","voice-horse-08","voice-horse-09","voice-horse-10","voice-horse-11","voice-horse-12","voice-course-park","voice-course-bog","voice-course-hill","voice-course-night","voice-course-dust","voice-course-twist"].includes(cue))return game+'/'+cue;if(game==='horse-race'&&/^horse-avatar-(0[1-9]|1[0-2])$/.test(cue))return game+'/'+cue;if(game==='horse-race'&&/^course-music-(park|bog|hill|night|dust|twist)$/.test(cue))return game+'/'+cue;if(game==='horse-race'&&/^course-video-(park|bog|hill|night|dust|twist)$/.test(cue))return game+'/'+cue;if(game==='horse-race'&&/^course-bg-(park|bog|hill|night|dust|twist)$/.test(cue))return game+'/'+cue;if(game==='horse-race'&&['intro','background','ambience','bell','hoof','fanfare','cheering','course-park','course-bog','course-hill','course-night','course-dust','course-twist'].includes(cue))return game+'/'+cue;if(['thumbnail','thumbnail-christmas','thumbnail-alternative','demo'].includes(cue)&&/^[a-z0-9-]+$/.test(game))return game+'/'+cue;if(cue==='header-christmas'&&/^(lock-in-(mystery-monday|mystery-member|movie|song|celebrity|scotty|custom)|word-scramble|missing-letters|memory-mayhem|whats-missing|spot-the-difference|word-ladder|wordle)$/.test(game))return game+'/'+cue;if(/^(word-scramble|missing-letters|memory-mayhem|whats-missing|spot-the-difference|word-ladder|wordle|code-cracker|polo-game|versus-game|pineapple-fortunes|pineapple-catchphrase|the-missing-notes|horse-race|wheres-scotty-hot-cold|who-am-i|roll-the-dice|transformation-thursday|pineapple-match|pineapple-wheel|insult-generator|deal-or-no-deal-battle)$/.test(game)&&cue==='header')return game+'/'+cue;if(/^lock-in-(mystery-monday|mystery-member|movie|song|celebrity|scotty|custom)$/.test(game)&&cue==='header')return game+'/'+cue;if(["deal-or-no-deal","deal-or-no-deal-chaos","noel-or-no-noel","noel-or-no-noel-chaos"].includes(game)&&['intro','background','box-selected','box-suspense','blue-reveal','red-reveal'].includes(cue))return game+'/'+cue;if(game!=='wheel-of-misfortune'||!['intro','cheering','spin','elimination','winner','background','intro-music','golden-pass','taking-out','elimination-power','back-in-game','final-two','closing'].includes(cue))throw Error('Unsupported media assignment');return game+'/'+cue}const posterAliases={'wheres-scotty-hot-cold':['wheres-scotty-hot-cold','wheres-scotty-hot-and-cold','wheres-scotty-hot-or-cold'],'lock-in-scotty':['lock-in-scotty','wheres-scotty-lock-in','wheres-scotty'],'saturday-sweepstake':['saturday-sweepstake','sweepstake-saturday'],'polo-game':['polo-game','the-polo-game-kiss-or-miss','polo-kiss-or-miss','the-polo-game'],'the-missing-notes':['the-missing-notes','missing-notes'],'horse-race':['horse-race','pineapple-horse-racing'],'pineapple-catchphrase':['pineapple-catchphrase','catchphrase']};function posterIds(game,cue){if(!['thumbnail','thumbnail-christmas','thumbnail-alternative'].includes(cue))return [game];return Object.values(posterAliases).find(ids=>ids.includes(game))||[game]}
// Additional aliases for poster display only. Keep upload, archive and removal
// scoped exactly as before, even if different folders share an illustration.
const readGroups=[
 ['lock-in-movie','guess-the-movie-lock-in-or-pass'],['lock-in-song','guess-the-song'],
 ['lock-in-celebrity','celebrity-lock-in','guess-the-celebrity'],['lock-in-custom','custom-lock-in'],
 ['pineapple-fortunes','pineapple-fortune','family-fortunes'],
 ['horse-race','horse-racing-sweepstake'],['code-cracker','crack-the-code']
];
const legacyPosters={
 'word-scramble':'word-scramble-unscramble-letters-to-identify-a-word-or-phrase-existing-import-formatrules-info',
 'filth-or-innocent':'filth-or-innocent-friday',
 'closest-wins':'the-closest-wins',
 'pineapple-murder-mystery':'murder-mystery',
 'mystery-celebrity':'celebrity-guess-by-squares'
};
const posterCues=new Set(['thumbnail','thumbnail-alternative','thumbnail-christmas']);
function posterSources(game,cue='thumbnail'){
 if(!posterCues.has(cue))return [game];
 const previous=posterIds(game,cue);
 const related=readGroups.find(group=>group.some(id=>previous.includes(id)))||[];
 const legacy=Object.hasOwn(legacyPosters,game)?[legacyPosters[game]]:[];
 return [...new Set([game,...previous,...related,...legacy])];
}
// Only weekly game headings live here. Daily photo themes have their own store.
function themePosterSources(label){
 const slug=String(label||'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 if(!slug)return [];
 const legacy=slug==='mystery-monday'?['lock-in-mystery-monday']:slug==='transform-thursday'?['transformation-thursday']:[];
 return ['umbrella-'+slug,slug,...legacy];
}
// Look in each exact folder in preference order. An older direct assignment
// wins over a newer alias. Never use this list to select a write or removal.
async function readPoster(sources,{cue='thumbnail',url=false}={}){
 const game=sources[0];
 if(!posterCues.has(cue)||!game||!/^[a-z0-9-]+$/.test(game))throw Error('Invalid poster lookup');
 for(const source of sources){
   const folder=prefix(source,cue);
   const files=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({prefix:folder,limit:1,sortBy:{column:'name',order:'desc'}})});
   const name=files[0]?.name;
   if(!name||name.startsWith('0000000000000-')||name==='.emptyFolderPlaceholder')continue;
   if(name.includes('/')||name==='.'||name==='..')throw Error('Invalid poster name');
   const match={state:'saved',game,source,cue,name};
   if(url){
    const result=await request('object/sign/game-media/'+folder+'/'+encodeURIComponent(name),{
     method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expiresIn:3600})});
    if(!result.signedURL)throw Error('Poster unavailable');
    match.url=api+'/storage/v1'+result.signedURL;
   }
   return match;
 }
 return {state:'missing',game,source:null,cue,name:null};
}
// Verified existing artwork in the shared game inbox. Never search by title
// or use an arbitrary inbox file, and never move it to an assigned folder.
const inboxPosters={
 'who-am-i':'f692054f478876e5abd6226a667f62054e6712f74a88f40ba10553004a22d043'
};
function hasPosterFallback(game){
 return Object.hasOwn(inboxPosters,game)||posterSources(game).length>1;
}
async function inboxList(library='artwork-inbox',search=''){
 const all=[];
 for(let offset=0;;offset+=100){
   const body={prefix:library,limit:100,offset,sortBy:{column:'name',order:'asc'}};
   if(search)body.search=search;
   const rows=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   all.push(...rows);
   if(rows.length<100)return all;
 }
}
async function inboxUrl(name,library='artwork-inbox'){
 const r=await request('object/sign/game-media/'+library+'/'+encodeURIComponent(name),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expiresIn:3600})});
 if(!r.signedURL)throw Error('Inbox artwork unavailable');
 return api+'/storage/v1'+r.signedURL;
}
async function posterMatch(game,options){
 const result=await readPoster(posterSources(game),options);
 if(result.state==='saved'||result.cue!=='thumbnail'||!Object.hasOwn(inboxPosters,game))return result;
 const hash=inboxPosters[game],source='artwork-inbox';
 const rows=await inboxList(source,hash);
 const row=rows.find(({name})=>name?.startsWith(hash)&&/^(?:-[a-z0-9-]+)?[.]png$/i.test(name.slice(hash.length)));
 if(!row)return result;
 const match={...result,state:'saved',source,name:row.name};
 if(options?.url)match.url=await inboxUrl(row.name,source);
 return match;
}
async function themePosterMatch(label,options){
 return readPoster(themePosterSources(label),options);
}
return {posterSources,themePosterSources,posterMatch,themePosterMatch,hasPosterFallback,
standardSlots:standardSlots.map(x=>Object.freeze([...x])),async audioLibraryUpload(file,category,label){if(!['effects','music','voices'].includes(category)||file.size>52428800)throw Error('Invalid audio or size');let ext=/\.wav$/i.test(file.name)?'wav':/\.(m4a|mp4)$/i.test(file.name)?'m4a':/\.mp3$/i.test(file.name)?'mp3':null;if(!ext)throw Error('Choose MP3, WAV or M4A');let name=Date.now()+'-'+crypto.randomUUID()+'-'+label.replace(/[^a-zA-Z0-9 _.-]/g,'_').slice(0,100)+'.'+ext;await request('object/game-media/audio-library/'+category+'/'+name,{method:'POST',headers:{'Content-Type':{wav:'audio/wav',m4a:'audio/mp4',mp3:'audio/mpeg'}[ext]},body:file});return name},async audioLibraryList(category){if(!['effects','music','voices'].includes(category))throw Error('Invalid category');let all=[];for(let offset=0;;offset+=100){let rows=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:'audio-library/'+category,limit:100,offset,sortBy:{column:'name',order:'desc'}})});all.push(...rows);if(rows.length<100)return all}},async audioLibraryUrl(category,name){if(!['effects','music','voices'].includes(category)||name.includes('/'))throw Error('Invalid audio');let r=await request('object/sign/game-media/audio-library/'+category+'/'+encodeURIComponent(name),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expiresIn:3600})});return api+'/storage/v1'+r.signedURL},async gifUpload(file){if(file.type!=='image/gif'||file.size>52428800)throw Error('Choose a GIF under 50 MB');const name=Date.now()+'-'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100);await request('object/game-media/gif-library/'+name,{method:'POST',headers:{'Content-Type':'image/gif'},body:file});return name},async gifList(offset=0){return request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:'gif-library',limit:50,offset,sortBy:{column:'name',order:'desc'}})})},async gifUrl(name){const r=await request('object/sign/game-media/gif-library/'+encodeURIComponent(name),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expiresIn:3600})});return api+'/storage/v1'+r.signedURL},async inboxUpload(file,library='artwork-inbox'){if(!['artwork-inbox','daily-theme-artwork','game-theme-artwork','horses'].includes(library))throw Error('Invalid library');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');const existing=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:library,search:hash,limit:100})});if(existing.some(x=>x.name.startsWith(hash+'-')||x.name.startsWith(hash+'.')))return {duplicate:true};const ext=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/heic':'heic','image/heif':'heif'})[file.type]||'jpg';const name=hash+'.'+ext;try{await request('object/game-media/'+library+'/'+name,{method:'POST',headers:{'Content-Type':file.type||'application/octet-stream','x-upsert':'false'},body:file})}catch(e){const rows=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:library,search:hash,limit:100})});if(rows.some(x=>x.name===name))return {duplicate:true};throw e}return {name}},async inboxDelete(name,library='artwork-inbox'){if(!['artwork-inbox','daily-theme-artwork','game-theme-artwork'].includes(library)||!/^[a-zA-Z0-9._ -]+$/.test(name))throw Error('Invalid artwork');await request('object/game-media',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:[library+'/'+name]})});if((await this.inboxList(library)).some(x=>x.name===name))throw Error('Deletion not verified')},inboxList,inboxUrl,
async quickiePosterAvailable(){
 // Bot Management always offers this original as the fallback poster.
 const items=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},
  signal:AbortSignal.timeout(12000),body:JSON.stringify({prefix:'bot-openers/scotts-quickie',search:'original.webp',limit:10})});
 if(!Array.isArray(items))throw Error('Could not verify the original poster');
 return items.some(item=>item.name==='original.webp' && item.id!=null);
},
// Read the immediate cue folders only. Dedicated game hosts also have their
// own names (spin, box-selected, etc.) outside the standard weekly slots.
async componentInventory(game){
 if(!/^[a-z0-9-]+$/.test(game))throw Error('Invalid game');
 const names=[];
 for(let offset=0;;offset+=100){
  const rows=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},
   signal:AbortSignal.timeout(12000),body:JSON.stringify({prefix:game,limit:100,offset,sortBy:{column:'name',order:'asc'}})});
  if(!Array.isArray(rows)||rows.some(row=>typeof row?.name!=='string'))throw Error('Could not verify media');
  for(const row of rows)if(row.id==null&&/^[a-z0-9-]+$/.test(row.name))names.push(row.name);
  if(rows.length<100)return names;
 }
},
// A single authenticated listing lets the host skip missing optional assets.
async presentationSlots(game){
 if(!/^[a-z0-9-]+$/.test(game))throw Error('Invalid game');
 const files=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:game,limit:200})});
 return files.filter(row=>row.name==='thumbnail'||standardSlots.some(([id])=>id===row.name)).map(row=>row.name);
},
async weeklyAssignments(){
 const a=await session();
 const res=await fetch(api+'/rest/v1/game_catalogue_progress?select=game_key,field,value&field=in.(weeklythemes,entry_classification)',{headers:{apikey:key,Authorization:'Bearer '+a.access_token}});
 if(!res.ok)throw Error('Weekly themes unavailable ('+res.status+')');
 return res.json();
},
// The completion dashboard needs only the format and status, never answers or drafts.
async completionPacks(){
 const a=await session();
 const params=new URLSearchParams({
  select:'game_id,stage:rounds->0->>status,kind:rounds->0->format->>game,variant:rounds->0->format->>variant',
  game_id:'like.format-*','rounds->0->>status':'eq.Ready'
 });
 const res=await fetch(api+'/rest/v1/game_library?'+params,{headers:{apikey:key,Authorization:'Bearer '+a.access_token}});
 if(!res.ok)throw Error('Prepared games unavailable');
 const rows=await res.json();
 if(!Array.isArray(rows))throw Error('Invalid game list');
 return rows;
},
async prepared(){const a=await session();const res=await fetch(api+'/rest/v1/game_library?select=game_id,rounds&game_id=like.format-*',{headers:{apikey:key,Authorization:'Bearer '+a.access_token}});if(!res.ok)throw Error('Prepared games unavailable ('+res.status+')');return (await res.json()).filter(r=>r.rounds?.[0]?.format&&r.rounds[0].status!=='Archived')},async catalogue(row){const a=await session();const res=await fetch(api+'/rest/v1/game_catalogue'+(row?'?on_conflict=game_id':'?select=*'),{method:row?'POST':'GET',headers:{apikey:key,Authorization:'Bearer '+a.access_token,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=representation'},...(row?{body:JSON.stringify(row)}:{})});if(!res.ok)throw Error('Catalogue access failed ('+res.status+')');return res.json()},async assignArtwork(game,cue,file){const saved=await this.upload(game,cue,file);if(!saved?.name)throw Error('Upload identity unavailable');const rows=await this.artworkFiles(game,cue);if(!rows.some(r=>r.name===saved.name&&r.artworkGame===saved.game))throw Error('New artwork not found after upload');const url=await this.artworkFileUrl(saved.game,cue,saved.name);await new Promise((resolve,reject)=>{const img=new Image();img.onload=resolve;img.onerror=()=>reject(Error('Saved artwork could not be displayed'));img.src=url});return {...saved,url}},async artworkFiles(game,cue){const all=[];for(const id of posterIds(game,cue)){const folder=prefix(id,cue);for(let offset=0;;offset+=100){const rows=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:folder,limit:100,offset,sortBy:{column:'name',order:'desc'}})});all.push(...rows.map(row=>({...row,artworkGame:id})));if(rows.length<100)break}}return all.sort((a,b)=>b.name.localeCompare(a.name))},async artworkFileUrl(game,cue,name){const ids=posterIds(game,cue);if(ids.length>1){const match=(await this.artworkFiles(game,cue)).find(row=>row.name===name);if(match)game=match.artworkGame}const folder=prefix(game,cue);if(name.includes('/'))throw Error('Invalid filename');const r=await request('object/sign/game-media/'+folder+'/'+encodeURIComponent(name),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expiresIn:3600})});return api+'/storage/v1'+r.signedURL},async removeAssignedPosters(game,cue='thumbnail'){if(cue!=='thumbnail')throw Error('Only standard posters can be removed here');const rows=await this.artworkFiles(game,cue);for(const row of rows){const url=await this.artworkFileUrl(row.artworkGame,cue,row.name);const res=await fetch(url);if(!res.ok)throw Error('Could not preserve poster');const blob=await res.blob();await this.inboxUpload(new File([blob],row.name,{type:blob.type}));}if(rows.length)await request('object/game-media',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:rows.map(row=>prefix(row.artworkGame,cue)+'/'+row.name)})});if((await this.artworkFiles(game,cue)).length)throw Error('Removal not verified');return rows.length},async archivePoster(game,cue,file){const folder=prefix(game,cue);const ext=file.name.split('.').pop();await request('object/game-media/'+folder+'/0000000000000-'+crypto.randomUUID()+'.'+ext,{method:'POST',headers:{'Content-Type':file.type},body:file})},async status(game,cue){
 if(posterCues.has(cue))return posterMatch(game,{cue});
 const folder=prefix(game,cue);const files=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:folder,limit:1,sortBy:{column:'name',order:'desc'}})});if(files.length)return {state:'saved',name:files[0].name};if(['deal-or-no-deal-chaos','noel-or-no-noel','noel-or-no-noel-chaos'].includes(game)&&['box-selected','box-suspense','blue-reveal','red-reveal'].includes(cue)){const fallback=await this.status('deal-or-no-deal',cue);if(fallback.state==='saved')return {state:'shared',name:fallback.name};}return {state:'missing'}},async upload(game,cue,file){game=posterIds(game,cue)[0];if(/^broadcast-(backing|spotlight|halfway|final|victory)$/.test(cue)||/^horse-avatar-(0[1-9]|1[0-2])$/.test(cue)||/^course-(bg-)?(park|bog|hill|night|dust|twist)$/.test(cue)||standardSlots.some(x=>x[0]===cue&&x[2]==='image')||cue==='header'||cue==='header-christmas'||['thumbnail','thumbnail-christmas','thumbnail-alternative','demo'].includes(cue)){const mime=(file.type||'').toLowerCase();if(/heic|heif/.test(mime)||/\.(heic|heif)$/i.test(file.name)){try{const img=new Image(),src=URL.createObjectURL(file);try{img.src=src;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext('2d').drawImage(img,0,0);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.92));if(!blob)throw Error('Conversion failed');file=new File([blob],'picture.jpg',{type:'image/jpeg'})}finally{URL.revokeObjectURL(src)}}catch{throw Error('This browser cannot read HEIC. Choose a JPEG or PNG copy from Photos.')}}const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':file.type==='image/jpeg'?'jpg':/\.png$/i.test(file.name)?'png':/\.webp$/i.test(file.name)?'webp':'jpg';const hash=['thumbnail','thumbnail-christmas','thumbnail-alternative'].includes(cue)?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('')+'-':'';const path=prefix(game,cue)+'/'+Date.now()+'-'+hash+crypto.randomUUID()+'.'+ext;await request('object/game-media/'+path,{method:'POST',headers:{'Content-Type':({png:'image/png',webp:'image/webp',jpg:'image/jpeg'})[ext]},body:file});return {game,cue,name:path.split('/').pop()};}const ext=(standardSlots.some(x=>x[0]===cue&&x[2]==='video')||cue.startsWith('course-video-'))?(/\.mov$/i.test(file.name)?'mov':'mp4'):(/\.wav$/i.test(file.name)?'wav':(/\.(m4a|mp4)$/i.test(file.name)||/audio\/(mp4|x-m4a)/i.test(file.type)?'m4a':'mp3'));const path=prefix(game,cue)+'/'+Date.now()+'-'+crypto.randomUUID()+'.'+ext;await request('object/game-media/'+path,{method:'POST',headers:{'Content-Type':({mov:'video/quicktime',mp4:'video/mp4',wav:'audio/wav',mp3:'audio/mpeg',m4a:'audio/mp4'})[ext]},body:file})},async url(game,cue){
 if(posterCues.has(cue)){
  const match=await posterMatch(game,{cue,url:true});
  if(!match.url)throw Error('No custom media saved yet.');
  return match.url;
 }
 const folder=prefix(game,cue);const files=await request('object/list/game-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:folder,limit:1,sortBy:{column:'name',order:'desc'}})});if(!files.length){if(game!=='deal-or-no-deal'&&['deal-or-no-deal-chaos','noel-or-no-noel','noel-or-no-noel-chaos'].includes(game)&&['box-selected','box-suspense','blue-reveal','red-reveal'].includes(cue))return this.url('deal-or-no-deal',cue);throw Error('No custom media saved yet.');}const result=await request('object/sign/game-media/'+folder+'/'+encodeURIComponent(files[0].name),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expiresIn:3600})});return api+'/storage/v1'+result.signedURL}}})();
