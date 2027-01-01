// Stable IDs for the existing Game Engines gallery. Only Quiz and Puzzle
// accept a list of simple question / answer pairs without more setup.
export const engines = [
  { id: 'quiz', name: 'Quiz', href: 'quiz-host.html' },
  { id: 'puzzle', name: 'Puzzle', href: 'screenshot-game-host.html' },
  { id: 'auction', name: 'Auction Engine', href: 'strategy-engine-host.html?engine=auction' },
  { id: 'bluff', name: 'Bluffing Engine', href: 'strategy-engine-host.html?engine=bluff' },
  { id: 'adventure', name: 'Branching Adventure Engine', href: 'adventure-branching-host.html' },
  { id: 'catchphrase', name: 'Catchphrase', href: 'pineapple-catchphrase.html' },
  { id: 'code', name: 'Code Cracker', href: 'code-cracker-host.html' },
  { id: 'connections', name: 'Connections Engine', href: 'strategy-engine-host.html?engine=connections' },
  { id: 'creative', name: 'Creative Answers Engine', href: 'strategy-engine-host.html?engine=creative' },
  { id: 'deal', name: 'Deal or No Deal Classic', href: '' },
  { id: 'deal-teams', name: 'Deal or No Deal Teams', href: '' },
  { id: 'dice', name: 'Dice', href: '' },
  { id: 'estimation', name: 'Estimation Engine', href: 'strategy-engine-host.html?engine=estimation' },
  { id: 'fortunes', name: 'Fortunes', href: 'pineapple-fortunes.html' },
  { id: 'challenge', name: 'Group Challenge Engine', href: 'strategy-engine-host.html?engine=challenge' },
  { id: 'horse-racing', name: 'Horse Racing', href: '' },
  { id: 'hot-cold', name: 'Hot and Cold', href: '' },
  { id: 'lockin', name: 'Lock-In', href: 'game-format-builder.html' },
  { id: 'match', name: 'Match', href: '' },
  { id: 'memory', name: 'Memory', href: 'memory-game-host.html' },
  { id: 'message', name: 'Message Generator Engine', href: 'insult-generator.html' },
  { id: 'notes', name: 'Missing Notes', href: '' },
  { id: 'polo', name: 'Polo', href: 'polo-game-host.html' },
  { id: 'prediction', name: 'Prediction Engine', href: 'strategy-engine-host.html?engine=prediction' },
  { id: 'race', name: 'Race & Resources Engine', href: 'race-around-world.html' },
  { id: 'risk', name: 'Risk & Reward Engine', href: 'strategy-engine-host.html?engine=risk' },
  { id: 'mission', name: 'Secret Missions Engine', href: 'strategy-engine-host.html?engine=mission' },
  { id: 'size', name: 'Size Matters', href: 'size-matters-host.html' },
  { id: 'square', name: 'Square Reveal', href: 'square-reveal-host.html' },
  { id: 'treasure', name: 'Treasure Hunt Engine', href: 'adventure-treasure-host.html' },
  { id: 'versus', name: 'Versus', href: 'versus-game-host.html' },
  { id: 'wheel', name: 'Wheel of Misfortune', href: 'wheel-of-misfortune.html' },
  { id: 'ladder', name: 'Word Ladder', href: 'word-ladder-host.html' },
  { id: 'wordplay', name: 'Word Play', href: 'game-format-builder.html?mode=word' },
  { id: 'wordle', name: 'Wordle', href: 'wordle-host.html' },
];

export function contentUrl(engine) {
  const url = 'community-planning.html?manager=games&tab=saved';
  return engines.some(e => e.id === engine) ? url + '&engine=' + encodeURIComponent(engine) : url;
}

export function questionKey(row) {
  const normalize = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return JSON.stringify([normalize(row.question), normalize(row.answer)]);
}

function requirePairs(rows, maximum) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > maximum) {
    throw Error('Choose 1–' + maximum + ' questions.');
  }
  for (const row of rows) {
    if (typeof row?.question !== 'string' || typeof row.answer !== 'string' ||
        !row.question.trim() || !row.answer.trim()) {
      throw Error('Each question needs text and an answer.');
    }
  }
}

export function quizData(rows) {
  requirePairs(rows, 100);
  return {
    game: 'quiz', category: 'Mixed Pineapple', title: 'Question Library',
    questions: rows.map(row => ({
      type: 'open', round: row.category || row.topic || 'Round 1',
      question: row.question.trim(), answer: row.answer.trim()
    }))
  };
}

function puzzleData(rows) {
  requirePairs(rows, 8);
  const items = rows.map(({question, answer}) => {
    if (question.trim().length > 500 || answer.trim().length > 300) {
      throw Error('Puzzle accepts up to 500 characters per question and 300 per answer.');
    }
    return { question: question.trim(), answer: answer.trim(), explanation: '' };
  });
  return {
    game: 'screenshot', variant: 'Pineapple Puzzles', title: 'Pineapple Puzzles',
    theme: 'pineapple', items
  };
}

// Hand off to setup in the same tab. Neither a game's resume slot nor any
// prepared import is touched. No question text or answer goes in the URL.
export function openQuestionHost(engine, rows) {
  if (engine !== 'quiz' && engine !== 'puzzle') {
    throw Error('Open this engine in Content to finish setting up its game format.');
  }
  const data = engine === 'quiz' ? quizData(rows) : puzzleData(rows);
  try {
    sessionStorage.setItem('pineapple.questions.' + engine, JSON.stringify(data));
  } catch {
    throw Error('Allow session storage in this browser to open questions in a host.');
  }
  location.href = engines.find(e => e.id === engine).href + '?from=questions';
}
