// Offline only. Exercise the test pack controls with in-memory responses.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname,'..','community-planning.html'),'utf8');
const section = (start,end) => {
  const a = html.indexOf(start), b = html.indexOf(end,a);
  assert(a>=0 && b>a, 'Calendar controls not found');
  return html.slice(a,b);
};
const source = section('const packTestThreads=', 'const packBulk=button(') +
  section('const packHistoryRefresh=button(', 'packHistory.append(packHistoryRefresh,packHistoryRows)');

function el(tag,textContent=''){
  return {tag,textContent,children:[],append(...nodes){this.children.push(...nodes)},
    replaceChildren(){this.children=[];this.textContent=''}};
}
function setup(...responses){
  const packCards=[],requests=[];
  const scope = {
    packCards,packStatus:el('p'),packHistoryRows:el('div'),packGenerate:{disabled:false},
    readOnly:false,token:'fixture',key:'fixture',api:'https://fixture.invalid',
    packBusy:false,packApprovalUpdate(){},confirm:()=>true,el,
    button:(_,click)=>({click}),document:{createTextNode:text=>el('text',text)},
    FormData,fetch:async (url,{body})=>{
      requests.push({url,body});
      const next=responses.shift();
      if(next==='timeout')throw Error('Offline');
      return {ok:!next?.httpError,json:async()=>next};
    }
  };
  vm.runInNewContext(source+'\nthis.historyButton=packHistoryRefresh;',scope);
  scope.card=(topic,num=1)=>{
    const c={check:{checked:true},state:'ready',draft:{value:'Test'},status:el('p'),topic,
      files:Array.from({length:num},()=>new Blob(['fixture'],{type:'image/png'}))};
    packCards.push(c);
    return c;
  };
  scope.requests=requests;
  return scope;
}
const links=el=>el.children.filter(node=>node.tag==='a');
const packet=(thread_id,message_ids=[11,12])=>({status:'sent',thread_id,message_ids});
async function main(){
  let n=0;
  for(const [topic,thread] of Object.entries({cjs:777,afterdark:776,ecclesia:775,socials:781})){
    const ok=packet(thread);
    const invalid=[null,'timeout',{}, {...ok,httpError:true},{...ok,destination:'other'},
      {...ok,topic:'other'}, {...ok,status:'uncertain'},packet(0),packet(undefined),
      ...[null,[],[11],[0,12],[11,11],[-1,12],[1.2,12],[2**54,12],['11',12],11,'11',{}]
        .map(ids=>packet(thread,ids)),{...ok,duplicate:true,message_ids:[]}];
    for(const out of invalid){
      const env=setup(out,ok);
      const first=env.card(topic),second=env.card(topic);
      await env.packRun(env.packCards);
      assert.equal(first.state,'uncertain');
      assert.equal(first.check.checked,false);
      assert.match(first.status.textContent,/Check the test topic/);
      assert.equal(links(first.status).length,0);
      assert.equal(second.state,'ready');
      assert.equal(env.requests.length,1);
      assert.equal(env.packBusy,false);
      n++;
    }
    for(const duplicate of [false,true]){
      const env=setup({...ok,duplicate}),card=env.card(topic);
      await env.packRun([card]);
      assert.equal(card.state,'sent');
      assert.equal(env.requests[0].body.get('environment'),'test');
      assert.equal(env.requests[0].body.get('topic'),topic);
      assert.equal(links(card.status).length,2);
      assert.equal(links(card.status)[1].textContent,'View announcement');
      assert.equal(/Duplicate/.test(card.status.textContent),duplicate);
      n++;
    }
    for(const ids of [[11,12],[11,12,13],[11,12,13,14]]){
      const env=setup(packet(thread,ids)),card=env.card(topic,2);
      await env.packRun([card]);
      assert.equal(card.state,ids.length===3?'sent':'uncertain');
      n++;
    }
    const badRows=[{},packet(0),packet(thread,[11]),packet(thread,[11,11]),packet(thread,[0,12]),
      packet(thread,[1,2,3,4,5,6,7,8]),{...ok,status:'uncertain'},{...ok,status:'sending'}];
    const history=setup({deliveries:[ok,...badRows].map(row=>({...row,topic,created_at:'2026-01-01'}))});
    await history.historyButton.click();
    const [good,...rest]=history.packHistoryRows.children;
    assert.equal(rest.length,badRows.length);
    assert.equal(links(good).length,2);
    for(const row of rest){
      assert.equal(links(row).length,0);
      assert.doesNotMatch(row.children[0].textContent,/Delivered/);
    }
    n++;
  }
  const unavailable=setup({});
  await unavailable.historyButton.click();
  assert.match(unavailable.packHistoryRows.textContent,/unavailable/);
  console.log('Calendar UI passed '+(n+1)+' offline cases.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
