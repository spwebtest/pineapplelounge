import {lockRequest} from './bot-lock-session.js';
import {digest,edition,issueDate,when} from './daily-pineapple.mjs';
const $ = id => document.getElementById(id);
const pref = 'pineapple.daily.hidden.v1';
let fields = [], now = 0, version = 0, ready = false, body = '';
function node(tag,text,cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function update() {
  body = edition(now,fields.map(f=>({heading:f.heading,text:f.input.value,enabled:f.toggle.checked})));
  $('preview').textContent = body || 'Add a section to start your edition.';
  $('length').textContent = body.length+' / 4096 characters'+(body.length>4096?' · Shorten before copying':'');
  $('approve').checked = false;
  $('approve').disabled = !ready || !body || body.length>4096;
  $('copy').disabled = true;
  $('notice').textContent = '';
}
function section([heading,value,hint],i) {
  const toggle = node('input'), input = node('textarea'), reset = node('button','Reset');
  const label = node('label'), row = node('div','','row');
  toggle.type = 'checkbox';
  toggle.checked = true;
  try { toggle.checked = !JSON.parse(localStorage.getItem(pref)||'[]').includes(heading); } catch {}
  label.append(toggle,' '+heading);
  row.append(label,reset);
  input.setAttribute('aria-label',heading);
  input.placeholder = hint;
  input.rows = [2,3,5].includes(i)?4:2;
  reset.setAttribute('aria-label','Reset '+heading);
  $('sections').append(row,input);
  const field = {heading,toggle,input,dirty:false,value};
  function show() {input.hidden = !toggle.checked; reset.hidden = !toggle.checked;}
  show();
  toggle.onchange = () => {
    show();
    try { localStorage.setItem(pref,JSON.stringify(fields.filter(f=>!f.toggle.checked).map(f=>f.heading))); } catch {}
    update();
  };
  input.oninput = () => { field.dirty = true; update(); };
  reset.onclick = () => {
    if (field.dirty && !confirm('Replace your edits to '+heading+'?')) return;
    input.value = field.value;
    field.dirty = false;
    update();
  };
  return field;
}
function render(rounds) {
  const data = digest(rounds,now);
  $('stats').replaceChildren(...data.stats.map(([label,n])=>{
    const card = node('div');
    card.append(node('strong',String(n)),label);
    return card;
  }));
  $('list').replaceChildren(...data.activity.map(([name,state,at])=>{
    const row = node('div','','item');
    row.append(node('strong',name),node('span',state),node('small',at));
    return row;
  }));
  if (!data.activity.length) $('list').textContent = 'No games in this window.';
  $('window').textContent = 'Games Test · '+when(now-86400000)+' to '+when(now)+'. Results use scheduled closing times and count players per game. Coming up shows the next five games after today within a week.'+(rounds.length>=150?' Dashboard limit reached. Some rounds may be missing.':'');
  if (!fields.length) fields = data.fields.map(section);
  fields.forEach((f,i)=>{
    f.value = data.fields[i][1];
    if (!f.dirty) f.input.value = f.value;
  });
  $('desk').hidden = false;
  ready = true;
  update();
}
function clear() {
  version++;
  ready = false;
  $('desk').hidden = true;
  for (const id of ['sections','list','stats','preview','window','notice']) $(id).replaceChildren();
  fields = [];
  body = '';
  now = 0;
  $('refresh').disabled = false;
  $('status').textContent = 'Sign in through Admin Hub as the owner, then refresh.';
}
async function refresh() {
  const id = ++version;
  $('refresh').disabled = true;
  ready = false;
  update();
  $('status').textContent = 'Checking games…';
  try {
    const result = await lockRequest({op:'dashboard'});
    if (id!==version) return;
    if (result?.ok!==true || !Array.isArray(result.rounds)) throw Error();
    const next = Date.now();
    if (now && issueDate(now)!==issueDate(next) && fields.some(f=>f.dirty) &&
        !confirm('A new UK day has started. Discard yesterday’s edits and load today?')) {
      $('status').textContent = 'Previous edition retained for reference. Refresh to start today.';
      return;
    }
    if (now && issueDate(now)!==issueDate(next)) fields.forEach(f=>f.dirty=false);
    now = next;
    render(result.rounds);
    $('status').textContent = 'Owner · Updated '+when(now)+(fields.some(f=>f.dirty)?' · Your edited sections were kept.':'');
  } catch(e) {
    if (id!==version) return;
    if (['signin','denied'].includes(e.message)) return clear();
    $('status').textContent = 'Couldn’t load games. Refresh to retry.'+(now?' Previous preview is out of date.':'');
  } finally { if (id===version) $('refresh').disabled = false; }
}
$('approve').onchange = () => { $('copy').disabled = !ready || !$('approve').checked; };
$('copy').onclick = async () => {
  if (!ready || !$('approve').checked || !body || body.length>4096) return;
  if (issueDate(Date.now())!==issueDate(now)) {
    update();
    $('notice').textContent = 'Refresh for today’s edition first.';
    return;
  }
  const current = version, text = body;
  try {
    await navigator.clipboard.writeText(text);
    if(current===version && body===text) $('notice').textContent = 'Copied. Nothing has been posted.';
  } catch {
    if(current===version) $('notice').textContent = 'Select the preview text and copy manually.';
  }
};
$('refresh').onclick = refresh;
window.addEventListener('storage',e=>{
  if ((!e.key || e.key==='pineapple.community.auth.v1') && !e.newValue) clear();
});
window.addEventListener('pagehide',clear);
window.addEventListener('pageshow',e=>{if(e.persisted) refresh();});
refresh();
