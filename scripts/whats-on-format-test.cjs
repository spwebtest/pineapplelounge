// Exercise only the pure FormData builder. No live service, Telegram or owner access.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/pineapple-calendar-test/index.ts'),'utf8');
const start=source.indexOf('function announcementBody(');
const end=source.indexOf('Deno.serve(',start);
assert(start>0&&end>start);
const body=vm.runInNewContext(stripTypeScriptTypes(source.slice(start,end))+'\nannouncementBody',{FormData,URL});
require('../weekly-event-lists.js');
const {fromSnapshot,whatsOn}=globalThis.PineappleEventLists;
const snapshot=require('./weekly-event-lists-test.cjs');
for(const settings of [undefined,{pineLabel:'🍍 More events & socials',cjsLabel:'👉 CJ’s <details>',afterdarkUrl:'https://club.example/book?x=1&y=2'}]){
  for(const pack of fromSnapshot(snapshot,settings).packs){
    const result=body(pack.topic,pack.announcement.replaceAll('\n','\r\n'));
    const text=result.get('text');
    if(pack.topic==='socials'){
      assert(!result.has('entities'));
      assert.match(text,/Local walk/);
      continue;
    }
    const links=whatsOn.clubLinks(pack.topic,settings);
    assert.equal(text,'[TEST] '+links.map(x=>x.label).join('\n'));
    assert.deepEqual(JSON.parse(result.get('entities')).map(({type,offset,length,url})=>{
      assert.equal(type,'text_link');
      return {label:text.slice(offset,offset+length),url};
    }),links);
    assert.equal(JSON.parse(result.get('link_preview_options')).is_disabled,true);
    assert(!result.has('parse_mode'));
  }
}
for(const value of ['Custom <message>','One\nhttps://example.org\n\nTwo\njavascript:alert(1)','Hi\nhttps://example.org\n\nTwo\nhttps://user:pass@club.example']){
  const result=body('cjs',value);
  assert.equal(result.get('text'),'[TEST] '+value);
  assert(!result.has('entities'));
}
console.log('What’s On two-link formatting, UTF-16 offsets, custom edits and socials passed.');
