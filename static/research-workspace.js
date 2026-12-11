'use strict';
let researchView={id:'',tab:'overview'};
let researchArticleSearch='';
let researchNoteFilter='all';
let researchTimelineOrder='desc';
let researchOrganizer=null,organizerSaving=false;
const researchTabs=[['overview','概要'],['news','ニュース・お知らせ'],['articles','研究ノート'],['sources','資料']];
const researchNoteLabels=[
  {key:'memo',kind:'note',label:'考察・メモ',description:'試したこと、検討の経緯、考察やアイデアを自由なMarkdown記事で残します。',icon:'book',tone:'memo'},
  {key:'implementation',kind:'implementation',label:'実施実績',description:'製作・実験・調査など、実施した事実をRDF記録として残します。',icon:'check',tone:'implementation'},
  {key:'evaluation',kind:'evaluation',label:'評価結果',description:'測定や比較から分かったこと、効果の評価をRDF記録として残します。',icon:'layers',tone:'evaluation'},
  {key:'decision',kind:'decision',label:'設計判断・転換',description:'制約・失敗・観察を踏まえた方針選択や転換を、契機や見直し元と結んで残します。',icon:'sparkles',tone:'decision'},
  {key:'failure',kind:'failure',label:'失敗・未達',description:'うまくいかなかった試行や限界を、他地域の参考知見として残します。',icon:'settings',tone:'failure'},
  {key:'limitation',kind:'limitation',label:'継続課題',description:'未検証事項や残された課題を、確認済み成果と区別して残します。',icon:'pin',tone:'limitation'},
];
const researchWritingChoices=[
  {kind:'news',label:'ニュース・お知らせ',description:'発表やイベント、活動の報告。ホームにも掲載します。',icon:'file'},
  {kind:'notes',label:'研究ノート',description:'考察・メモ、実施実績、評価結果、設計判断・転換、失敗・未達、継続課題をラベル別に残します。',icon:'book'},
  {kind:'source',label:'資料',description:'論文・報告書・口頭聞き取りメモなどを登録します。',icon:'link'},
];
function recordLabelKey(kind){
  if(kind==='実施実績')return 'implementation';
  if(kind==='評価結果')return 'evaluation';
  if(kind==='設計判断・転換')return 'decision';
  if(kind==='失敗・未達')return 'failure';
  if(kind==='継続課題')return 'limitation';
  return 'other';
}
function researchArticles(id){return data.articles.filter(a=>a.article_type==='研究・実践記事'&&articleResearchIds(a).includes(id)).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.id.localeCompare(b.id));}
function researchArticleDraft(id){return storage.get('ritou-article-draft:new:research:'+id);}
function articleRecordRows(id){return data.entities.filter(e=>e.types.includes('Evidence')&&out(e,'出典').some(sid=>out(entity(sid),'原記事').includes(id)));}
function researchNews(id){return data.articles.filter(a=>isNewsArticle(a)&&articleResearchIds(a).includes(id)).sort((a,b)=>(b.date||'').localeCompare(a.date||''));}
function researchNoteLink(id,label='研究ノートを書く',className='button small'){return `<button type="button" class="${className}" data-research-action="write-notes" data-id="${esc(id)}">${icon('edit')}${esc(label)}</button>`;}
function timelineSortKey(dateOrRecorded,period=''){
  const raw=(dateOrRecorded||'').trim();
  if(/^\d{4}-\d{2}-\d{2}T/.test(raw))return raw.slice(0,19);
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw+'T00:00:00';
  const text=(period||raw).trim();
  const ym=text.match(/(\d{4})年(\d{1,2})月(?:(\d{1,2})日)?/);
  if(ym)return `${ym[1]}-${ym[2].padStart(2,'0')}-${(ym[3]||'01').padStart(2,'0')}T00:00:00`;
  const y=text.match(/(\d{4})/);
  if(y)return `${y[1]}-01-01T00:00:00`;
  return text;
}
function researchNoteEntries(id){
  const articles=researchArticles(id).map(a=>({entryType:'article',labelKey:'memo',sortKey:timelineSortKey(a.date),id:a.id,article:a}));
  const records=recordsForActivity(id).rows.map(r=>({entryType:'record',labelKey:recordLabelKey(r.kind),sortKey:timelineSortKey(r.recorded,r.period),id:r.id,record:r}));
  return [...articles,...records].sort((a,b)=>b.sortKey.localeCompare(a.sortKey)||a.id.localeCompare(b.id));
}
function researchTimelineEntries(id){
  const news=researchNews(id).map(a=>({entryType:'news',sortKey:timelineSortKey(a.date),id:a.id,article:a}));
  const notes=researchNoteEntries(id);
  const dir=researchTimelineOrder==='asc'?1:-1;
  return [...news,...notes].sort((a,b)=>{
    const cmp=a.sortKey.localeCompare(b.sortKey);
    if(cmp!==0)return cmp*dir;
    return a.id.localeCompare(b.id)*dir;
  });
}
function researchTabCounts(id){const records=recordsForActivity(id);return {news:researchNews(id).length,articles:researchArticles(id).length+records.rows.length,sources:records.sources.length};}
function researchWriteLink(id,label='この研究について書く',className='button primary'){return `<button type="button" class="${className}" data-research-action="write" data-id="${esc(id)}">${icon('edit')}${esc(label)}</button>`;}
function researchNewsPanel(id){const news=researchNews(id);return `<section class="panel research-writing"><div class="section-heading"><div><h2>ニュース・お知らせ</h2><p class="fine">発表・イベント・活動のお知らせ。ホームにも掲載されます。</p></div><a class="button small" href="#research-news/${encodeURIComponent(id)}">${icon('plus')}ニュースを書く</a></div>${news.length?news.map(a=>researchArticleRow(a,'')).join(''):'<div class="research-empty"><h3>この研究のお知らせを届ける</h3><p>発表予定やイベント、活動の報告などを掲載できます。</p></div>'}</section>`;}
function openResearchWriting(id,scope='all',canGoBack=false){
  if(!entity(id)?.types.includes('Research'))return;
  const isNotes=scope==='notes'||scope==='results';
  const choices=isNotes?researchNoteLabels:researchWritingChoices;
  const heading=isNotes?'研究ノートのラベルを選ぶ':'何を残しますか？';
  const backButton=isNotes&&canGoBack?`<button type="button" class="button text small research-write-back" data-research-action="write" data-id="${esc(id)}">${icon('arrow')}種別一覧に戻る</button>`:'';
  $('research-write-dialog-content').innerHTML=`<div class="dialog-header"><div>${backButton}<h2 id="research-write-dialog-title">${heading}</h2><p class="fine">${esc(title(entity(id)))}</p></div><button class="icon-button" type="button" data-research-action="close-writing" aria-label="閉じる">×</button></div><div class="dialog-body research-write-choices">${choices.map(c=>`<button type="button" class="research-write-choice" data-research-action="choose-writing" data-id="${esc(id)}" data-kind="${c.kind}"><span>${icon(c.icon)}</span><span><strong>${c.label}</strong><small>${c.description}</small></span><span aria-hidden="true">→</span></button>`).join('')}</div>`;
  if(!$('research-write-dialog').open)$('research-write-dialog').showModal();
}
function chooseResearchWriting(id,kind){
  if(!entity(id)?.types.includes('Research'))return;
  if(kind==='notes'){openResearchWriting(id,'notes',true);return;}
  const validKinds=['news','source',...researchNoteLabels.map(l=>l.kind)];
  if(!validKinds.includes(kind))return;
  if($('research-write-dialog')?.open)$('research-write-dialog').close();
  if(kind==='news'||kind==='note'){researchView={id,tab:kind==='news'?'news':'articles'};location.hash=(kind==='news'?'#research-news/':'#research-note/')+encodeURIComponent(id);}
  else{researchView={id,tab:kind==='source'?'sources':'articles'};renderActivity(id);openActivityRecord(id,kind);}
}
function researchEmptyArticles(id){return `<div class="research-empty"><span class="research-empty-icon">${icon('book')}</span><h3>検討のメモも、実績や設計判断も、ここに。</h3><p>考察・メモ、実施実績、評価結果、設計判断・転換、失敗・未達、継続課題を<br>ラベルで分類しながら残せます。</p>${researchNoteLink(id,'最初の研究ノートを書く','button small')}</div>`;}
function researchArticleRow(a,badgeKind='memo'){const count=articleRecordRows(a.id).length;const badge=badgeKind==='news'?'<span class="note-label note-label-news">ニュース・お知らせ</span>':badgeKind==='memo'?'<span class="note-label note-label-memo">考察・メモ</span>':'';return `<article class="research-article-row">${a.thumbnail_url?`<a class="research-article-image" tabindex="-1" aria-hidden="true" href="#article/${encodeURIComponent(a.id)}">${articleImage(a)}</a>`:''}<div class="research-article-copy"><div class="research-article-meta">${badge}<time>${esc(a.date)}</time>${count?`<span class="research-organized-label">${icon('check')}整理した記述 ${count}</span>`:''}</div><h3><a href="#article/${encodeURIComponent(a.id)}">${esc(a.title)}</a></h3><p>${esc(markdownPlainText(a.content).slice(0,140))}</p><div class="research-article-authors">${a.authors.map(id=>`<a href="${personHref(id)}">${esc(title(entity(id))||id)}</a>`).join('・')}</div></div><a class="research-article-arrow" href="#article/${encodeURIComponent(a.id)}" aria-label="${esc(a.title)}を読む">→</a></article>`;}
function researchRecordRow(r){
  const tone=recordLabelKey(r.kind);
  const labelText=r.kind;
  const dateLabel=r.period||(r.recorded?r.recorded.slice(0,10):'');
  const detailId=r.decisionId||r.id;
  const refTag=refId=>{const item=entity(refId);return item?`<span class="tag">${esc(title(item))}</span>`:'';};
  const bodyHtml=articleMarkdown(r.content).replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi,'$1');
  return `<a class="record-entry note-record-card" href="#entity/${encodeURIComponent(detailId)}"><div class="note-record-card-head"><span class="note-label note-label-${tone}">${esc(labelText)}</span><strong>${esc(r.headline)}</strong>${dateLabel?`<span class="fine note-record-card-date">${esc(dateLabel)}</span>`:''}<span class="note-record-card-arrow" aria-hidden="true">→</span></div><div class="note-record-card-body"><div class="prose markdown-body">${bodyHtml}</div>${r.decisionTrigger?`<p class="fine note-record-card-reason"><strong>契機・理由：</strong>${esc(r.decisionTrigger)}</p>`:''}${(r.triggerIds?.length||r.fromIds?.length||r.toIds?.length)?`<div class="note-record-card-links">${r.triggerIds?.length?`<p>契機：${r.triggerIds.map(refTag).join(' ')}</p>`:''}${r.fromIds?.length||r.toIds?.length?`<p>見直し・転換：${r.fromIds.map(refTag).join(' ')||'（新規）'} → ${r.toIds.map(refTag).join(' ')||'（未指定）'}</p>`:''}</div>`:''}</div></a>`;
}
function researchDraftBanner(id){const draft=researchArticleDraft(id);return draft&&(draft.title||draft.content)?`<div class="research-draft"><span>${icon('file')}書きかけの研究ノート <strong>${esc(draft.title||'タイトル未入力')}</strong></span><a class="button text small" href="#research-note/${encodeURIComponent(id)}">${icon('edit')}続きを書く</a></div>`:'';}
function researchSidebar(e){const groups=[['地域・現場','対象とする'],['取り組む課題','解決を試みる'],['島の条件・制約','直面する制約'],['技術・手法',['用いる','扱う']],['活用するもの','活用する']];const members=participants(e.id);return `<aside class="research-sidebar"><section class="panel research-facts"><div class="section-heading"><h2>研究の情報</h2><button class="button text small" data-action="edit-activity" data-id="${esc(e.id)}">編集</button></div>${groups.map(([label,predicate])=>{const ids=uniq(out(e,predicate));return ids.length?`<div class="research-fact"><h3>${label}</h3><div class="tags">${ids.map(id=>`<a class="tag" href="#entity/${encodeURIComponent(id)}">${esc(title(entity(id))||id)}</a>`).join('')}</div></div>`:'';}).join('')}<div class="research-fact"><h3>関わる人・組織</h3>${members.map(p=>`<div class="research-member"><span class="avatar small">${esc(initial(p.name))}</span><div><a href="${p.actor_class==='User'?personHref(p.name):'#entity/'+encodeURIComponent(p.name)}">${esc(title(entity(p.name))||p.name)}</a><small>${esc(p.role)}</small></div></div>`).join('')||'<p class="fine">まだ登録されていません。</p>'}</div>${out(e,'外部リンク').length?`<div class="research-fact"><h3>関連リンク</h3>${out(e,'外部リンク').map(url=>`<a class="quiet-link" href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(url.replace(/^https?:\/\//,''))} ↗</a>`).join('')}</div>`:''}</section><p class="research-side-note">考察メモの中の実績や評価は、<br>書いたあとから構造化できます。</p></aside>`;}
function researchOverview(e){const goals=out(e,'目指す').map(entity).filter(Boolean);const livelihood=literal(e,'支える暮らし・生業'),stakeholders=literal(e,'当事者'),criteria=literal(e,'達成基準');const framing=livelihood||stakeholders||criteria?`<div class="research-goals"><h3>この研究での問題設定・達成基準</h3>${livelihood?`<p><strong>支える暮らし・生業：</strong>${esc(livelihood)}</p>`:''}${stakeholders?`<p><strong>想定する当事者：</strong>${esc(stakeholders)}</p>`:''}${criteria?`<p><strong>満たしたい機能・達成基準：</strong>${esc(criteria)}</p>`:''}</div>`:'';return `<section class="panel research-overview"><div class="section-heading"><h2>この研究について</h2><button class="button text small" data-action="edit-activity" data-id="${esc(e.id)}">${icon('edit')}編集</button></div><div class="prose markdown-body">${articleMarkdown(e.wiki_content)||'<p class="muted">背景や目的、取り組んでいることを紹介できます。</p>'}</div>${framing}${goals.length?`<details class="research-goals research-linked-goals"><summary>関連する目標</summary>${goals.map(g=>`<p>${esc(literal(g,'説明')||literal(g,'概要')||title(g))}</p>`).join('')}</details>`:''}</section>`;}
function researchTimelineItem(item){
  const tone=item.entryType==='news'?'news':item.entryType==='article'?'memo':recordLabelKey(item.record.kind);
  const body=item.entryType==='record'?researchRecordRow(item.record):researchArticleRow(item.article,item.entryType==='news'?'news':'memo');
  return `<li class="research-timeline-item research-timeline-${tone}"><div class="research-timeline-rail" aria-hidden="true"><span class="research-timeline-dot"></span></div><div class="research-timeline-card">${body}</div></li>`;
}
function researchTimelinePanel(id){
  const entries=researchTimelineEntries(id);
  return `<section class="panel research-writing research-timeline-panel" id="research-timeline"><div class="section-heading"><div><h2>タイムライン</h2><p class="fine">ニュース・お知らせと研究ノートを時系列に表示します。</p></div><div class="research-timeline-controls">${entries.length>1?`<div class="timeline-order-toggle" role="group" aria-label="タイムラインの並び順"><button type="button" aria-pressed="${researchTimelineOrder==='desc'}" data-research-action="timeline-order" data-order="desc" data-id="${esc(id)}">新しい順</button><button type="button" aria-pressed="${researchTimelineOrder==='asc'}" data-research-action="timeline-order" data-order="asc" data-id="${esc(id)}">古い順</button></div>`:''}<button type="button" class="button small" data-research-action="write" data-id="${esc(id)}">${icon('plus')}書く</button></div></div>${entries.length?`<ol class="research-timeline-list">${entries.map(researchTimelineItem).join('')}</ol>`:`<div class="research-empty research-empty-compact"><h3>まだニュースや研究ノートはありません</h3><p>お知らせや考察・メモ、実績・設計判断などを書くと、ここに時系列で並びます。</p>${researchWriteLink(id,'最初の記録を書く','button small')}</div>`}</section>`;
}
function researchNoteFilterBar(id,entries){
  const counts=entries.reduce((acc,item)=>{acc[item.labelKey]=(acc[item.labelKey]||0)+1;return acc;},{});
  return `<div class="research-note-filters" role="group" aria-label="研究ノートのラベルで絞り込む"><button type="button" class="note-filter-chip" aria-pressed="${researchNoteFilter==='all'}" data-research-action="note-filter" data-filter="all" data-id="${esc(id)}">すべて<span>${entries.length}</span></button>${researchNoteLabels.map(l=>`<button type="button" class="note-filter-chip note-filter-${l.tone}" aria-pressed="${researchNoteFilter===l.key}" data-research-action="note-filter" data-filter="${l.key}" data-id="${esc(id)}">${l.label}<span>${counts[l.key]||0}</span></button>`).join('')}</div>`;
}
function researchArticlesPanel(id){
  const entries=researchNoteEntries(id);
  return `<section class="panel research-writing" id="activity-records"><div class="section-heading"><div><h2>研究ノート</h2><p class="fine">考察・メモから実施実績・評価結果・設計判断・失敗・継続課題まで、ラベルで整理して残します。</p></div><button type="button" class="button small" data-research-action="write-notes" data-id="${esc(id)}">${icon('plus')}研究ノートを書く</button></div>${entries.length?`${researchNoteFilterBar(id,entries)}<div class="searchbar research-search">${icon('search')}<input id="research-article-search" type="search" value="${esc(researchArticleSearch)}" placeholder="タイトル・本文・契機で探す" aria-label="この研究ノートを検索"></div><div id="research-article-results" class="research-note-list">${researchArticleResults(id)}</div>`:researchEmptyArticles(id)}</section>`;
}
function researchArticleResults(id){
  const q=researchArticleSearch.trim().toLowerCase();
  const entries=researchNoteEntries(id).filter(item=>{
    if(researchNoteFilter!=='all'&&item.labelKey!==researchNoteFilter)return false;
    if(!q)return true;
    if(item.entryType==='article')return (item.article.title+' '+item.article.content+' 考察 メモ').toLowerCase().includes(q);
    const r=item.record;
    return [r.headline,r.content,r.kind,r.decisionTrigger,r.period].filter(Boolean).join(' ').toLowerCase().includes(q);
  });
  if(!entries.length){
    if(q)return '<p class="research-no-match">該当する研究ノートはありません。検索する言葉やラベルを変えてみてください。</p>';
    const activeLabel=researchNoteLabels.find(l=>l.key===researchNoteFilter);
    return activeLabel?`<div class="research-empty research-empty-compact"><h3>「${esc(activeLabel.label)}」の記録はまだありません</h3><p>${esc(activeLabel.description)}</p><button type="button" class="button small" data-research-action="choose-writing" data-id="${esc(id)}" data-kind="${activeLabel.kind}">${icon('plus')}${esc(activeLabel.label)}を書く</button></div>`:'<p class="research-no-match">該当する研究ノートはありません。</p>';
  }
  return entries.map(item=>{
    if(item.entryType==='article')return researchArticleRow(item.article,'memo');
    return researchRecordRow(item.record);
  }).join('');
}
function researchSourcesPanel(id){const {sources}=recordsForActivity(id);return `<section class="panel research-writing"><div class="section-heading"><div><h2>資料</h2><p class="fine">参考資料と、実績・評価のもとになった記事</p></div><button class="button small" data-record-action="source" data-id="${esc(id)}">${icon('plus')}資料を追加</button></div>${sources.length?`<div class="research-sources">${sources.map(sourceReference).join('')}</div>`:`<div class="research-empty"><span class="research-empty-icon">${icon('file')}</span><h3>研究に使う資料を、ここに。</h3><p>論文、報告書、参考ページなど。<br>資料名やURLだけ、先に登録することもできます。</p></div>`}</section>`;}
function renderActivity(id){const e=entity(id);if(!e||!e.types.includes('Research'))return notFound();if(researchView.id!==id){researchView={id,tab:'overview'};researchArticleSearch='';researchNoteFilter='all';}if(researchView.tab==='results')researchView.tab='articles';const counts=researchTabCounts(id);const tab=researchView.tab;const period=literal(e,'実施時期')||literal(e,'活動時期');setPage('研究・活動',`<div class="page research-page"><a href="#activities${isFinishedActivity(e)?'?status=finished':''}" class="back-link">${icon('arrow')}研究・活動の一覧へ</a><header class="research-header"><div class="research-header-meta"><span class="category-label">研究・活動</span>${activityStatusBadge(e)}${period?`<span>${icon('calendar')}${esc(period)}</span>`:''}</div><h1>${esc(title(e))}</h1>${literal(e,'概要')?`<p class="research-summary">${esc(literal(e,'概要'))}</p>`:''}<div class="research-header-actions">${researchWriteLink(id)}${aiEntryLink(id,'この研究をAIで探る','button ai-entry-link')}<button class="button" data-action="edit-activity" data-id="${esc(id)}">${icon('settings')}基本情報を編集</button></div><nav class="research-tabs" role="tablist" aria-label="研究・活動の表示">${researchTabs.map(([key,label])=>`<button id="research-tab-${key}" role="tab" aria-selected="${tab===key}" aria-controls="research-tab-panel" tabindex="${tab===key?'0':'-1'}" data-research-action="tab" data-tab="${key}" data-id="${esc(id)}">${label}${key!=='overview'?`<span>${counts[key]}</span>`:''}</button>`).join('')}</nav></header>${researchDraftBanner(id)}<div class="research-layout"><div id="research-tab-panel" role="tabpanel" aria-labelledby="research-tab-${tab}">${tab==='overview'?researchOverview(e)+researchTimelinePanel(id):tab==='news'?researchNewsPanel(id):tab==='articles'?researchArticlesPanel(id):researchSourcesPanel(id)}</div>${researchSidebar(e)}</div></div>`,'activities');$('topbar-actions').innerHTML=`<a class="button text small" href="#activities${isFinishedActivity(e)?'?status=finished':''}">研究・活動の一覧</a>`;}
function setResearchTab(id,tab){const normalized=tab==='results'?'articles':tab;if(!researchTabs.some(([key])=>key===normalized))return;researchView={id,tab:normalized};renderActivity(id);$('research-tab-'+normalized)?.focus();}
function setResearchNoteFilter(id,filterKey){if(filterKey!=='all'&&!researchNoteLabels.some(l=>l.key===filterKey))return;researchNoteFilter=filterKey;renderActivity(id);}
function setResearchTimelineOrder(id,order){if(!['desc','asc'].includes(order))return;researchTimelineOrder=order;renderActivity(id);}
// 研究記事の閲覧画面に置く、任意の整理操作。
function researchArticleTools(a){if(a.article_type!=='研究・実践記事')return '';const rows=articleRecordRows(a.id);return `<section class="article-organizer"><div class="article-organizer-heading"><span>${icon('layers')}</span><div><h2>書いた内容を、あとから整理する</h2><p>本文の必要な部分を、実施実績・評価結果・失敗・継続課題として研究に紐付けられます。</p></div><button class="button small" data-research-action="organize" data-id="${esc(a.id)}">本文から実績・評価を整理</button></div>${rows.length?`<details class="article-organized-list"><summary>この記事から整理した記述 <span>${rows.length}件</span></summary>${rows.map(e=>{const target=entity(out(e,'記述対象')[0]);const research=data.entities.find(r=>r.types.includes('Research')&&out(r,'実績を持つ').includes(target?.id));const source=entity(out(e,'出典')[0]);const changed=literal(source,'記事版')!==a.revision;return `<div><span class="tag">${esc(literal(e,'記述区分'))}</span><strong>${esc(title(e))}</strong>${research?`<a href="${activityHref(research.id)}">${esc(title(research))} →</a>`:''}${changed?'<small>記事の更新前の本文に基づく記録です。</small>':''}</div>`;}).join('')}</details>`:''}</section>`;}
function researchArticleParagraphs(content){let heading='';return String(content).split(/\n\s*\n/).map(quote=>quote.trim()).filter(Boolean).flatMap(quote=>{if(/^#{1,6}\s+[^\n]+$/.test(quote)){heading=quote.replace(/^#{1,6}\s+/,'');return [];}return [{quote,heading}];});}
function openResearchOrganizer(articleId){const a=data.articles.find(a=>a.id===articleId);if(!a||a.article_type!=='研究・実践記事')return;const research=articleResearchIds(a).map(entity).filter(Boolean);if(!research.length)return;researchOrganizer={article:a,quote:'',activityId:research[0].id};$('organize-dialog-content').innerHTML=`<form id="organize-article-form"><div class="dialog-header"><div><h2 id="organize-dialog-title">本文から実績・評価を整理</h2><p class="fine">${esc(a.title)}</p></div><button type="button" class="icon-button" data-research-action="close-organizer" aria-label="閉じる">×</button></div><div class="dialog-body"><div id="organizer-error" class="form-error" role="alert" hidden></div><div class="organizer-step"><span>1</span><div><h3>残したい段落を選ぶ</h3><p>本文の中から、実績や評価として残したい段落を押してください。</p></div></div><div class="organizer-paragraphs" role="group" aria-label="記事の本文から選ぶ">${researchArticleParagraphs(a.content).map((part,index)=>`<button class="organizer-paragraph" type="button" aria-pressed="false" data-research-action="pick-paragraph" data-index="${index}">${part.heading?`<small>${esc(part.heading)}</small>`:''}<span>${esc(markdownPlainText(part.quote)||part.quote)}</span><span class="organizer-paragraph-check" aria-hidden="true">${icon('check')}</span></button>`).join('')}</div><details class="organizer-precise"><summary>もっと細かく範囲を選ぶ・記事全体を使う</summary><label class="visually-hidden" for="organizer-original">元の記事の本文（Markdown）</label><textarea id="organizer-original" class="organizer-original" readonly rows="6">${esc(a.content)}</textarea><div class="organizer-selection-actions"><button type="button" class="button small" data-research-action="use-selection">選んだ箇所を使う</button><button type="button" class="button text small" data-research-action="use-whole">記事全体を使う</button></div></details><p id="organizer-selection-error" class="hint" role="status" hidden>先に本文の中から、残したい箇所を選択してください。</p><div id="organizer-quote-box" class="organizer-quote-box" hidden><h4>整理する箇所</h4><blockquote id="organizer-quote"></blockquote></div><fieldset class="organizer-kind"><legend><span class="organizer-step-number">2</span>どの情報として残しますか？</legend><label><input type="radio" name="organizer-kind" value="implementation" checked><span><strong>実施実績</strong><small>作った・行った・実施したこと</small></span></label><label><input type="radio" name="organizer-kind" value="evaluation"><span><strong>評価結果</strong><small>測定や比較から分かったこと</small></span></label><label><input type="radio" name="organizer-kind" value="failure"><span><strong>失敗・未達</strong><small>うまくいかなかった試行や限界</small></span></label><label><input type="radio" name="organizer-kind" value="limitation"><span><strong>継続課題</strong><small>未検証事項や今後の課題</small></span></label></fieldset><div class="field"><label for="organizer-headline">見出し <span class="optional">任意</span></label><input id="organizer-headline" placeholder="空欄の場合、選んだ本文から設定します"></div><details class="organizer-extra"><summary>時期・整理先を指定する <span class="fine">任意</span></summary><div class="field"><label for="organizer-period">活動・評価が行われた時期</label><input id="organizer-period"></div><div class="field"><label for="organizer-research">整理先の研究・活動</label><select id="organizer-research">${research.map(e=>`<option value="${esc(e.id)}">${esc(title(e))}</option>`).join('')}</select></div><div class="field"><label for="organizer-author">整理する人</label><select id="organizer-author"><option value="">未設定</option>${data.users.map(e=>`<option value="${esc(e.id)}" ${e.id===personId?'selected':''}>${esc(personOptionLabel(e))}</option>`).join('')}</select></div></details><p class="organizer-help">元の記事と、参照した本文を一緒に残します。記事の本文は変わりません。</p></div><div class="dialog-actions"><button class="button" type="button" data-research-action="close-organizer">閉じる</button><button class="button primary" id="organizer-save" type="submit" disabled>選んだ箇所を登録する</button></div></form>`;$('organize-dialog').showModal();}
function useOrganizerQuote(whole=false,chosen=''){const input=$('organizer-original');const quote=(chosen||(whole?input.value:input.value.slice(input.selectionStart,input.selectionEnd))).trim();if(!quote){$('organizer-selection-error').hidden=false;return;}researchOrganizer.quote=quote;document.querySelectorAll('.organizer-paragraph').forEach((button,index)=>button.setAttribute('aria-pressed',String(researchArticleParagraphs(researchOrganizer.article.content)[index]?.quote===quote)));$('organizer-selection-error').hidden=true;$('organizer-quote-box').hidden=false;$('organizer-quote').textContent=quote;$('organizer-save').disabled=false;}
async function saveResearchOrganizer(event){event.preventDefault();if(organizerSaving||!researchOrganizer?.quote)return;const a=researchOrganizer.article;const payload={activity_id:$('organizer-research').value,record_kind:document.querySelector('input[name="organizer-kind"]:checked').value,source_mode:'article',article_id:a.id,article_revision:a.revision,article_excerpt:researchOrganizer.quote,headline:$('organizer-headline').value,activity_period:$('organizer-period').value,recorded_by:$('organizer-author').value};organizerSaving=true;$('organizer-save').disabled=true;$('organizer-error').hidden=true;try{await request('/api/portfolio/activity-record',payload);}catch(error){$('organizer-error').textContent=error.message;$('organizer-error').hidden=false;$('organizer-save').disabled=false;organizerSaving=false;return;}$('organize-dialog').close();researchOrganizer=null;organizerSaving=false;try{await load();renderArticle(a.id);notify('研究ノートの構造化記録に整理しました');}catch{notify('登録しました。表示を更新するには再読み込みしてください');}}
document.addEventListener('click',event=>{const button=event.target.closest('[data-research-action]');if(!button)return;const action=button.dataset.researchAction;if(action==='write')openResearchWriting(button.dataset.id,'all');else if(action==='write-notes'||action==='write-results')openResearchWriting(button.dataset.id,'notes');else if(action==='close-writing')$('research-write-dialog').close();else if(action==='choose-writing')chooseResearchWriting(button.dataset.id,button.dataset.kind);else if(action==='tab')setResearchTab(button.dataset.id,button.dataset.tab);else if(action==='note-filter')setResearchNoteFilter(button.dataset.id,button.dataset.filter);else if(action==='timeline-order')setResearchTimelineOrder(button.dataset.id,button.dataset.order);else if(action==='organize')openResearchOrganizer(button.dataset.id);else if(action==='close-organizer')$('organize-dialog').close();else if(action==='pick-paragraph')useOrganizerQuote(false,researchArticleParagraphs(researchOrganizer.article.content)[Number(button.dataset.index)]?.quote||'');else if(action==='use-selection')useOrganizerQuote();else if(action==='use-whole')useOrganizerQuote(true);});
document.addEventListener('input',event=>{if(event.target.id==='research-article-search'){researchArticleSearch=event.target.value;$('research-article-results').innerHTML=researchArticleResults(researchView.id);}});
document.addEventListener('keydown',event=>{const tab=event.target.closest('[data-research-action="tab"][role="tab"]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const index=researchTabs.findIndex(([key])=>key===tab.dataset.tab);const next=event.key==='Home'?0:event.key==='End'?researchTabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+researchTabs.length)%researchTabs.length;setResearchTab(tab.dataset.id,researchTabs[next][0]);});
document.addEventListener('submit',event=>{if(event.target.id==='organize-article-form')saveResearchOrganizer(event);});

window.addEventListener('hashchange',()=>{if($('research-write-dialog')?.open)$('research-write-dialog').close();if($('organize-dialog')?.open)$('organize-dialog').close();researchOrganizer=null;});
