import {CLINIC_SNAPSHOT_URL,parseClinicSnapshot,countWords,buildPrompt,conditionPresets,distributedDeductions,contentPenaltyDefaults,feedbackKeys} from './grading-core.mjs?v=20261223-doc17';
const el=id=>document.getElementById(id);
const disableBrowserAssistance=node=>{
  for(const [name,value] of Object.entries({"spellcheck":"false","autocorrect":"off","autocomplete":"off","autocapitalize":"none","writingsuggestions":"false","data-gramm":"false","data-gramm_editor":"false","data-enable-grammarly":"false","data-lt-active":"false","data-ms-editor":"false"})) node.setAttribute(name,value);
  return node;
};
const fullwidthDigits=value=>String(value).replace(/[0-9]/g,d=>'０１２３４５６７８９'[Number(d)]);
const selected=name=>document.querySelector(`input[name="${name}"]:checked`)?.value;
let clinic=null;

function showClinicStatus(message,type='loading'){
  el('clinicStatus').classList.toggle('ready',type==='ready');
  el('clinicStatus').classList.toggle('error',type==='error');
  el('clinicStatusText').textContent=message;
  el('retry').hidden=type!=='error';
  el('launch').disabled=type!=='ready';
}
async function loadClinic(){
  showClinicStatus('最新の基準を読み込み中です…');clinic=null;
  try{
    const r=await fetch(CLINIC_SNAPSHOT_URL,{cache:'no-store'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const snapshot=await r.json();
    clinic=parseClinicSnapshot(snapshot);
    const time=new Intl.DateTimeFormat('ja-JP-u-nu-latn',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit'}).format(new Date());
    showClinicStatus('本体から同期した基準を取得済み（'+time+'確認）','ready');
    el('clinicStatusText').title='正本のファイル版：'+snapshot.sourceBlob.slice(0,12);
  }catch(e){
    showClinicStatus('基準を取得できません：'+e.message+'。接続を確認して再取得してください。','error');
  }
}
el('retry').addEventListener('click',loadClinic);

for (const type of ['problem','answer']){
  document.querySelectorAll(`input[name="${type}Mode"]`).forEach(node=>node.addEventListener('change',()=>{
    const text=selected(type+'Mode')==='text';
    el(type+'TextBox').hidden=!text;
    el(type+'FileNote').hidden=text;
  }));
}
function updateWord(){
  el('approxBox').hidden=selected('wordMode')!=='approx';
  el('rangeBox').hidden=selected('wordMode')!=='range';
}
document.querySelectorAll('input[name="wordMode"]').forEach(n=>n.addEventListener('change',updateWord));
el('gradingForm').addEventListener('input',e=>{if(typeof e.target.setCustomValidity==='function')e.target.setCustomValidity('');});
el('answerText').addEventListener('input',()=>{el('wordPreview').textContent=fullwidthDigits(countWords(el('answerText').value).toLocaleString('ja-JP'));});

function validMaxScore(input){
  return !input.validity.badInput&&(input.value===''||(/^\d+$/.test(input.value)&&Number(input.value)>=0&&Number(input.value)<=1000));
}
function syncInvalidAnswerPenalty(){
  const max=el('maxScore'), penalty=el('invalidAnswerPenalty');
  if(!validMaxScore(max)||Number(max.value)===0)return;
  penalty.max=max.value;
  penalty.value=max.value;
  penalty.setCustomValidity('');
}
function syncContentPenalties(){
  const kind=el('kind').value;
  const chart=kind==='chart';
  const max=el('maxScore');
  const defaults=contentPenaltyDefaults(kind,validMaxScore(max)?max.value:40);
  el('contentPenaltyBField').hidden=chart;
  el('contentPenaltyB').disabled=chart;
  el('contentPenaltyDField').hidden=chart;
  el('contentPenaltyD').disabled=chart;
  const keys=feedbackKeys(kind);
  for(const key of ['B','D']){
    const applicable=keys.includes(key);
    el('feedback'+key+'Field').hidden=!applicable;
    el('feedback'+key).disabled=!applicable;
  }
  if(validMaxScore(max)&&Number(max.value)===0)return;
  for(const [key,value] of Object.entries(defaults)){
    const input=el('contentPenalty'+key);
    input.value=String(value);
    input.setCustomValidity('');
  }
}
function syncTaskKindNote(){
  el('taskKindNote').hidden=el('kind').value!=='task';
}
el('kind').addEventListener('change',()=>{syncContentPenalties();syncTaskKindNote();if(el('kind').value==='chart')ensureDefaultConditions();});
syncContentPenalties();
syncTaskKindNote();

function conditionRows(){return [...el('conditionList').querySelectorAll('.condition')];}
function unusedCondition(row){
  const name=row.querySelector('.condition-label'),points=row.querySelector('.condition-points');
  return !name.value.trim()&&!points.validity.badInput&&(points.dataset.automatic==='true'||!points.value.trim());
}
function syncSuggestedDeduction(){
  const max=el('maxScore'),rows=conditionRows();
  if(validMaxScore(max)&&Number(max.value)>0){
    const values=distributedDeductions(max.value,rows.length);
    rows.forEach((row,i)=>{
      const input=row.querySelector('.condition-points');
      input.value=String(values[i]);
      input.dataset.automatic='true';
      input.setCustomValidity('');
    });
  }
  if(el('conditionExamplesDialog').open)renderConditionExamples();
}
function scoreless(){const max=el('maxScore');return validMaxScore(max)&&Number(max.value)===0;}
function syncScoreMode(){
  const off=scoreless();
  el('scoredConditions').hidden=off;
  el('unscoredConditions').hidden=!off;
  for(const id of ['problemFileDataLabel','answerFileDataLabel'])el(id).textContent=off?'添削用データ':'採点用データ';
  el('wordModeHint').textContent=off?'語数条件に関する指摘には、独自の基準を適用します。':'語数の減点幅・例外には、独自の基準を適用します。';
  el('conditionsHeading').textContent=off?'添削条件を設定する':'減点条件を設定する';
  el('rubricHeading').textContent=off?'添削方法を指定する':'採点方法を指定する';
}
el('maxScore').addEventListener('input',()=>{syncScoreMode();syncInvalidAnswerPenalty();syncSuggestedDeduction();if(validMaxScore(el('maxScore')))syncContentPenalties();});
el('zeroScore').addEventListener('click',()=>{const max=el('maxScore');max.value='0';max.dispatchEvent(new Event('input',{bubbles:true}));});
syncScoreMode();
syncInvalidAnswerPenalty();
syncSuggestedDeduction();

function renumberConditions(){
  [...el('conditionList').querySelectorAll('.condition')].forEach((row,index)=>{
    const number=fullwidthDigits(index+1);
    row.querySelector('.condition-number').textContent='未記載の場合に減点する項目'+number;
    row.querySelector('.remove').setAttribute('aria-label','項目'+number+'を削除');
  });
}
function addCondition(label='',points='',redistribute=true){
  const group=document.createElement('div');group.className='condition';
  const a=document.createElement('div');
  const la=document.createElement('label');const heading=document.createElement('span');heading.className='condition-number';la.appendChild(heading);
  const inp=document.createElement('input');inp.spellcheck=true;inp.setAttribute('autocorrect','on');inp.setAttribute('autocomplete','on');inp.setAttribute('autocapitalize','sentences');inp.setAttribute('writingsuggestions','true');inp.className='condition-label';inp.type='text';inp.value=label;la.appendChild(inp);a.appendChild(la);
  const b=document.createElement('div');
  const lb=document.createElement('label');lb.textContent='減点幅';
  const p=document.createElement('div');p.className='points';
  const point=document.createElement('input');point.className='condition-points';point.type='number';point.min='0';point.max='1000';point.step='1';point.value=points;point.dataset.automatic='true';point.addEventListener('input',()=>{point.dataset.automatic='false';});
  const unit=document.createElement('span');unit.textContent='点';p.append(point,unit);lb.appendChild(p);b.appendChild(lb);
  const remove=document.createElement('button');remove.className='remove';remove.type='button';remove.setAttribute('aria-label','この条件を削除');remove.textContent='×';remove.addEventListener('click',()=>{group.remove();renumberConditions();syncSuggestedDeduction();});
  group.append(a,b,remove);el('conditionList').append(group);renumberConditions();if(redistribute)syncSuggestedDeduction();
}
el('addCondition').addEventListener('click',()=>addCondition());
function ensureDefaultConditions(){
  const target=el('kind').value==='chart'?3:2;
  const missing=Math.max(0,target-conditionRows().length);
  for(let i=0;i<missing;i++)addCondition('','',false);
  if(missing)syncSuggestedDeduction();
}
ensureDefaultConditions();
function renumberFeedbackConditions(){
  [...el('feedbackConditionList').querySelectorAll('.condition')].forEach((row,index)=>{
    const number=fullwidthDigits(index+1);
    row.querySelector('.condition-number').textContent='未記載の場合に指摘する項目'+number;
    row.querySelector('.remove').setAttribute('aria-label','項目'+number+'を削除');
  });
}
function addFeedbackCondition(label=''){
  const group=document.createElement('div');group.className='condition';
  const a=document.createElement('div'),la=document.createElement('label'),heading=document.createElement('span');
  heading.className='condition-number';la.appendChild(heading);
  const inp=document.createElement('input');inp.type='text';inp.className='feedback-condition-label';inp.value=label;inp.spellcheck=true;
  inp.setAttribute('autocorrect','on');inp.setAttribute('autocomplete','on');inp.setAttribute('autocapitalize','sentences');inp.setAttribute('writingsuggestions','true');
  la.appendChild(inp);a.appendChild(la);
  const remove=document.createElement('button');remove.type='button';remove.className='remove';remove.textContent='×';
  remove.addEventListener('click',()=>{group.remove();renumberFeedbackConditions();});
  group.append(a,remove);el('feedbackConditionList').append(group);renumberFeedbackConditions();
}
el('addFeedbackCondition').addEventListener('click',()=>addFeedbackCondition());
addFeedbackCondition();
addFeedbackCondition();
function renderConditionExamples(){
  const max=el('maxScore');
  const valid=validMaxScore(max);
  const off=scoreless();
  el('conditionExamplesIntro').textContent=off?'設問で明示的に要求されている事項について、必要に応じて添削条件を設定してください。':'設問で明示的に要求されている事項について、必要に応じて減点条件を設定してください。';
  el('conditionExamplesScore').hidden=off;
  el('conditionExamplesScore').textContent=off?'':valid?'今回の満点：'+max.value+'点（項目数で均等配分。余りは上の項目から１点ずつ加算）':'満点を正しく入力してください。';
  const list=el('conditionExamplesList');
  list.replaceChildren();
  for(const preset of conditionPresets(valid?max.value:0)){
    const section=document.createElement('section');section.className='example-preset';
    const title=document.createElement('h3');title.textContent=preset.title;
    const items=document.createElement('ul');
    for(const {label,points} of preset.items){
      const row=document.createElement('li'),name=document.createElement('span'),score=document.createElement('span');
      name.textContent=label;row.append(name);if(!off){score.textContent='−'+points+'点';row.append(score);}items.appendChild(row);
    }
    section.append(title,items);list.appendChild(section);
  }
}
el('exampleConditions').addEventListener('click',()=>{
  renderConditionExamples();el('conditionExamplesDialog').showModal();
});
el('exampleFeedbackConditions').addEventListener('click',()=>{renderConditionExamples();el('conditionExamplesDialog').showModal();});
el('closeConditionExamples').addEventListener('click',()=>el('conditionExamplesDialog').close());

const docKeys={h:'見出し',n:'担当者',d:'日付'};
const docChoices=[['hn','nh','h','n','d','none'],['nd','dn','n','d','none']];
function refreshDocumentOptions(){
  el('documentOptions').hidden=selected('outputMode')==='screen';
  el('documentDetails').hidden=!el('documentEnabled').checked;
  const headerOn=el('documentEnabled').checked,footerOn=el('documentFooterSectionEnabled').checked;
  el('documentFooterDetails').hidden=!footerOn;
  el('documentSample').hidden=!headerOn&&!footerOn;
  el('documentHeaderRule').hidden=!headerOn;
  el('documentFooterRule').hidden=!footerOn;
  const first=el('documentFirst'),second=el('documentSecond');
  const conflict=(a,b)=>a!=='none'&&b!=='none'&&[...a].some(k=>b.includes(k));
  if(conflict(first.value,second.value))second.value='none';
  for(const [select,other,choices] of [[first,second,docChoices[0]],[second,first,docChoices[1]]]){
    for(const option of select.options){option.disabled=option.hidden=conflict(option.value,other.value);}
  }
  const previewFields={h:el('documentHeading'),n:el('documentName'),d:el('documentDate'),m:el('documentMessage')};
  function previewPart(k){
    const input=previewFields[k],value=input.value.trim();
    const span=document.createElement('span');
    span.textContent=k==='d'?value.replace(/-/g,'/'):(value||input.placeholder||'');
    if(!value&&span.textContent){const style=getComputedStyle(input,'::placeholder');span.style.color=style.color;span.style.opacity=String(Number(style.opacity||1)*0.55);}
    return span;
  }
  const preview=el('documentPreview');
  preview.replaceChildren();
  const lines=[first.value,second.value].map(s=>s==='none'?[]:[...s].map(previewPart).filter(span=>span.textContent));
  if(headerOn)lines.forEach((parts,i)=>{
    if(i&&parts.length)preview.append('\n');
    parts.forEach((part,j)=>{if(j)preview.append('　');preview.append(part);});
  });
  const footer=el('documentFooterPreview');
  footer.replaceChildren();
  if(footerOn&&el('documentFooterEnabled').checked)footer.append(previewPart('m'));
  el('documentPagePreview').textContent=!footerOn||el('documentPages').value==='none'?'':'1 / 3';
  for(const id of ['documentPages','documentNumbering'])el(id).closest('p').hidden=!footerOn;
  el('documentPages').disabled=!footerOn;
  el('documentNumbering').disabled=!footerOn||el('documentPages').value==='none';
  const present=['documentHeading','documentName','documentMessage'].some(id=>el(id).value.trim()!=='')||el('documentDate').value!==el('documentDate').defaultValue;
  const clear=el('documentClear');
  clear.hidden=!present;
  clear.style.display=present?'':'none';
  clear.textContent=present?'→クリアする':'入力内容をクリアする';
}
el('documentClear').addEventListener('click',()=>{
  for(const id of ['documentHeading','documentName','documentDate','documentMessage']){
    const input=el(id);input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  refreshDocumentOptions();
});
const today=new Date();
el('documentDate').defaultValue=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
el('documentDate').value=el('documentDate').defaultValue;
el('documentEnabled').addEventListener('change',event=>{
  if(!event.isTrusted||!el('documentEnabled').checked)return;
  const fields=['documentHeading','documentName','documentDate','documentMessage'].map(el);
  if(fields.every(input=>!input.value.trim())){
    for(const input of fields){
      input.value=input.defaultValue;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
  }
  refreshDocumentOptions();
});
el('gradingForm').addEventListener('input',refreshDocumentOptions);
el('gradingForm').addEventListener('change',refreshDocumentOptions);
el('gradingForm').addEventListener('reset',()=>queueMicrotask(refreshDocumentOptions));
refreshDocumentOptions();

function formData(){
  const conditions=conditionRows().filter(row=>!unusedCondition(row)).map(row=>({label:row.querySelector('.condition-label').value,points:row.querySelector('.condition-points').value}));
  const contentPenalties=Object.fromEntries(Object.keys(contentPenaltyDefaults(el('kind').value)).map(key=>[key,el('contentPenalty'+key).value]));
  const feedbackChecks=Object.fromEntries(feedbackKeys(el('kind').value).map(key=>[key,el('feedback'+key).checked]));
  const feedbackConditions=[...el('feedbackConditionList').querySelectorAll('.feedback-condition-label')].map(input=>input.value.trim()).filter(Boolean);
  return {feedbackChecks,feedbackConditions,contentPenalties,kind:el('kind').value,maxScore:el('maxScore').value,invalidAnswerPenalty:el('invalidAnswerPenalty').value,problemMode:selected('problemMode'),answerMode:selected('answerMode'),problemText:el('problemText').value,answerText:el('answerText').value,word:{mode:selected('wordMode'),approx:el('approxWords').value,low:el('lowWords').value,high:el('highWords').value},conditions,customNotes:el('customNotes').value,outputMode:selected('outputMode'),documentOptions:{enabled:el('documentEnabled').checked,footerSectionEnabled:el('documentFooterSectionEnabled').checked,heading:el('documentHeading').value,name:el('documentName').value,date:el('documentDate').value,message:el('documentMessage').value,first:el('documentFirst').value,second:el('documentSecond').value,footerEnabled:el('documentFooterEnabled').checked,pages:el('documentPages').value,numbering:el('documentNumbering').value}};
}

async function copyText(s){
  if(navigator.clipboard&&window.isSecureContext){try{await navigator.clipboard.writeText(s);return true;}catch{}}
  const ta=disableBrowserAssistance(document.createElement('textarea'));ta.value=s;ta.style.position='fixed';ta.style.left='-9999px';document.body.appendChild(ta);ta.focus();ta.select();let copied=false;
  try{copied=document.execCommand('copy');}catch{}ta.remove();return copied;
}

el('gradingForm').addEventListener('submit',async e=>{
  e.preventDefault();
  el('actionMessage').className='action-message';el('actionMessage').textContent='';el('manualPanel').hidden=true;
  // Native feedback for editable settings and problem text, never the student answer.
  const report=(node,message='')=>{
    node.setCustomValidity(message);
    return node.reportValidity();
  };
  if(selected('problemMode')==='text'){
    const problem=el('problemText');
    if(!report(problem,problem.value.trim()?'':'問題文・資料を入力してください。'))return;
  }
  // Five-point spinner; direct entry accepts 0 to 1000.
  const max=el('maxScore');
  if(!validMaxScore(max)){
    report(max,'今回の満点には0～1000の整数を入力してください。');return;
  }
  max.setCustomValidity('');
  if(!scoreless()){
  const penalty=el('invalidAnswerPenalty');
  // Five-point spinner; direct entry accepts any integer within the maximum.
  if(!penalty.validity.badInput&&/^\d+$/.test(penalty.value)&&Number(penalty.value)<=Number(el('maxScore').value)){
    penalty.setCustomValidity('');
  }else if(!report(penalty,'減点幅は0～'+el('maxScore').value+'の整数で入力してください。'))return;
  for(const key of Object.keys(contentPenaltyDefaults(el('kind').value))){
    const input=el('contentPenalty'+key);
    if(!input.validity.badInput&&/^\d+$/.test(input.value)&&Number(input.value)<=1000){
      input.setCustomValidity('');
    }else if(!report(input,'減点幅を0～1000の整数で入力してください。'))return;
  }
  }
  if(selected('wordMode')==='approx'){
    const n=el('approxWords');
    // Keep the existing ten-word spinner, but accept all integer values allowed by the grading core.
    const value=Number(n.value);
    if(!n.validity.badInput&&n.value.trim()&&Number.isInteger(value)&&value>=10&&value<=5000){
      n.setCustomValidity('');
    }else if(!report(n,'目安語数には10～5000の整数を入力してください。'))return;
  }
  if(selected('wordMode')==='range'){
    const low=el('lowWords'),high=el('highWords');
    // Ten-word spinner as in the clinic; preserve direct entry of any integer from 1 to 5000.
    for(const [input,label] of [[low,'下限'],[high,'上限']]){
      const value=Number(input.value);
      if(!input.validity.badInput&&input.value.trim()&&Number.isInteger(value)&&value>=1&&value<=5000){
        input.setCustomValidity('');
      }else if(!report(input,'語数の'+label+'には1～5000の整数を入力してください。'))return;
    }
    if(Number(low.value)>Number(high.value)&&!report(high,'語数の上限は下限以上にしてください。'))return;
  }
  if(!scoreless())for(const row of el('conditionList').querySelectorAll('.condition')){
    const label=row.querySelector('.condition-label'),points=row.querySelector('.condition-points');
    if(unusedCondition(row))continue;
    if(!report(label,label.value.trim()?'':'減点条件の項目名を入力してください。'))return;
    // Missing-condition deductions use one-point increments, including zero.
    if(!points.validity.badInput&&/^\d+$/.test(points.value)&&Number(points.value)>=0&&Number(points.value)<=1000){
      points.setCustomValidity('');
    }else if(!report(points,'減点幅を0～1000の整数で入力してください。'))return;
  }
  let prompt,fields;
  try{fields=formData();prompt=buildPrompt(fields,clinic);}catch(err){el('actionMessage').classList.add('error');el('actionMessage').textContent=err.message;return;}
  // ポップアップブロックを避けるため，実際のクリックイベント中に開く。
  const tab=window.open('https://chatgpt.com/','_blank');if(tab)try{tab.opener=null;}catch{}
  const copied=await copyText(prompt);
  el('manualPrompt').value=prompt;
  if(!copied||!tab) el('manualPanel').hidden=false;
  if(copied){
    let msg=(scoreless()?'添削用':'採点用')+'データをコピーしました。ChatGPTの入力欄に貼り付けて送信してください。';
    if(fields.problemMode==='file'||fields.answerMode==='file'){
      const targets=[fields.problemMode==='file'?'問題文・資料':null,fields.answerMode==='file'?'答案':null].filter(Boolean).join('と');
      msg+='\n忘れずに「'+targets+'」の写真・PDFをChatGPTに添付してください。';
    }
    if(!tab)msg+='\n新しいタブが開かなかったため、下のリンクからChatGPTを開いてください。';
    el('actionMessage').textContent=msg;
  }else{
    el('actionMessage').classList.add('error');
    el('actionMessage').textContent='自動コピーできませんでした。下に表示された'+(scoreless()?'添削用':'採点用')+'データを手動でコピーしてください。';
  }
});
loadClinic();

if(typeof LabDraft!=="undefined")LabDraft.mount({
  id:"hq",anchor:"#launch",
  captureExtra:()=>({
    scored:conditionRows().map(row=>({
      label:row.querySelector(".condition-label").value,
      points:row.querySelector(".condition-points").value,
      automatic:row.querySelector(".condition-points").dataset.automatic==="true"
    })),
    feedback:[...el("feedbackConditionList").querySelectorAll(".feedback-condition-label")].map(e=>e.value)
  }),
  restore(state,api){
    api.apply(state.fields);
    for(const name of ["problemMode","answerMode","wordMode"]){
      const input=document.querySelector('input[name="'+name+'"]:checked');
      if(input)api.event(input,"change");
    }
    api.event(el("kind"),"change");api.event(el("maxScore"),"input");
    const extra=state.extra||{};
    if(Array.isArray(extra.scored)&&extra.scored.length<=1000){
      el("conditionList").replaceChildren();
      for(const entry of extra.scored){
        if(!entry||typeof entry.label!=="string"||typeof entry.points!=="string")continue;
        addCondition(entry.label,entry.points,false);
        conditionRows().at(-1).querySelector(".condition-points").dataset.automatic=entry.automatic===true?"true":"false";
      }
    }
    if(Array.isArray(extra.feedback)&&extra.feedback.length<=1000){
      el("feedbackConditionList").replaceChildren();
      for(const label of extra.feedback)if(typeof label==="string")addFeedbackCondition(label);
    }
    refreshDocumentOptions();
    api.apply(state.fields); // restore manual fixed deductions after maximum-linked defaults
    refreshDocumentOptions();
    api.event(el("answerText"),"input");
    renumberConditions();renumberFeedbackConditions();
  }
});
