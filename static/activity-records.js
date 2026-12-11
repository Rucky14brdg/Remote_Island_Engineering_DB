'use strict';
let recordDraft=null,recordSaving=false,recordEditId='';
const noteRecordKinds={implementation:'実施実績',evaluation:'評価結果',decision:'設計判断・転換',failure:'失敗・未達',limitation:'継続課題'};
const resultRecordKinds={implementation:'実施実績',evaluation:'評価結果',failure:'失敗・未達',limitation:'継続課題'};
const recordKindByLabel=Object.fromEntries(Object.entries(noteRecordKinds).map(([k,v])=>[v,k]));
const recordKinds={...noteRecordKinds,source:'資料'};
const sourceKinds=['参考資料','一次公刊資料','公式文書・報告書','口頭聞き取り（未公刊）'];
const confirmationOptions=['未確認','原資料確認済み','二次資料で確認','口頭聞き取りで確認','追加確認が必要'];
const recordDraftKey=(id,kind='implementation')=>'ritou-research-record:'+id+':'+kind;
function recordsForActivity(id){
  const activity=entity(id),results=out(activity,'実績を持つ').map(entity).filter(Boolean);
  const decisions=uniq([...out(activity,'設計判断を持つ'),...data.entities.filter(e=>e.types.includes('DesignDecision')&&out(e,'対象活動').includes(id)).map(e=>e.id)]).map(entity).filter(Boolean);
  const decisionByEvidence=new Map();
  for(const d of decisions){for(const eid of out(d,'根拠記述'))decisionByEvidence.set(eid,d);}
  const evidenceIds=uniq([...out(activity,'根拠記述'),...results.flatMap(r=>out(r,'根拠記述')),...decisions.flatMap(d=>out(d,'根拠記述'))]);
  const rows=evidenceIds.map(entity).filter(Boolean).map(e=>{
    const d=decisionByEvidence.get(e.id);
    return {id:e.id,headline:title(e),kind:literal(e,'記述区分')||'記録',content:literal(e,'記述内容')||literal(e,'値')||literal(e,'概要'),period:literal(e,'活動時期'),recorded:literal(e,'記録時点'),sourceIds:out(e,'出典'),location:literal(e,'該当箇所'),confirmation:literal(e,'確認状況'),authors:out(e,'記録者'),decisionId:d?.id||'',decisionTrigger:d?literal(d,'契機理由'):'',triggerIds:d?out(d,'契機とする'):[],fromIds:d?out(d,'見直し元'):[],toIds:d?out(d,'採用展開先'):[]};
  });
  for(const result of results){if(!out(result,'根拠記述').length)rows.push({id:result.id,headline:title(result),kind:literal(result,'種別')||'実績',content:literal(result,'説明')||literal(result,'概要'),period:literal(result,'活動時期'),recorded:literal(result,'記録時点'),sourceIds:[],location:'',confirmation:'',authors:out(result,'記録者'),decisionId:'',decisionTrigger:'',triggerIds:[],fromIds:[],toIds:[]});}
  for(const d of decisions){if(!out(d,'根拠記述').length)rows.push({id:d.id,headline:title(d),kind:'設計判断・転換',content:literal(d,'説明')||literal(d,'概要'),period:literal(d,'活動時期'),recorded:literal(d,'記録時点'),sourceIds:[],location:'',confirmation:'',authors:out(d,'記録者'),decisionId:d.id,decisionTrigger:literal(d,'契機理由'),triggerIds:out(d,'契機とする'),fromIds:out(d,'見直し元'),toIds:out(d,'採用展開先')});}
  rows.sort((a,b)=>b.recorded.localeCompare(a.recorded)||a.id.localeCompare(b.id));
  const sourceIds=uniq([...out(activity,'参照資料'),...rows.flatMap(r=>r.sourceIds)]).filter(id=>literal(entity(id),'資料区分')!=='入力記録');
  return {rows,sources:sourceIds.map(entity).filter(Boolean),decisions};
}
function sourceReference(source){
  const original=out(source,'原記事')[0];
  if(original){const article=data.articles.find(a=>a.id===original);const changed=article&&article.revision!==literal(source,'記事版');return `<div class="record-source record-article-source"><span class="record-source-icon">${icon('file')}</span><div><small>元の記事${changed?'（更新前の本文を参照）':''}</small><a href="#article/${encodeURIComponent(original)}">${esc(title(source))} →</a><span class="fine">${esc(literal(source,'記録時点').replace('T',' ').slice(0,16))} 時点の本文を保存</span></div></div>`;}
  const links=out(source,'外部リンク');return `<div class="record-source"><strong>${esc(title(source))}</strong>${literal(source,'発行時点')?`<span class="fine">発行時点：${esc(literal(source,'発行時点'))}</span>`:''}${links.map(url=>`<a class="quiet-link" href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(url)} ↗</a>`).join('')}${literal(source,'説明')&&literal(source,'資料区分')!=='入力記録'?`<p class="fine">${esc(literal(source,'説明'))}</p>`:''}</div>`;
}
function recordFormDefaults(id,kind){return {activity_id:id,record_kind:kind,headline:'',content:'',activity_period:'',recorded_by:personId||'',source_mode:kind==='source'?'new':'self',source_id:'',source_title:'',source_kind:'参考資料',source_url:'',source_published:'',source_description:'',source_locator:'',confirmation:'未確認',decision_trigger:'',trigger_ids:[],from_ids:[],to_ids:[]};}
function openActivityRecord(id,kind='implementation'){
  recordEditId='';
  const normalizedKind=recordKinds[kind]?kind:'implementation';
  const activity=entity(id);if(!activity?.types.includes('Research')){notify('先に研究・活動を保存してください');return;}
  persist();
  const legacy=storage.get('ritou-research-record:'+id);const saved=storage.get(recordDraftKey(id,normalizedKind))||(legacy?.record_kind===normalizedKind?legacy:null);recordDraft={...recordFormDefaults(id,normalizedKind),...(saved||{}),record_kind:normalizedKind};
  const d=recordDraft;const isSource=d.record_kind==='source';const existingSources=data.entities.filter(e=>e.types.includes('Source')&&!['入力記録','記事記録'].includes(literal(e,'資料区分'))).sort((a,b)=>title(a).localeCompare(title(b),'ja'));
  const triggerChoices=data.entities.filter(e=>e.types.some(t=>['Condition','Result','Issue'].includes(t))).sort((a,b)=>title(a).localeCompare(title(b),'ja'));
  const targetChoices=data.entities.filter(e=>e.types.some(t=>['Technology','Resource','Research'].includes(t))).sort((a,b)=>title(a).localeCompare(title(b),'ja'));
  const checkGroup=(name,items,selected)=>items.length?`<div class="issue-place-choices">${items.map(item=>`<label><input type="checkbox" data-record-checks="${name}" value="${esc(item.id)}" ${(selected||[]).includes(item.id)?'checked':''}><span>${esc(title(item))}</span></label>`).join('')}</div>`:'<p class="hint">登録済みの候補はまだありません。</p>';
  $('record-dialog-content').innerHTML=`<form id="activity-record-form"><div class="dialog-header"><div><h2 id="record-dialog-title">${isSource?'資料を追加':(recordKinds[d.record_kind]||'研究ノート')+'を追加'}</h2><p class="fine">${esc(title(activity))}</p></div><button type="button" class="icon-button" data-record-action="close" aria-label="閉じる">×</button></div><div class="dialog-body"><div id="record-error" class="form-error" hidden role="alert"></div>${isSource?'':`<div class="field"><label for="record-kind">研究ノートのラベル</label><select id="record-kind" data-record-field="record_kind">${Object.entries(noteRecordKinds).map(([key,label])=>`<option value="${key}" ${d.record_kind===key?'selected':''}>${label}</option>`).join('')}</select></div>`}<div data-record-group="content"><div class="field"><label for="record-headline">見出し <span class="fine">任意</span></label><input id="record-headline" data-record-field="headline" value="${esc(d.headline)}"></div><div class="field"><label for="record-content">記録する内容<span class="required">必須</span></label><textarea id="record-content" data-record-field="content" rows="6" required placeholder="実施したこと、評価・失敗・判断の経緯、残された課題を具体的に記録します。">${esc(d.content)}</textarea><p class="hint">Markdownも使えます。ラベルに応じたRDF構造（Result / DesignDecision / Evidence）として保存します。</p></div></div><div data-record-group="decision"><div class="field"><label for="record-decision-trigger">契機・判断の理由 <span class="fine">任意</span></label><input id="record-decision-trigger" data-record-field="decision_trigger" value="${esc(d.decision_trigger)}"></div><details class="activity-structured-goal" ${(d.trigger_ids.length||d.from_ids.length||d.to_ids.length)?'open':''}><summary>関連する制約・手法を結ぶ <span class="fine">任意・詳細</span></summary><p class="hint">後から結ぶこともできます。既存の制約・結果や手法と関連付けると、設計転換の経緯を横断検索できます。</p><div class="field"><label>契機となった制約・結果・課題</label>${checkGroup('trigger_ids',triggerChoices,d.trigger_ids)}</div><div class="field"><label>見直し元の技術・資源・活動</label>${checkGroup('from_ids',targetChoices,d.from_ids)}</div><div class="field"><label>採用・転換・展開先</label>${checkGroup('to_ids',targetChoices,d.to_ids)}</div></details></div><div data-record-group="content"><div class="field"><label for="record-period">活動・評価が行われた時期 <span class="fine">任意</span></label><input id="record-period" data-record-field="activity_period" value="${esc(d.activity_period)}"><p class="hint">分からない場合は空欄にします。資料の発行日や登録日とは分けて記録します。</p></div></div><div class="field"><label for="record-person">記録者</label><select id="record-person" data-record-field="recorded_by"><option value="">未設定</option>${data.users.map(p=>`<option value="${esc(p.id)}" ${d.recorded_by===p.id?'selected':''}>${esc(personOptionLabel(p))}</option>`).join('')}</select></div><div class="record-form-divider"></div><div class="field"><label for="record-source-mode">記録の根拠</label><select id="record-source-mode" data-record-field="source_mode"><option value="self" ${d.source_mode==='self'?'selected':''}>この画面への入力を記録として残す</option><option value="new" ${d.source_mode==='new'?'selected':''}>新しい資料を登録する</option><option value="existing" ${d.source_mode==='existing'?'selected':''}>登録済みの資料を使う</option></select><p class="hint" data-record-group="self">入力者による記録として保存します。外部資料で確認済みとは扱いません。</p></div><div data-record-group="existing"><div class="field"><label for="record-existing-source">登録済みの資料<span class="required">必須</span></label><select id="record-existing-source" data-record-field="source_id"><option value="">資料を選択してください</option>${existingSources.map(e=>`<option value="${esc(e.id)}" ${d.source_id===e.id?'selected':''}>${esc(title(e))}${literal(e,'発行時点')?'（'+esc(literal(e,'発行時点'))+'）':''}</option>`).join('')}</select></div></div><div data-record-group="new"><div class="field"><label for="record-source-title">資料名<span class="required">必須</span></label><input id="record-source-title" data-record-field="source_title" value="${esc(d.source_title)}" placeholder="報告書・論文・会議資料・口頭聞き取りメモなどの名称"></div><div class="field"><label for="record-source-kind">資料の区分</label><select id="record-source-kind" data-record-field="source_kind">${sourceKinds.map(v=>`<option value="${v}" ${d.source_kind===v?'selected':''}>${v}</option>`).join('')}</select></div><div class="two-fields"><div class="field"><label for="record-source-url">資料のURL <span class="fine">任意</span></label><input id="record-source-url" type="url" data-record-field="source_url" value="${esc(d.source_url)}" placeholder="https://..."></div><div class="field"><label for="record-source-published">資料の発行時点 <span class="fine">任意</span></label><input id="record-source-published" data-record-field="source_published" value="${esc(d.source_published)}"></div></div><div class="field"><label for="record-source-description">資料のメモ <span class="fine">任意</span></label><textarea id="record-source-description" data-record-field="source_description" rows="2" placeholder="著者・発行元・資料の概要など">${esc(d.source_description)}</textarea></div></div><div data-record-group="citation"><div class="field"><label for="record-source-locator">資料の該当箇所<span class="required">必須</span></label><input id="record-source-locator" data-record-field="source_locator" value="${esc(d.source_locator)}"><button type="button" class="button text small" data-record-action="whole-source">資料全体を参照する</button></div><div class="field"><label for="record-confirmation">資料の確認状況</label><select id="record-confirmation" data-record-field="confirmation">${confirmationOptions.map(v=>`<option ${d.confirmation===v?'selected':''}>${v}</option>`).join('')}</select></div></div><p id="record-form-hint" class="hint"></p></div><div class="dialog-actions record-dialog-actions"><span id="record-draft-state" class="fine">入力中はブラウザ内の下書きです</span><button class="button" type="button" data-record-action="close">閉じる</button><button class="button primary" id="save-record" type="submit">記録を追加する</button></div></form>`;
  $('record-dialog').showModal();updateRecordForm();
}
function captureRecord(){if(!recordDraft)return;document.querySelectorAll('#activity-record-form [data-record-field]').forEach(input=>recordDraft[input.dataset.recordField]=input.value);for(const name of ['trigger_ids','from_ids','to_ids']){const boxes=document.querySelectorAll(`#activity-record-form [data-record-checks="${name}"]`);if(boxes.length)recordDraft[name]=[...boxes].filter(b=>b.checked).map(b=>b.value);}}
function persistRecord(){captureRecord();const ok=storage.set(recordDraftKey(recordDraft.activity_id,recordDraft.record_kind),recordDraft);if($('record-draft-state'))$('record-draft-state').textContent=ok?'このブラウザに下書きを保存しました':'下書きを保存できません。閉じる前に保存してください';}
function updateRecordForm(){
  captureRecord();$('record-dialog-title').textContent=(recordKinds[recordDraft.record_kind]||'研究ノート')+'を追加';const isSource=recordDraft.record_kind==='source';const isDecision=recordDraft.record_kind==='decision';
  const selfOption=$('record-source-mode').querySelector('option[value="self"]');selfOption.disabled=isSource;
  if(isSource&&recordDraft.source_mode==='self'){recordDraft.source_mode='new';$('record-source-mode').value='new';}
  const mode=recordDraft.source_mode;
  const visible={decision:isDecision,content:!isSource,self:mode==='self',existing:mode==='existing',new:mode==='new',citation:!isSource&&mode!=='self'};
  document.querySelectorAll('[data-record-group]').forEach(group=>{const show=visible[group.dataset.recordGroup];group.hidden=!show;group.querySelectorAll('input,select,textarea,button').forEach(input=>input.disabled=!show);});
  $('record-content').required=!isSource;$('record-person').required=mode==='self';
  $('record-existing-source').required=mode==='existing';$('record-source-title').required=mode==='new';$('record-source-locator').required=!isSource&&mode!=='self';
  $('record-form-hint').textContent=isSource?'資料の登録だけでは、成果を確認済みとは扱いません。':isDecision?'制約や失敗からの判断・方針転換は、他地域にとっても価値の高い工学的知見として残ります。':'既存の記録を置き換えず、研究ノートの新しい時点の記録として追加します。';
  $('save-record').textContent=isSource?'資料を追加する':'研究ノートに追加する';
}
async function saveActivityRecord(event){
  event.preventDefault();if(recordSaving)return;captureRecord();const payload={...recordDraft};recordSaving=true;$('save-record').disabled=true;$('record-error').hidden=true;
  try{await request('/api/portfolio/activity-record',payload);storage.remove(recordDraftKey(payload.activity_id,payload.record_kind));$('record-dialog').close();recordDraft=null;await load();if(!$('activity-form')){researchView={id:payload.activity_id,tab:payload.record_kind==='source'?'sources':'articles'};if(payload.record_kind!=='source')researchNoteFilter='all';renderActivity(payload.activity_id);}notify(payload.record_kind==='source'?'根拠資料を追加しました':'研究ノートに記録を追加しました');}
  catch(error){$('record-error').textContent=error.message;$('record-error').hidden=false;$('record-error').scrollIntoView({block:'center'});$('save-record').disabled=false;}
  finally{recordSaving=false;}
}
function openEditActivityRecord(id){
  const item=entity(id);if(!item)return;
  const isSource=item.types.includes('Source');
  let target=item,ev=null;
  if(item.types.includes('Evidence')){
    ev=item;
    const parent=entity(out(item,'記述対象')[0]);
    if(parent&&(parent.types.includes('DesignDecision')||parent.types.includes('Result')))target=parent;
  }else if(item.types.includes('DesignDecision')||item.types.includes('Result')){
    ev=entity(out(item,'根拠記述')[0])||null;
  }
  const isDecision=target.types.includes('DesignDecision');
  const isResult=target.types.includes('Result');
  const evSource=ev?entity(out(ev,'出典')[0]):null;
  const canEditCitation=Boolean(ev&&evSource&&!['入力記録','記事記録'].includes(literal(evSource,'資料区分')));
  recordEditId=id;
  recordDraft={
    record_kind:isSource?'source':isDecision?'decision':isResult?(recordKindByLabel[literal(target,'種別')||literal(ev,'記述区分')]||'implementation'):'other',
    headline:title(target),
    content:literal(target,'説明')||literal(target,'概要')||literal(ev,'記述内容')||literal(ev,'値')||'',
    activity_period:literal(target,'活動時期')||literal(ev,'活動時期')||'',
    decision_trigger:isDecision?literal(target,'契機理由'):'',
    trigger_ids:isDecision?out(target,'契機とする'):[],
    from_ids:isDecision?out(target,'見直し元'):[],
    to_ids:isDecision?out(target,'採用展開先'):[],
    source_locator:canEditCitation?literal(ev,'該当箇所'):'',
    confirmation:canEditCitation?(literal(ev,'確認状況')||'未確認'):'',
    source_title:isSource?title(target):'',
    source_kind:isSource?(literal(target,'資料区分')||'参考資料'):'参考資料',
    source_url:isSource?(out(target,'外部リンク')[0]||''):'',
    source_published:isSource?literal(target,'発行時点'):'',
    source_description:isSource?literal(target,'説明'):'',
    _isSource:isSource,_isDecision:isDecision,_isResult:isResult,_canEditCitation:canEditCitation,
  };
  const d=recordDraft;
  const triggerChoices=data.entities.filter(e=>e.types.some(t=>['Condition','Result','Issue'].includes(t))).sort((a,b)=>title(a).localeCompare(title(b),'ja'));
  const targetChoices=data.entities.filter(e=>e.types.some(t=>['Technology','Resource','Research'].includes(t))).sort((a,b)=>title(a).localeCompare(title(b),'ja'));
  const checkGroup=(name,items,selected)=>items.length?`<div class="issue-place-choices">${items.map(it=>`<label><input type="checkbox" data-record-checks="${name}" value="${esc(it.id)}" ${(selected||[]).includes(it.id)?'checked':''}><span>${esc(title(it))}</span></label>`).join('')}</div>`:'<p class="hint">登録済みの候補はまだありません。</p>';
  const heading=isSource?'資料を編集':isDecision?'設計判断・転換を編集':'研究ノートを編集';
  const bodyHtml=isSource
    ?`<div class="field"><label for="record-source-title">資料名<span class="required">必須</span></label><input id="record-source-title" data-record-field="source_title" value="${esc(d.source_title)}" required></div><div class="field"><label for="record-source-kind">資料の区分</label><select id="record-source-kind" data-record-field="source_kind">${sourceKinds.map(v=>`<option value="${v}" ${d.source_kind===v?'selected':''}>${v}</option>`).join('')}</select></div><div class="two-fields"><div class="field"><label for="record-source-url">資料のURL <span class="fine">任意</span></label><input id="record-source-url" type="url" data-record-field="source_url" value="${esc(d.source_url)}" placeholder="https://..."></div><div class="field"><label for="record-source-published">資料の発行時点 <span class="fine">任意</span></label><input id="record-source-published" data-record-field="source_published" value="${esc(d.source_published)}"></div></div><div class="field"><label for="record-source-description">資料のメモ <span class="fine">任意</span></label><textarea id="record-source-description" data-record-field="source_description" rows="3">${esc(d.source_description)}</textarea></div>`
    :`${isResult?`<div class="field"><label for="record-kind">研究ノートのラベル</label><select id="record-kind" data-record-field="record_kind">${Object.entries(resultRecordKinds).map(([key,label])=>`<option value="${key}" ${d.record_kind===key?'selected':''}>${label}</option>`).join('')}</select></div>`:''}<div class="field"><label for="record-headline">見出し <span class="fine">任意</span></label><input id="record-headline" data-record-field="headline" value="${esc(d.headline)}"></div><div class="field"><label for="record-content">記録する内容<span class="required">必須</span></label><textarea id="record-content" data-record-field="content" rows="6" required>${esc(d.content)}</textarea></div>${isDecision?`<div class="field"><label for="record-decision-trigger">契機・判断の理由 <span class="fine">任意</span></label><input id="record-decision-trigger" data-record-field="decision_trigger" value="${esc(d.decision_trigger)}"></div><details class="activity-structured-goal" open><summary>関連する制約・手法を結ぶ <span class="fine">任意・詳細</span></summary><div class="field"><label>契機となった制約・結果・課題</label>${checkGroup('trigger_ids',triggerChoices,d.trigger_ids)}</div><div class="field"><label>見直し元の技術・資源・活動</label>${checkGroup('from_ids',targetChoices,d.from_ids)}</div><div class="field"><label>採用・転換・展開先</label>${checkGroup('to_ids',targetChoices,d.to_ids)}</div></details>`:''}<div class="field"><label for="record-period">活動・評価が行われた時期 <span class="fine">任意</span></label><input id="record-period" data-record-field="activity_period" value="${esc(d.activity_period)}"></div>${canEditCitation?`<div class="field"><label for="record-source-locator">資料の該当箇所<span class="required">必須</span></label><input id="record-source-locator" data-record-field="source_locator" value="${esc(d.source_locator)}" required></div><div class="field"><label for="record-confirmation">資料の確認状況</label><select id="record-confirmation" data-record-field="confirmation">${confirmationOptions.map(v=>`<option ${d.confirmation===v?'selected':''}>${v}</option>`).join('')}</select></div>`:''}`;
  $('record-dialog-content').innerHTML=`<form id="activity-record-edit-form"><div class="dialog-header"><div><h2 id="record-dialog-title">${heading}</h2><p class="fine">${esc(title(target))}</p></div><button type="button" class="icon-button" data-record-action="close-edit" aria-label="閉じる">×</button></div><div class="dialog-body"><div id="record-error" class="form-error" hidden role="alert"></div>${bodyHtml}</div><div class="dialog-actions record-dialog-actions"><button class="button" type="button" data-record-action="close-edit">キャンセル</button><button class="button primary" id="save-record" type="submit">変更を保存する</button></div></form>`;
  $('record-dialog').showModal();
}
async function saveEditedActivityRecord(event){
  event.preventDefault();if(recordSaving||!recordEditId)return;
  const form=$('activity-record-edit-form');
  const payload={};
  form.querySelectorAll('[data-record-field]').forEach(input=>payload[input.dataset.recordField]=input.value);
  if(recordDraft?._isDecision){
    for(const name of ['trigger_ids','from_ids','to_ids']){
      payload[name]=[...form.querySelectorAll(`[data-record-checks="${name}"]`)].filter(b=>b.checked).map(b=>b.value);
    }
  }
  recordSaving=true;$('save-record').disabled=true;$('record-error').hidden=true;
  try{
    await request('/api/portfolio/activity-record/'+encodeURIComponent(recordEditId),payload,'PUT');
    $('record-dialog').close();recordEditId='';recordDraft=null;
    await load();route();notify('記録を更新しました');
  }catch(error){
    $('record-error').textContent=error.message;$('record-error').hidden=false;$('save-record').disabled=false;
  }finally{recordSaving=false;}
}
async function deleteActivityRecord(id){
  const item=entity(id);
  const label=item?title(item):id;
  if(typeof window!=='undefined'&&window.confirm&&!window.confirm(`「${label}」を削除しますか？この操作は取り消せません。`))return;
  try{
    const result=await request('/api/portfolio/activity-record/'+encodeURIComponent(id),undefined,'DELETE');
    await load();
    if(result.activity_id){researchView={id:result.activity_id,tab:'articles'};location.hash=activityHref(result.activity_id);renderActivity(result.activity_id);}
    else{location.hash='#explore';route();}
    notify('記録を削除しました');
  }catch(error){notify(error.message);}
}
document.addEventListener('click',event=>{const button=event.target.closest('[data-record-action]');if(!button)return;const action=button.dataset.recordAction;if(action==='open'||action==='source')openActivityRecord(button.dataset.id,action==='source'?'source':'implementation');else if(action==='edit')openEditActivityRecord(button.dataset.id);else if(action==='delete')deleteActivityRecord(button.dataset.id);else if(action==='close'){persistRecord();$('record-dialog').close();}else if(action==='close-edit'){recordEditId='';recordDraft=null;$('record-dialog').close();}else if(action==='whole-source'){$('record-source-locator').value='資料全体';persistRecord();}});
document.addEventListener('input',event=>{if(event.target.closest('#activity-record-form'))persistRecord();});
document.addEventListener('change',event=>{if(event.target.closest('#activity-record-form')){if(['record-kind','record-source-mode'].includes(event.target.id))updateRecordForm();persistRecord();}});
document.addEventListener('submit',event=>{if(event.target.id==='activity-record-form')saveActivityRecord(event);else if(event.target.id==='activity-record-edit-form')saveEditedActivityRecord(event);});
