// node scripts/question-engines-test.cjs
// Isolated host setup and real Saved editor with synthetic data only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');

async function test() {
  const {engines, quizData, openQuestionHost, questionKey, contentUrl} = await import('../question-engines.mjs');
  const row = {question:'Fixture question?',answer:'Fixture answer',category:'General'};
  assert.equal(new Set(engines.map(e=>e.id)).size,engines.length);
  assert.equal(engines.length,35);
  for(const engine of engines) assert.match(contentUrl(engine.id),new RegExp('&engine='+engine.id+'$'));
  assert.equal(contentUrl('unknown'),contentUrl());
  assert.equal(questionKey(row),questionKey({question:' fIXture \t QUESTION? ',answer:'Fixture  answer'}));
  assert.notEqual(questionKey(row),questionKey({...row,answer:'Other'}));
  assert.throws(()=>quizData([]),/1–100/);
  assert.throws(()=>quizData(Array(101).fill(row)),/1–100/);
  assert.throws(()=>openQuestionHost('quiz',[{...row,answer:''}]),/answer/);
  assert.throws(()=>openQuestionHost('puzzle',Array(9).fill(row)),/1–8/);
  assert.throws(()=>openQuestionHost('puzzle',[{...row,question:'Q'.repeat(501)}]),/500/);
  assert.throws(()=>openQuestionHost('memory',[row]),/format/);
  const quiz = quizData(Array(100).fill(row));
  assert.equal(quiz.questions.length,100);
  assert.deepEqual(quiz.questions[0],{type:'open',round:'General',question:row.question,answer:row.answer});

  const content=read('community-planning.html');
  const editor=content.slice(content.indexOf('function contentBuilder('),content.indexOf('async function openTelegramHost('));
  assert.ok(editor.includes('showQuestionEngines'));
  const saved = '<!doctype html><main></main><script>'+
    "const el=(tag,t)=>{const x=document.createElement(tag);if(t)x.textContent=t;return x};"+
    "function button(text,fn){const b=el('button',text);b.onclick=fn;return b}"+
    'const catalogue=[];'+editor+
    "const panel=document.querySelector('main');"+
    "contentBuilder({id:'unassigned-content'},panel,{rounds:["+
    "{id:'a',title:'Question A',content_type:'Questions',status:'Used',question:'A?',answer:'Yes',hint:'Clue',variants:['Yep'],question_engines:['quiz','puzzle']},"+
    "{id:'b',title:'Question B',content_type:'Questions',status:'Ready',question:'B?',answer:'No'}"+
    "]},async rows=>{window.saved=rows},false,'Saved',async()=>{});panel.firstChild.open=true;</script>";
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:375,height:768}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(4500);
    const base='https://offline.invalid/';
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      const file=url.pathname.slice(1);
      if(url.origin+'/'===base){
        if(file==='community-planning.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:saved});
        if(file==='question-engines.mjs')return route.fulfill({contentType:'text/javascript; charset=utf-8',body:read(file)});
        if(['quiz-host.html','screenshot-game-host.html'].includes(file))return route.fulfill({contentType:'text/html; charset=utf-8',body:read(file)});
      }
      return route.abort();
    });
    await page.goto(base+contentUrl('quiz'));
    const picker=page.getByLabel('Filter saved questions by game engine');
    await picker.waitFor();
    assert.equal(await picker.inputValue(),'quiz');
    assert.equal(await page.getByText('Question B · Ready').count(),0);
    await page.getByText('Question A · Used').click();
    await page.getByText('Hint · Clue').waitFor();
    await page.getByText('Also accept · Yep').waitFor();
    await page.getByRole('button',{name:'Edit',exact:true}).click();
    await page.getByPlaceholder('Round title').fill('Updated');
    await page.getByRole('button',{name:'Save round'}).click();
    const savedRow=await page.evaluate(()=>window.saved.find(x=>x.id==='a'));
    assert.deepEqual(savedRow.question_engines,['quiz','puzzle']);
    assert.equal(savedRow.hint,'Clue');
    assert.deepEqual(savedRow.variants,['Yep']);
    await picker.selectOption('');
    await page.getByText('Question B · Ready').waitFor();
    await page.getByText('Updated · Used').click();
    await page.evaluate(()=>{
      localStorage.setItem('pineapple.quiz.resume','prior');
      sessionStorage.setItem('pineapple.format.import','prior');
    });
    await page.getByRole('button',{name:'Open in Quiz'}).click();
    await page.waitForURL(base+'quiz-host.html?from=questions');
    assert.match(await page.locator('#status').innerText(),/Loaded 1/);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('pineapple.questions.quiz')),null);
    assert.equal(await page.evaluate(()=>localStorage.getItem('pineapple.quiz.resume')),'prior');
    assert.equal(await page.locator('#question').isVisible(),false);
    await page.locator('#host').click();
    assert.equal(await page.locator('#question').innerText(),'A?');
    assert.equal(await page.locator('#answer').isVisible(),false);
    await page.goto(base+contentUrl('puzzle'));
    await picker.waitFor();
    await page.getByText('Question A · Used').click();
    await page.getByRole('button',{name:'Open in Puzzle'}).click();
    await page.waitForURL(base+'screenshot-game-host.html?from=questions');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('pineapple.questions.puzzle')),null);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('pineapple.format.import')),'prior');
    assert.equal(await page.locator('#question').textContent(),'A?');
    assert.equal(await page.locator('#answer').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.body.classList.contains('present')),false);
    assert.deepEqual(errors,[]);
    console.log('Engine IDs, conversion, Saved filters, metadata retention, Quiz and Puzzle setup passed.');
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
