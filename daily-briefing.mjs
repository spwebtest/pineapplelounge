import {digest, edition} from './daily-pineapple.mjs';

// The stable keys follow the existing editor's digest order. Only the keys
// are stored in preferences so changing a heading won't lose someone's edits.
const keys = ['news','theme','games','recent','socials','coming','joke'];
const jokes = [
  'My pineapple asked for a fringe. The barber’s still trying to find its forehead.',
  'I told my phone to wake me with something Scottish. It’s been piping up since six.',
  'I’ve invented a waterproof tea bag. Brilliant in the rain. Rubbish in a mug.',
  'I asked the baker in Stirling for a roll and a wee joke. He said, “That’ll be £9.”',
  'I tried to take a photo of my breakfast. The toast kept popping out of the frame.',
  'My satnav took me past Stirling Castle six times. Apparently I’d asked for a round trip.',
  'I asked a pineapple for its phone number. It gave me a tin and said, “There’s a few rings in there.”',
  'My fitness watch reckons I’ve climbed Ben Nevis. All I did was shake the ketchup.',
  'I took my alarm clock to work. It’s only fair. It’s been getting me up for its shift for years.',
  'I’ve started a Scottish weather photography course. Lesson one is taking the lens cap off. Lesson two is drying the lens.',
  'I left a pineapple in the fridge with a note saying “Do not touch”. Somebody’s taken the note.',
  'I’ve started training for the Highland Games. So far I’ve tossed three pancakes and a coin.',
  'I asked the fishmonger what he’d recommend for a first date. He said, “A wee plaice by the sea.”',
  'I asked a pineapple if it fancied a paddle. It said, “I’m already wearing a life ring.”',
  'I’ve finally got my phone to recognise my face first thing in the morning. I took the new photo at half past asleep.',
  'I put a wee bell on the biscuit tin to stop myself sneaking a biscuit. Now I just eat them to music.',
  'I entered a porridge-making competition. My spoon got disqualified for stirring up trouble.'
];
const ukDay = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Europe/London',year:'numeric',month:'numeric',day:'numeric'
});
function dailyJoke(now) {
  // Index by local calendar date. A clock change never repeats or skips a joke.
  const parts = Object.fromEntries(ukDay.formatToParts(now).map(({type,value})=>[type,Number(value)]));
  const day = Date.UTC(parts.year,parts.month-1,parts.day)/86400000;
  return jokes[((day%jokes.length)+jokes.length)%jokes.length];
}

const count = n=>Number.isSafeInteger(n) && n>=0;
function safeRound(r) {
  if (!r || !count(r.opensAt) || !count(r.closesAt) || r.opensAt >= r.closesAt ||
      r.closesAt > 8640000000000000 || !['lock','hot','teaser','box','showdown'].includes(r.kind)) return false;
  return r.phase!=='revealed' || r.kind==='showdown' || (count(r.players) && count(r.correct));
}
function stringField(object,key) {
  if (object && Object.hasOwn(object,key) && typeof object[key]==='string') return object[key];
}
const joined = (...parts)=>parts.map(s=>s?.trim()).filter(Boolean).join('\n');

// Input sources are the site database's public summaries, never raw chat, poll
// or member records. Telegram length validation belongs to the sending step.
export function buildBriefing(rounds,now,sources,overrides={},hidden=[]) {
  if (!count(now) || now>8640000000000000 || !Array.isArray(rounds) || !Array.isArray(hidden)) {
    throw new TypeError('Missing or invalid Daily Pineapple inputs');
  }
  const data = digest(rounds.filter(safeRound),now);
  const defaults = {
    theme:stringField(sources,'theme')?.trim(),
    recent:joined(data.fields[3][1],stringField(sources,'quickie')),
    socials:joined(stringField(sources,'events'),stringField(sources,'polls')),
    joke:dailyJoke(now)
  };
  const fields = data.fields.map(([heading,value,hint],i)=>{
    const key = keys[i];
    const text = stringField(overrides,key) ?? defaults[key] ?? value;
    return {key,heading,text,hint,enabled:!hidden.includes(key)};
  });
  return {fields,body:edition(now,fields)};
}
