/* Catalogue metadata for the Games filters. These are the member action and
   the prompt they see or hear, independent of who hosts and what artwork is
   available. Match whole names only: Guess the Song and Guess the Songs differ. */
window.PineGameTraits = (() => {
  'use strict';
  const key = value => String(value ?? '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
  const catalogue = new Map();
  function add(names, responses, media, variant = '') {
    const traits = {responses, media};
    for (const name of names) catalogue.set(key(name) + '/' + key(variant), traits);
  }

  // Lock In uses text clues and one privately typed answer. The button to
  // open a private conversation doesn't answer the question.
  add([
    'Lock In or Pass', 'Custom Lock In', 'Guess the Song', 'Guess the Song Lock In',
    'Guess the Movie — Lock In or Pass', 'Guess the Movie — Movie Lock In', 'Guess the Movie',
    'Guess the Celebrity', 'Celebrity Lock-In', 'Who Am I? — Celebrity Lock In',
    'Where’s Scotty Lock-In', 'Mystery Monday · Lock-In', 'Mystery Member'
  ], ['private'], ['text']);
  add(['Mystery Monday', 'Where’s Scotty?', 'Who Am I?'], ['private'], ['text'], 'Lock In');
  add(['The Flirt Factor', 'Flirt Factor', 'Mr & Mrs', 'Match Lab', 'Your Perfect Match',
    'Sisters from Another Mister', 'Brothers from Another Mother', 'Opposites Attract',
    'My Nemesis'], ['private'], ['text']);

  // Several titles in a single video round, not one answer per round.
  add(['Guess the Songs'], ['multiple'], ['video']);
  add(['Saturday Six', 'Memory Chain', 'Double Trouble', 'Tenable'], ['multiple'], ['text']);
  add(['Memory Mayhem', 'What’s Missing?', 'Friday Five', 'Spot the Difference'], ['multiple'], ['picture']);
  add(['Missing Notes', 'The Missing Notes', 'Musical Notes'], ['typed'], ['text', 'audio']);
  add(['Soundtrack Saturday', 'Soundtrack Sunday', 'Name That Sound'], ['typed'], ['audio']);
  add(['Rewind Friday'], ['typed'], ['text', 'audio']);
  add(['Pineapple Catchphrase', 'Catchphrase'], ['typed'], ['picture', 'video']);
  add(['Mystery Monday'], ['typed', 'private'], ['picture', 'text']);
  add(['Clue Reveal'], ['typed', 'private'], ['text']);
  add([
    'Celebrity Guess by Squares', 'Guess the Movie by Squares', 'Guess the Landmark by Squares',
    'Guess the PinePal by Squares', 'Guess the Object by Squares', 'Guess the Album Cover by Squares',
    'Square Reveal', 'Mystery Celebrity', 'Mystery Object', 'Where’s Scotty Wednesday',
    'Zoom In!', 'Magnify Monday', 'Tiny Detail Tuesday', 'Take a Closer Look Thursday',
    'Focus Friday', 'Spot It Saturday', 'Squinting Sunday', 'Missing Link Monday',
    'Two Clues Tuesday', 'What’s the Link Wednesday?', 'Say What You See', 'Rebus Riddles',
    'Solve It Saturday', 'Think It Thursday', 'Teaser Tuesday', 'Sunday Brain Fry'
  ], ['typed'], ['picture']);
  add(['Figure It Out Friday', 'Pineapple Puzzles', 'Pineapple Connections', 'Odd One Out'],
    ['typed'], ['picture', 'text']);
  add(['Sunday Caption Club'], ['typed', 'photo'], ['picture']);
  add(['Sunday Roast'], ['typed', 'gif', 'photo'], ['text']);
  add(['Snap It Saturday', 'Saturday Scavenger Hunt', 'AI Photo Transformation',
    'Transform Thursday', 'Transformation Thursday'], ['photo'], ['text']);
  add(['Thank GIF It’s Friday', 'GIF Challenge'], ['gif'], ['text']);

  // A rating is one poll, not a separate round of voting.
  add(['Crime Ratings', 'Rate the Flirt', 'Flirt or Divert'], ['rating', 'poll'], ['text']);
  add([
    'Showdown Saturday', 'Showdown Poll', 'Classic Showdown', 'Battle of the Best',
    'Choo Choo Choose Tuesday', 'Blind Battle', 'Ranking Showdown', 'Blind Ranking',
    'Real or Ridiculous?', 'Filth or Innocent Friday', 'Make It Up Monday',
    'Truth or Trash Tuesday', 'Whopper Wednesday', 'Truth or Twaddle Thursday',
    'Fibbing Friday', 'Spot the Porky Saturday', 'Pineapple Court', 'Porky Pineapple'
  ], ['poll'], ['text']);
  add([
    'Mixed Game', 'Filth or Innocent?', 'The Bluff', 'Pineapple Imposter',
    'Pineapple Traitors', 'Majority Rules', 'Predict the Poll', 'Majority Match',
    'Majority Monday', 'Think Like Them Thursday', 'Survey Says Saturday',
    'Survey Says Sunday', 'Sell It Saturday', 'Tunes Tuesday', 'Telly Tuesday', 'Film Friday'
  ], ['typed', 'poll'], ['text']);
  add(['Pineapple Murder Mystery', 'Murder Mystery', 'Pineapple Manor Murder Mystery',
    'Deal or No Deal', 'Deal or No Deal Games', 'Deal or No Deal Classic'],
    ['typed', 'poll'], ['text', 'picture']);
  add(['Caption Chaos'], ['typed', 'poll'], ['picture']);
  add(['Pineapple Horse Racing', 'Horse Racing', 'Horse Race', 'Pineapple Park Horse Racing',
    'Horse Racing / Sweepstake', 'Saturday Sweepstake', 'Sweepstake Saturday', 'Finish Line Friday'],
    ['spectator'], ['video']);
  // Watching the spin is enough until someone has to name another player.
  add(['Wheel of Misfortune'], ['spectator', 'typed'], ['video']);
  add(['Game Lobby', 'Bot Game Lobby', 'Roll the Dice'], ['button'], ['text']);
  add(['Insult Generator'], ['typed', 'button'], ['text']);

  add([
    'Scotty’s Quickie', 'Scotty’s Quickies', 'Daily Teaser', 'Scott’s Daily Teaser', 'Morning Glory',
    'Where’s Scotty? – Hot and Cold', 'Where’s Scotty? — Hot & Cold', 'Where’s Scotty? Hot or Cold',
    'Mystery Location', 'Who Am I?', 'In Five Words', 'One Word', 'One Word Friday',
    'Word Play Wednesday', 'Word Ladder', 'Wordle', 'Wordle – Guess the Word', 'Word Scramble',
    'Word Scramble · Word Play', 'Saturday Scramble', 'Missing Letters', 'Word Bridge',
    'Drop a Letter', 'Vowel Vanish', 'The Last Word', 'The Forbidden Word', 'Describe It',
    'Numbers & Letters', 'What’s Next?', 'Maths Mayhem', 'Emoji Decoder', 'Code Cracker',
    'Crack the Code', 'Pineapple Countdown', 'Sunday Connections', 'Put It in Order',
    'Size Matters', 'The Closest Wins', 'Closest Wins', 'Truth or Dare', 'Wrong ’Un Monday',
    'Wrong ’Un Sunday', 'Wrong ’Un / What a Wrong ’Un / Wrong ’Un Monday',
    'Price Is Right', 'The 1% Challenge', 'Pineapple Fortunes', 'Family Fortunes Friday',
    'What Would They Say Wednesday?', 'Top Answer Tuesday', 'Mingle Monday', 'Say It Sunday',
    'Sunday Storytime', 'Sunday Swap', 'Sunday Excuses', 'For F… Sake Thursday',
    'Friday Fill in the Blank', 'Friday Flirt-Off', 'Find the Lie Friday', 'Spot the Lie Sunday',
    'Saturday Survival', 'Member Takeover', 'What Happens Next',
    'The Million Pound Question / Ladder', 'Mastermind', 'The Chase', 'The Weakest Link',
    'Pointless', 'Fifteen to One', 'Only Connect', 'University Challenge', 'The Big Fat Quiz',
    'Showdown Quiz', 'Quiz Battle', 'Word Battle', 'Puzzle Showdown', 'Pineapple Auction',
    'The Polo Game', 'Polo – Kiss or Miss', 'The Polo Game – Kiss or Miss'
  ], ['typed'], ['text']);
  add(['Mystery Box'], ['typed'], ['text'], 'Weekly six-clue round');

  // These hosts present a choice or an animation, but the person hosting sets
  // how players submit their decisions or win a challenge.
  add(['Race Around the World', 'Escape the Island', 'The Great Treasure Hunt',
    'Higher or Lower', 'Pick Your Fate', 'Risk It', 'Mystery Box'], [], ['text']);
  add(['Pineapple Fight Night', 'Showdown Fight', 'PinePal Showdown',
    'Couples Clash', 'Team Showdown'], [], ['video']);

  // The shared topic quiz host accepts all four clue formats. An on-screen
  // multiple-choice question is not automatically a Telegram poll.
  add([
    'Soap Quiz', 'Music Quiz', 'Sports Quiz', 'Film Quiz', 'TV Quiz', 'General Knowledge Quiz',
    'Geography Quiz', 'History Quiz', 'Comedy & Sitcoms Quiz', 'Gaming Quiz', 'Decades Quiz',
    'Christmas Quiz', 'Scottish Quiz', 'Mixed Pineapple Quiz', 'Quiz Builder'
  ], ['typed'], ['text', 'picture', 'video', 'audio']);

  // Unreviewed, rotating or undefined formats must never imply a no-typing game.
  return function gameTraits(name, variant = '') {
    const id = key(name) + '/';
    const match = catalogue.get(id + key(variant)) || catalogue.get(id);
    return match ? {responses: [...match.responses], media: [...match.media]} : {responses: [], media: []};
  };
})();
