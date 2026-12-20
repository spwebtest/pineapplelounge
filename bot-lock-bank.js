// Only owner responses contain titles or clues. No bank data is cached in browser storage.
const levels = ['easy','medium','hard','expert','nightmare'];
const supported = new Set(['lock-in-movie','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-mystery-monday']);
export const hasBank = id => supported.has(id);
const name = level => level.charAt(0).toUpperCase() + level.slice(1);
const choose = (array, random = Math.random) => array[Math.floor(random() * array.length)];
const validLevel = value => value === 'random' || levels.includes(value);

export function buildClues(card, difficulty, indirect, random = Math.random) {
  const level = difficulty === 'random' ? choose(levels, random) : difficulty;
  if (!levels.includes(level) || typeof indirect !== 'boolean') throw Error('Invalid level');
  // Harder rounds start and finish one step earlier. Standard rounds have direct hints.
  const sequence = indirect ? card.indirect : [...card.indirect.slice(0,4), ...card.direct];
  const start = 4 - levels.indexOf(level);
  return {level, clues:sequence.slice(start, start + 6)};
}

function valid(p) {
  return p && Number.isSafeInteger(p.revision) && p.revision >= 0 && validLevel(p.difficulty) &&
    typeof p.indirect === 'boolean' && p.byGame && typeof p.byGame === 'object' && !Array.isArray(p.byGame) &&
    Object.entries(p.byGame).every(([key,v]) => supported.has(key) && validLevel(v));
}

export function createBank({$, fields, games, run, manualOnly = false, initialLevel = null}) {
  const game = () => $('game').value;
  const title = () => games[game()].title;
  const select = $('bankItem');
  const level = $('difficulty');
  const style = $('indirect');
  const defaults = $('defaultDifficulty');
  const gameDefault = $('gameDifficulty');
  const defaultStyle = $('defaultIndirect');
  const inputs = [...fields, $('answer'), $('aliases')];
  const existing = () => inputs.some(el => el.value.trim());
  const snapshot = () => inputs.map(el => el.value);
  let prefs = null, all = [], choices = [], card = null, last = null, pickedLevel = '';
  let selectedGame = game();
  const edited = () => last && inputs.some((el,i) => el.value !== last[i]);
  const effective = () => prefs.byGame[game()] || prefs.difficulty;
  const summary = () => name(effective()) + (prefs.indirect ? ' · Harder to Google' : ' · Standard');
  const confirmReplace = () => !existing() || (last && !edited()) ||
    window.confirm('Replace your current clues, answer and spellings? Your scheduled games will stay as they are.');

  gameDefault.add(new Option('Use overall default',''));
  for (const target of [level,defaults,gameDefault]) {
    for (const value of [...levels,'random']) target.add(new Option(name(value),value));
  }
  function status(message) { $('pickStatus').textContent = message; }
  function hints() {
    $('styleNote').textContent = style.checked ? 'Six original riddles, starting with the trickiest.' :
      'Standard clues use direct hints. Harder levels start with riddles.';
    $('useDefaults').hidden = level.value === effective() && style.checked === prefs.indirect;
    $('loadRound').textContent = card && card.id === select.value ? 'Reload six clues' : 'Load six clues';
  }
  function draftIssue() {
    if (card && prefs && select.value !== card.id)
      return 'You selected a different round. Load its clues or reselect the round you were editing before reviewing.';
    return '';
  }
  function showDefaults() {
    defaults.value = prefs.difficulty;
    defaultStyle.checked = prefs.indirect;
    gameDefault.value = prefs.byGame[game()] || '';
    $('gamePrefLabel').textContent = title();
    $('bankDefaults').textContent = 'Defaults · ' + summary();
  }
  function resetControls() {
    level.value = manualOnly && validLevel(initialLevel) ? initialLevel : effective();
    style.checked = prefs.indirect;
    hints();
  }
  function clearCard() {
    last = card = null;
    pickedLevel = '';
    status('');
    if (manualOnly) $('cluePanel').hidden = $('answerPanel').hidden = $('manualAfterEdit').hidden = true;
  }
  function reset() {
    prefs = null;
    all = choices = [];
    clearCard();
    select.replaceChildren();
    $('settings').open = false;
    $('bank').hidden = $('picker').hidden = true;
    $('saveStatus').textContent = $('bankError').textContent = '';
    selectedGame = game();
  }
  function showGame(preserve = false) {
    selectedGame = game();
    const previous = preserve ? select.value : '';
    select.replaceChildren();
    $('bank').hidden = !supported.has(game());
    $('picker').hidden = !prefs || $('bank').hidden;
    $('remaining').textContent = '';
    $('saveStatus').textContent = '';
    if ($('picker').hidden) return;
    choices = all.filter(item => item.game === game());
    const fresh = choices.filter(item => !item.used).length;
    $('remaining').textContent = fresh + ' of ' + choices.length + ' unused';
    select.add(new Option(fresh ? 'Random unused round' : 'Choose a round',''));
    for (const item of choices) select.add(new Option(item.answer + (item.used ? ' · Used' : ''),item.id));
    if (choices.some(item => item.id === previous)) select.value = previous;
    showDefaults();
    if (!preserve || !validLevel(level.value)) resetControls();
    else hints();
  }
  function changeGame() {
    if (game() === selectedGame) return true;
    if (card) {
      if (!confirmReplace()) { $('game').value = selectedGame; return false; }
      for (const el of inputs) el.value = '';
    }
    clearCard();
    $('settings').open = false;
    showGame();
    return true;
  }
  function refresh(result, restart = false) {
    const preserve = !restart && !!prefs && (card || level.value !== effective() || style.checked !== prefs.indirect);
    if (restart) reset();
    if (result?.ok && valid(result.preferences) && Array.isArray(result.items) &&
        result.items.every(x => x && supported.has(x.game) && typeof x.answer === 'string' &&
          typeof x.id === 'string' && typeof x.used === 'boolean')) {
      prefs = result.preferences;
      all = result.items;
      $('bankError').textContent = '';
    } else {
      prefs = null;
      all = [];
      $('bankError').textContent = manualOnly ? 'Game bank unavailable. Reload this page to try again.' :
        'Game bank unavailable. Refresh the schedule to retry, or enter your own clues below.';
    }
    showGame(preserve);
  }
  function fill() {
    const result = buildClues(card,level.value,style.checked);
    fields.forEach((el,i) => { el.value = result.clues[i]; });
    $('answer').value = card.answer;
    $('aliases').value = card.aliases.join('\n');
    pickedLevel = result.level;
    last = snapshot();
    if (manualOnly) $('cluePanel').hidden = $('answerPanel').hidden = $('manualAfterEdit').hidden = false;
    status('Loaded · ' + name(pickedLevel) + (style.checked ? ' · Harder to Google' : ' · Standard') +
      '. Edit any clue below before reviewing.');
    hints();
  }
  function changeRoundControls() {
    hints();
    if (!card) return;
    if (edited() || select.value !== card.id) {
      status('Your draft is unchanged. Load six clues to replace it with this selection.');
    } else fill();
  }
  function load(thenHost = false) {
    const pool = choices.filter(item => !item.used);
    const fresh = pool.filter(item => item.id !== card?.id);
    const choice = select.value ? choices.find(item => item.id === select.value) : choose(fresh.length ? fresh : pool);
    if (!choice) return status('No unused rounds left here. Pick a previous round or write your own below.');
    if (!confirmReplace()) return;
    status('Loading clues…');
    run({op:'pick',id:choice.id}, result => {
      const next = result?.card;
      if (!result?.ok || next?.id !== choice.id || next.game !== game() || next.answer !== choice.answer ||
          !Array.isArray(next.aliases) || !Array.isArray(next.indirect) || next.indirect.length !== 10 ||
          !Array.isArray(next.direct) || next.direct.length !== 6) {
        return status('Couldn’t load this round. Your draft is unchanged. Please try again.');
      }
      card = next;
      select.value = card.id;
      fill();
      if (thenHost) hostManually();
    });
  }
  // Only a single-use reference crosses pages. The host retrieves the chosen
  // draft through the same owner check. This action never calls the scheduler.
  function hostManually() {
    if (!card || select.value !== card.id) return load(true);
    const clues = fields.map(field => field.value.trim());
    const answer = $('answer').value.trim();
    if (clues.some(x => !x || x.length > 300) ||
        new Set(clues.map(x => x.normalize('NFKC').replace(/\s+/gu,' ').toLowerCase())).size !== 6 ||
        !answer || answer.startsWith('/') || answer.length > 120) {
      status('Check the answer and enter six different clues before opening the builder.');
      $('pickStatus').scrollIntoView({block:'center'});
      return;
    }
    const key = 'pineapple.lock-in.manual.ticket';
    try { sessionStorage.removeItem(key); }
    catch { return status('Allow session storage in this tab to open the builder.'); }
    status('Opening the manual host…');
    run({op:'manualPrepare',id:card.id,game:card.game,difficulty:pickedLevel,clues,answer}, result => {
      if (!result?.ok || typeof result.ticket !== 'string' || !/^[a-f0-9-]{36}$/i.test(result.ticket)) {
        status('Couldn’t open the builder. Check the six clues and answer, then try again.');
        $('pickStatus').scrollIntoView({block:'center'});
        return;
      }
      try {
        sessionStorage.setItem(key,result.ticket);
        location.assign('game-format-builder.html?from=bank');
      } catch { status('Couldn’t open the builder. Allow session storage in this tab and try again.'); }
    });
  }
  function save() {
    const follow = !card && level.value === effective() && style.checked === prefs.indirect;
    const byGame = {...prefs.byGame};
    if (gameDefault.value) byGame[game()] = gameDefault.value;
    else delete byGame[game()];
    const proposed = {revision:prefs.revision,difficulty:defaults.value,indirect:defaultStyle.checked,byGame};
    $('saveStatus').textContent = 'Saving…';
    run({op:'preferences',preferences:proposed}, (result, error) => {
      if (!result?.ok || !valid(result.preferences) || result.preferences.revision !== proposed.revision + 1) {
        showDefaults();
        $('saveStatus').textContent = error === 'conflict' ?
          'Your defaults changed elsewhere. Refresh the schedule to load them.' :
          'Save unconfirmed. Refresh the schedule to check your defaults.';
        return;
      }
      prefs = result.preferences;
      showDefaults();
      if (follow) resetControls();
      else hints();
      $('saveStatus').textContent = 'Saved for future rounds.' + (!follow ? ' Your current selection is unchanged.' : '');
    });
  }
  select.onchange = () => {
    if (card && select.value !== card.id) status('Load six clues to switch rounds. Your draft is unchanged.');
    else status('');
    hints();
  };
  level.onchange = () => { initialLevel = null; changeRoundControls(); };
  style.onchange = changeRoundControls;
  $('loadRound').onclick = () => load();
  $('manualHost').onclick = $('manualAfterEdit').onclick = hostManually;
  $('useDefaults').onclick = () => { initialLevel = null; resetControls(); changeRoundControls(); };
  defaults.onchange = gameDefault.onchange = defaultStyle.onchange = save;
  return {refresh,reset,changeGame,draftIssue};
}
