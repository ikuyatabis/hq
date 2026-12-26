import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import vm from 'node:vm';import {parseClinicSource,wordRule,parseConditions,buildPrompt,countWords,exampleConditions,suggestedDeduction,conditionPresets,contentPenaltyDefaults,applyContentPenalties,distributedDeductions,feedbackKeys} from '../grading-core.mjs';

const data=`const COMMON=["【最終回答の構成：３部構成】","得点：〈最終得点〉","共通の採点指示"].join("\\n");\n`+
`const RUBRIC={opinion:["意見採点"].join("\\n"),chart:["図表採点"].join("\\n"),task:["課題採点"].join("\\n")};\n`+
`const texts=["【ファイル出力：Word経由でPDF生成】同内容のファイルを作る","【Word書式：共通仕様】Wordの規定","【PDF書式：Wordから変換】PDFの規定","【完成英文・書き起こし答案の段落・空白】段落の規定","【保留】保留時はファイルを作らない","【失敗時】ファイル生成に失敗した場合の規定","採点前に設問の語数条件（テスト条件）を確認する","複数空所では，各空所の指示語数を確認する","語数は生徒が実際に書いた英語の解答部分のみを空白区切りで数える"];`;
const clinic=parseClinicSource(data);
const example={kind:'opinion',maxScore:50,problemMode:'file',answerMode:'file',problemText:'',answerText:'',word:{mode:'approx',approx:100},conditions:exampleConditions(),outputMode:'word'};


// Minimal DOM: exercise production row-management functions and event handlers.
function missingConditionUI(kind='opinion',maxScore='40'){
  function node(tag='div'){
    return {tag,children:[],attrs:{},events:{},dataset:{},validity:{badInput:false},value:'',textContent:'',
      setAttribute(k,v){this.attrs[k]=String(v);},
      setCustomValidity(v){this.validationMessage=v;},
      addEventListener(k,fn){this.events[k]=fn;},
      dispatchEvent(e){this.events[e.type]?.(e);},
      append(...children){for(const child of children)this.appendChild(child);},
      appendChild(child){child.parent=this;this.children.push(child);return child;},
      remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);},
      querySelectorAll(selector){const all=this.children.flatMap(c=>[c,...c.querySelectorAll(selector)]);return all.filter(c=>selector.startsWith('.')&&(c.className||'').split(' ').includes(selector.slice(1)));},
      querySelector(selector){return this.querySelectorAll(selector)[0];},
      replaceChildren(){this.children=[];}
    };
  }
  const nodes=Object.fromEntries(['kind','maxScore','invalidAnswerPenalty','conditionList','addCondition','conditionExamplesDialog','zeroScore','scoredConditions','unscoredConditions','problemFileDataLabel','answerFileDataLabel','wordModeHint','conditionsHeading','rubricHeading','taskKindNote','contentPenaltyBField','contentPenaltyDField','contentPenaltyB','contentPenaltyC','contentPenaltyD','feedbackBField','feedbackDField','feedbackB','feedbackC','feedbackD','feedbackinvalid','feedbackConditionList','problemText','answerText','approxWords','lowWords','highWords','customNotes','conditionExamplesIntro','conditionExamplesScore','conditionExamplesList','exampleConditions','exampleFeedbackConditions','closeConditionExamples','documentEnabled','documentFooterSectionEnabled','documentHeading','documentName','documentDate','documentMessage','documentFirst','documentSecond','documentPages','documentNumbering'].map(id=>[id,node()]));
  nodes.kind.value=kind;nodes.maxScore.value=maxScore;
  nodes.conditionExamplesDialog.showModal=function(){this.open=true;};
  nodes.conditionExamplesDialog.close=function(){this.open=false;};
  const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  const slice=(from,to)=>{const start=site.indexOf(from),end=site.indexOf(to,start);assert(start>=0&&end>start);return site.slice(start,end);};
  const fullwidthDigits=value=>String(value).replace(/[0-9]/g,d=>'０１２３４５６７８９'[Number(d)]);
  const api=new Function('el','document','distributedDeductions','contentPenaltyDefaults','feedbackKeys','conditionPresets','fullwidthDigits','selected','Event',
    slice('function validMaxScore(', 'function renumberFeedbackConditions(')+
    slice('function renderConditionExamples(', 'const docKeys=')+
    slice('function formData(', 'async function copyText(')+
    ';return {conditionRows,formData};'
  )(id=>{assert(id in nodes,id);return nodes[id];},{createElement:node},distributedDeductions,contentPenaltyDefaults,feedbackKeys,conditionPresets,fullwidthDigits,()=>'',class{constructor(type,opts){this.type=type;this.bubbles=opts?.bubbles;}});
  const rows=()=>api.conditionRows();
  const points=()=>rows().map(row=>row.querySelector('.condition-points').value);
  const fire=(id,type)=>nodes[id].dispatchEvent({type});
  return {nodes,rows,points,fire,formData:api.formData};
}

test('診療所の共通・分類別・出力指示を構造解析し，実行しない',()=>{
  assert.equal(clinic.common.includes('共通の採点指示'),true);
  assert.equal(clinic.rubrics.opinion,'意見採点');
  assert.match(clinic.exportTexts.word,/Wordの規定/);
});
test('形式はWord標準・Word＋PDF・画面のみの3択',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const order=[...html.matchAll(/name="outputMode"[^>]*value="([^"]+)"/g)].map(x=>x[1]);
  assert.deepEqual(order,['word','both','screen']);
  assert.match(html,/name="outputMode"[^>]*value="word" checked/);
  assert.match(html,/name="problemMode"[^>]*value="file" checked/);
  assert.match(html,/name="answerMode"[^>]*value="file" checked/);
});
test('50点・25点ずつの例とWordのみを生成',()=>{
  const p=buildPrompt(example,clinic);
  assert(p.includes('あなたは大学受験英語の指導に精通し，大学入試の自由英作文の採点・添削を専門とする英語講師です。'));
  assert.doesNotMatch(p,/現行main|持ち込み診療所|診療所準拠|秘密基地/);
  assert.match(p,/今回の満点は50点/);
  assert.match(p,/「長所の記述」が実質的に欠けている場合，内容面で－25点/);
  assert.match(p,/「短所の記述」が実質的に欠けている場合，内容面で－25点/);
  assert.match(p,/Word（.docx）のみ/);
  assert.doesNotMatch(p,/【PDF書式：Wordから変換】/);
  assert.match(p,/写真・PDF/);
  assert.match(p,/得点：〈今回の得点〉／50点/);
});
test('Word＋PDFならPDFの追加指示，画面のみならファイル指示なし',()=>{
  assert.match(buildPrompt({...example,outputMode:'both'},clinic),/【PDF書式：Wordから変換】/);
  assert.doesNotMatch(buildPrompt({...example,outputMode:'screen'},clinic),/【ファイル出力：Word経由でPDF生成】/);
});
test('語数規則：100語程度は90～110，80～120は厳密',()=>{
  assert.match(wordRule({mode:'approx',approx:100}),/90～110語/);
  assert.match(wordRule({mode:'range',low:80,high:120}),/80～120語/);
  assert.match(wordRule({mode:'none'}),/語数減点は0点/);
  assert.match(wordRule({mode:'approx',approx:35}),/短答特例/);
});
test('個別ルールの不完全入力，答案の未入力，基準構造破損で停止',()=>{
  assert.throws(()=>parseConditions([{label:'長所がない',points:''}]),/減点/);
  assert.throws(()=>buildPrompt({...example,answerMode:'text'},clinic),/答案を入力/);
  assert.throws(()=>parseClinicSource('古いHTML'),/取得できません/);
});
test('語数は句読点単独を除外',()=>assert.equal(countWords('I like it. . Thanks!'),4));

test('サイト名称は秘密基地，ルートで動く相対パスを使用',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/<title>秘密基地｜セミオーダー添削<\/title>/);
  assert.match(html,/<h1>秘密基地｜セミオーダー添削<\/h1>/);
  assert.match(html,/<style>/);
  assert.match(html,/src="\.\/site\.mjs(?:\?v=[^"]+)?"/);
  assert.doesNotMatch(html,/先生の採点室/);
});

test('設定例は共通データを閲覧するだけで入力内容を変更しない',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  assert.match(html,/id="exampleConditions"[^>]*>設定例<\/button>/);
  assert.match(html,/<dialog id="conditionExamplesDialog"/);
  assert.match(html,/id="conditionExamplesScore"/);
  assert.doesNotMatch(site,/この設定例を入力/);
  const ui=missingConditionUI('opinion','41');
  ui.rows()[0].querySelector('.condition-label').value='長所';
  ui.rows()[0].querySelector('.condition-points').value='7';
  const before=ui.formData().conditions;
  ui.fire('exampleConditions','click');
  assert.equal(ui.nodes.conditionExamplesDialog.open,true);
  const examples=ui.nodes.conditionExamplesList.children;
  assert.deepEqual(examples.map(n=>n.children[0].textContent),conditionPresets(41).map(p=>p.title));
  assert(examples.every(n=>n.children.length===2&&n.children[1].tag==='ul'));
  assert.deepEqual(ui.formData().conditions,before);
  assert.deepEqual(ui.points(),['7','20']);
  ui.fire('closeConditionExamples','click');
  assert.equal(ui.nodes.conditionExamplesDialog.open,false);
});
test('目安語数の下限と10語刻みはHTMLと生成側で一致する',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/id="approxWords" type="number" min="10" max="5000" step="10" value="100" aria-label="目安語数">words程度/);
  assert.match(html,/value="approx" checked>＿＿ words程度/);
  assert.match(html,/value="range">＿＿ ～ ＿＿ words/);
  assert.match(html,/id="lowWords" type="number" min="10" max="5000" step="10" value="80" aria-label="語数の下限">～/);
  assert.match(html,/id="highWords" type="number" min="10" max="5000" step="10" value="120" aria-label="語数の上限">words/);
  assert.match(wordRule({mode:'range',low:75,high:105}),/75～105語/);
  assert.throws(()=>wordRule({mode:'approx',approx:9}),/10～5000/);
  assert.match(wordRule({mode:'approx',approx:10}),/語数減点0点/);
  assert.match(wordRule({mode:'range',low:1,high:10}),/語数減点0点/);
});

test('指示文の個別表示は設けず、出力形式の既定値はWordとする',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(html,/previewPrompt|previewPanel|指示文を表示/);
 assert.doesNotMatch(site,/previewPrompt|previewPanel/);
 assert.match(html,/name="outputMode" type="radio" value="word" checked/);
 assert.match(html,/value="screen"\s*>\s*<span>\s*<strong>画面表示のみ<\/strong>/);
});

test('未記載項目の減点幅は仮表示でなく半角整数の入力値であり１点ずつ変更可能',()=>{
  const ui=missingConditionUI('opinion','41');
  assert.deepEqual(ui.points(),['21','20']);
  for(const row of ui.rows()){
    const input=row.querySelector('.condition-points');
    assert.equal(input.type,'number');
    assert.equal(input.step,'1');
    assert.equal(input.min,'0');
    assert.equal(input.max,'1000');
    assert.match(input.value,/^\d+$/);
  }
  ui.nodes.maxScore.value='50';ui.fire('maxScore','input');
  assert.deepEqual(ui.points(),['25','25']);
  const input=ui.rows()[0].querySelector('.condition-points');
  input.value='17';input.dispatchEvent({type:'input'});
  assert.deepEqual(ui.points(),['17','25']);
  ui.fire('addCondition','click');
  assert.deepEqual(ui.points(),['17','17','16']);
});

test('一律減点の半分は５点刻み、未記載項目の減点は整数で均等配分する',()=>{
  for(const [max,half,first,second] of [[100,50,50,50],[75,35,38,37],[55,25,28,27],[50,25,25,25],[45,20,23,22],[40,20,20,20],[35,15,18,17],[30,15,15,15],[21,10,11,10],[19,5,10,9],[10,5,5,5],[9,0,5,4],[1,0,1,0]]){
    assert.equal(suggestedDeduction(max),half);
    assert.equal(suggestedDeduction(String(max)),half);
    const conditions=exampleConditions(max);
    assert.deepEqual(conditions.map(item=>item.points),[first,second]);
    const prompt=buildPrompt({...example,maxScore:max,conditions},clinic);
    assert(prompt.includes('「長所の記述」が実質的に欠けている場合，内容面で－'+first+'点'));
    assert(prompt.includes('「短所の記述」が実質的に欠けている場合，内容面で－'+second+'点'));
    if(second===0)assert(prompt.includes('この項目による減点なし'));
  }
  for(const invalid of ['',0,1001,NaN,50.5]){
    assert.equal(suggestedDeduction(invalid),0);
    assert.deepEqual(exampleConditions(invalid),[]);
  }
});

test('設定例は3種類、図表は概要と3項目の変化を示す',()=>{
  const presets=conditionPresets(50);
  assert.deepEqual(presets.map(p=>p.title),['長所と短所を述べる問題','理由を２つ述べる問題','図表を説明する問題']);
  assert.deepEqual(presets[0].items,exampleConditions(50));
  assert.deepEqual(presets[1].items.map(x=>x.points),[25,25]);
  assert.deepEqual(presets[2].items,[{label:'図表が表す内容の説明',points:13},...['１','２','３'].map((n,i)=>({label:'項目'+n+'「　　　　　」の変化の説明',points:i===0?13:12}))]);
  assert.deepEqual(conditionPresets(40).map(p=>p.items.map(x=>x.points)),[[20,20],[20,20],[10,10,10,10]]);
  assert.deepEqual(conditionPresets(),conditionPresets(40));
  assert.deepEqual(conditionPresets(30).map(p=>p.items.map(x=>x.points)),[[15,15],[15,15],[8,8,7,7]]);
  assert.deepEqual(conditionPresets(100).map(p=>p.items.map(x=>x.points)),[[50,50],[50,50],[25,25,25,25]]);
  assert(conditionPresets(0).every(p=>p.items.every(x=>x.points===0)));
  for(const max of [1,30,40,41,50,75,100,1000])for(const p of conditionPresets(max))assert.equal(p.items.reduce((sum,x)=>sum+x.points,0),max);
});

test('分類別の内容面減点は既存の規定の点数だけを置換する',()=>{
  assert.deepEqual(contentPenaltyDefaults('opinion'),{B:20,C:10,D:10});
  assert.deepEqual(contentPenaltyDefaults('task'),{B:20,C:10,D:10});
  assert.deepEqual(contentPenaltyDefaults('chart'),{C:10});
  const original='A：要求漏れは－20点。\nB：重大な矛盾は一律－20点。軽微な不足は不問。\nC：趣旨不明確は一律－10点。\nD：重大な冗長さは一律－10点。';
  const overrides={B:15,C:5,D:0};
  const changed=applyContentPenalties(original,'opinion',overrides);
  assert.equal(changed,'A：要求漏れは－20点。\nB：重大な矛盾は一律－15点。軽微な不足は不問。\nC：趣旨不明確は一律－5点。\nD：重大な冗長さは一律－0点（この項目による減点なし）。');
  const chart='内容上の著しい不整合は一律－5点。\n趣旨不明確・テーマとの関連不明確は一律－10点。図表と矛盾する明白な誤認は－10点。';
  assert.equal(applyContentPenalties(chart,'chart',{C:5}),'内容上の著しい不整合は一律－5点。\n趣旨不明確・テーマとの関連不明確は一律－5点。図表の明白な誤認は該当する個別項目の誤りとして評価し，独立した一律減点は行わない。同一原因の減点は重ねない。');
  assert.throws(()=>applyContentPenalties(original,'opinion',{B:-1,C:5,D:0}),/整数/);
  assert.throws(()=>applyContentPenalties(original,'opinion',{B:15,C:'',D:0}),/整数/);
  assert.throws(()=>applyContentPenalties('基準変更','opinion',overrides),/生成を停止/);
  const p=buildPrompt({...example,contentPenalties:overrides},{...clinic,rubrics:{...clinic.rubrics,opinion:original}});
  assert(p.includes(changed));
  assert(!p.includes(original));
  assert(p.includes('0点指定はその項目による減点なし'));
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  for(const [id,value] of [['B',20],['C',10],['D',10]])assert(html.includes('id="contentPenalty'+id+'" type="number" min="0" max="1000" step="5" value="'+value+'"'));
});

test('画面の初期満点は40点、根本的な読み違いの初期減点も40点',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/id="maxScore" type="number" min="0" max="1000" step="5" value="40"/);
  assert.match(html,/id="invalidAnswerPenalty" type="number" min="0" max="40" step="5" value="40"/);
  assert.equal(suggestedDeduction(40),20);
});

test('満点は5点刻みのスピナーと任意の整数入力を両立する',()=>{
  const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  assert.match(site,/function validMaxScore\(input\)/);
  assert(site.includes("input.value===''") );
  assert.match(site,/Number\(input.value\)>=0&&Number\(input.value\)<=1000/);
  assert.match(site,/if\(!validMaxScore\(max\)\|\|Number\(max.value\)===0\)return/);
  assert.match(site,/const valid=validMaxScore\(max\)/);
  assert.doesNotMatch(site,/report\(el\('maxScore'\)\)/);
  assert.match(buildPrompt({...example,maxScore:43},clinic),/今回の満点は43点/);
});

test('分類別減点の初期値は満点の半分・3分の1を5点刻みで切り下げる',()=>{
  for(const [max,half,third] of [[5,0,0],[10,5,0],[15,5,5],[30,15,10],[40,20,10],[43,20,10],[45,20,15],[50,25,15],[60,30,20],[75,35,25],[100,50,30]]){
    for(const kind of ['opinion','task'])assert.deepEqual(contentPenaltyDefaults(kind,max),{B:half,C:third,D:third});
    assert.deepEqual(contentPenaltyDefaults('chart',max),{C:third});
    assert.deepEqual(contentPenaltyDefaults('opinion',String(max)),{B:half,C:third,D:third});
  }
  const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  assert.match(site,/contentPenaltyDefaults\(kind,validMaxScore\(max\)\?max.value:40\)/);
  assert.match(site,/if\(validMaxScore\(el\('maxScore'\)\)\)syncContentPenalties\(\)/);
});

test('減点条件の3項目は指定の詳細文言を表示する',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  for(const label of ["「事実に反する」「根拠に乏しい」「内容が不適切・稚拙」「具体例・理由が不適切」「矛盾がある」といった不自然・不適切な箇所を含む場合","「趣旨が不明確」「テーマとの関連が不明確」など、不明瞭な箇所を含む場合","※「明らかに英文が成立していない記述」や「語彙や構文などの重大な誤りのために趣旨が不明確な記述」があるものを含む","「自明・不要なことがら」「重複したことがら」など、明らかに冗長な内容を含む場合"])assert(html.includes(label));
  assert.match(site,/el\('contentPenaltyBField'\)\.hidden=chart/);
});

test('未記載項目の初期値は分類①③で２行、分類②で３行、未使用行は採点対象外',()=>{
  for(const [kind,expected] of [['opinion',['21','20']],['chart',['14','14','13']],['task',['21','20']]]){
    const ui=missingConditionUI(kind,'41');
    assert.deepEqual(ui.points(),expected);
    assert.deepEqual(ui.formData().conditions,[]);
    ui.rows()[0].querySelector('.condition-label').value='必須項目';
    assert.deepEqual(ui.formData().conditions,[{label:'必須項目',points:expected[0]}]);
  }
  const ui=missingConditionUI('opinion','40');
  ui.rows()[0].querySelector('.condition-label').value='図表の主体';
  ui.nodes.kind.value='chart';ui.fire('kind','change');
  assert.deepEqual(ui.points(),['14','13','13']);
  assert.deepEqual(ui.formData().conditions,[{label:'図表の主体',points:'14'}]);
  assert.deepEqual(parseConditions([{label:'',points:''},{label:'',points:''}]),[]);
});

test('そのほかの特別な指示は減点条件の下に配置し、入力時だけ採点指示に反映する',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  assert(html.indexOf('id="customNotesField"')>html.indexOf('id="addCondition"'));
  assert.match(html,/ここまでの項目でカバーできなかった内容があれば入力してください。/);
  assert.match(site,/customNotes:el\('customNotes'\)\.value/);
  for(const customNotes of ['', '   '])assert.doesNotMatch(buildPrompt({...example,customNotes},clinic),/【そのほかの特別な指示】/);
  const note='１段落で記述すること。違反は－５点。';
  const prompt=buildPrompt({...example,customNotes:note},clinic);
  assert(prompt.includes('【そのほかの特別な指示】'));
  assert(prompt.includes(note));
  assert(prompt.includes('同一原因を重複して減点したりせず'));
});

test('課題の遂行の説明はその分類を選んだ場合だけ表示する',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  assert(html.includes("※「課題の遂行」では、個人的な体験の記述、提案・助言、立場の選択、イラスト・写真の描写、会話文・手紙文・電子メール（空所補充を含む）などに対応します。"));
  assert.match(html,/id="taskKindNote" class="micro" hidden/);
  assert.match(site,/el\('taskKindNote'\)\.hidden=el\('kind'\)\.value!=='task'/);
  assert.match(site,/syncContentPenalties\(\);syncTaskKindNote\(\)/);
});

test('追加・削除時に全角連番・削除ボタンの名前・減点幅を実際に更新する',()=>{
  const ui=missingConditionUI('opinion','41');
  const names=()=>ui.rows().map(r=>r.querySelector('.condition-number').textContent);
  const labels=()=>ui.rows().map(r=>r.querySelector('.remove').attrs['aria-label']);
  assert.deepEqual(names(),['未記載の場合に減点する項目１','未記載の場合に減点する項目２']);
  ui.rows()[1].querySelector('.condition-label').value='短所';
  ui.fire('addCondition','click');
  assert.deepEqual(names(),['未記載の場合に減点する項目１','未記載の場合に減点する項目２','未記載の場合に減点する項目３']);
  assert.deepEqual(labels(),['項目１を削除','項目２を削除','項目３を削除']);
  assert.deepEqual(ui.points(),['14','14','13']);
  ui.rows()[0].querySelector('.remove').dispatchEvent({type:'click'});
  assert.deepEqual(names(),['未記載の場合に減点する項目１','未記載の場合に減点する項目２']);
  assert.deepEqual(labels(),['項目１を削除','項目２を削除']);
  assert.deepEqual(ui.points(),['21','20']);
  assert.deepEqual(ui.formData().conditions,[{label:'短所',points:'21'}]);
});

test('図表では明白な誤認の一律減点を廃止し、個別項目で評価する',()=>{
  const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  assert.match(site,/el\('contentPenaltyBField'\)\.hidden=chart/);
  assert.match(site,/el\('contentPenaltyB'\)\.disabled=chart/);
  const rule='図表と矛盾する明白な誤認は－10点。';
  assert.doesNotMatch(applyContentPenalties(rule,'chart'),/－10点/);
  assert.match(applyContentPenalties(rule,'chart'),/独立した一律減点は行わない/);
});


test('０点ボタンで満点を0に設定し、既存の入力イベントで得点なし添削に切り替える',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const site=fs.readFileSync(new URL('../site.mjs',import.meta.url),'utf8');
  assert.match(html,/<input id="maxScore"[^>]*><span>点満点<\/span><button type="button" class="secondary" id="zeroScore"[^>]*>０点に設定する<\/button>/);
  const handlers={},calls=[];
  const max={value:'40',validity:{badInput:false},addEventListener:(type,fn)=>{handlers[type]=fn},dispatchEvent:event=>{assert.equal(event.type,'input');assert.equal(event.bubbles,true);handlers.input();}};
  const button={addEventListener:(type,fn)=>{handlers[type]=fn}};
  const nodes={maxScore:max,zeroScore:button,scoredConditions:{},unscoredConditions:{},problemFileDataLabel:{},answerFileDataLabel:{},wordModeHint:{},conditionsHeading:{},rubricHeading:{}};
  const start=site.indexOf('function scoreless()'),end=site.indexOf('\nsyncScoreMode();',start);
  assert(start>=0&&end>start);
  vm.runInNewContext(site.slice(start,end),{el:id=>nodes[id],Event:class{constructor(type,opts){this.type=type;this.bubbles=opts.bubbles}},validMaxScore:()=>true,syncInvalidAnswerPenalty:()=>calls.push('penalty'),syncSuggestedDeduction:()=>calls.push('deduction'),syncContentPenalties:()=>calls.push('content')});
  handlers.click();
  assert.equal(max.value,'0');assert.equal(nodes.rubricHeading.textContent,'添削方法を指定する');
  assert.equal(nodes.scoredConditions.hidden,true);assert.equal(nodes.unscoredConditions.hidden,false);
  assert.deepEqual(calls,['penalty','deduction','content']);
  max.value='40';handlers.input();assert.equal(nodes.rubricHeading.textContent,'採点方法を指定する');
  assert.equal(nodes.scoredConditions.hidden,false);assert.equal(nodes.unscoredConditions.hidden,true);
});
