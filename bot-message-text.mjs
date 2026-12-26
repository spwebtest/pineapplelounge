// Plain text only. Required fields preserve the actual event, score or game details.
export const formats = {
  events:     ['🍍 What’s on · {group}', 150],
  attendance: ['{question}', 160],
  theme:      ['{caption}', 400],
  paper:      ['🍍 THE DAILY PINEAPPLE', 100],
  results:    ['Poll results', 90],
  quiz:       ['Quiz results', 90],
  emptyPoll:  ['No votes were cast.', 120],
  invite:     ['Fancy joining in? There’s room for {places}.', 260],
  announce:   ['Today at {time} UK time', 140],
  morning:    ['{message}', 320],
  hint:       ['{message}', 240],
  notice:     ['{message}', 240],
  reveal:     ['{message}', 240],
  hot:        ['{message}', 320],
  found:      ['{message}', 240],
  replyOnly:  ['↩️ Reply to this poster with your guess. First correct reply in 60 seconds wins!', 280],
  quickAnswer:['⏱ Time’s up! The answer was {answer}.', 200],
  quickWon:   ['🏆 First correct answer! Well played 👏', 180],
  quickMiss:  ['Nobody got it this time. Scott keeps the pineapple! 🍍', 180]
};
const token=/\{[a-zA-Z]+\}/g;
export function lineError(key, value){
  if(!Object.hasOwn(formats,key) || typeof value!=='string'||!value.trim())return 'Enter some wording or restore the default.';
  const [standard,max]=formats[key];
  if(value.length>max)return 'Keep this message to '+max+' characters or fewer.';
  if(/[\u0000-\u0009\u000b-\u001f\u007f]/u.test(value))return 'Use plain text without control characters.';
  if(['events','paper','results','quiz','attendance','emptyPoll','announce'].includes(key)&&value.includes('\n'))return 'Keep this line on one line.';
  const required=standard.match(token)||[];
  if(/[{}]/.test(value.replace(token,'')) || (value.match(token)||[]).sort().join()!==required.sort().join())
    return required.length?'Keep '+required.join(' and ')+' exactly once.':'Remove the extra braces.';
  return '';
}
export function formatLine(settings,key,values={},max=4096){
  if(!Object.hasOwn(formats,key))throw Error('Unknown wording');
  const original=formats[key][0];
  const fill=s=>s.replace(token,t=>String(values[t.slice(1,-1)]??''));
  const custom=settings?.[key];
  if(!lineError(key,custom)){
    const text=fill(custom.trim());
    if(text.length<=max)return text;
  }
  return fill(original);
}
export function eventHeading(text,group,settings){
  const cut=text.indexOf('\n');
  if(cut<0||!group||!settings?.events)return text;
  const output=formatLine(settings,'events',{group})+text.slice(cut);
  return output.length<=4000?output:text;
}
