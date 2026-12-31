// Pure reply selection for Studio and the test bot. No destinations or user identities.
import {voices} from './personality-voices.mjs';
import {patter} from './pineapple-patter.mjs';
export {voices};
export const defaults = Object.freeze({voice:'cheeky', level:7, match:true, jokes:true});
export const moods = {
  hello:'A friendly hello', thanks:'Thanks or praise', tease:'Light banter',
  bold:'Cheeky digs', slow:'Taking too long'
};
const own = (o,k) => typeof k === 'string' && Object.hasOwn(o,k);
const styles = Object.keys(voices);
export function settings(input) {
  const {voice,level,match,jokes}=input||{};
  return {
    voice:voice==='daily'||own(voices,voice)?voice:defaults.voice,
    level:Number.isInteger(level)&&level>=1&&level<=10?level:defaults.level,
    match:typeof match==='boolean'?match:defaults.match,
    jokes:typeof jokes==='boolean'?jokes:defaults.jokes
  };
}
// Shuffle once per cycle. Stay on the same voice for a whole UK calendar day.
export function dailyVoice(now=new Date()) {
  const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London'}).format(now);
  const index = Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
  const cycle = Math.floor(index/styles.length);
  const bag = [...styles];
  let n = (cycle ^ 0x13579) >>> 0;
  for (let i=bag.length-1;i>0;i--) {
    n = (Math.imul(n,1664525)+1013904223)>>>0;
    const j = n%(i+1);
    [bag[i],bag[j]]=[bag[j],bag[i]];
  }
  return bag[index%bag.length];
}
export function pickVoice(options,now) {
  const {voice}=settings(options);
  return voice==='daily'?dailyVoice(now):voice;
}
const normalise = s => s.normalize('NFKC').toLowerCase().replace(/[’'‘]/g,'')
  .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu,'')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const neutral = {
  apology:['No worries at all. We’re good. 🍍','All good here. Fancy a fresh start?'],
  listen:['I’ll leave the jokes there. If something’s wrong, please let an admin know.',
    'I’m sorry that didn’t land. I’ll keep it straightforward.'],
  admin:['I’ll leave this one to the admins. Please contact one privately if you need support.'],
  help:['What do you need a hand with? The group FAQ is a good place to start.',
    'Happy to help. Is it about a game or the group?'],
  boundary:['I’m happy to chat. Let’s keep it friendly.','Let’s call a truce and start again.'],
  mild:['Fair enough, I’ll behave. 🍍','Aye, I walked into that one.'],
  general:['I’ve lost the thread a wee bit. What do you mean?', 'You’ve got me there. What’s the story?'],
  scott:['Scott’s in charge. I let him think that, anyway. 🍍','Scott tells the jokes. I handle the complaints.',
    'Scott has the admin buttons. I’ve got the crown.'],
  callback:['Still wearing the crown. Scott’s appeal is pending. 👑','Update from the fruit bowl. The crown stays with me.'],
  crown:['You can borrow the crown. I’ll want it back before the next quiz. 👑','I’ll put you in charge of polishing the crown. That’s how Scott started.'],
  sharper:['Bold words for someone talking to their fruit bowl. 😂','That’s going straight in my memoirs. Chapter one, the audacity.']
};
const stop=/\b(stop(?! laughing| smiling| giggling)|enough now|thats enough|leave me alone|back off|go away|(?:dont|do not) (?:reply|respond|talk|tease|joke|answer|tell (?:us|me) (?:a |another )?joke)|no more (?:jokes|banter|replies)|be quiet|give it a rest|please shut up|shut up please|wind your neck in)\b/;
const sensitive=/\b(admins?|report(?:ing|ed)?|urgent|emergency|privacy|unsafe|scared|threat(?:s|en|ened)?|bully(?:ing)?|bullied|harass\w*|abus\w*|creep\w*|stalk\w*|consent|grie\w*|bereave\w*|died|depressed|suicid\w*|hurt myself|self harm|unwanted|uncomfortable|complaint|private messages?|dm(?:s|ed)?|pm(?:s|ed)?)\b/;
const unhappy=/\b((?:not|wasnt|isnt) (?:funny|ok|okay|a joke|joking|happy|working|cool|right|nice|helpful)|inappropriate|too far (?:this time|there)|youve gone too far|serious(?:ly)?|upset|sad|unfair|offended|offensive|really hurt|thats hurtful|hurt my feelings|dont (?:find|like|appreciate)|broken|problem|issue|failed|mistake|wrong answer|you got it wrong|doesnt work|isnt working|didnt work|annoyed|frustrated|actually angry|being rude|bad day|feeling down|not in the mood)\b/;
const apology=/\b(sorry|my bad|apologies|i apologise|i apologize|didnt mean it|peace offering)\b/;
const hostile=/\b(fuck\w*|cunt\w*|prick|twat|dickhead|bastard|arsehole|asshole|wanker|hate you|kill\w*|die|piss off|stupid|idiot|useless|youre shit|pathetic|moron|loser|ugly|worthless|bitch|piece of shit|f off)\b/;
const playful=/😂|🤣|😜|😝|😏|😉|🤪|😆|\b(lol|lmao|haha+|hehe+|joking|kidding|banter)\b/i;
const cheek=/\b(cheeky|sassy|giving me cheek|wee rascal|wee menace|saucy|smart arse|smartarse|wise guy|behave|chancer|numpty|daft|wind up|pest|roast me|taking the mick|taking the piss|give me cheek|muppet|eejit|rocket)\b/;
const slow=/\b(too slow|so slow|too long|taking (?:your time|ages|forever)|hurry up|get a move on|speed up|are you asleep|finally|about time)\b/;
const bold=/\b(shut (?:it|up|yer face|your face)|sod off|bog off|get lost|do one|pipe down|away (?:and|ye)|do better|rubbish|crap|you suck|worst bot|youre terrible|raging|roast me)\b/;
const praise=/\b(thank\w*|ta|cheers|love (?:ya|you|this|it|that|u)|wee star|wee legend|you rock|made my day|well done|you are (?:lovely|great|amazing|awesome|the best|a star)|youre (?:so |a |the )?(?:lovely|brilliant|best|amazing|star|legend|great|belter|awesome|adorable|funny|class|helpful|kind)|good (?:bot|job|game)|well (?:done|played)|great (?:bot|game|job)|brilliant|legend|fantastic|nicely done|best bot|well in|amazing|appreciate|beautiful|nice one)\b/;
export function validateLines(lines) {
  if(!Array.isArray(lines)||!lines.length) return 'Add at least one reply.';
  if(new TextEncoder().encode(JSON.stringify(lines)).length+lines.length-1>65536) return 'Shorten this set of replies to fit the library.';
  if(lines.some(s=>typeof s!=='string'||!s.trim()||[...s].length>100||/[\p{Cc}\p{Zl}\p{Zp}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(s))) return 'Use up to 100 characters per reply.';
  if(new Set(lines.map(s=>s.trim().toLowerCase())).size!==lines.length) return 'Give each reply different wording.';
  if(lines.some(s=>hostile.test(normalise(s))||/@|https?:|www\.|t\.me\/|\d{6,}/i.test(s))) return 'Leave out insults, tags, links and personal details.';
  return '';
}
export function library(input) {
  const out={};
  for (const id of styles) for(const key of Object.keys(moods)) {
    const lines=input?.[id]?.[key];
    if(!validateLines(lines)) (out[id]??={})[key]=lines.map(line=>line.trim());
  }
  return out;
}
const silent=(label,why)=>({key:'quiet',label,why,lines:[]});
const plain=(key,label,why)=>({key,label,why,lines:neutral[key]});
// Only classify a turn already addressed to the bot. No scores or memory per person.
// 'previous' is a single decision code from the same short conversation.
export function decide({text,via,options,custom,previous,previousJoke,now}={}) {
  if(via!=='mention'&&via!=='reply') return silent('No reply','Pineapple only joins in when mentioned or replied to.');
  if(typeof text!=='string'||!text.trim()||text.length>500||/^\s*\//.test(text)) return silent('No reply','Commands and empty messages stay out of the conversation.');
  const s=normalise(text);
  const {match,level,jokes}=settings(options);
  const voice=pickVoice(options,now);
  const play=playful.test(text);
  const say=(key,label,why)=>{
    const list=custom?.[voice]?.[key];
    return {key,label,why,lines:validateLines(list)?voices[voice][key]:list};
  };
  if(stop.test(s))return silent('Space given','They’ve asked for space. Pineapple leaves it there.');
  if(sensitive.test(s))return plain('admin','Take it seriously','Suggest speaking to an admin privately. Nothing is forwarded.');
  // An intensifier can belong to a compliment. Keep any direct insults in scope.
  const aggression=hostile.test(s.replace(/\bfuckin(?:g)? (?=brilliant|awesome|amazing|excellent|great|lovely|legend|class|love |hilarious|funny|fantastic)/g,''));
  if(apology.test(s)&&!aggression&&!/\b(you|youre|this|that) (?:are |is |was )?(?:not|upset|hurt|rude|wrong|isnt|wasnt)\b/.test(s)&&!unhappy.test(s.replace(/i (?:upset|hurt) you/,'').replace(/i (?:was|went) too far/,'')))
    return plain('apology','Fresh start','An apology gets a clean slate.');
  if(unhappy.test(s))return plain('listen','Take it seriously','A concern takes priority over banter, even with a laughing emoji.');
  if(aggression)return ['boundary','disengage'].includes(previous)?{...silent('Leave it there','No back-and-forth with repeated abuse.'),key:'disengage'}:
    plain('boundary','Keep it calm','Pineapple sets a boundary without trading insults.');
  if(/\b(?:thanks|thank you|cheers) for (?:your |the |all your )?(?:help|helping)\b/.test(s)&&!text.includes('?'))
    return say('thanks','Warm reply','They’re thanking Pineapple for helping.');
  if(/\b(thanks for nothing|yeah right|not helpful)\b/.test(s))return plain('listen','Keep it calm','When the tone is unclear, take the concern seriously.');
  const chat=patter({text,s,previous,previousJoke,voice,match,level});
  if(chat?.key!=='patter'&&/\b(help|rules|how (?:can|do) i|what do i do|confused|dont understand|need a hand|struggling|stuck|faq)\b/.test(s))return plain('help','Helpful','Questions about help get a straight answer.');
  if(chat) {
    // A customised greeting still takes priority over built-in small talk.
    if(chat.key==='day' && /\b(how are you|hows (?:your day|it going|things))\b/.test(s) &&
      custom?.[voice]?.hello && JSON.stringify(custom[voice].hello)!==JSON.stringify(voices[voice].hello))
      return say('hello','Friendly hello','Use your custom greeting.');
    return chat;
  }
  const dig=bold.test(s), nudge=cheek.test(s), late=slow.test(s);
  const kind=praise.test(s)||/[❤🥰😍💛👏👍]/u.test(text);
  if(kind&&!dig&&!late&&!/\b(yeah right|no thanks|thanks for nothing|not)\b/.test(s))
    return say('thanks','Warm reply','A little kindness gets some back.');
  if(dig||nudge||late) {
    if(voice==='classic'&&late&&!dig)return say('slow','Straight answer','Acknowledge the wait.');
    if(dig&&!play&&!/^shut up (?:you )?(?:wee )?pineapple$/.test(s)&&!s.includes('roast me'))
      return plain('boundary','Keep it calm','No clear sign they’re joking. Keep the reply gentle.');
    if(voice==='classic')return say(dig?'bold':'tease','Straight answer','Classic stays polite and direct.');
    if(!match||level<=2||['listen','boundary','disengage','admin'].includes(previous))
      return plain('mild','Keep it gentle','The current settings or recent exchange call for a softer reply.');
    if(late)return say('slow','A wee nudge','Joke about Pineapple’s timing, never about the person.');
    if((dig||play&&nudge)&&level>=6){
      const reply=say('bold','Give it back','A playful dig gets a comeback. The joke stays on the fruit.');
      if(level>=9&&voice!=='friendly'&&(!custom?.[voice]?.bold||JSON.stringify(custom[voice].bold)===JSON.stringify(voices[voice].bold)))reply.lines=[...neutral.sharper,...reply.lines];
      return reply;
    }
    return say('tease','Light banter','Keep the teasing friendly.');
  }
  if(match&&level>=3&&voice!=='classic') {
    if(jokes&&/\b(?:your crown|my crown|the crown|fruit bowl|tinned pineapple)\b/.test(s))
      return plain('crown','The crown','A running joke about who gets to wear the crown.');
    if(jokes&&previous==='scott'&&/\b(again|really|go on|what else|tell me more|and then)\b/.test(s))return plain('callback','Running joke','A follow-up to the joke about Scott.');
    if(jokes&&/\bscott(?:y)?\b/.test(s)&&/\b(better|funni\w*|jokes?|boss|charge|right|wins|said|knows|tells)\b/.test(s))return plain('scott','Scott vs Pineapple','A friendly bit of rivalry with the host.');
  }
  if(/\b(hi|hiya|hello|hey|howdy|morning|afternoon|evening|how are you|hows (?:your day|it going|things)|alright|awright|yo)\b/.test(s)||/👋/.test(text))return say('hello','Friendly hello','Start on a friendly note.');
  if(play&&match&&level>=3&&voice!=='classic'&&!s)return say('tease','Light banter','A laugh gets a little banter back.');
  return plain('general','Neutral reply','No clear cue. Pineapple won’t assume it’s a dig.');
}

// Prefer a fresh line, then rotate through the least recently seen options.
export function choose(lines,recent=[]) {
  if(!lines.length)return '';
  return lines.reduce((best,line)=>recent.lastIndexOf(line)<recent.lastIndexOf(best)?line:best);
}
