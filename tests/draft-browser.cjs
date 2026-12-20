"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const engine=process.argv[2]||"chromium",pw=require("playwright");
const root=path.resolve(__dirname,"..");
(async()=>{
 const server=http.createServer((req,res)=>{
   try{
     const url=new URL(req.url,"http://localhost");
     let p=path.resolve(root,"."+decodeURIComponent(url.pathname));if(p!==root&&!p.startsWith(root+path.sep)){res.writeHead(403).end();return;}
     if(fs.statSync(p).isDirectory())p=path.join(p,"index.html");
     const type=({".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json",".css":"text/css; charset=utf-8",".png":"image/png"})[path.extname(p)]||"application/octet-stream";
     res.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"});res.end(fs.readFileSync(p));
   }catch(_){res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const url="http://127.0.0.1:"+server.address().port+"/";
 const browser=await pw[engine].launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:820,height:1180}});
  await context.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/,r=>r.abort());
  let page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(String(e)));
  const open=async()=>{await page.goto(url);await page.locator("#clearDraft").waitFor();await page.locator("#clearDraftTop").waitFor();
    const layout=await page.evaluate(()=>{
      const top=document.querySelector(".lab-draft-top-card"),button=document.getElementById("clearDraftTop");
      return {first:[...top.parentElement.children].filter(e=>e.matches(".panel"))[0]===top,label:button.textContent,weight:getComputedStyle(button).fontWeight,count:document.querySelectorAll("#clearDraftTop").length,hints:top.querySelectorAll(".lab-draft-hint").length,align:getComputedStyle(button.parentElement).justifyContent};
    });
    assert.deepEqual(layout,{first:true,label:"入力内容をクリアする",weight:"400",count:1,hints:0,align:"center"});
  };
  const reload=async()=>{await page.reload();await page.locator("#clearDraft").waitFor();};
  const check=(n,v)=>page.locator('input[name="'+n+'"][value="'+v+'"]').check();
  const checked=async(n,v)=>assert(await page.locator('input[name="'+n+'"][value="'+v+'"]').isChecked(),n);
  const fill=(id,v)=>page.locator("#"+id).fill(v);
  const val=async(id,v)=>assert.equal(await page.locator("#"+id).inputValue(),v,id);
  const clear=async(accept,top=false)=>{
    page.once("dialog",d=>accept?d.accept():d.dismiss());
    const button=page.locator(top?"#clearDraftTop":"#clearDraft");
    if(accept){await Promise.all([page.waitForNavigation({waitUntil:"load"}),button.click()]);await page.locator("#clearDraft").waitFor();}
    else await button.click();
  };
  const savedState=async(present)=>{
    const layout=await page.locator(".lab-draft-hint").evaluate(e=>({basis:getComputedStyle(e).flexBasis,width:e.getBoundingClientRect().width,parent:e.parentElement.getBoundingClientRect().width}));
    assert.equal(layout.basis,"100%");
    assert(layout.width>=layout.parent-2,"Draft hint must occupy its own full-width row");
    const labels=page.locator(".lab-draft-saved");
    assert.equal(await labels.count(),2);
    for(let i=0;i<2;i++){assert.equal(await labels.nth(i).textContent(),"保存済みの入力内容があります");assert.equal(await labels.nth(i).isVisible(),present);}
    for(const id of ["clearDraft","clearDraftTop"]){const b=page.locator("#"+id);assert(await b.isEnabled());assert.equal(await b.evaluate(e=>getComputedStyle(e).opacity),present?"1":"0.45");}
  };
  const snapshot=()=>page.evaluate(()=>[...document.querySelectorAll("input,textarea,select")].filter(e=>!e.readOnly&&!["file","password","hidden","button","submit","reset"].includes(e.type)).map(e=>[e.id,e.name,e.type,e.value,["radio","checkbox"].includes(e.type)?e.checked:null]));
  const initial=async(baseline)=>{
    await savedState(false);assert.deepEqual(await snapshot(),baseline,"All HQ controls and dynamic rows reset");
    assert.equal(await page.evaluate(()=>localStorage.getItem("shibata-lab:draft:v1:hq")),null,"Saved HQ draft removed");
    await val("maxScore","40");await checked("outputMode","word");
  };
  const checkDraftLayout=async(compact)=>{
    const layout=await page.evaluate(()=>{
      const button=document.getElementById("clearDraft"),hint=button.closest(".lab-draft-actions").querySelector(".lab-draft-hint");
      const style=e=>{const s=getComputedStyle(e);return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight]};
      const message=document.getElementById("feedback")||document.getElementById("actionMessage");
      return {button:style(button),hint:style(hint),padding:getComputedStyle(button).paddingBottom,
        panelPadding:button.closest('.panel')?getComputedStyle(button.closest('.panel')).paddingBottom:null,
        margin:message&&message.textContent===""?[getComputedStyle(message).marginTop,getComputedStyle(message).marginBottom]:null};
    });
    assert.deepEqual(layout.button.filter((_,i)=>i!==2),layout.hint.filter((_,i)=>i!==2),"Clear button and save hint typography except weight");
    assert.equal(layout.button[2],"700","Bold clear button");
    assert.equal(layout.padding,compact?"4px":"8px","Clear button padding");
    if(compact)assert.equal(layout.panelPadding,"14px","Compact panel bottom padding");
    if(compact&&layout.margin)assert.deepEqual(layout.margin,["0px","0px"],"No blank feedback margin");
  };
  await open();await savedState(false);await clear(false,true);await savedState(false);const baseline=await snapshot();await checkDraftLayout(true);
  await check("problemMode","text");await check("answerMode","text");
  await page.locator("#kind").selectOption("chart");await fill("maxScore","41");
  await fill("problemText","図表の問題");await fill("answerText","My answer.");
  await fill("customNotes","個別の指示");
  const labels=page.locator(".condition-label"),points=page.locator(".condition-points");
  assert.equal(await labels.count(),3);
  await labels.nth(0).fill("項目A");await labels.nth(1).fill("項目B");
  await page.locator("#addCondition").click();
  assert.equal(await labels.count(),4);
  await labels.nth(3).fill("項目D");await points.nth(0).fill("7");
  await fill("contentPenaltyC","9");await check("outputMode","both");
  const scoredValues=await points.evaluateAll(es=>es.map(e=>e.value));
  await savedState(true);await reload();await savedState(true);await val("problemText","図表の問題");await val("answerText","My answer.");await val("customNotes","個別の指示");await val("kind","chart");await val("maxScore","41");await val("contentPenaltyC","9");
  assert.deepEqual(await labels.evaluateAll(es=>es.map(e=>e.value)),["項目A","項目B","","項目D"]);assert.deepEqual(await points.evaluateAll(es=>es.map(e=>e.value)),scoredValues);await checked("outputMode","both");
  await page.locator("#zeroScore").click();const feedback=page.locator(".feedback-condition-label");
  await feedback.nth(0).fill("条件A");await page.locator("#addFeedbackCondition").click();await feedback.nth(2).fill("条件C");
  await page.locator("#feedbackC").uncheck();
  await reload();await val("maxScore","0");assert.deepEqual(await feedback.evaluateAll(es=>es.map(e=>e.value)),["条件A","","条件C"]);assert.equal(await page.locator("#feedbackC").isChecked(),false);
  assert.deepEqual(await labels.evaluateAll(es=>es.map(e=>e.value)),["項目A","項目B","","項目D"]);
  await clear(false,true);await val("answerText","My answer.");
  await val("maxScore","0");await val("kind","chart");await checked("outputMode","both");
  await clear(true,true);await initial(baseline);await reload();await initial(baseline);
  await check("answerMode","text");await fill("answerText","New draft.");
  await page.locator("#zeroScore").click();await val("maxScore","0");
  await clear(true);await initial(baseline);await reload();await initial(baseline);
  assert.deepEqual(errors,[]);
  console.log("Standalone draft persistence "+engine+": PASS");
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e.stack||String(e));process.exitCode=1;});
