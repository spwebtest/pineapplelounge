import {cyclePick,validCycle,nextWeekday} from './daily-theme-cycle.mjs?v=2';

const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const format=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const validWeeks=n=>Number.isInteger(n)&&n>=1&&n<=52;
function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text)node.textContent=text;
  return node;
}
function label(text,control){
  const node=el('label',null,text);
  node.append(control);
  return node;
}
function button(cls,text,fn){
  const b=el('button',cls,text);
  b.type='button';
  b.onclick=fn;
  return b;
}
function weeksInput(cls,weeks){
  const input=el('input',cls);
  input.type='number';
  input.inputMode='numeric';
  input.min='1';
  input.max='52';
  input.step='1';
  input.required=true;
  input.value=weeks;
  return input;
}

// Edit an isolated draft. Only the weekday panel's Save button persists it.
export function cycleEditor(panel,rule){
  const day=weekdays[rule.weekday-1];
  const box=el('section','themeCycle');
  box.setAttribute('aria-label',day+' repeat and rotation');
  box.hidden=true;
  panel.append(box);
  const start=el('input','cycleStart');
  start.type='date';
  start.required=true;
  const length=weeksInput('cycleWeeks',2);
  const pattern=el('select','cyclePattern');
  pattern.add(new Option('Return to main between themes','return'));
  pattern.add(new Option('Continuous rotation','continuous'));
  const order=el('select','cycleOrder');
  order.add(new Option('In order','sequence'));
  order.add(new Option('Random order','random'));
  const repeat=el('input','cycleRepeat');
  repeat.type='checkbox';
  const settings=el('div','cycleSettings');
  const repeatLabel=el('label','repeatLabel');
  repeatLabel.append(repeat,'Repeat cycle');
  settings.append(label('Starting '+day,start),label('Weeks on main theme',length),
    label('Rotation pattern',pattern),label('Alternative order',order),repeatLabel);

  const instruction=el('small','cycleInstruction');
  const list=el('ol','cycleList');
  const choice=el('select','cycleAdd');
  choice.setAttribute('aria-label','Choose an alternative for '+day);
  const add=button('addAlternative','Add',()=>{
    if(!choice.value)return;
    items.push({id:choice.value,weeks:'1'});
    draw();
    list.lastElementChild.querySelector('input').focus();
  });
  add.setAttribute('aria-label','Add alternative for '+day);
  const picker=el('div','cyclePicker');
  picker.append(choice,add);
  choice.onchange=()=>{add.disabled=!choice.value};
  const feedback=el('div','cycleFeedback');
  feedback.setAttribute('role','status');
  const preview=el('ol','cyclePreview');
  const heading=el('strong',null,'First twelve weeks');
  const note=el('small',null,'Calendar picks and special occasions can override a week. The cycle keeps counting.');
  box.append(settings,instruction,el('strong',null,'Alternative themes'),list,picker,feedback,heading,preview,note);

  let primary='',available=new Map(),items=[];
  function values(){
    const data={
      cycle_start:start.value,cycle_weeks:length.valueAsNumber,cycle_repeat:repeat.checked,
      cycle_order:order.value,cycle_pattern:pattern.value,alternative_theme_ids:items.map(a=>a.id),
      cycle_alternative_weeks:items.map(a=>Number(a.weeks))
    };
    if(!primary||!available.has(primary))throw Error('Choose a Ready main theme for '+day+'.');
    if(!start.value||((start.valueAsDate.getUTCDay()||7)!==rule.weekday))
      throw Error('Choose a '+day+' as the starting date.');
    if(!validWeeks(data.cycle_weeks))throw Error('Choose 1 to 52 whole weeks for the main theme.');
    if(!items.length)throw Error('Add at least one alternative theme.');
    if(items.some(a=>a.id===primary))throw Error('Remove the main theme from the alternatives.');
    if(items.some(a=>!available.has(a.id)))throw Error('Remove unavailable alternatives or restore their eligibility.');
    if(!data.cycle_alternative_weeks.every(validWeeks))
      throw Error('Choose 1 to 52 whole weeks for each alternative.');
    if(!validCycle({...rule,...data,mode:'cycle',regular_theme_id:primary}))
      throw Error('Check the dates and theme choices before saving.');
    return data;
  }
  function refreshPreview(){
    instruction.textContent='Before the start date the main theme runs each week. '+
      (pattern.value==='continuous'
        ?(repeat.checked?'All themes run in turn, then the cycle starts again.':'All themes run once in turn, then the main theme returns and stays.')
        :(repeat.checked?'The main theme returns between alternatives.':'After one alternative the main theme returns and stays.'))+
      (order.value==='random'?' Random order shuffles the list for each pass.':'');
    start.setAttribute('aria-invalid',String((start.valueAsDate?.getUTCDay()||7)!==rule.weekday||!start.value));
    length.setAttribute('aria-invalid',String(!validWeeks(length.valueAsNumber)));
    preview.replaceChildren();
    heading.hidden=preview.hidden=note.hidden=true;
    if(box.hidden)return;
    let data;
    try{data=values()}catch(error){feedback.textContent=error.message;return}
    feedback.textContent='';
    const current={...rule,...data,mode:'cycle',regular_theme_id:primary};
    for(let i=0;i<12;i++){
      const date=new Date(start.valueAsNumber+i*604800000);
      const iso=date.toISOString().slice(0,10);
      const id=cyclePick(current,iso);
      const item=el('li',id===primary?'cycleMain':'cycleChange');
      const time=el('time',null,format.format(date));
      time.dateTime=iso;
      item.append(time,el('span',null,available.get(id)||'Unavailable'));
      preview.append(item);
    }
    heading.hidden=preview.hidden=note.hidden=false;
  }
  function draw(){
    const options=[...available].filter(([id])=>id!==primary&&!items.some(a=>a.id===id));
    choice.replaceChildren(new Option(options.length?'Choose an alternative':'No other Ready themes',''),
      ...options.map(([id,name])=>new Option(name,id)));
    choice.disabled=!options.length;
    add.disabled=true;
    list.replaceChildren();
    items.forEach((item,i)=>{
      const name=available.get(item.id)||'Unavailable theme';
      const row=el('li','cycleAlternative');
      const alternative=el('strong',null,item.id===primary?name+' · main theme':name);
      const weeks=weeksInput('altWeeks',item.weeks);
      weeks.setAttribute('aria-label','Weeks for '+name);
      const check=()=>weeks.setAttribute('aria-invalid',String(!validWeeks(weeks.valueAsNumber)));
      check();
      weeks.oninput=()=>{item.weeks=weeks.value;check();refreshPreview()};
      const actions=el('div','cycleActions');
      function move(step){
        const j=i+step;
        if(j<0||j>=items.length)return;
        [items[i],items[j]]=[items[j],items[i]];
        draw();
        list.children[j].querySelector('input').focus();
      }
      const up=button('cycleUp secondary','↑',()=>move(-1));
      const down=button('cycleDown secondary','↓',()=>move(1));
      up.disabled=i===0;
      down.disabled=i===items.length-1;
      up.setAttribute('aria-label','Move '+name+' up');
      down.setAttribute('aria-label','Move '+name+' down');
      const remove=button('cycleRemove secondary','Remove',()=>{
        items.splice(i,1);
        draw();
        (list.children[i]?.querySelector('input')||list.lastElementChild?.querySelector('input')||choice).focus();
      });
      remove.setAttribute('aria-label','Remove '+name);
      actions.append(up,down,remove);
      row.append(alternative,label('Weeks',weeks),actions);
      list.append(row);
    });
    refreshPreview();
  }
  function commit(saved){
    if(saved.mode!=='cycle'&&items.length)return;
    start.value=saved.cycle_start||nextWeekday(rule.weekday);
    length.value=saved.cycle_weeks??2;
    order.value=saved.cycle_order||'sequence';
    pattern.value=saved.cycle_pattern||'return';
    repeat.checked=saved.cycle_repeat!==false;
    items=(saved.alternative_theme_ids||[]).map((id,i)=>({
      id,weeks:String(saved.cycle_alternative_weeks?.[i]??1)
    }));
    draw();
  }
  function update({active,choices,primary:selected}){
    box.hidden=!active;
    primary=selected;
    available=new Map(choices.map(t=>[t.id,t.name]));
    draw();
  }
  start.oninput=length.oninput=order.onchange=pattern.onchange=repeat.onchange=refreshPreview;
  commit(rule);
  return {update,values,commit};
}
