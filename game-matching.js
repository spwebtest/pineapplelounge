// Weekly game themes only. Photo prompts have their own schedule and artwork.
window.PineGameMatch=(()=>{
 const aliases=Object.freeze({
  mysterymonday:'lock-in-mystery-monday',mysterymember:'lock-in-mystery-member',
  guessthemovielockinorpass:'lock-in-movie',celebritylockin:'lock-in-celebrity',
  wheresscottyhotcold:'wheres-scotty-hot-cold',wheresscottyhotorcold:'wheres-scotty-hot-cold',
  wheresscottyhotandcold:'wheres-scotty-hot-cold',wheresscottylockin:'lock-in-scotty',
  transformthursday:'transformation-thursday',throwthedicethursday:'roll-the-dice',
  pologame:'polo-game',polokissormiss:'polo-game',thepologamekissormiss:'polo-game',
  horseracingsweepstake:'horse-race',crackthecode:'code-cracker'
 });
 const locks={
  'lock-in-mystery-monday':'Mystery Monday','lock-in-mystery-member':'Mystery Member',
  'lock-in-movie':'Guess the Movie','lock-in-song':'Guess the Song',
  'lock-in-celebrity':'Guess the Celebrity','lock-in-scotty':'Where’s Scotty?',
  'lock-in-custom':'Custom Lock-In'
 };
 const squares={
  'square-reveal':'','celebrity-guess-by-squares':'Mystery Celebrity','mystery-celebrity':'Mystery Celebrity',
  'guess-the-movie-by-squares':'Guess the Movie','guess-the-landmark-by-squares':'Guess the Landmark by Squares',
  'guess-the-pinepal-by-squares':'Guess the PinePal by Squares',
  'guess-the-object-by-squares':'Guess the Object by Squares',
  'guess-the-album-cover-by-squares':'Guess the Album Cover by Squares'
 };
 const puzzles={
  'rebus-riddles':'Rebus Riddles','emoji-decoder':'Emoji Decoder','numbers-letters':'Numbers & Letters',
  'word-bridge':'Word Bridge','whats-next':"What's Next?",'drop-a-letter':'Drop a Letter',
  'vowel-vanish':'Vowel Vanish','maths-mayhem':'Maths Mayhem',
  'say-what-you-see':'Say What You See','pineapple-puzzles':'Pineapple Puzzles',
  'odd-one-out':'Odd One Out','pineapple-countdown':'Pineapple Countdown'
 };
 const setups={
  'wheel-of-misfortune':['wheel','wheel-of-misfortune.html'],
  'deal-or-no-deal':['deal','deal-or-no-deal-host.html'],
  'noel-or-no-noel':['noel','noel-or-no-noel-host.html'],
  'polo-game':['polo','polo-game-host.html']
 };
 const matches={
  'your-perfect-match':'Your Perfect Match','sisters-from-another-mister':'Sisters from Another Mister',
  'brothers-from-another-mother':'Brothers from Another Mother',
  'opposites-attract':'Opposites Attract','my-nemesis':'My Nemesis'
 };
 const labels={
  'lock-in-scotty':['Where’s Scotty Lock-In'],'lock-in-celebrity':['Celebrity Lock-In'],
  'lock-in-movie':['Guess the Movie — Lock In or Pass'],'polo-game':['The Polo Game – Kiss or Miss'],
  'horse-race':['Horse Racing / Sweepstake'],'code-cracker':['Crack the Code']
 };
 const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');
 const link=(page,variant)=>page+(variant?(page.includes('?')?'&':'?')+'variant='+encodeURIComponent(variant):'');
 const matchLink=variant=>link('pineapple-match-lab.html',variant);
 const square=variant=>link('square-reveal-host.html',variant);
 // Storage IDs and aliases stay separate from launch destinations. Sharing a host
 // does not give a second game permission to replace the original poster.
 const themes=[
  ["Monday","Mystery Monday",["mysterymonday","mysterymember","celebrityguessbysquares","whoami","squarereveal","celebritylockin","cluereveal","mysterycelebrity","guessthecelebrity","guessthecelebritylockin","guessthepinepalbysquares","lockincelebrity","lockinmysterymember","lockinmysterymonday","magnifymonday","mysteryobject","mysterylocation"]],
  ["Monday","Mingle Monday",["minglemonday","mynemesis","yourperfectmatch","sistersfromanothermister","brothersfromanothermother","oppositesattract","mrmrs","pineapplematch","speedchatting","perfectpair","twotruthsalie"]],
  ["Monday","Movie Monday",["moviemonday","guessthemovielockinorpass","squarereveal","celebrityguessbysquares","whathappensnext","filmquiz","guessthemovie","guessthemoviebysquares","lockinmovie"]],
  ["Monday","Musical Monday",["musicalmonday","musicquiz","filmquiz","themissingnotes","missingnotes"]],
  ["Tuesday","Tunes Tuesday",["tunestuesday","guessthesongs","themissingnotes","musicquiz","guessthesong","lockinsong","musicalnotes","missingnotes","guessthealbumcoverbysquares"]],
  ["Tuesday","Telly Tuesday",["tellytuesday","squarereveal","celebritylockin","tvquiz","pineapplefortunes","pineapplecatchphrase","catchphrase","topanswertuesday","guessthecelebrity","lockincelebrity","mastermind","thechase","theweakestlink","pointless","fifteentoone","tenable","onlyconnect","universitychallenge","thebigfatquiz","familyfortunesfriday"]],
  ["Tuesday","Teaser Tuesday",["teasertuesday","doubletrouble","pineappleconnections","oddoneout","rebusriddles","twocluestuesday","tinydetailtuesday","guesstheobjectbysquares","spotthedifference","saywhatyousee","zoomin","emojidecoder","whatsnext","pineapplepuzzles","dailyteaser","triviatuesday"]],
  ["Wednesday","Where’s Scotty Wednesday",["wheresscottywednesday","wheresscottyhotorcold","wheresscottylockin","mysterylocation","wheresscotty","wheresscottyhotcold","wheresscottyhotandcold","guessthelandmarkbysquares","lockinscotty","geographyquiz"]],
  ["Wednesday","Word Play Wednesday",["wordplaywednesday","saturdayscramble","oneword","wordle","wordladder","wordscramble","missingletters","wordbridge","dropaletter","vowelvanish","onewordfriday","wordplayladder","wordleguesstheword","wordplaybuilder"]],
  ["Wednesday","What’s That Wednesday",["whatsthatwednesday","memorymayhem","whatsmissing","crackthecode","zoomin","mysteryobject","saywhatyousee","describeit","guesstheobjectbysquares","codecracker","spotthedifference","whatsthelinkwednesday","rebusriddles"]],
  ["Thursday","Transform Thursday",["transformthursday","aiphototransformation","transformationthursday"]],
  ["Thursday","Throwback Thursday",["throwbackthursday","rewindfriday","decadesquiz"]],
  ["Thursday","Temptation Thursday",["sizematters","flirtordivert","filthorinnocent","truthordare","throwthedicethursday","fridayflirtoff","filthorinnocentfriday","rollthedice"]],
  ["Friday","Thank GIF It’s Friday",["thankgifitsfriday","gifchallenge"]],
  ["Friday","Finish Line Friday",["finishlinefriday","horseracingsweepstake","pineapplehorseracing","horserace","horseracing","pineappleparkhorseracing","saturdaysweepstake","sweepstakesaturday"]],
  ["Friday","Find the Lie Friday",["findtheliefriday","realorridiculous","fibbingfriday","spottheporkysaturday","spottheliesunday","thebluff","porkypineapple","wouldilietoyou","twotruthsalie"]],
  ["Friday","Friday Frenzy",["fridayfrenzy","theforbiddenword","memorymayhem","whatsmissing","crackthecode","pineapplecountdown","fridayfillintheblank","codecracker","emojidecoder","mathsmayhem","numbersletters","whatsnext","rebusriddles","focusfriday","figureitoutfriday","fridayfive"]],
  ["Friday","Film Friday",["filmfriday","rewindfriday","guessthemovielockinorpass","filmquiz","guessthemovie","guessthemoviebysquares","lockinmovie"]],
  ["Saturday","Showdown Saturday",["showdownsaturday","saturdaysurvival","battleofthebest","blindranking","pineappletournament","showdownpoll","showdownquiz","showdownfight","showdowntournament","versusbattle","versusgame","classicshowdown","pineapplefightnight","quizbattle","kingofthehill","battleroyale","championofchampions","thecomeback","blindbattle","rankingshowdown","majoritymatch","pinepalshowdown","couplesclash","teamshowdown","wordbattle","puzzleshowdown"]],
  ["Saturday","Snap It Saturday",["snapitsaturday","saturdayscavengerhunt"]],
  ["Saturday","Soundtrack Saturday",["soundtracksaturday","musicquiz","filmquiz","themissingnotes","missingnotes","guessthesong","lockinsong"]],
  ["Saturday","Sitcom Saturday",["sitcomsaturday","comedysitcomsquiz"]],
  ["Sunday","Sunday Roast",["sundayroast","wrongunsunday","wrongunwhatawrongunwrongunmonday","wrongunmonday","captionchaos","sundaycaptionclub","sundayexcuses","insultgenerator"]],
  ["Sunday","Sunday Spotlight",["sundayspotlight","membertakeover","mysterymember","lockinmysterymember"]],
  ["Sunday","Sunday Storytime",["sundaystorytime","memorychain","pineappledrama"]],
  ["Sunday","Soapy Sunday",["soapysunday","soapquiz"]],
  ["Sunday","Screen Sunday",["screensunday","squarereveal","celebritylockin","guessthemovielockinorpass","tvquiz","filmquiz","guessthemovie","guessthemoviebysquares","lockinmovie","guessthecelebrity","lockincelebrity","comedysitcomsquiz","soapquiz"]],
  ["Sunday","Soundtrack Sunday",["soundtracksunday","musicquiz","filmquiz","themissingnotes","missingnotes","guessthesong","lockinsong"]]
 ];
 const quizzes=[
  ["Soap Quiz","Soap"],
  ["Music Quiz","Music"],
  ["Sports Quiz","Sports"],
  ["Film Quiz","Film"],
  ["TV Quiz","TV"],
  ["General Knowledge Quiz","General Knowledge"],
  ["Geography Quiz","Geography"],
  ["History Quiz","History"],
  ["Comedy & Sitcoms Quiz","Comedy & Sitcoms"],
  ["Gaming Quiz","Gaming"],
  ["Decades Quiz","Decades"],
  ["Christmas Quiz","Christmas"],
  ["Scottish Quiz","Scottish"],
  ["Mixed Pineapple Quiz","Mixed Pineapple"],
  ["Mastermind","Mastermind"],
  ["The Chase","The Chase"],
  ["The Weakest Link","The Weakest Link"],
  ["Pointless","Pointless"],
  ["Fifteen to One","Fifteen to One"],
  ["The 1% Challenge","The 1% Challenge"],
  ["Tenable","Tenable"],
  ["Only Connect","Only Connect"],
  ["University Challenge","University Challenge"],
  ["The Big Fat Quiz","The Big Fat Quiz"]
 ];
 const memory={'memory-mayhem':'Memory Mayhem','whats-missing':"What's Missing?",'spot-the-difference':'Spot the Difference',
   'double-trouble':'Double Trouble','memory-chain':'Memory Chain'};
 const creative=["Thank GIF It's Friday","Sunday Caption Club","Caption Chaos","Sunday Excuses",
    "Sell It Saturday","Snap It Saturday","Friday Fill in the Blank","Sunday Storytime","Sunday Swap","Friday Flirt-Off",
    "One Word","Describe It","Truth or Dare","The Forbidden Word","Saturday Scavenger Hunt","Member Takeover",
    "Wrong ’Un Sunday","Wrong ’Un / What a Wrong ’Un / Wrong ’Un Monday"];
 // Only use a site variant when the host can open that exact format.
 const manual=new Map();
 function register(page,titles,options={}){
   for(const variant of titles)manual.set(norm(variant),{variant,href:link(page,variant),...options});
 }
 register('telegram-poll-builder.html',['Flirt or Divert','Filth or Innocent?','Real or Ridiculous?'],{poll:true});
 register('live-round-host.html',['Mr & Mrs','Saturday Survival','Blind Ranking']);
 register('clue-round-host.html',['Who Am I?','Guess the Songs','Rewind Friday','Zoom In!']);
 register('strategy-engine-host.html?engine=prediction',['What Happens Next']);
 manual.set('pineappleconnections',{href:'strategy-engine-host.html?engine=connections'});
 manual.set('thebluff',{href:'strategy-engine-host.html?engine=bluff'});
 const simple={
   'word-ladder':['word-ladder-host.html','ladder'],'wordle':['wordle-host.html','wordle'],
   'the-missing-notes':['the-missing-notes.html?v=19','notes'],
   'roll-the-dice':['roll-the-dice.html'],'size-matters':['size-matters-host.html'],
   'transformation-thursday':['transformation-thursday.html'],'insult-generator':['insult-generator.html'],
   'deal-or-no-deal-battle':['deal-or-no-deal-battle.html'],'versus-game':['versus-game-host.html'],
 };
 const showdowns={
   poll:['Classic Showdown','Blind Battle','Ranking Showdown','Majority Match','Showdown Poll'],
   fight:['Pineapple Fight Night','PinePal Showdown','Couples Clash','Team Showdown','Showdown Fight'],
   quiz:['Quiz Battle','Word Battle','Puzzle Showdown','Showdown Quiz'],
   tournament:['Battle of the Best','Pineapple Tournament','King of the Hill','Battle Royale',
    'Champion of Champions','The Comeback','Showdown Tournament']
 };
 for(const [family,variants] of Object.entries(showdowns))register('showdown-'+family+'-host.html',variants);
 const synonyms={
   ...aliases,guessthemovie:'lock-in-movie',guessthesong:'lock-in-song',guessthecelebrity:'lock-in-celebrity',
   wheresscotty:'lock-in-scotty',customlockin:'lock-in-custom',thepologame:'polo-game',
   wordplayladder:'word-ladder',wordleguesstheword:'wordle',dealornodealgames:'deal-or-no-deal',
   dealornodealteams:'deal-or-no-deal-battle',missingnotes:'the-missing-notes',pineapplehorseracing:'horse-race',
   pineappleparkhorseracing:'horse-race',horseracing:'horse-race',saturdaysweepstake:'horse-race',
   sweepstakesaturday:'horse-race',saturdayscramble:'word-scramble',
   gifchallenge:'thank-gif-its-friday',aiphototransformation:'transformation-thursday',
   celebrityguessbysquares:'celebrity-guess-by-squares',sundayroast:'insult-generator',
   wordscrambleunscrambleletterstoidentifyawordorphraseexistingimportformatrulesinfo:'word-scramble'
 };
 const byKey=new Map([...Object.keys(locks),...Object.keys(squares),...Object.keys(matches),...Object.keys(setups),
   ...Object.keys(puzzles),...Object.keys(simple),...Object.keys(memory),'word-scramble','missing-letters','catchphrase',
   'pineapple-catchphrase','family-fortunes-friday','pineapple-fortunes','code-cracker','wheres-scotty-hot-cold','horse-race'
 ].map(s=>[norm(s),s]));
 const canonical=id=>synonyms[norm(id)]||byKey.get(norm(id))||id;
 const quiz=new Map(quizzes.map(([n,c])=>[norm(n),c]));
 const activities=new Map(creative.map(n=>[norm(n),n]));
 const weekly=()=>themes.map(([day,title,keys])=>[day,title,[...keys]]);
 const tips={
   'Musical Monday':'Choose a musical theatre or movie musical round.',
   'Soundtrack Saturday':'Use film or TV music as the clues.',
   'Soundtrack Sunday':'Choose a film score, TV theme or soundtrack round.',
   'Sunday Spotlight':'Invite a willing member to take the spotlight.',
   'Finish Line Friday':'Choose your runners and host a race.',
   'Snap It Saturday':'Pick a photo prompt for members who want to join in.'
 };
 function assignments(rows=[]){
   const saved=new Map(),entries=new Map(),groups=weekly();
   for(const {game_key,field,value} of rows){
     try{
       const v=typeof value==='string'?JSON.parse(value):value;
       if(field==='weeklythemes'&&Array.isArray(v))saved.set(norm(game_key),v);
       if(field==='entry_classification'&&v&&typeof v==='object')entries.set(norm(game_key),v);
     }catch{/* Ignore unreadable rows without changing saved data. */}
   }
   for(const [k,v] of entries){
     if(Array.isArray(v.umbrellas))saved.set(k,v.umbrellas);
     if(v.kind!=='theme'||!v.name||!themes.some(g=>g[0]===v.day))continue;
     const group=groups.find(g=>norm(g[1])===k);
     if(group){group[0]=v.day;group[1]=v.name;}else groups.push([v.day,v.name,[k]]);
   }
   function forGame(g){
     const keys=[g.name,g.id,...(g.aliases||[])].filter(Boolean).map(norm);
     const override=keys.find(k=>saved.has(k));
     if(override)return groups.filter(g=>saved.get(override).includes(g[1]));
     return groups.filter(g=>keys.some(k=>g[2].includes(k)));
   }
   return {groups,forGame};
 }
 function route(raw){
  const id=canonical(raw);
  const key=norm(raw);
  if(manual.has(key))return {...manual.get(key)};
  if(quiz.has(key))return {href:'quiz-host.html?category='+encodeURIComponent(quiz.get(key)),category:quiz.get(key)};
  if(activities.has(key)||activities.has(norm(id))){
    const variant=activities.get(key)||activities.get(norm(id));
    return {variant,href:link('telegram-creative-builder.html',variant),draft:variant.startsWith('Wrong ’Un')};
  }
  if(Object.hasOwn(memory,id))return {kind:'memory',variant:memory[id],href:link('memory-game-host.html',memory[id])};
  if(Object.hasOwn(simple,id))return {href:simple[id][0],kind:simple[id][1],trial:false};
  if(Object.hasOwn(locks,id)){
   const variant=locks[id];
   const bank=!['lock-in-custom','lock-in-mystery-member'].includes(id);
   return {kind:'lockin',variant,href:link('game-format-builder.html',variant),
    bank:bank?'bot-lock-in.html?host=manual&game='+id:'',
    alternative:id==='lock-in-mystery-member'?matchLink('Mystery Member'):''};
  }
  if(Object.hasOwn(squares,id))return {kind:'square',variant:squares[id],href:square(squares[id])};
  if(Object.hasOwn(matches,id))return {variant:matches[id],href:matchLink(matches[id])};
  if(id==='word-scramble'||id==='missing-letters'){
   const variant=id==='word-scramble'?'Word Scramble':'Missing Letters';
   return {kind:'wordplay',variant,href:link('game-format-builder.html?mode=word',variant)};
  }
  if(id==='family-fortunes-friday'||id==='pineapple-fortunes')return {kind:'fortunes',href:'pineapple-fortunes.html'};
  if(id==='catchphrase'||id==='pineapple-catchphrase')return {kind:'catchphrase',href:'pineapple-catchphrase.html'};
  if(id==='horse-race')return {href:'horse-race.html'};
  if(Object.hasOwn(puzzles,id))return {kind:'screenshot',variant:puzzles[id],href:link('screenshot-game-host.html',puzzles[id])};
  if(Object.hasOwn(setups,id))return {kind:setups[id][0],href:setups[id][1],setup:true,trial:id==='polo-game'};
  if(id==='code-cracker')return {kind:'code',href:'code-cracker-host.html'};
  if(id==='wheres-scotty-hot-cold')return {href:'wheres-scotty-hot-cold.html'};
  return {};
 }
 // Restrict presentation storage to known host titles. An arbitrary URL parameter
 // must never become a folder name or borrow another game's media.
 const shows=new Map();
 function addShow(title,theme,id=title.toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')){
   const value=Object.freeze({id,title,theme});
   shows.set(norm(title),value);
   shows.set(norm(id),value);
 }
 for(const [id,title] of Object.entries(matches))addShow(title,'match',id);
 for(const [id,title] of Object.entries(puzzles))addShow(title,'puzzle',id);
 for(const [id,title] of Object.entries(memory))addShow(title,'memory',id);
 for(const [type,titles] of Object.entries(showdowns))for(const title of titles)addShow(title,type);
 for(const {variant,href} of manual.values()){
   if(variant&&href.startsWith('live-round-host'))addShow(variant,'live');
   if(variant&&href.startsWith('clue-round-host'))addShow(variant,'clue');
 }
 for(const title of ['Pineapple Connections','What Happens Next','The Bluff'])addShow(title,'strategy');
 addShow('The Missing Notes','music','the-missing-notes');
 const presentations=()=>[...new Set(shows.values())];
 const presentation=title=>shows.get(norm(title)==='missingnotes'?'themissingnotes':norm(title));
 function prepared(raw,kind,format){
  if(!format||format.game!==kind)return false;
  const variant=route(raw).variant;
  if(variant)return norm(variant)===norm(format.variant);
  if(kind==='memory')return norm(format.variant)===norm(raw);
  return true;
 }
 return Object.freeze({aliases,route,prepared,weekly,assignments,presentation,presentations,tip:n=>tips[n]||'',quizzes:()=>new Map(quizzes),labels:id=>Object.hasOwn(labels,id)?labels[id]:[]});
})();
