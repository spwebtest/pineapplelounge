// Shared by the planner preview and the test bot. These lines never depend
// on a player's identity, their answer, or anything about an unrevealed result.
const lines = {
 friendly: {
  opening: ['Welcome in, PinePals! Who’s playing along?', 'Ready, PinePals? Here’s your first clue.', 'Pull up a seat, PinePals. Let’s play!'],
  halfway: ['Halfway there. See if this helps.', 'Still thinking it over? Here’s another hint.'],
  last: ['One last clue. Trust your instincts!', 'Still deciding? Take a look at this one.'],
  locked: ['Thanks for playing, PinePal!', 'Fingers crossed for you!', 'Good luck! 🤞'],
  passed: ['Take your time.', 'There’s still time to think.'],
  finalPass: ['Thanks for joining in!', 'Hope you enjoyed the clues!'],
  reveal: ['Ready to find out? 🎉', 'Here’s the moment we’ve been waiting for…', 'Let’s see how you got on!'],
  winner: ['A big cheer for our winner! 🎉', 'Beautifully played! 🏆', 'Well spotted! Take a bow.'],
  joint: ['A big cheer for our winners! 🎉', 'Sharing the spotlight today. Well played, everyone!'],
  none: ['There’s always the next round!', 'Thanks for following along. See you next time!'],
  missed: ['That was a tough one. Thanks for giving it a go!', 'Keep at it, PinePals. There’s always next time!'],
  showdown: ['Which gets your vote?', 'Pick your favourite!', 'Have your say, PinePals!']
 },
 cheeky: {
  opening: ['Right, PinePals. Thinking caps on, excuses ready.', 'Kettle on? Good. Let’s get nosy.', 'Time to put that head full of trivia to work.', 'I asked the kettle for a hint. It said it wasnae spilling the tea.'],
  halfway: ['Halfway there. Has the penny dropped yet?', 'Three clues down. A wee lightbulb moment, anyone?', 'I asked the lift for a clue. It gave me a wee hint on every level.'],
  last: ['Last orders for bright ideas!', 'This is it. Time for a wee educated guess.', 'Still on the fence? It’s getting shoogly.'],
  locked: ['My lips are sealed. 🤐', 'No take-backs, even for a biscuit.', 'Now for the hard bit. Looking innocent.'],
  passed: ['Playing the long game, I see.', 'Keeping your powder dry. I like it.'],
  finalPass: ['All that suspense! Better put the kettle on.', 'Keeping us guessing right to the end!'],
  reveal: ['Right, who’s about to shout “I knew it”?', 'Cue the drumroll on the biscuit tin…', 'Enough suspense. Even the pineapple’s sweating.'],
  winner: ['Take a bow, you absolute belter! 👑', 'Someone’s earned the big mug of tea. 🏆', 'That’s your bragging rights sorted! 🎉'],
  joint: ['Great minds think alike. Budge up on that podium! 🏆', 'We’re going to need a bigger podium! 🎉'],
  none: ['A room full of poker faces today!', 'Every last one of you kept me guessing!'],
  missed: ['That was a wee stinker. Rematch?', 'A win for the pineapple. I’ll try to stay humble. 🍍'],
  showdown: ['Pick a side. The fence is closed.', 'Decisions, decisions. No sitting on the fence!', 'Two choices. One vote. Here we go!']
 }
};

// Give the editor its own copy so a draft never mutates the built-in lines.
export function defaultLines(tone, stage) {
 if (!Object.hasOwn(lines, tone) || !Object.hasOwn(lines[tone], stage)) return [];
 return [...lines[tone][stage]];
}

// Only plain short replies are editable. The server supplies just the active
// tone's overrides, never a destination, Telegram options or a script.
export function validBanter(tone, overrides) {
 return Object.hasOwn(lines, tone) && !!overrides && typeof overrides === 'object' &&
  !Array.isArray(overrides) && Object.entries(overrides).every(([stage, choices]) =>
   Object.hasOwn(lines[tone], stage) && Array.isArray(choices) &&
   choices.length >= 1 && choices.length <= 5 &&
   Array.from(choices).every(s => typeof s === 'string' && s.trim() &&
    Array.from(s).length <= 100 && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(s)) &&
   new Set(choices.map(s => s.trim())).size === choices.length);
}

// Classic adds no banter. A stable seed keeps a repeated preview consistent.
export function voiceLine(tone, stage, seed = '', overrides) {
 if (!Object.hasOwn(lines, tone) || !Object.hasOwn(lines[tone], stage)) return '';
 const choices = overrides && Object.hasOwn(overrides, stage) && validBanter(tone, overrides)
  ? overrides[stage] : lines[tone][stage];
 let index = 0;
 for (const c of stage + '/' + seed) index = (31 * index + c.charCodeAt(0)) >>> 0;
 return choices[index % choices.length];
}
