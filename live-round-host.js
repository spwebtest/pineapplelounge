// Pineapple live rounds v1. Only the public board is used for copying or presenting.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const title = new URLSearchParams(location.search).get('variant');
  const couple = title === 'Mr & Mrs';
  const ranking = title === 'Blind Ranking';
  const survival = title === 'Saturday Survival';
  if (!couple && !ranking && !survival) return;

  const node = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  const button = (label, press, primary = false) => {
    const el = node('button', label, primary ? 'primary' : '');
    el.type = 'button';
    el.onclick = press;
    return el;
  };
  const actionRow = (...buttons) => {
    const row = node('div', '', 'actions');
    row.append(...buttons);
    return row;
  };
  const field = (parent, caption, id, value, rows = 1, limit = 80) => {
    const label = node('label', caption);
    const box = node(rows > 1 ? 'textarea' : 'input');
    if (rows > 1) box.rows = rows;
    box.id = id;
    box.autocomplete = 'off';
    box.value = value;
    box.maxLength = limit;
    box.required = true;
    label.append(box);
    parent.append(label);
    return box;
  };
  const key = s => s.trim().normalize('NFKC').toLocaleLowerCase('en-GB').replace(/\s+/gu,' ');
  const lines = (id, separator = /\n/) => $(id).value.split(separator).map(x => x.trim()).filter(Boolean);
  const unique = list => new Set(list.map(key)).size === list.length;
  const notify = msg => { $('notice').textContent = msg; };
  let game;
  const board = $('board'), tools = $('controls');
  document.title = title + ' · Pineapple Games';
  $('heading').textContent = title;
  const fields = $('fields');
  $('config').hidden = false;

  if (couple) {
    $('intro').textContent = 'Ask both partners the same question. Take their answers separately, reveal them together and award one point for each match.';
    const pair = node('div', '', 'pair inputs');
    field(pair, 'First PinePal', 'first', 'Sunny', 1, 36);
    field(pair, 'Second PinePal', 'second', 'Pip', 1, 36);
    fields.append(pair);
    field(fields, 'Questions · one per line', 'questions', [
      'Who is more likely to pack the whole wardrobe for one night away?',
      'What would you both order after a night out?',
      'Who would get lost with the sat nav on?',
      'Where would you go for a surprise weekend away?',
      'Which of you is more likely to laugh at the wrong moment?'
    ].join('\n'), 8, 6000);
    $('guide').textContent = 'Use up to 30 questions. Agree which answers you can share before revealing them.';
  } else if (ranking) {
    $('intro').textContent = 'Show one item at a time. Ask the group where it belongs from 1 (best) to 5. Each slot locks as soon as you confirm.';
    field(fields, 'Category', 'category', 'Friday night takeaway');
    field(fields, 'Five items · one per line in reveal order', 'items',
      'Fish and chips\nPepperoni pizza\nChicken tikka masala\nSalt and chilli chips\nDoner kebab', 5, 500);
    $('guide').textContent = 'Only the current item and the locked rankings appear on the board.';
  } else {
    $('intro').textContent = 'Run a challenge, eliminate one player, then move to the next challenge. The last PinePal standing wins.';
    field(fields, 'Players · one per line or separated by commas', 'names', 'Sunny, Pip, Coco, Peach', 2, 1600);
    field(fields, 'Challenges · one per line', 'challenges', [
      'Name a fruit without the letter A. Last valid reply goes out.',
      'Send a different animal emoji each. Last unique reply goes out.',
      'Name a city starting with B. Last valid reply goes out.'
    ].join('\n'), 6, 8000);
    $('guide').textContent = 'Use 2–40 distinct names. You can edit each challenge before playing. The list repeats if needed.';
  }

  $('config').onsubmit = event => {
    event.preventDefault();
    let players, rounds;
    if (couple) {
      players = [$('first').value.trim(), $('second').value.trim()];
      rounds = lines('questions');
      if (!players.every(Boolean) || !unique(players)) return notify('Choose two different PinePal names.');
    } else if (ranking) {
      players = [];
      rounds = lines('items');
      if (!$('category').value.trim()) return notify('Enter a category.');
      if (rounds.length !== 5 || !unique(rounds) || rounds.some(s => s.length > 80))
        return notify('Add five different items of up to 80 characters each, one per line.');
    } else {
      players = lines('names', /[,\n]/);
      rounds = lines('challenges');
      if (players.length < 2 || players.length > 40 || !unique(players) || players.some(s => s.length > 36))
        return notify('Use 2–40 different names of up to 36 characters each.');
    }
    if (!ranking && (!rounds.length || rounds.length > (couple ? 30 : 40) || rounds.some(s => s.length > 220)))
      return notify('Use 1–' + (couple ? 30 : 40) + ' lines with up to 220 characters per question or challenge.');
    game = {
      players, rounds, step: 0, slots: Array(5).fill(''), locked: false,
      score: 0, answers: null, match: false, eliminated: [], edits: []
    };
    $('setup').hidden = true;
    $('stage').hidden = $('restart').hidden = false;
    draw();
  };

  function restart() {
    if (!confirm('Return to setup and clear this game?')) return;
    game = null;
    tools.replaceChildren();
    board.replaceChildren();
    $('stage').hidden = $('restart').hidden = true;
    $('setup').hidden = false;
    notify('');
    window.scrollTo(0,0);
  }
  $('restart').onclick = restart;
  $('home').onclick = e => {
    if (game && !confirm('Leave and clear this game?')) e.preventDefault();
  };
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(board.innerText);
      notify('Board copied. Paste it into your chat.');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(board);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      notify('Select Copy on your device to copy the highlighted board.');
    }
  };
  function present(active) {
    document.body.classList.toggle('present', active);
    $('board').setAttribute('aria-live', active ? 'off' : 'polite');
    notify('');
    window.scrollTo(0,0);
    $(active ? 'back' : 'present').focus({preventScroll:true});
  }
  $('present').onclick = () => present(true);
  $('back').onclick = () => present(false);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.body.classList.contains('present')) present(false);
  });

  function draw() {
    notify('');
    board.replaceChildren(node('div','Pineapple Games','eyebrow'), node('h1',title));
    tools.replaceChildren(node('div','Host controls','eyebrow'));
    if (couple) partners();
    if (ranking) rank();
    if (survival) eliminate();
    window.scrollTo(0,0);
  }

  function partners() {
    const {players, rounds, step, score, answers, match} = game;
    const last = step === rounds.length - 1;
    const points = score + Number(!!answers && match);
    board.append(node('div','Question ' + (step+1) + ' of ' + rounds.length + '  ·  ' + players.join(' & '),'strip'),
      node('h2', rounds[step]));
    if (!answers) {
      board.append(node('p','Send your answers separately. Will they match?'));
      tools.append(node('small','Enter both answers off screen. Only reveal answers the players have agreed to share.'));
      const boxes = players.map((name,i) => field(tools, name + '’s answer', 'answer' + i, '', 1, 120));
      tools.append(button('Reveal both answers', () => {
        const entries = boxes.map(el => el.value.trim());
        if (!entries.every(Boolean)) return notify('Enter both answers before revealing.');
        game.answers = entries;
        window.PineRound?.cue('reveal');
        game.match = key(entries[0]) === key(entries[1]);
        draw();
      }, true));
    } else {
      const pair = node('div', '', 'pair');
      players.forEach((name,i) => {
        const tile = node('div', '', 'answer');
        tile.append(node('small',name),node('span',answers[i]));
        pair.append(tile);
      });
      board.append(pair, node('div',match ? 'Match! +1' : 'Different answers','result'));
      tools.append(node('small','You decide whether different wording counts as a match.'),
        button(match ? 'Count as different' : 'Count as a match', () => {game.match = !game.match; draw();}));
      if (last) tools.append(button('Back to setup',restart));
      else tools.append(button('Next question', () => {
        game.score = points;
        game.answers = null;
        game.step++;
        draw();
      },true));
    }
    board.append(node('div', (answers && last ? 'Final score' : 'Score') + '  ·  ' + points + ' / ' + rounds.length,'strip'));
  }

  function rank() {
    const {step, rounds, slots, locked} = game;
    const finished = locked && step === 4;
    board.append(node('div',$('category').value.trim() + '  ·  ' + (finished ? 'Final ranking' : 'Pick ' + (step+1) + ' of 5'),'strip'));
    if (!locked) board.append(node('h2',rounds[step]),node('p','Where should this go? 1 is the best.'));
    if (locked && !finished) board.append(node('div','Locked in!','result'));
    const list = node('div','','slots');
    slots.forEach((name,i) => {
      const row = node('div','','slot' + (!name ? ' empty' : ''));
      row.append(node('b',i+1), node('span',name || 'Available'));
      list.append(row);
    });
    board.append(list);
    if (finished) return tools.append(node('h2','All five slots locked'),button('Back to setup',restart));
    if (locked) return tools.append(button('Reveal next item', () => {
      game.step++;
      game.locked = false;
      draw();
    },true));
    tools.append(node('h2','Choose an empty slot'));
    const picker = node('div');
    picker.id = 'ranks';
    let chosen;
    const lock = button('Lock selection', () => {
      if (chosen == null || slots[chosen] || game.locked) return;
      game.slots[chosen] = rounds[step];
      game.locked = true;
      window.PineRound?.cue(game.slots.every(Boolean) ? 'win' : 'reveal');
      draw();
    },true);
    lock.disabled = true;
    slots.forEach((name,i) => {
      const pick = button(i+1, () => {
        chosen = i;
        Array.from(picker.children).forEach(el => {
          el.classList.toggle('primary', el === pick);
          el.setAttribute('aria-pressed', String(el === pick));
        });
        lock.disabled = false;
        lock.textContent = 'Lock slot ' + (i+1);
      });
      pick.disabled = !!name;
      pick.setAttribute('aria-pressed','false');
      picker.append(pick);
    });
    tools.append(picker,lock);
  }

  function eliminate() {
    const {players, rounds, eliminated, edits} = game;
    const left = players.filter(p => !eliminated.includes(p));
    const step = eliminated.length;
    const winner = left.length === 1;
    board.append(node('div',winner ? 'Last PinePal standing' : 'Challenge ' + (step+1) + '  ·  ' + left.length + ' still in','strip'));
    if (winner) board.append(node('h2','🏆 ' + left[0],'big'),node('p','Survived every challenge!'));
    else {
      const prompt = edits[step] || rounds[step % rounds.length];
      const tiles = node('div','','tiles');
      left.forEach(name => tiles.append(node('span', name)));
      board.append(node('h2',prompt),tiles);
      const input = field(tools,'Challenge text','task',prompt,3,220);
      tools.append(button('Update board', () => {
        if (!input.value.trim()) return notify('Add the challenge before updating.');
        edits[step] = input.value.trim();
        draw();
      }));
      const label = node('label','Who is out?');
      const out = node('select');
      out.id = 'out';
      out.add(new Option('Choose a PinePal',''));
      left.forEach(name => out.add(new Option(name,name)));
      label.append(out);
      const drop = button('Eliminate selected player', () => {
        if (!left.includes(out.value)) return;
        if (input.value.trim() !== prompt) return notify('Update the board before eliminating a player.');
        game.eliminated.push(out.value);
        window.PineRound?.cue(left.length===2 ? 'win' : 'elimination');
        draw();
      },true);
      drop.disabled = true;
      out.onchange = () => { drop.disabled = !out.value; };
      tools.append(label, drop);
    }
    if (step) {
      const last = eliminated[step-1];
      board.append(node('div',last + ' is out','result'));
      const undo = button('Undo last elimination', () => {
        game.eliminated.pop();
        draw();
      });
      tools.append(winner ? actionRow(undo,button('Back to setup',restart)) : undo);
    }
  }
})();
