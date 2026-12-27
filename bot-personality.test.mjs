import test from 'node:test';
import assert from 'node:assert/strict';
import {voices,settings,defaults,dailyVoice,decide,choose,library,validateLines} from './bot-personality.mjs';
import {studioDraft} from './personality-voices.mjs';
const chat=(text,extra={})=>decide({text,via:'reply',...extra});
test('Only direct replies and mentions qualify',()=>{
 for(const via of ['other',undefined,'','bot','forward'])assert.deepEqual(chat('Hi!',{via}).lines,[]);
 for(const text of ['  ',' /start','/faq','a'.repeat(501),null])assert.deepEqual(chat(text).lines,[]);
 assert.equal(chat('Hello!',{via:'mention'}).key,'hello');
});
test('Kindness, impatient prompts, Scottish banter and a fresh start',()=>{
 for(const [text,key] of [
   ['You’re a wee star!','thanks'],['Thanks, you cheeky pineapple!','thanks'],
   ['Thanks for your help','thanks'],['You’re fucking brilliant','thanks'],['Love you!','thanks'],['You are amazing','thanks'],['Good morning','hello'],
   ['You’re taking too long','slow'],['Cheeky pineapple','tease'],
   ['Shut up, Pineapple! 😂','bold'],['Shut up Pineapple','bold'],
   ['What are the rules?','help'],['Scott says he’s funnier than you','scott'],
   ['Sorry, I went too far','apology'],['Sorry I upset you','apology'],
   ['What colour is the table?','general']
 ])assert.equal(chat(text).key,key,text);
 assert.equal(chat('Go on',{previous:'scott'}).key,'callback');
 assert.equal(chat('Go on').key,'general');
 assert.equal(chat('Scott says he is better',{options:{jokes:false}}).key,'general');
 assert.equal(chat('You cheeky wee monkey 😂',{previous:'boundary'}).key,'mild');
 assert.equal(chat('You cheeky wee monkey 😂',{previous:'apology'}).key,'bold');
 assert.equal(chat('Thanks',{previous:'boundary'}).key,'thanks');
});
test('Care and boundaries take precedence even at maximum cheekiness',()=>{
 for(const voice of Object.keys(voices)){
   const opts={options:{voice,level:10,match:true}};
   for(const [text,key] of [
     ['Leave me alone 😂','quiet'],['Don’t reply to me!','quiet'],['Please stop replying','quiet'],
     ['I want to report bullying 😂','admin'],['I feel unsafe','admin'],
     ['I’m really upset. Haha','listen'],['Shut up! That wasn’t funny 😂','listen'],
     ['Please help, I’m stuck','help'],['Thanks for nothing','listen'],
     ['Shut up','boundary'],['Fuck off 😂','boundary'],['You’re an idiot','boundary']
   ])assert.equal(chat(text,opts).key,key,voice+' / '+text);
   assert.deepEqual(chat('Idiot',{...opts,previous:'boundary'}).lines,[]);
   assert.equal(chat('Lovely, thank you!',opts).key,'thanks');
   assert.notEqual(chat('I can’t stop laughing 😂',opts).key,'quiet');
   assert.deepEqual(chat('Idiot',{...opts,previous:'disengage'}).lines,[]);
 }
});
test('Banter dial, optional matching, variation and custom lines',()=>{
 const text='Shut up pineapple 😂';
 for(const [level,key] of [[1,'mild'],[4,'tease'],[7,'bold'],[10,'bold']])assert.equal(chat(text,{options:{level}}).key,key);
 assert.equal(chat(text,{options:{match:false}}).key,'mild');
 const lines=chat(text).lines;
 assert.match(lines[0],/piece of fruit/);
 const recent=[];
 for(let n=0;n<lines.length*2;n++){const picked=choose(lines,recent);assert.equal(picked,lines[n%lines.length]);recent.push(picked)}
 const custom=library({cheeky:{bold:['My crown stays on.'],tease:['@name']},other:{unknown:['No']}});
 assert.deepEqual(custom,{cheeky:{bold:['My crown stays on.']}});
 assert.deepEqual(chat(text,{custom}).lines,custom.cheeky.bold);
 assert.equal(chat('Sorry',{custom}).key,'apology');
 for(const bad of [[],[' '],['A','a'],['hello\nthere'],['a'.repeat(101)],['https://example.org'],Array.from({length:1000},(_,i)=>'a'.repeat(90)+i)])assert(validateLines(bad));
 assert.equal(validateLines(['One','Two','Three','Four','Five','Six']),'');
 assert.deepEqual(settings({voice:'constructor',match:42,level:12,jokes:'true'}),defaults);
});
test('Daily uses UK time, all voices have valid lines, and only preset indices can transfer',()=>{
 assert.equal(dailyVoice(new Date('2026-07-11T23:15Z')),dailyVoice(new Date('2026-07-12T21:15Z')));
 assert.equal(Object.keys(voices).length,10);
 for(const [name,voice] of Object.entries(voices)) {
   for(const key of ['hello','thanks','tease','bold','slow','opening','winner','welcome']){
     assert.equal(validateLines(voice[key]),'',name+'/'+key);assert(voice[key].length>=2);
     if(['opening','winner','welcome'].includes(key)){
       for(const id of [0,1])assert(studioDraft('#studio/'+name+'/'+key+'/'+id+'/friendly').value.includes(voice[key][id]));
     }
   }
 }
 for(const bad of ['#studio/constructor/opening/0/friendly','#studio/cheeky/hello/0/friendly','#studio/cheeky/winner/0/unknown','#studio/cheeky/winner/0/friendly/injected'])assert.equal(studioDraft(bad),null);
});
