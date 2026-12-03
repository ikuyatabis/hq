import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildPrompt,parseClinicSnapshot,contentPenaltyDefaults,feedbackKeys,distributedDeductions,parseConditions,conditionPresets} from '../grading-core.mjs';

const clinic=parseClinicSnapshot(JSON.parse(readFileSync(new URL('../clinic-rules.json',import.meta.url),'utf8')));
const base={kind:'opinion',maxScore:40,invalidAnswerPenalty:40,problemMode:'text',answerMode:'text',problemText:'Do you agree?',answerText:'I agree.',word:{mode:'approx',approx:100},conditions:[],contentPenalties:contentPenaltyDefaults('opinion',40),customNotes:'具体的な理由を確認する。',outputMode:'screen'};

test('zero score is unscored feedback, not a score of zero',()=>{
  for(const maxScore of ['0',''])for(const kind of ['opinion','chart','task'])for(const outputMode of ['screen','word','both'])for(const problemMode of ['text','file'])for(const answerMode of ['text','file'])for(const word of [{mode:'none'},{mode:'approx',approx:100},{mode:'range',low:80,high:120}]){
    const prompt=buildPrompt({...base,kind,outputMode,problemMode,answerMode,word,maxScore,invalidAnswerPenalty:'bad',contentPenalties:{B:'bad'},conditions:[{label:'',points:'bad'}]},clinic);
    assert(prompt.startsWith('【得点なし添削：最優先指示】'));
    assert(prompt.includes('得点・減点幅・得点計算・満点・減点合計・改善例の参考得点は算出も表示もしない'));
    assert(prompt.includes('１．添削結果'));
    assert(prompt.includes('２．答案の改善例'));
    assert(prompt.includes('３．おすすめ解答例'));
    assert(prompt.includes(base.customNotes));
    assert(!prompt.includes('【今回の特別減点：内容面】'));
    assert.equal(prompt.includes(clinic.exportTexts.word),outputMode!=='screen');
    assert.equal(prompt.includes(clinic.exportTexts.pdf),outputMode==='both');
    assert.equal(prompt.includes('未添付なら開始を保留'),problemMode==='file'||answerMode==='file');
  }
});
test('positive score keeps normal grading and invalid maxima are rejected',()=>{
  const prompt=buildPrompt(base,clinic);
  assert(prompt.includes('今回の満点は40点'));
  assert(prompt.includes('【今回の特別減点：内容面】'));
  assert(!prompt.includes('【得点なし添削：最優先指示】'));
  for(const maxScore of [-1,1.5,1001,undefined,null])assert.throws(()=>buildPrompt({...base,maxScore},clinic));
});
test('unscored mode still validates answer and word settings',()=>{
  assert.throws(()=>buildPrompt({...base,maxScore:0,answerText:''},clinic));
  assert.throws(()=>buildPrompt({...base,maxScore:0,word:{mode:'range',low:120,high:80}},clinic));
});

test('classification-specific feedback switches are independent, default on, and missing items are passed without scores',()=>{
  const keys=['invalid','B','C','D'];
  for(const kind of ['opinion','chart','task'])for(let mask=0;mask<16;mask++){
    const feedbackChecks=Object.fromEntries(keys.map((k,i)=>[k,!!(mask&(1<<i))]));
    const prompt=buildPrompt({...base,kind,maxScore:0,feedbackChecks,feedbackConditions:['長所の記述',' ','短所の記述']},clinic);
    const on=prompt.split('\n').find(l=>l.startsWith('チェックあり（指摘する）：'));
    const off=prompt.split('\n').find(l=>l.startsWith('チェックなし（この観点では指摘しない）：'));
    for(const [i,fragment] of ['根本的な読み違い','「事実に反する」','「趣旨が不明確」','「自明・不要なことがら」'].entries()){
      const applicable=feedbackKeys(kind).includes(keys[i]);
      assert.equal(on.includes(fragment),applicable&&!!(mask&(1<<i)));
      assert.equal(off.includes(fragment),applicable&&!(mask&(1<<i)));
    }
    assert(prompt.includes('1. "長所の記述"\n2. "短所の記述"'));
    assert(!prompt.includes('【今回の特別減点：内容面】'));
  }
  assert.deepEqual(feedbackKeys('chart'),['invalid','C']);
  assert.deepEqual(feedbackKeys('opinion'),['invalid','B','C','D']);
  assert.deepEqual(feedbackKeys('task'),['invalid','B','C','D']);
  const chart=buildPrompt({...base,kind:'chart',maxScore:0,feedbackChecks:{B:false,D:false}},clinic);
  assert(chart.includes('図表の主体・数値・時間関係・増減・差・倍数・比較・割合・主要項目や変化の欠落・取り違え'));
  assert(chart.includes('チェックなし（この観点では指摘しない）：なし'));
  const p=buildPrompt({...base,maxScore:0},clinic);
  assert(p.includes('チェックなし（この観点では指摘しない）：なし'));
});

test('launch panel uses one common button label in scored and unscored modes',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const js=readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  const panel=html.match(/<section class="panel action-panel"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert(panel);
  assert.match(panel,/<button id="launch"[^>]*>資料をコピーしてChatGPTを開く<\/button>/);
  assert(!/<h2|startHeading|Think/.test(panel));
  assert(html.includes('「資料をコピーしてChatGPTを開く」'));
  assert(!js.includes("el('startHeading')"));
  assert(!js.includes("el('launch').textContent"));
  assert(panel.includes('id="actionMessage"'));
  assert(panel.includes('id="manualPanel"'));
});


test('得点なし添削のチェックボックスは縮まない18pxとし、最後の選択項目の直後に案内を置く',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/\.unscored-check input\{flex:0 0 18px;width:18px;height:18px;margin-top:4px\}/);
  const section=html.slice(html.indexOf('<div id="unscoredConditions" hidden>'),html.indexOf('<div id="feedbackConditionList"'));
  for(const id of ['feedbackinvalid','feedbackB','feedbackC','feedbackD'])assert.match(section,new RegExp('id="'+id+'" checked'));
  assert.match(section,/id="feedbackD" checked>[^\n]*<\/label>\s*<p class="note">※ 不要であれば✓を外してください。<\/p>\s*$/);
});


test('missing-condition amounts divide the maximum exactly, with the remainder assigned in row order',()=>{
  assert.deepEqual(distributedDeductions(40,2),[20,20]);
  assert.deepEqual(distributedDeductions(41,2),[21,20]);
  assert.deepEqual(distributedDeductions(40,3),[14,13,13]);
  assert.deepEqual(distributedDeductions(41,3),[14,14,13]);
  assert.deepEqual(distributedDeductions(50,3),[17,17,16]);
  assert.deepEqual(distributedDeductions(1,3),[1,0,0]);
  assert.deepEqual(distributedDeductions(41,0),[]);
  assert.deepEqual(distributedDeductions(-1,2),[]);
  assert.deepEqual(distributedDeductions(1.5,2),[]);
  assert.deepEqual(distributedDeductions(1001,2),[]);
  for(let max=0;max<=1000;max++)for(let n=1;n<=30;n++){
    const p=distributedDeductions(max,n);
    assert.equal(p.length,n);
    assert.equal(p.reduce((a,b)=>a+b,0),max);
    assert(p.every((v,i)=>v===Math.floor(max/n)+(i<max%n?1:0)));
  }
  assert.deepEqual(conditionPresets(41).map(p=>p.items.map(i=>i.points)),[[21,20],[21,20],[11,10,10,10]]);
  assert.deepEqual(contentPenaltyDefaults('opinion',41),{B:20,C:10,D:10});
});

test('missing-condition score linkage preserves blank rows, manual editing and scoreless mode',()=>{
  const js=readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  const start=js.indexOf('function conditionRows()'),end=js.indexOf('function scoreless()',start);
  assert(start>=0&&end>start);
  const max={value:'41',validity:{badInput:false}};
  const rows=[];
  const row=(label='')=>{
    const name={value:label};
    const points={value:'',validity:{badInput:false},dataset:{},setCustomValidity(){}};
    return {name,points,querySelector:s=>s==='.condition-label'?name:points};
  };
  const elements={maxScore:max,conditionList:{querySelectorAll:()=>rows},conditionExamplesDialog:{open:false}};
  const f=new Function('el','validMaxScore','distributedDeductions',js.slice(start,end)+';return {syncSuggestedDeduction,unusedCondition};')(id=>elements[id],input=>!input.validity.badInput&&(input.value===''||(/^\d+$/.test(input.value)&&Number(input.value)<=1000)),distributedDeductions);
  const amounts=()=>rows.map(r=>Number(r.points.value));
  rows.push(row('長所'),row());
  f.syncSuggestedDeduction();
  assert.deepEqual(amounts(),[21,20]);
  assert.equal(f.unusedCondition(rows[0]),false);
  assert.equal(f.unusedCondition(rows[1]),true);
  rows[0].points.value='5';rows[0].points.dataset.automatic='false';
  assert.deepEqual(amounts(),[5,20]);
  rows.push(row('理由'));
  f.syncSuggestedDeduction();
  assert.deepEqual(amounts(),[14,14,13]);
  max.value='50';f.syncSuggestedDeduction();
  assert.deepEqual(amounts(),[17,17,16]);
  rows.splice(1,1);f.syncSuggestedDeduction();
  assert.deepEqual(amounts(),[25,25]);
  max.value='0';f.syncSuggestedDeduction();
  assert.deepEqual(amounts(),[25,25]);
  max.value='';f.syncSuggestedDeduction();
  assert.deepEqual(amounts(),[25,25]);
  max.value='7';f.syncSuggestedDeduction();
  assert.deepEqual(amounts(),[4,3]);
  const empty=row();rows.push(empty);f.syncSuggestedDeduction();
  assert(f.unusedCondition(empty));
  empty.points.value='2';empty.points.dataset.automatic='false';
  assert(!f.unusedCondition(empty));
  assert.deepEqual(parseConditions([{label:'長所',points:'4'},{label:'短所',points:'0'}]),[{label:'長所',points:4},{label:'短所',points:0}]);
  assert.throws(()=>parseConditions([{label:'',points:'2'}]));
  const prompt=buildPrompt({...base,maxScore:41,invalidAnswerPenalty:41,conditions:[{label:'長所',points:21},{label:'短所',points:20}]},clinic);
  assert(prompt.includes('「長所」が実質的に欠けている場合，内容面で－21点'));
  assert(prompt.includes('「短所」が実質的に欠けている場合，内容面で－20点'));
});


test('chart classification defaults to three missing-condition rows and preserves entered conditions',()=>{
  const js=readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  const start=js.indexOf('function ensureDefaultConditions()'),end=js.indexOf('\nensureDefaultConditions();',start);
  assert(start>=0&&end>start);
  assert.match(js,/el\('kind'\)\.addEventListener\('change',\(\)=>\{[^\n]*if\(el\('kind'\)\.value==='chart'\)ensureDefaultConditions\(\)/);
  const rows=[];
  let updates=0,kind='opinion';
  const ensure=new Function('el','conditionRows','addCondition','syncSuggestedDeduction',js.slice(start,end)+';return ensureDefaultConditions;')(
    ()=>({value:kind}),()=>rows,(label,points,redistribute)=>{assert.equal(redistribute,false);rows.push({label,points});},
    ()=>{updates++;const values=distributedDeductions(41,rows.length);rows.forEach((r,i)=>r.points=values[i]);});
  ensure();
  assert.deepEqual(rows,[{label:'',points:21},{label:'',points:20}]);
  rows[0].label='図表の主体';
  kind='chart';
  ensure();
  assert.deepEqual(rows,[{label:'図表の主体',points:14},{label:'',points:14},{label:'',points:13}]);
  rows[0].points=12;
  ensure();
  assert.equal(updates,2);
  assert.equal(rows[0].points,12);
  rows.pop();
  ensure();
  assert.deepEqual(rows,[{label:'図表の主体',points:14},{label:'',points:14},{label:'',points:13}]);
  rows.push({label:'増減',points:5});
  ensure();
  assert.equal(rows.length,4);
  assert.equal(rows[3].points,5);
  assert.equal(updates,3);
  kind='task';
  rows.length=0;
  ensure();
  assert.equal(rows.length,2);
});


test('condition examples remain view-only in scored and unscored modes',()=>{
  const js=readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const start=js.indexOf('function renderConditionExamples()');
  const end=js.indexOf("\nel('exampleConditions')",start);
  assert(start>=0&&end>start);
  assert(!js.includes('この設定例を入力'));
  assert(!html.includes('conditionExamplesHint'));
  assert(html.includes('id="exampleConditions"')&&html.includes('id="exampleFeedbackConditions"'));
  assert(html.includes('id="closeConditionExamples"'));
  const node=tag=>({tag,children:[],textContent:'',append(...children){this.children.push(...children);},appendChild(child){this.children.push(child);},replaceChildren(){this.children=[];}});
  const elements={maxScore:{value:'41'},conditionExamplesIntro:node('p'),conditionExamplesScore:node('p'),conditionExamplesList:node('div')};
  const render=new Function('el','validMaxScore','scoreless','conditionPresets','document',js.slice(start,end)+';return renderConditionExamples;')(
    id=>{assert(id in elements,id);return elements[id];},()=>true,()=>Number(elements.maxScore.value)===0,conditionPresets,{createElement:node});
  const walk=n=>[n,...n.children.flatMap(walk)];
  render();
  const scored=walk(elements.conditionExamplesList);
  assert.equal(scored.filter(n=>n.tag==='section').length,3);
  assert.equal(scored.filter(n=>n.tag==='button').length,0);
  assert.deepEqual(scored.filter(n=>n.tag==='span'&&n.textContent.startsWith('−')).map(n=>n.textContent),['−21点','−20点','−21点','−20点','−11点','−10点','−10点','−10点']);
  elements.maxScore.value='0';
  render();
  const unscored=walk(elements.conditionExamplesList);
  assert.equal(unscored.filter(n=>n.tag==='section').length,3);
  assert.equal(unscored.filter(n=>n.tag==='button'||n.textContent.startsWith('−')).length,0);
  assert(elements.conditionExamplesScore.hidden);
});
