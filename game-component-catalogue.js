// Keep this inventory tied to cues the host actually plays. Media Lab also
// offers upload slots for future features, artwork and individual questions.
window.PineComponentCatalogue = (() => {
  'use strict';

  const games = [];
  const aliases = new Map();
  const key = value => String(value ?? '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

  function add(id, title, slots, defaults = [], names = [], folder = id) {
    const game = { id, title, folder, slots, defaults };
    games.push(game);
    for (const name of [id, title, ...names]) aliases.set(key(name), [game]);
    return game;
  }

  // PineRound titles have independent folders even when they share a host.
  const round = {
    intro: ['intro'],
    effects: ['correct-answer', 'wrong-answer', 'answer-reveal', 'countdown', 'elimination'],
    music: ['background'],
    winner: ['winner-video', 'victory-music'],
    outro: ['outro']
  };
  const matches = [];
  for (const { id, title, theme } of window.PineGameMatch.presentations()) {
    const names = id === 'the-missing-notes' ? ['Missing Notes'] : [];
    const game = add(id, title, round, ['intro', 'effects', 'winner', 'outro'], names);
    if (theme === 'match') matches.push(game);
  }
  aliases.set('matchlab', matches);

  // PineShow closes with a poster or speech. It has no outro video player.
  const show = { intro: ['intro'], music: ['background'], winner: ['winner-video', 'victory-music'] };
  add('polo-game', 'The Polo Game', show, ['intro', 'winner'], ['Polo – Kiss or Miss', 'The Polo Game – Kiss or Miss', 'Kiss or Miss']);
  add('pineapple-catchphrase', 'Pineapple Catchphrase', show, ['intro', 'winner'], ['Catchphrase']);
  add('pineapple-fortunes', 'Pineapple Fortunes', show, ['intro', 'winner'], ['Family Fortunes Friday']);

  // Classic and Battle read from the same media folder.
  const deal = {
    intro: ['intro'],
    effects: ['box-selected', 'box-suspense', 'blue-reveal', 'red-reveal'],
    music: ['background']
  };
  const editions = [
    add('deal-or-no-deal', 'Deal or No Deal Classic', deal),
    add('deal-or-no-deal-battle', 'Deal or No Deal Battle', deal, [], ['Deal or No Deal Teams'], 'deal-or-no-deal'),
    add('deal-or-no-deal-chaos', 'Deal or No Deal Chaos', deal),
    add('noel-or-no-noel', 'Noel or No Noel', deal, [], ['Christmas Classic', 'Noel or No Noel Classic']),
    add('noel-or-no-noel-chaos', 'Noel or No Noel Chaos', deal, [], ['Christmas Chaos'])
  ];
  aliases.set('dealornodealgames', editions);
  aliases.set('dealornodealeditions', editions);

  add('wheel-of-misfortune', 'Wheel of Misfortune', {
    intro: ['intro'],
    effects: ['spin', 'cheering', 'elimination', 'golden-pass', 'taking-out', 'elimination-power', 'back-in-game', 'final-two'],
    music: ['background'],
    winner: ['winner']
  }, ['effects', 'winner']);

  const courses = ['park', 'bog', 'hill', 'night', 'dust', 'twist'];
  // The course clips loop behind the selection screen. Play intro uses
  // only the race's opening video, independently of the chosen course.
  add('horse-race', 'Pineapple Horse Racing', {
    intro: ['intro'],
    effects: ['bell', 'hoof', 'ambience'],
    music: ['background', 'meet-music', ...courses.map(course => 'course-music-' + course)],
    winner: ['victory-music', 'fanfare', 'cheering']
  }, ['effects', 'music', 'winner'], [
    'Horse Racing', 'Horse Racing / Sweepstake', 'Saturday Sweepstake',
    'Sweepstake Saturday', 'Pineapple Park Horse Racing', 'Pineapple Park', 'Pineapple Grand National'
  ]);

  function forTitle(name, variant = '') {
    const label = key(name);
    const format = key(variant);
    if (format === 'lockin' || format === 'squarereveal') return [];
    if (format && (label === 'dealornodealgames' || label === 'dealornodeal')) {
      return aliases.get('dealornodeal' + format) || aliases.get(format)?.filter(game => editions.includes(game)) || [];
    }
    if (label === 'noelornonoel' && format) return aliases.get(label + format) || [];
    return aliases.get(label) || [];
  }

  return Object.freeze({ games, forTitle });
})();
