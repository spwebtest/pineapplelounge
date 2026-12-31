import test from 'node:test';
import assert from 'node:assert/strict';
import {patter} from './pineapple-patter.mjs';
const ask=(text,previous,options={})=>patter({
  text,s:text.toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim(),
  previous,...options
});

test('Natural requests, dialect and common typos work without a prompt list',()=>{
  for(const text of ['Got any jokes?','Give me a joke','Tell us a joke','Tell me a funny joke',
    'Joke please','Can I have a joke?','Tell me another joke','I want a joke',
    'Tell me something funny','Make me laugh 😂','Gies a wee laugh','Gie us a joke will ye?',
    'Hey Pineapple, any good dad jokes?','Can ye tell us a wee joek pls','dadjoke','Got any joks?',
    'Gimme your best pun','What’s your funniest joke?','Want a laugh? Give us a joke!'])
    assert.equal(ask(text)?.key,'joke',text);
  for(const text of ['I’ve got a joke','I know a joke','I can tell a joke','Anyone hear that joke?',
    'No more jokes','Please don’t tell me a joke','That was a joke','I’m only joking',
    'Why did you tell me a joke?','The joke was awful','I have a joke for you',
    'I want to tell you a joke','You’re a joke','You’re joking','Scott tells jokes','What a joke!'])
    assert.equal(ask(text),undefined,text);
});

test('Follow-ups require the right context and refer to a stable joke index',()=>{
  const lines=ask('Tell me a joke').lines;
  assert.ok(lines.length>=12);
  assert.equal(new Set(lines).size,lines.length);
  for(const text of ['One more','another one please','a better one','any more?','more',
    'Aye, go on','Can you do another?','that was awful, tell me another one','Keep them coming!']){
    assert.deepEqual(ask(text,'joke').lines,lines,text);
    assert.deepEqual(ask(text,'patter').lines,lines,text);
    assert.equal(ask(text,'day'),undefined,text);
  }
  const explanations=lines.map((line,previousJoke)=>{
    const response=ask('Why?','joke',{previousJoke});
    assert.equal(response.key,'patter');
    assert.notEqual(response.lines[0],line);
    return response.lines[0];
  });
  assert.equal(new Set(explanations).size,lines.length);
  assert.match(ask('I don’t get it','joke',{previousJoke:1}).lines[0],/bread rolls/);
  for(const previousJoke of [-1,undefined,null,1.5,lines.length,'constructor'])
    assert.equal(ask('why','joke',{previousJoke}),undefined);
  assert.equal(ask('Why?','work',{previousJoke:1}),undefined);
});

test('A groan gets a gentle response unless they clearly join in the banter',()=>{
  const quiet=ask('That was terrible','joke');
  assert.equal(quiet.key,'patter');
  assert.notDeepEqual(ask('That was terrible 😂','joke'),quiet);
  for(const settings of [{voice:'classic'},{voice:'friendly'},{level:1},{match:false}])
    assert.deepEqual(ask('That was terrible 😂','joke',settings),quiet);
  assert.equal(ask('😂','joke').key,'patter');
  assert.equal(ask('That was a belter','joke').key,'patter');
  assert.equal(ask('That was terrible 😂','day'),undefined);
});

test('Short answers make sense in context across shifts and weekend plans',()=>{
  for(const [text,previous,key] of [
    ['How’s your day been?',undefined,'day'],['How are ye?',undefined,'day'],
    ['Nae bad thanks','day','day'],['I’m knackered','day','day'],
    ['I’m on nights','day','work'],['Two hours left','work','work'],
    ['I’ve just finished my shift','work','work'],['Just a quiet one','work','weekend'],
    ['Any plans for the weekend?',undefined,'weekend'],['Heading out for dinner','weekend','weekend'],
    ['Working all weekend','weekend','work']
  ])assert.equal(ask(text,previous)?.key,key,text);
  for(const text of ['Two hours','A meal','The pub','Fine thanks','Go on','Again','Why?','Another one','Hello'])
    assert.equal(ask(text),undefined,text);
});
