"""Browser fixture for the square export guard. Uses real Chromium Canvas pixels,
plus a simulated html2canvas clone callback (not a CDN rendering test)."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
HTML="""<!doctype html><style>:root{--panel:#29153e;--bg:#100919;--edge:#c45aff;--accent:#ffe17b}#board{position:relative;width:400px;height:300px}#art,#tiles{position:absolute;inset:0;width:100%;height:100%}#art{object-fit:cover}#tiles{display:grid}#tiles button.open{visibility:hidden}</style>
<section id="stage" data-pine-safe-capture="square"><h1>Where's Scotty?</h1><div id="board"><img id="art"><div id="tiles"></div></div><p id="answerShow" hidden>SENSITIVE ANSWER</p></section>"""
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page()
    page.set_content(HTML)
    page.add_script_tag(path=str(ROOT/'square-safe-export.js'))
    page.evaluate("""async () => {
      const can=document.createElement('canvas');can.width=400;can.height=300;
      const c=can.getContext('2d');c.fillStyle='#00ff00';c.fillRect(0,0,400,300);
      c.fillStyle='#ff0000';c.fillRect(0,0,100,100);
      const art=document.querySelector('#art');art.src=can.toDataURL();await art.decode();
      const tiles=document.querySelector('#tiles');tiles.style.gridTemplateColumns='repeat(4,1fr)';tiles.style.gridTemplateRows='repeat(3,1fr)';
      for(let i=1;i<=12;i++){const b=document.createElement('button');b.textContent=i;if(i===1)b.classList.add('open');tiles.append(b);}
    }""")
    result=page.evaluate("""() => {
      const stage=document.querySelector('#stage'),safe=PineSquareSafeExport.prepare(stage);
      const doc=document.implementation.createHTMLDocument();doc.body.append(stage.cloneNode(true));safe.onclone(doc);safe.assertCurrent();
      const board=doc.querySelector('#board'),can=board.querySelector('canvas'),c=can.getContext('2d');
      const sample=(x,y)=>Array.from(c.getImageData(x,y,1,1).data);
      const pixels=c.getImageData(0,0,can.width,can.height).data;
      let green=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]===0&&pixels[i+1]===255&&pixels[i+2]===0)green++;
      return {source:board.querySelector('img')!==null,answer:doc.querySelector('#answerShow')!==null,opened:sample(10,10),covered:sample(210,10),green,originalTiles:stage.querySelector('#tiles').children.length};
    }""")
    assert result['source'] is False and result['answer'] is False, result
    assert result['opened']==[255,0,0,255] and result['covered']!=[0,255,0,255] and result['green']==0, result
    assert result['originalTiles']==12
    assert page.evaluate("""() => {const s=document.querySelector('#stage'),safe=PineSquareSafeExport.prepare(s);try{safe.assertCurrent();return false}catch{return true}}""")
    assert page.evaluate("""() => {const s=document.querySelector('#stage'),safe=PineSquareSafeExport.prepare(s);s.querySelector('#tiles').children[1].classList.add('open');const d=document.implementation.createHTMLDocument();d.body.append(s.cloneNode(true));try{safe.onclone(d);return false}catch{return true}}""")
    page.evaluate("""() => {
      const tiles=document.querySelector('#tiles');tiles.replaceChildren();tiles.style.gridTemplateColumns='repeat(5,1fr)';tiles.style.gridTemplateRows='repeat(4,1fr)';
      for(let i=1;i<=20;i++){const b=document.createElement('button');b.textContent=i;b.classList.add('open');tiles.append(b);}
      document.querySelector('#answerShow').hidden=false;
    }""")
    assert page.evaluate("""() => {const s=document.querySelector('#stage'),safe=PineSquareSafeExport.prepare(s),d=document.implementation.createHTMLDocument();d.body.append(s.cloneNode(true));safe.onclone(d);safe.assertCurrent();return d.querySelector('#answerShow').textContent==='SENSITIVE ANSWER'&&!!d.querySelector('#board canvas');}""")
    # Shared capture guard: no hook means fail closed before renderer called.
    page.evaluate("""() => {window.PineSquareSafeExport=undefined;window.counter=0;window.html2canvas=async()=>{window.counter++;throw Error('must not render')};}""")
    page.add_script_tag(path=str(ROOT/'presentation-share.js'))
    page.get_by_role('button',name='Prepare game image').click()
    page.wait_for_function("document.querySelector('.pine-share-bar [role=status]').textContent.includes('Safe square image export unavailable')")
    assert page.evaluate('window.counter')==0
    browser.close()
print('PASS Chromium: hidden image pixels absent, original board unchanged, stale capture rejected, 20-square full reveal and missing-hook fail closed.')
