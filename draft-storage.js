/* Common, origin-local draft persistence. No network I/O or attachment storage. */
(function(global){
  "use strict";
  const prefix="shibata-lab:draft:v1:";
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const event=(el,type)=>el.dispatchEvent(new Event(type,{bubbles:true}));
  function fieldsApi(exclude){
    const controls=[...document.querySelectorAll("input,textarea,select")].filter(el=>{
      if(exclude(el)||el.readOnly||["file","password","hidden","button","submit","reset"].includes(el.type))return false;
      return el.type==="radio"?!!el.name:!!el.id;
    });
    const radios=controls.filter(e=>e.type==="radio"), others=controls.filter(e=>e.type!=="radio");
    function capture(){
      const values={},choices={};
      for(const el of others)values[el.id]=el.type==="checkbox"?el.checked:el.value;
      for(const el of radios)if(el.checked)choices[el.name]=el.value;
      return {values,choices};
    }
    function apply(state){
      if(!record(state))return;
      const values=record(state.values)?state.values:{},choices=record(state.choices)?state.choices:{};
      for(const el of radios)if(own(choices,el.name)&&radios.some(e=>e.name===el.name&&e.value===choices[el.name]))el.checked=el.value===choices[el.name];
      for(const el of others){
        if(!own(values,el.id))continue;
        const v=values[el.id];
        if(el.type==="checkbox"){if(typeof v==="boolean")el.checked=v;}
        else if(typeof v==="string"&&(el.tagName!=="SELECT"||[...el.options].some(o=>o.value===v&&!o.disabled)))el.value=v;
      }
    }
    function notify(){
      for(const el of [...radios.filter(e=>e.checked),...others.filter(e=>e.tagName==="SELECT"||e.type==="checkbox")])event(el,"change");
      for(const el of others.filter(e=>e.tagName==="TEXTAREA"||["text","number","search","tel","url","email"].includes(e.type)))event(el,"input");
    }
    return {capture,apply,notify,event};
  }
  function mount(options){
    const key=prefix+options.id,api=fieldsApi(options.exclude||(()=>false));
    const initialFields=api.capture();
    const anchor=typeof options.anchor==="string"?document.querySelector(options.anchor):options.anchor;
    if(!anchor)throw Error("Draft clear anchor missing: "+options.id);
    const row=document.createElement("div");row.className="lab-draft-actions";
    row.style.cssText="display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:4px 12px;margin:8px 0 0";
    const status=document.createElement("span");status.setAttribute("role","status");status.style.cssText="font-size:.78rem;color:#a34526;overflow-wrap:anywhere;max-width:100%";status.hidden=true;
    const button=document.createElement("button");button.id="clearDraft";button.type="button";button.textContent="入力内容をクリアする";
    button.title="入力内容と設定を初期状態に戻し、このブラウザに保存した内容も消去します。";
    button.style.cssText="appearance:none;background:transparent;color:inherit;border:0;box-shadow:none;padding:8px 0;min-height:32px;min-width:0;width:auto;font-family:inherit;font-size:.78rem;font-weight:400;text-decoration:underline;cursor:pointer;line-height:inherit";
    const hint=document.createElement("span");hint.className="lab-draft-hint";hint.textContent="入力内容はこのブラウザに自動保存されます。共用端末では利用後にクリアしてください。";hint.style.cssText="font-size:.78rem;color:inherit;opacity:.8;flex:0 0 100%;min-width:0;overflow-wrap:anywhere;text-align:center";
    if(!["ito","buncan","mita"].includes(options.id)){
      button.style.padding="4px 0";
      const panel=anchor.closest(".panel");
      if(panel)panel.style.paddingBottom="14px";
    }
    const saved=document.createElement("span");saved.className="lab-draft-saved";saved.textContent="保存済みの入力内容があります";saved.style.cssText="font-size:.78rem;color:#B33A3A;opacity:1;min-width:0;max-width:100%;overflow-wrap:anywhere";saved.hidden=true;
    row.append(hint,status,saved,button);anchor.insertAdjacentElement("afterend",row);
    // Provide the same clear action before the first input card, even with no problem selected.
    const first=document.querySelector(["ito","buncan"].includes(options.id)?".sheet-wrap .controls":".sheet-wrap .panel");
    let topButton=null,topStatus=null,topSaved=null;
    if(first){
      const card=document.createElement("section");
      card.className=(first.classList.contains("controls")?"controls":"panel")+" lab-draft-top-card";
      card.setAttribute("aria-label","入力内容のクリア");
      card.style.cssText="display:block;padding-top:8px;padding-bottom:8px";
      const topRow=row.cloneNode(true);
      topRow.style.margin="0";
      topRow.style.justifyContent="center";
      topRow.querySelector(".lab-draft-hint").remove();
      topButton=topRow.querySelector("button");topButton.id="clearDraftTop";topButton.style.padding="4px 0";topButton.style.fontWeight="400";
      topSaved=topRow.querySelector(".lab-draft-saved");
      topStatus=topRow.querySelector('[role="status"]');
      topStatus.style.textAlign="center";
      card.append(topRow,topStatus);first.insertAdjacentElement("beforebegin",card);
    }
    function notice(message){
      for(const el of [status,topStatus])if(el){el.textContent=message;el.hidden=!message;}
    }
    let storage=null,lastRaw=null,lastState=null,restoring=true,blocked=false;
    try{storage=global.localStorage;lastRaw=storage.getItem(key);}
    catch(_){storage=null;notice("この環境では入力内容を自動保存できません。");}
    function updateSaved(){
      let present=false;
      try{const raw=storage?.getItem(key);const state=raw?JSON.parse(raw):null;present=record(state)&&record(state.fields);}catch(_){}
      for(const el of [saved,topSaved])if(el)el.hidden=!present;
      for(const el of [button,topButton])if(el){el.style.opacity=present?"1":".45";el.textContent=present?"→クリアする":"入力内容をクリアする";}
    }
    function snapshot(){return {fields:api.capture(),extra:options.captureExtra?options.captureExtra():null};}
    const initialState=JSON.stringify(snapshot());
    function conflict(){blocked=true;notice("別のタブで保存内容が変更されました。この画面の変更は自動保存されません。必要な内容を控えてから再読み込みしてください。");}
    function persist(force=false){
      if(restoring||blocked||!storage)return false;
      try{
        const next=JSON.stringify(snapshot());
        if(!force&&next===lastState)return true;
        if(storage.getItem(key)!==lastRaw){conflict();return false;}
        if(next===initialState){storage.removeItem(key);lastRaw=null;}else{storage.setItem(key,next);lastRaw=next;}
        lastState=next;
        if(options.afterSave)options.afterSave();
        notice("");updateSaved();return true;
      }catch(_){notice("入力内容を自動保存できません。必要な内容をコピーしておいてください。");return false;}
    }
    try{
      let state=lastRaw===null?null:JSON.parse(lastRaw);
      if(!state&&options.migrate)state=options.migrate(api);
      if(record(state)&&record(state.fields)){
        if(options.restore)options.restore(state,api);
        else{api.apply(state.fields);api.notify();}
      }
      lastState=JSON.stringify(snapshot());
    }catch(_){notice("保存内容を復元できませんでした。");}
    restoring=false;
    updateSaved();
    // Migrate an older draft only after the replacement is safely saved.
    if(lastRaw!==null&&lastState===initialState)persist(true);
    else if(lastRaw===null&&options.migrate&&options.hasLegacy?.())persist(true);
    // Input/change run after the page's own handlers; click also covers generated rows,
    // mode switches, zero-score shortcuts and confirmed problem changes.
    document.addEventListener("input",()=>persist());
    document.addEventListener("change",()=>persist());
    document.addEventListener("click",()=>persist());
    document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")persist();});
    global.addEventListener("pagehide",()=>persist());
    global.addEventListener("storage",e=>{try{if(storage&&(e.key===key||e.key===null)&&storage.getItem(key)!==lastRaw){conflict();updateSaved();}}catch(_){notice("保存内容を確認できません。");}});
    function clearDraft(){
      if(blocked){notice("別のタブで保存内容が変更されています。再読み込みしてから消去してください。");return;}
      if(!global.confirm("入力内容と設定を初期状態に戻しますか？\n消去した内容は復元できません。"))return;
      // Delete only this content's draft; a stale tab must not overwrite a newer one.
      if(storage){
        try{
          if(storage.getItem(key)!==lastRaw){conflict();return;}
          options.clearLegacy?.();
          storage.removeItem(key);
          if(storage.getItem(key)!==null)throw Error("Draft removal failed");
        }catch(_){notice("保存内容を消去できませんでした。ブラウザのサイトデータを確認してください。");return;}
      }
      // Prevent click/pagehide and late asynchronous input from restoring the old draft.
      restoring=true;
      lastRaw=null;lastState=null;updateSaved();
      api.apply(initialFields);
      global.scrollTo(0,0);
      global.location.reload();
    }
    button.addEventListener("click",clearDraft);
    topButton?.addEventListener("click",clearDraft);
    return {save:()=>persist(),key};
  }
  global.LabDraft={mount};
})(window);
