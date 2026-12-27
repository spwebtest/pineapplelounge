// Only the reviewed, named attendance fields are returned. The caller verifies
// the dates, club links and destination against the current calendar.
const topics = new Set(['cjs', 'afterdark', 'ecclesia', 'socials']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const minute = 60_000;
const weekMs = 7 * 24 * 60 * minute;
const london = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function ukMinute(ms) {
  if (!Number.isFinite(ms) || !Number.isFinite(new Date(ms).getTime())) {
    throw Error('Could not check the current UK time.');
  }
  const parts = Object.fromEntries(london.formatToParts(ms).map(p => [p.type, p.value]));
  return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute;
}

export function ukDate(ms) {
  return ukMinute(ms).slice(0, 10);
}

// Use UTC for date-only arithmetic so every Monday–Sunday span has seven days.
function dayNumber(value) {
  if (typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    const ms = Date.parse(value + 'T00:00:00Z');
    if (Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value) return ms;
  }
  throw Error('Choose a valid calendar date.');
}

function ukInstants(value) {
  const nominal = Date.parse(value + ':00Z');
  // Both GMT and British Summer Time must be tried. A clock change can
  // give a local minute either zero or two possible instants.
  return [nominal - 60 * minute, nominal].filter(time => ukMinute(time) === value);
}

function schedule(value, now, monday, firstDate) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw Error('Choose a UK date and time to the nearest minute.');
  }
  const date = value.slice(0, 10);
  const day = dayNumber(date);
  const matches = ukInstants(value);
  if (!matches.length) throw Error('That time is skipped when UK clocks go forward. Choose another time.');
  if (matches.length !== 1) throw Error('That time occurs twice when UK clocks go back. Choose another time.');
  const [time] = matches;
  if (time - now < 2 * minute || time - now > 8 * weekMs) {
    throw Error('Choose a time at least two minutes and no more than eight weeks ahead.');
  }
  if (day < monday - weekMs) throw Error('Schedule no earlier than the Monday before the selected week.');
  if (date > firstDate) throw Error('Schedule on or before the first event date.');
  return new Date(time).toISOString();
}

function clubKey(value) {
  const name = value.toLowerCase().replace(/[^a-z]/g, '');
  return name.includes('ecclesia') ? 'ecclesia' : name.includes('afterdark') ? 'afterdark' :
    name.includes('cjs') ? 'cjs' : '';
}

function validateStart(event, dispatchMs) {
  const time = event.time.trim();
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)) return;
  const local = event.date + 'T' + time.slice(0, 5);
  // Use the earlier occurrence in October. A skipped March time has
  // passed as soon as the clock jumps forward beyond it.
  const [first] = ukInstants(local);
  const seconds = Number(time.slice(6));
  if (first === undefined ? ukMinute(dispatchMs) >= local : dispatchMs >= first + seconds * 1000) {
    throw Error('Choose a delivery time before each event starts.');
  }
}

function namedPoll(poll, events) {
  if (poll?.anonymous !== false || (poll.is_anonymous !== undefined && poll.is_anonymous !== false)) {
    throw Error('Review the named poll. Everyone who can see it will see who voted and how.');
  }
  const {question, options, multiple_answers} = poll;
  if (typeof question !== 'string' || !question.trim() || question.trim().length > 290) {
    throw Error('Enter a question of up to 290 characters.');
  }
  if (!Array.isArray(options) || options.length < 2 || options.length > 12) {
    throw Error('Choose between 2 and 12 answers.');
  }
  const answers = Array.from(options, option => {
    if (typeof option !== 'string' || !option.trim() || option.trim().length > 100) {
      throw Error('Enter an answer of up to 100 characters for each choice.');
    }
    return option.trim();
  });
  if (new Set(answers.map(a => a.toLowerCase())).size !== answers.length) {
    throw Error('Give each answer different wording.');
  }
  const combined = events.length === 2 && events[0].date === events[1].date &&
    events.some(e => e.source === 'clubs') &&
    events.some(e => e.source === 'socials' && /pre[ -]?drinks/i.test(e.title));
  if (typeof multiple_answers !== 'boolean' || (events.length === 1 && multiple_answers) ||
      (events.length > 1 && !combined && !multiple_answers)) {
    throw Error('Check whether the selected events need single or multiple answers.');
  }
  return {question: question.trim(), options: answers, multiple_answers, anonymous: false};
}

export function validateBatch(batch, nowMs = Date.now()) {
  const {week, items, local_time} = batch ?? {};
  const monday = dayNumber(week);
  if (new Date(monday).getUTCDay() !== 1) throw Error('Select a week starting on a Monday.');
  if (!Array.isArray(items) || items.length < 1 || items.length > 16) {
    throw Error('Choose between 1 and 16 attendance polls.');
  }
  const today = ukDate(nowMs);
  const seen = new Set();
  let firstDate;
  const reviewed = Array.from(items, item => {
    if (!topics.has(item?.topic)) throw Error('Choose a supported attendance test topic.');
    if (!Array.isArray(item.events) || item.events.length < 1 || item.events.length > 10) {
      throw Error('Choose between 1 and 10 events per poll.');
    }
    const events = Array.from(item.events, event => {
      const {source, id, date, title, time, club, association} = event ?? {};
      if ((source !== 'clubs' && source !== 'socials') || typeof id !== 'string' || !uuid.test(id) ||
          typeof title !== 'string' || !title.trim() || typeof time !== 'string' ||
          typeof club !== 'string' || typeof association !== 'string') {
        throw Error('Reload the calendar and choose the events again.');
      }
      const destination = source === 'clubs' ? clubKey(club) :
        association ? clubKey(association) : 'socials';
      if (destination !== item.topic) throw Error('Check the attendance topic against the event and its club link.');
      const key = source + ':' + id.toLowerCase();
      if (seen.has(key)) throw Error('Use each event only once across the selected polls.');
      seen.add(key);
      const day = dayNumber(date);
      if (day < monday || day >= monday + weekMs) throw Error('Choose events in the selected Monday to Sunday week.');
      if (date < today) throw Error('Choose events dated today or later in the UK.');
      if (!firstDate || date < firstDate) firstDate = date;
      return {source, id: id.toLowerCase(), date, title, time, club, association};
    });
    return {topic: item.topic, poll: namedPoll(item.poll, events), events};
  });
  const scheduled_at = schedule(local_time, nowMs, monday, firstDate);
  const dispatchMs = scheduled_at === null ? nowMs : Date.parse(scheduled_at);
  for (const item of reviewed) {
    for (const event of item.events) if (event.date === firstDate) validateStart(event, dispatchMs);
  }
  return {week, items: reviewed, scheduled_at};
}
