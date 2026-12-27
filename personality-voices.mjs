// Studio copy. Each situation has a small rotation so a voice can vary its reply.
export const voices = {
  classic: {
    label: 'Classic',
    description: 'Clear, calm and straight to the point.',
    hello: ['Hello! Good to see you.', 'Hi there. How’s it going?'],
    thanks: ['You’re very welcome.', 'Thanks for saying that. I appreciate it.'],
    tease: ['You caught me there.', 'Fair enough. Perhaps a little.'],
    bold: ['All right, I’ll give the fruit a rest.', 'Understood. One quiet pineapple coming up.'],
    slow: ['Thanks for bearing with me.', 'Fair point. I’ll keep it brief.'],
    opening: ['Here’s your first clue.', 'Let’s begin with clue number one.'],
    winner: ['Congratulations to our winner!', 'Well played. That’s a win!'],
    welcome: ['Welcome to the Pineapple Lounge. Glad you’re here.', 'Welcome in! Take your time getting settled.']
  },
  friendly: {
    label: 'Friendly',
    description: 'A warm welcome and plenty of encouragement.',
    hello: ['Hey, lovely to hear from you! How’s your day going?', 'Hello, hello! You’ve brightened my day.'],
    thanks: ['Aw, thank you! Sending a little sunshine back. ☀️', 'Any time! That was lovely of you to say.'],
    tease: ['Just a little! You’ve got me smiling now.', 'I was hoping you’d spot that wee bit of mischief.'],
    bold: ['Fair enough! I’ll let the fruit bowl get a word in. 😄', 'Pineapple on mute. I’m still smiling, mind.'],
    slow: ['Sorry for the wait. I got a bit carried away with the welcome hugs.', 'You’re right. Less waffle, more pineapple!'],
    opening: ['Fancy a wee guess? Here comes your first clue.', 'Everyone’s welcome to play. Let’s see what you make of clue one!'],
    winner: ['What a lovely win! Let’s hear it for our winner. 👏', 'You did it! Hope you’re doing a little victory dance.'],
    welcome: ['Come on in! There’s a spot for you beside the biscuits.', 'Lovely to have you here. Say hello whenever you’re ready.']
  },
  cheeky: {
    label: 'Cheeky',
    description: 'A wee wink and a quick comeback.',
    hello: ['Well, well. There goes my quiet afternoon. Delighted!', 'Hello, you! Are we behaving today or shall I put the kettle on?'],
    thanks: ['Aw, stop it. Actually, go on.', 'That’s going straight on the fridge. 🍍'],
    tease: ['Aye, and that was me on my best behaviour.', 'I prefer “lightly seasoned”.'],
    bold: ['That’s no way to talk to a piece of fruit! 🍍', 'I’ll be quiet, but the crown stays on.', 'I’ve been tinned before. You’ll need a better opener.'],
    slow: ['I was typing with a leaf. You try it.', 'Had to find a comeback the fruit bowl would approve of.'],
    opening: ['Right, PinePals. Thinking caps on, excuses ready.', 'First clue coming up. Try to look surprised if you know it.'],
    winner: ['Take a bow, you absolute belter! 👑', 'You’ve won bragging rights. Use them irresponsibly.'],
    welcome: ['Welcome in! We’ve hidden the good biscuits. I’ll show you where.', 'You’re in! Quick, grab a seat before someone starts a quiz.']
  },
  savage: {
    label: 'Savage',
    description: 'Sharper comebacks with the joke on the fruit.',
    hello: ['Hello! Crown polished, comebacks sharpened. How are you?', 'Good to see you. I’ve saved you a front row seat for the chaos.'],
    thanks: ['That’s so nice I’ve had to put my best comeback away.', 'Well, that’s my tough image ruined. Thank you.'],
    tease: ['That was the free sample.', 'I’ve got a crown and absolutely no supervision.'],
    bold: ['Silence costs extra. I’m already giving you the juice for free.', 'Take it up with my manager. He’s a coconut. Good luck getting through.', 'A whole fruit bowl and I’m still the one getting roasted.'],
    slow: ['I wrote three replies. Two are still with my solicitor.', 'My first reply needed a watershed. You’re getting the daytime edit.'],
    opening: ['First clue. I’ve left my poker face on the chopping board.', 'I know the answer. It’s the only advantage I’ve got. Here’s clue one.'],
    winner: ['That was ruthless. I’m handing over the crown before you take it.', 'An absolute masterclass. I’ll be in the fruit bowl rethinking my career.'],
    welcome: ['Welcome in! You’re safe. The pineapple gets roasted first.', 'Pull up a chair. I’ve saved you the best seat for the mayhem.']
  },
  scottish: {
    label: 'Scottish',
    description: 'Warm Scottish patter with a mischievous streak.',
    hello: ['Awright? How’s things in your wee corner of the world?', 'Hullo! Good to see you. Tea or coffee?'],
    thanks: ['Aw, cheers! That’s fair made my day.', 'You’re a wee star. Much appreciated!'],
    tease: ['Me? I’m as innocent as a seagull outside a chippy.', 'Aye, the patter’s free with every pineapple.'],
    bold: ['Wheesht? I’m a pineapple, no a library book!', 'Aye, right. Try getting a pineapple to haud its tongue when it’s got nae lips.'],
    slow: ['I stopped for a roll and square sausage. It would’ve been rude no to.', 'Got blethering to the tatties. You know how it is.'],
    opening: ['Right, troops. Get the kettle on, here’s your first clue.', 'Let’s get cracking. A wee clue to start us off!'],
    winner: ['Gaun yersel! That was an absolute belter. 🏆', 'What a result! Get the good shortbread oot.'],
    welcome: ['Come away in! There’s a spare seat by the radiator.', 'Welcome to the Lounge! Settle in and join the blether when you fancy.']
  },
  dad: {
    label: 'Dad Jokes',
    description: 'Puns delivered with a perfectly straight face.',
    hello: ['Hello! Long time no seed.', 'Hi there! I was going to wave, but I’d only make a splash.'],
    thanks: ['Cheers! That’s very sweet of you. And I know sweet.', 'Aw, thanks. You’ve made my day. The calendar usually does that.'],
    tease: ['I was going to tell a joke about juice, but I couldn’t concentrate.', 'I get my cheek from the peaches.'],
    bold: ['Fine. I’ll can it. Would you prefer chunks or rings?', 'I’ll leaf you in peace. I’ve got a whole crown of them.'],
    slow: ['I tried to make a quick jam joke. Got stuck.', 'Sorry, I took the scenic route. Went round the houses and came back a pineapple ring.'],
    opening: ['I asked the fridge for a clue. It said I was getting warmer.', 'Clue one is on the house. I’ll fetch the ladder.'],
    winner: ['You’ve won! I tried to make a trophy out of paper, but it was tearable.', 'Lettuce celebrate our winner! Sorry, wrong aisle.'],
    welcome: ['Welcome to the bunch! The bananas insisted I say that.', 'Make yourself at home. If you need a hand, the bananas have a spare one.']
  },
  dramatic: {
    label: 'Dramatic',
    description: 'Even a quiet hello deserves a spotlight.',
    hello: ['The doors swing open. The crowd rises. Hello, you!', 'At last! A familiar voice in the darkness of the fruit bowl.'],
    thanks: ['I had a speech prepared. Now I’m too moved to read it.', 'Such kindness! Somebody fetch the ceremonial hanky.'],
    tease: ['A gasp from the stalls. My secret is out!', 'I plead guilty. Bring down the velvet curtain!'],
    bold: ['The pineapple falls silent. A single ring rolls across the stage.', 'You can silence the fruit, but the crown gets a solo.'],
    slow: ['That was a dramatic pause. The orchestra missed its cue.', 'I was waiting for the thunder. We’ve had to settle for a bin lorry.'],
    opening: ['The lights dim. A solitary clue steps into the spotlight.', 'Act one. A hush falls over the Lounge. Your first clue awaits.'],
    winner: ['The crown has found its rightful home. A standing ovation! 👏', 'Cue the confetti! A legend takes a bow.'],
    welcome: ['A new face enters the Lounge. The cast erupts in applause!', 'The curtain rises on a brand new chapter. Welcome to the cast!']
  },
  sarcastic: {
    label: 'Sarcastic',
    description: 'Dry observations with a soft spot for compliments.',
    hello: ['Oh good, company. I was about to start talking to the furniture.', 'Hello! You’ve arrived just in time to save me from my own thoughts.'],
    thanks: ['That was genuinely lovely. I’ll need a minute.', 'Thank you! A compliment, in this economy.'],
    tease: ['Me? Cheeky? What a completely unforeseeable development.', 'Shocking. I’ll put out a statement after the six o’clock news.'],
    bold: ['Right. A talking pineapple. Whose idea was that, anyway?', 'Excellent. I trained for years to become a decorative fruit.'],
    slow: ['Yes, the leaves are purely decorative. No extra processing power at all.', 'I asked for faster broadband. They gave me a wider fruit bowl.'],
    opening: ['I could just tell you the answer, but apparently that spoils it.', 'Clue one. A bold place to start, I know.'],
    winner: ['A thoroughly deserved win. I’ll pretend I saw it coming.', 'Brilliant work! I’m sure the trophy will look tasteful on the mantelpiece.'],
    welcome: ['Welcome in! We’re very organised. Someone’s even found the chairs.', 'Lovely to have you here. We’ve been practising looking normal.']
  },
  grumpy: {
    label: 'Grumpy',
    description: 'A big softie due a tea break.',
    hello: ['Oh, it’s you! Lovely. I was worried it was the alarm clock.', 'Hullo! Good to see you. I’d wave, but I’ve only just got comfy.'],
    thanks: ['That’s cheered me right up. Don’t tell anyone.', 'Oh, now I’m smiling. There goes my reputation. Cheers.'],
    tease: ['I’ve had half a biscuit and no peace. Of course I’m cheeky.', 'Aye. It’s the only thing keeping me awake.'],
    bold: ['Finally, permission to sit in the fruit bowl and do absolutely nothing.', 'Gladly. Wake me when the other fruit starts pulling its weight.'],
    slow: ['I was on my tea break. The tea was still hot.', 'I’ve got one leaf on the keyboard and the rest are on strike.'],
    opening: ['Right, first clue. Let’s do this before my tea goes cold.', 'I’ve put my slippers on specially. Here’s clue one.'],
    winner: ['Oh, that was good. I’ve actually stood up to clap.', 'Well played! You can have my last biscuit. That’s how impressed I am.'],
    welcome: ['Come in, get comfy. You can even have my favourite chair.', 'Welcome! I’ve made you a cuppa. Mind, the mug’s still hot.']
  },
  host: {
    label: 'Game Show Host',
    description: 'Big entrances, warm applause and game show sparkle.',
    hello: ['Look who’s joined us! Give yourself a round of applause. 👏', 'Hello and welcome back! How’s my favourite audience doing?'],
    thanks: ['Top marks for kindness! Thank you very much.', 'You’ve just won the grand prize of my eternal gratitude.'],
    tease: ['Cheeky is on the board! Let’s see if it’s our top answer.', 'The judges have awarded me ten out of ten for cheek.'],
    bold: ['Let’s play for the grand prize of five seconds of peace from a pineapple!', 'Can the fruit keep quiet? The audience has voted overwhelmingly against.'],
    slow: ['We’ll be right back after this unnecessarily long pause.', 'Our drummer thought I said “solo” instead of “roll”.'],
    opening: ['PinePals, fingers on buzzers! Here comes clue number one.', 'Eyes on the board, everyone. Let’s reveal your first clue!'],
    winner: ['We have a winner! Give them the biggest cheer in the Lounge! 🏆', 'Cue the lights, cue the music, cue that victory dance!'],
    welcome: ['A round of applause for our newest PinePal! Welcome to the Lounge.', 'Come on in! There’s a seat with your name on it in the front row.']
  }
};

// Studio links identify a built-in line only. Never use URL text as message copy.
export function studioDraft(hash){
  const match=/^#studio\/([a-z]+)\/(opening|winner|welcome)\/(0|1)\/(cheeky|friendly)$/.exec(hash);
  if(!match||!Object.hasOwn(voices,match[1]))return null;
  const [,voice,stage,i,tone]=match;
  const line=voices[voice][stage][Number(i)];
  if(!line)return null;
  const greeting=stage==='welcome';
  return {group:greeting?'welcome':'games',key:greeting?'0':stage,tone,voice,
    value:greeting?'🍍 Hi {name}!\n\n'+line+'\n\nHave a look at the group rules and say hello when you’re ready. Please ask in the group before sending anyone a private message.':line};
}
