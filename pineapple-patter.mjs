// Only called for an addressed turn, after the caller's safety and help checks.
// Keep each explanation with its joke. A short-lived index is enough for “why?”.
const pairs=[
  ['The chippy asked if I wanted my supper wrapped. I said, “Aye, it’s for my birthday.”',
    'They meant paper to keep it warm. I was hoping for a bow and a wee gift tag.'],
  ['I asked the baker for a dozen rolls. He got down on the floor and managed six.',
    'I wanted bread rolls. The baker started doing forward rolls.'],
  ['Ordered a tartan blanket last week. It’s still at the sorting office getting checked.',
    '“Checked” means inspected, but the blanket’s already covered in checks.'],
  ['I asked my bank for a statement. They said, “You spend an awful lot in the chippy.”',
    'I wanted a list of transactions. The bank made a statement about my eating habits.'],
  ['I got engaged in the tinned fruit aisle. Only place I could afford a ring. 🍍',
    'A pineapple ring’s a fair bit cheaper than a diamond one.'],
  ['I tried stand-up in a lift. Tough crowd. Lost half the audience on the second floor.',
    'They got out at their floor. I took it as a review of my act.'],
  ['I asked the fruit bowl for a wee bit of peace. The pear made me a sandwich.',
    'In Scotland a “piece” can mean a sandwich. All I wanted was some peace.'],
  ['The DJ at the ceilidh asked for requests. I said, “Five minutes to get my breath back.”',
    'The DJ expected a song. I needed a rest after all that dancing.'],
  ['My watch asked if I’d started a workout. I was changing the duvet cover.',
    'Getting those last two corners in can feel like a full gym session.'],
  ['I’m writing a book about Scottish weather. Four seasons in and I’m still on page one.',
    'The weather changes so quickly here you can get all four seasons in a day.'],
  ['Told the cabbie to take me somewhere quiet. He switched the radio off and stopped talking.',
    'The cabbie made the taxi quiet without driving anywhere.'],
  ['I’m joining a pipe band. They said to bring my own pipes. The plumber’s coming at four.',
    'They meant bagpipes. I’ve gone and ordered plumbing.'],
  ['Set my alarm to the sound of applause. Slept in by three encores.',
    'Every time I hit snooze the applause starts up again. I’m milking it.'],
  ['I asked for a table by the window. The waiter said, “Give us a hand with this end.”',
    'I thought I’d get a window seat. The waiter wanted me to help move the table.'],
  ['My gym instructor said we’re working on my core today. I’ve hidden the apple corer.',
    'A gym instructor means tummy muscles. Fruit takes “core” a wee bit more literally.'],
  ['I put my step counter in the tumble dryer. Apparently I’ve walked ten miles in a towel.',
    'It counted every tumble as a step. The towel did all the work.']
];
const jokes=pairs.map(pair=>pair[0]);
const jokeRequest=/\b(?:tell|give|gie|gies|gimme|know|got|have|heard|crack|share|want|fancy|need|can i get|whats|what is|hit me with)(?: (?:us|me|a|an|one|some|any|another|the|your|yer|of|more|wee|good|decent|best|worst|funny|funniest|better|new|cheesy|cheeky|daft|bad|dad|dads|fruit|pineapple|scottish)){0,7} (?:jokes?|puns?)\b/;
const shortRequest=/^(?:(?:a|any|one|another|some|more|your|yer|best|wee|good|dad|fruit|pineapple|funny|new) ){0,5}(?:jokes?|puns?)(?: of the day| for me)?$/;
const again=/\b(?:another(?: (?:wee |better |funny )?one)?|one more|any more|more of those|next one|a better one|try again|do better|do another|what else (?:have )?(?:you|ye) got)\s*$|^(?:go on|again|more|keep (?:going|them coming)|and again|aye go on)$/;
const explain=/^(?:(?:can|could) you )?(?:why(?:s that)?|how come|what do you mean|explain(?: that| it| the joke| that one)?|(?:i )?(?:dont|didnt|didnae|dinnae|cannae) (?:get|understand)(?: it| that| that one| the joke)?)$/;
const laugh=/😂|🤣|😆|\b(?:lol|lmao|haha\w*|hehe\w*)\b/i;

export function patter({text='',s='',previous,previousJoke,voice='cheeky',match=true,level=7}={}) {
  const warm=match&&level>=3&&voice!=='classic'&&voice!=='friendly';
  const say=(key,label,...lines)=>({key,label,why:'A short reply about '+label.toLowerCase()+'.',lines});
  const q=s.replace(/\b(?:pl[sz]|please|pineapple bot|mate|pal|haha\w*|lol)\b/g,' ')
    .replace(/\b(?:joeks?|jkoes?|jokse|joks|jokee+|jokez)\b/g,'joke')
    .replace(/\bdadjokes?\b/g,'dad joke').replace(/\s+/g,' ').trim()
    .replace(/^(?:hey |hiya |hi )?pineapple /,'').replace(/ pineapple$/,'');
  const afterJoke=previous==='joke'||previous==='patter';
  const decline=/\b(?:dont|do not|didnt|never|not|no|nae|without|stop|cant|wont|wouldnt|isnt|wasnt|hate|sick of|fed up|had enough|why did|why would)\b/.test(q);
  const sharing=/^(?:(?:hey |hi |actually )?(?:i|we|they|he|she|ive|weve|theyve|ill|shell|hell) (?:just |already |can )?(?:know|have|heard|got|tell|crack|share|give)|want to hear|wanna hear)\b/.test(q);
  if(!decline&&!sharing&&(jokeRequest.test(q)||shortRequest.test(q)||afterJoke&&again.test(q)||
    /\b(?:make (?:me|us) laugh|(?:gie|gies|give|gimme)(?: me| us)? a (?:wee )?(?:laugh|laff|giggle)|tell (?:me|us) something funny)\b/.test(q)))
    return {key:'joke',label:'A joke',why:'They asked for a joke or another one.',lines:[...jokes]};
  if(afterJoke){
    if(explain.test(q)&&Number.isInteger(previousJoke)&&pairs[previousJoke])
      return say('patter','The punchline',pairs[previousJoke][1]);
    if(/^(?:(?:that|it|that one|that joke) was |thats )?(?:a bit |so |absolutely |pure )?(?:terrible|awful|shocking|rubbish|dire|brutal|bad|painful|rotten|rank|a stinker)$/.test(q))
      return warm&&laugh.test(text)?say('patter','A groaner','I’ll put that one straight back in the tin. 😂','A groan counts. I checked the rules.'):
        say('patter','A groaner','Fair enough. I’ll retire that one.');
    if((!q&&laugh.test(text))||/^(?:that was |thats |what )?(?:a belter|class|brilliant|hilarious|funny|a cracker|a good one|quality)$/.test(q))
      return say('patter','A laugh',warm?'A laugh! Right, I’m putting that on the poster. 😂':'Glad that one landed! 😄');
  }
  if(/\b(?:hows?|how (?:are|is|was)|how has) (?:your day|yer day|you doing|you getting on|things|it going|it gaun)\b|\bhow (?:are|r) (?:you|u|ye)\b|^(?:awright|alright) (?:you|pal|there)$/.test(q))
    return warm?say('day','Your day','Still upright in the fruit bowl, so I’m counting that as a win. How’s your day been?','Aye, doing fine. What’s been the best bit of your day?'):
      say('day','Your day','Doing well, thanks for asking. How’s your day been?');
  if(/\b(?:any plans|what (?:are you|you|you doing)|whats (?:on|happening)|doing (?:much|anything))\b.*\bweekend\b|^(?:weekend plans|got much on this weekend)$/.test(q))
    return say('weekend','Weekend plans',warm?'I’ve pencilled in a lie-in. In permanent marker. What about you?':'A quiet one here. What have you got planned?');
  if(/\b(?:just|finally|thats me|ive) (?:home from work|finished(?: my)? (?:work|shift)|clocked off|finished for the day)\b/.test(q))
    return say('work','The end of a shift','Feet up at last! Was it a long one?','That’s you off the clock. Anything nice planned?');
  if(/\b(?:im|i am|ive been|still|just|busy|back) (?:at work|working|on shift|on nights|on days|on a night shift)\b|^(?:work|working|at work|night shift|on nights|on shift)(?: (?:today|tonight|again|all day|all weekend))?$/.test(q))
    return say('work','Work','How long have you got left on shift?','Busy one, or is the clock barely moving?');
  if(previous==='work'&&/^(?:aye |about |another |only |just |ive got )?(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|a few) (?:hours?|hrs?|minutes?|mins?)(?: (?:to go|left|yet|more))?$/.test(q))
    return say('work','Time on shift','Hope it flies by. What’s the first thing you’re doing when you finish?');
  if(previous==='day'||previous==='work'||previous==='weekend'){
    if(/\b(?:knackered|tired|shattered|exhausted|long day|long shift|non stop|hectic|run off my feet)\b/.test(q))
      return say('day','A tiring day','Sounds like you could use a breather. Any chance of some time to yourself?');
    if(/\b(?:nothing much|not much|quiet one|staying in|stayin in|chilling|sofa|telly|relaxing|feet up|nae plans|no plans|takeaway)\b/.test(q))
      return say('weekend','A quiet night','Sounds good to me. What’s on the telly?','A wee night in sounds ideal. What’s on the menu?');
    if(/\b(?:going out|heading out|out with|out for|oot|pub|gig|cinema|pictures|dinner|a meal)\b/.test(q))
      return say('weekend','A night out','That sounds like a plan. Big night or home in time for a cuppa?');
    if(/^(?:aye |its |im |pretty |really |all |so far )?(?:good|great|fine|grand|alright|awright|sound|decent|not bad|nae bad|no bad|cant complain)(?: (?:ta|cheers|thanks|so far))?$/.test(q))
      return say('day','A good day','Good to hear. Anything you’re looking forward to?');
  }
}
