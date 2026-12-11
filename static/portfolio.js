'use strict';
const paths={user:'M20 21v-2a7 7 0 0 0-14 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M15 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.9M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',layers:'m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 13h8M8 17h6',search:'m21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',settings:'M4 7h16M4 17h16M8 4v6M16 14v6',plus:'M12 5v14M5 12h14',arrow:'M19 12H5m6-6-6 6 6 6',edit:'m16 3 5 5-12 12-6 1 1-6L16 3ZM14 5l5 5',building:'M3 21h18M5 21V5l7-3 7 3v16M9 8h1M14 8h1M9 12h1M14 12h1M10 21v-5h4v5',pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',check:'m5 12 4 4L19 6',eye:'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',link:'m10 13 4-4M8 16l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0',calendar:'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2',menu:'M4 6h16M4 12h16M4 18h16',sparkles:'m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6L12 3ZM20 2v4m-2-2h4',book:'M3 3h6a4 4 0 0 1 3 2 4 4 0 0 1 3-2h6v17h-6a4 4 0 0 0-3 2 4 4 0 0 0-3-2H3V3Zm9 2v17'};
const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.file}"/></svg>`;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
const storage={get(key,fallback=null){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}},set(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}},remove(key){try{localStorage.removeItem(key);}catch{}}};
let data={entities:[],users:[],articles:[],schema:{classes:{}}};
let organizationAdminToken='';
let accountIsAdmin=false;
let currentAccountLoginId='';
let adminPendingCounts={claims:0,organization_requests:0};
let personId='';
const isOrganizationAdmin=()=>Boolean(organizationAdminToken||accountIsAdmin);
let portfolioTab='activities',editor=null,profileDraft=null,filter='all',search='',saving=false;
const chipSpecs={targets:{cls:'Target',label:'対象となる地域・現場',placeholder:'地域名や施設名を入力'},issues:{cls:'Issue',label:'取り組む課題',placeholder:'困っていること・解決したいこと'},conditions:{cls:'Condition',label:'背景・直面する島の条件や制約',placeholder:''},condition_resources:{cls:'Resource',label:'表裏一体となる資源側面',placeholder:''},technologies:{cls:'Technology',label:'用いる技術・手法',placeholder:'通信技術、調査手法など'},resources:{cls:'Resource',label:'活用する設備・材料・知識',placeholder:'機器、材料、地域の資源など'},member_ids:{cls:'User',label:'所属メンバー',placeholder:'登録済みの人物を検索',existingOnly:true},child_organization_ids:{cls:'Laboratory',label:'所属する組織',placeholder:'登録済みの組織を検索',existingOnly:true},affiliations:{cls:'Laboratory',existingOnly:true,label:'所属先の組織',placeholder:'登録済みの組織を検索'},statuses:{cls:'Status',label:'肩書（管理者登録）',placeholder:'学生、教員など'},basic_tags:{cls:null,label:'所属',placeholder:''},fixed_basic_tags:{cls:null,label:'所属（管理者登録）',placeholder:'所属先を追加'},keywords:{cls:null,label:'研究キーワード',placeholder:'研究の関心やテーマ'},related_research:{cls:'Research',label:'この記事で取り上げる研究・活動',placeholder:'登録済みの研究・活動を検索',existingOnly:true},related_entities:{cls:'Any',label:'補足の関連項目',placeholder:'この記事独自の関連項目を検索',existingOnly:true}};
const entity=id=>data.entities.find(e=>e.id===id);
const literal=(e,p)=>e?.literals?.[p]?.[0]||'';
const title=e=>literal(e,'表示名')||literal(e,'タイトル')||e?.id||'';
const out=(e,p)=>e?.outgoing?.filter(x=>[].concat(p).includes(x.predicate)).map(x=>x.object_id)||[];
const uniq=values=>[...new Set(values.filter(Boolean))];
const split=value=>uniq(String(value||'').split(/[,、\n]/).map(x=>x.trim()).filter(Boolean));
const safeUrl=value=>/^https?:\/\//i.test(value||'')?value:'#';
const activityHref=id=>'#activity/'+encodeURIComponent(id);
const personHref=id=>'#person/'+encodeURIComponent(id);
const initial=id=>title(entity(id)).replace(/\s/g,'').slice(0,1)||'?';
function notify(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('toast').hidden=true,3500);}
async function request(url,payload,method='POST'){const options={method,headers:{'X-Ritou-Account':'1',...organizationAdminHeaders()}};if(payload!==undefined&&method!=='DELETE'){options.headers['Content-Type']='application/json';options.body=JSON.stringify(payload);}const response=await fetch(url,options);const result=await response.json();if(!response.ok)throw new Error(typeof result.detail==='string'?result.detail:'入力内容を確認してください');return result;}
async function load(){
  const [response, session] = await Promise.all([
    fetch('/api/data'),
    fetch('/api/account', {cache:'no-store'}).catch(()=>null),
  ]);
  if(!response.ok)throw new Error('データを読み込めませんでした');
  data=await response.json();
  const sessionData=session?.ok?await session.json():{};
  const {account,pending_counts}=sessionData;
  const linked=entity(account?.person_id);
  personId=linked?.types.includes('User')?linked.id:'';
  accountIsAdmin=Boolean(account?.is_admin);
  currentAccountLoginId=account?.login_id||'';
  adminPendingCounts=pending_counts||{claims:0,organization_requests:0};
}
function paintIcons(root=document){root.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));}
function setPage(breadcrumb,html,nav='portfolio'){$('breadcrumb').innerHTML=`離島工学DB <span>/</span> ${esc(breadcrumb)}`;$('topbar-actions').innerHTML=nav==='articles'?`<a class="button small" href="#portfolio">${icon('user')}ポートフォリオへ</a>`:`<button class="button primary small" data-action="new-activity">${icon('plus')}研究・活動を追加</button>`;$('main').innerHTML=html;document.querySelectorAll('[data-nav]').forEach(a=>a.classList.toggle('active',a.dataset.nav===nav));document.querySelector('.sidebar').classList.remove('open');$('mobile-menu').setAttribute('aria-expanded','false');paintIcons($('main'));}
function participants(id){const members=new Map();for(const record of data.entities.filter(e=>e.types.includes('Participation')&&out(e,'活動').includes(id))){const name=out(record,'主体')[0];if(!name)continue;const actor=entity(name);const value=members.get(name)||{name,role:'',actor_class:actor?.types.find(t=>['User','Laboratory','ActorGroup'].includes(t))||'User'};value.role=uniq([...value.role.split('・'),literal(record,'役割')]).join('・');members.set(name,value);}for(const actor of data.entities.filter(e=>e.types.some(t=>['User','Laboratory','ActorGroup'].includes(t))&&out(e,['担当する','扱う']).includes(id))){if(!members.has(actor.id))members.set(actor.id,{name:actor.id,role:'担当',actor_class:actor.types.includes('User')?'User':actor.types.includes('Laboratory')?'Laboratory':'ActorGroup'});}return [...members.values()];}
function projectsFor(id){return data.entities.filter(e=>e.types.includes('Research')&&participants(e.id).some(p=>p.name===id));}
const activityStatus=e=>literal(e,'進行状況')||'未設定';
const isFinishedActivity=e=>activityStatus(e)==='終了';
const activityStatusBadge=e=>`<span class="tag">${esc(activityStatus(e))}</span>`;
function activityCollection(projects, emptyHtml=''){
  const current=projects.filter(e=>!isFinishedActivity(e));
  const finished=projects.filter(isFinishedActivity);
  return `<div class="stack">${current.map(e=>projectCard(e)).join('')||emptyHtml}</div>${finished.length?`<details class="activity-archive"><summary>終了した研究・活動（${finished.length}件）</summary><div class="stack">${finished.map(e=>projectCard(e)).join('')}</div></details>`:''}`;
}
function projectCard(e,context=''){const people=participants(e.id);const issues=out(e,'解決を試みる');const techs=out(e,['用いる','扱う']).filter(id=>entity(id)?.types.includes('Technology'));return `<article class="panel project-card"><div class="card-topline">${activityStatusBadge(e)}<span class="fine">${esc(literal(e,'実施時期')||'')}</span></div><a class="project-title" href="${activityHref(e.id)}">${esc(title(e))}</a>${literal(e,'概要')?`<p class="card-summary">${esc(literal(e,'概要'))}</p>`:''}<div class="tags">${issues.slice(0,2).map(v=>`<span class="tag issue">${esc(title(entity(v))||v)}</span>`).join('')}${techs.slice(0,3).map(v=>`<span class="tag">${esc(title(entity(v))||v)}</span>`).join('')}</div><div class="card-footer"><div class="person-initials">${people.slice(0,4).map(p=>`<span title="${esc(title(entity(p.name)))}">${esc(initial(p.name))}</span>`).join('')}</div><span>${esc(context||people.map(p=>title(entity(p.name))||p.name).join('・')||'メンバー未登録')}</span><button class="button text small edit" data-action="edit-activity" data-id="${esc(e.id)}">${icon('edit')}編集</button></div></article>`;}
function prose(text){return String(text||'').split(/\n\s*\n/).map(p=>{const match=p.match(/^(#{1,3})\s+(.+)$/m);return match&&p.trim().startsWith('#')?`<h3>${esc(p.replace(/^#{1,3}\s+/,''))}</h3>`:`<p>${esc(p)}</p>`;}).join('');}
function empty(titleText,description,action='new-activity',button='研究・活動を追加'){return `<div class="empty"><div class="empty-icon">${icon('layers')}</div><h3>${esc(titleText)}</h3><p>${esc(description)}</p>${action?`<button class="button primary small" data-action="${action}">${icon('plus')}${esc(button)}</button>`:''}</div>`;}
function drafts(){const value=storage.get('ritou-activity-drafts:'+personId,{});const legacy=storage.get('ritou-activity-draft:'+personId);if(legacy){value[legacy.entity_id||'new']=legacy;storage.remove('ritou-activity-draft:'+personId);storage.set('ritou-activity-drafts:'+personId,value);}return value;}
function latestDraft(){return Object.values(drafts()).sort((a,b)=>(b._updated||0)-(a._updated||0))[0]||null;}
function deleteDraft(key){const all=drafts();delete all[key];storage.set('ritou-activity-drafts:'+personId,all);}
function draftBanner(){const draft=latestDraft();return draft?`<div class="draft-banner">${icon('file')}<div>書きかけの研究・活動があります<br><span class="fine">${esc(draft.title||'名称未入力')}</span></div><button class="button small" data-action="resume-draft">続きを書く</button><button class="icon-button" data-action="discard-draft" aria-label="下書きを削除">×</button></div>`:storage.get('ritou-discarded-draft:'+personId)?`<p class="fine" style="margin-bottom:15px"><button class="button text small" data-action="restore-draft">直前に削除した下書きを復元</button></p>`:'';}
function portfolioOrganizationProjects(person, ownProjects){
  const organizations=data.entities.filter(e=>e.types.includes('Laboratory'));
  const affiliations=new Set(out(person,'所属する'));
  const selected=new Set(out(person,'活動を表示する所属組織'));
  const groups=organizations.filter(org=>affiliations.has(org.id)&&selected.has(org.id));
  if(!groups.length)return [];

  const children=new Map();
  for(const org of organizations){
    for(const parent of out(org,'所属する')){
      if(!children.has(parent))children.set(parent,[]);
      children.get(parent).push(org.id);
    }
  }
  const ownIds=new Set(ownProjects.map(project=>project.id));
  const projects=data.entities.filter(project=>project.types.includes('Research')&&!ownIds.has(project.id))
    .map(project=>({project,actors:participants(project.id).map(participant=>participant.name)}));
  return groups.map(group=>{
    const groupIds=new Set([group.id]);
    for(const id of groupIds){
      for(const child of children.get(id)||[])groupIds.add(child);
    }
    const participantIds=new Set(groupIds);
    for(const user of data.users){
      if(user.id!==person.id&&out(user,'所属する').some(id=>groupIds.has(id)))participantIds.add(user.id);
    }
    return {group,projects:projects.filter(({actors})=>actors.some(id=>participantIds.has(id)))
      .map(({project})=>project)};
  }).filter(entry=>entry.projects.length);
}
function portfolioOrganizationSection(person, ownProjects){
  const sections=portfolioOrganizationProjects(person,ownProjects);
  if(!sections.length)return '';
  return `<section class="lab-section"><div class="section-heading"><h2>所属組織の研究・活動</h2></div><div class="stack">${sections.map(({group,projects})=>`<section><div class="section-heading"><h3>${esc(title(group))}</h3></div>${activityCollection(projects)}</section>`).join('')}</div></section>`;
}

function renderPortfolio(id=personId){const p=entity(id);if(!p)return setPage('ポートフォリオ',`<div class="page">${empty('自分のポートフォリオを開く','ログインして人物プロフィールを紐づけると表示できます。',null)}<a class="button" href="/account">アカウントを開く</a></div>`);const mine=projectsFor(id);const current=mine.filter(e=>!isFinishedActivity(e));const arts=data.articles.filter(a=>a.authors.includes(id)||(a.record_subjects||[]).includes(id));const labs=out(p,'所属する');const tags=split(literal(p,'研究キーワード'));const myTechs=uniq(current.flatMap(e=>out(e,['用いる','扱う']))).filter(k=>entity(k)?.types.includes('Technology'));const canEdit=Boolean(isOrganizationAdmin()||id===personId);const editButton=canEdit?`<button class="button small profile-edit" data-action="edit-profile" data-id="${esc(id)}">${icon('edit')}<span>プロフィールを編集</span></button>`:'';let content='';if(portfolioTab==='profile'){content=`<div class="panel content-block"><h2>プロフィール</h2><div class="prose">${prose(p.wiki_content)||'<p class="muted">自己紹介はまだ登録されていません。</p>'}</div>${canEdit?`<button class="button text small" data-action="edit-profile" data-id="${esc(id)}">${icon('edit')}自己紹介を編集</button>`:''}</div>`;}else if(portfolioTab==='articles'){content=`<div class="section-heading"><h2>記事・記録 <span class="fine">${arts.length}件</span></h2><a class="button small" href="#activity-record/${encodeURIComponent(id)}">${icon('plus')}活動記録を書く</a></div><div class="stack">${arts.map(articleCard).join('')||empty('記事・記録はまだありません','研究に関するお知らせや実践の記録を蓄積できます。',null)}</div>`;}else{content=`<div class="section-heading"><h2>参加している研究・活動 <span class="fine">${mine.length}件</span></h2><button class="button text small" data-action="new-activity">${icon('plus')}追加する</button></div>${activityCollection(mine, mine.length ? '<p class="fine">進行中・未設定の研究・活動はありません。</p>' : empty('取り組んでいることを、ひとつから。','名称と概要だけでも登録できます。課題や技術、関わる人は、あとから追加できます。'))}${portfolioOrganizationSection(p,mine)}`;}
setPage('ポートフォリオ',`<div class="page"><div class="page-heading"><div><div class="eyebrow">MY PORTFOLIO</div><h1>研究と実践のポートフォリオ</h1><p>日々の取り組みを記録し、地域の知とつなげる。</p></div><div class="detail-actions"><span class="fine" role="status">${isOrganizationAdmin()?'管理者認証済み':'管理者未認証'}</span>${organizationAdminButton()}</div></div>${id===personId?draftBanner():''}<section class="panel profile-header"><div class="profile-stripe"></div><div class="profile-body"><div class="avatar" aria-hidden="true">${esc(initial(id))}</div><div class="profile-title"><h2 class="profile-name">${esc(title(p))}</h2><div class="profile-meta">${labs.map(l=>`<a class="selected-chip profile-readonly-chip" href="#entity/${encodeURIComponent(l)}">${icon('building')}${esc(title(entity(l))||l)}</a>`).join('')}<span>${fixedProfileChips(out(p,'である').map(id=>title(entity(id))||id))} ${esc(literal(p,'肩書'))}</span>${fixedProfileChips(split(literal(p,'固定基本情報タグ')))}${split(literal(p,'基本情報タグ')).map(tag=>`<span class="selected-chip">${esc(tag)}</span>`).join('')}</div><p class="profile-intro">${esc(literal(p,'概要')||'研究・実践の取り組みを、ここにまとめていきます。')}</p><div class="profile-counts"><div class="count">${current.length}<small>進行中・未設定の研究・活動</small></div><div class="count">${arts.length}<small>記事・記録</small></div><div class="count">${myTechs.length}<small>研究で用いる技術</small></div></div></div>${editButton}</div><div class="tabs" role="tablist" aria-label="ポートフォリオの表示"><button role="tab" aria-selected="${portfolioTab==='activities'}" class="${portfolioTab==='activities'?'active':''}" data-action="portfolio-tab" data-person="${esc(id)}" data-value="activities">研究・活動<span class="num">${current.length}</span></button><button role="tab" aria-selected="${portfolioTab==='profile'}" class="${portfolioTab==='profile'?'active':''}" data-action="portfolio-tab" data-person="${esc(id)}" data-value="profile">プロフィール</button><button role="tab" aria-selected="${portfolioTab==='articles'}" class="${portfolioTab==='articles'?'active':''}" data-action="portfolio-tab" data-person="${esc(id)}" data-value="articles">記事・記録<span class="num">${arts.length}</span></button></div></section><div class="portfolio-columns"><div>${content}</div><aside class="portfolio-side"><div class="panel aside-card"><h3>研究キーワード</h3>${tags.length?`<div class="tags">${tags.map(t=>`<a class="tag" href="#activities?q=${encodeURIComponent(t)}" aria-label="${esc(t)}で研究・活動を検索">${esc(t)}</a>`).join('')}</div>`:`<p>まだ登録されていません。</p>${canEdit?`<button class="button text small" data-action="edit-profile" data-id="${esc(id)}">${icon('plus')}キーワードを追加</button>`:''}`}<div class="divider"></div><h3>関連リンク</h3>${out(p,'外部リンク').map(l=>`<a class="quiet-link" href="${esc(safeUrl(l))}" target="_blank" rel="noopener noreferrer">${esc(l.replace(/^https?:\/\//,''))} ↗</a>`).join('')||'<p>まだ登録されていません。</p>'}</div><div class="panel aside-card"><h3>小さな記録から、知識へ。</h3><p>最初からすべて埋めなくても大丈夫です。活動を書きながら、同じ課題や技術に取り組む人との接点を増やしていきましょう。</p><a class="quiet-link" href="#explore">地域・課題から探す →</a></div></aside></div></div>`);}
function articleResearchIds(a){return a.related_research||a.related_entities.filter(id=>entity(id)?.types.includes('Research'));}
function articleSupplementIds(a){return a.additional_related||a.related_entities.filter(id=>!entity(id)?.types.includes('Research'));}
function articleImage(a,classes=''){const src=/^https?:\/\//i.test(a.thumbnail_url||'')||/^\/media\/article-thumbnails\/[a-f0-9]{64}\.webp$/.test(a.thumbnail_url||'')?a.thumbnail_url:'';return src?`<img class="article-thumbnail ${classes}" src="${esc(src)}" alt="${esc(a.thumbnail_alt||'')}" loading="lazy">`:'';}
function articleKindLabel(kind){return {'ニュース・発表':'ニュース・お知らせ','研究・実践記事':'研究ノート'}[kind]||kind;}
function isNewsArticle(a){return ['ニュース・発表','ニュース・お知らせ','ニュース'].includes(a.article_type);}
function articleCard(a){const research=articleResearchIds(a);return `<article class="panel article-row ${a.thumbnail_url?'has-thumbnail':''}">${a.thumbnail_url?`<a class="article-thumbnail-link" tabindex="-1" aria-hidden="true" href="#article/${encodeURIComponent(a.id)}">${articleImage(a)}</a>`:''}<div class="article-card-copy"><div class="card-topline"><span class="category-label">${esc(articleKindLabel(a.article_type))}</span><time class="fine">${esc(a.date)}</time></div><h3><a class="article-title" href="#article/${encodeURIComponent(a.id)}">${esc(a.title)}</a></h3><p class="card-summary">${esc(markdownPlainText(a.content).slice(0,160))}</p>${research.length?`<div class="article-research-links">${research.map(id=>`<a href="${activityHref(id)}">${icon('layers')}${esc(title(entity(id))||id)} →</a>`).join('')}</div>`:''}<div class="card-footer"><span>著者</span>${a.authors.map(id=>`<a class="article-author" href="${personHref(id)}">${esc(title(entity(id))||id)}</a>`).join('・')||'<span>未登録</span>'}<a class="article-read" href="#article/${encodeURIComponent(a.id)}">記事を読む →</a></div></div></article>`;}

let activityListStatus='current';
const activityListStatuses=[['current','進行中・未設定'],['finished','終了'],['all','すべて']];
function activityListFilters(){
  return `<div class="filters" aria-label="研究・活動の進行状況">${activityListStatuses.map(([value,label])=>`<button type="button" class="filter ${activityListStatus===value?'active':''}" aria-pressed="${activityListStatus===value}" data-action="activity-status-filter" data-value="${value}">${label}</button>`).join('')}</div>`;
}
function renderList(view){const kinds={activities:{heading:'研究・活動',caption:'地域で生まれた研究と実践を見つける。',type:'Research',eyebrow:'PROJECTS'},people:{heading:'研究者・実践者',caption:'地域の課題に向き合う人と、その取り組み。',type:'User',eyebrow:'PEOPLE'},articles:{heading:'ニュース・お知らせ',caption:'研究や地域での活動から届いたお知らせ。',eyebrow:'NEWS'},explore:{heading:'地域・課題から探す',caption:'気になる課題や地域、島の条件・設計判断から、取り組みへの入口を探す。',eyebrow:'EXPLORE'}};const info=kinds[view];setPage(info.heading,`<div class="page"><div class="page-heading"><div><div class="eyebrow">${info.eyebrow}</div><h1>${info.heading}</h1><p>${info.caption}</p></div>${view==='articles'?`<a class="button small" href="#article-new">${icon('plus')}ニュースを書く</a>`:''}${view==='activities'?`<button class="button primary" data-action="new-activity">${icon('plus')}追加する</button>`:''}${view==='explore'?`<button class="button small" data-action="new-condition">${icon('plus')}条件・制約を登録</button>`:''}</div><div class="searchbar">${icon('search')}<input id="list-search" type="search" aria-label="${info.heading}を検索" placeholder="${view==='activities'?'名称・課題・技術・制約などで検索':'名前やキーワードで検索'}" value="${esc(search)}"></div>${view==='activities'?activityListFilters():''}${view==='explore'?`<div class="filters">${[['all','すべて'],['Target','地域・現場'],['Issue','地域課題'],['Condition','条件・制約'],['DesignDecision','設計判断'],['Technology','技術・手法'],['Resource','資源']].map(([v,l])=>`<button class="filter ${filter===v?'active':''}" data-action="filter" data-value="${v}">${l}</button>`).join('')}</div>`:''}<div id="list-results"></div></div>`,view);renderListResults(view);}
function renderListResults(view){const q=search.toLowerCase();let items=view==='articles'?data.articles.filter(isNewsArticle).filter(a=>(a.title+' '+a.content+' '+[...a.authors,...a.related_entities,...(a.inherited_entities||[]),...(a.record_subjects||[])].map(id=>title(entity(id))||id).join(' ')).toLowerCase().includes(q)):data.entities.filter(e=>view==='activities'?e.types.includes('Research')&&(activityListStatus==='all'||isFinishedActivity(e)===(activityListStatus==='finished')):view==='people'?e.types.includes('User'):e.types.some(t=>['Target','Issue','Condition','DesignDecision','Technology','Resource'].includes(t))&&(filter==='all'||e.types.includes(filter))).filter(e=>(title(e)+' '+literal(e,'概要')+' '+literal(e,'条件種別')+' '+literal(e,'契機理由')+' '+out(e,['対象とする','解決を試みる','直面する制約','要因とする','用いる','扱う','活用する']).map(id=>id+' '+title(entity(id))).join(' ')).toLowerCase().includes(q));let html=view==='activities'?`<div class="stack">${items.map(e=>projectCard(e)).join('')}</div>`:view==='articles'?`<div class="article-grid">${items.map(articleCard).join('')}</div>`:view==='people'?`<div class="people-grid">${items.map(p=>`<a class="panel person-card" href="${personHref(p.id)}"><div class="avatar small">${esc(initial(p.id))}</div><div><h3>${esc(title(p))}</h3><p>${esc(out(p,'所属する').map(v=>title(entity(v))||v).join('・'))}</p><p>進行中・未設定 ${projectsFor(p.id).filter(e=>!isFinishedActivity(e)).length}件</p></div></a>`).join('')}</div>`:`<div class="entity-grid">${items.map(e=>{const badge=literal(e,'条件種別');return `<a class="panel entity-card" href="#entity/${encodeURIComponent(e.id)}"><p class="eyebrow">${esc(e.type_info.short)}${badge?` · ${esc(badge)}`:''}</p><h3>${esc(title(e))}</h3><p>${esc(literal(e,'概要')||literal(e,'契機理由'))}</p></a>`;}).join('')}</div>`;$('list-results').innerHTML=`<p class="result-count">${items.length}件</p>${items.length?html:empty('該当する情報がありません','検索する言葉を変えるか、新しい取り組みを登録してください。',view==='activities'?'new-activity':null)}`;}
function portfolioRecordSection(id){const records=data.articles.filter(a=>a.article_type==='活動記録'&&(a.record_subjects||[]).includes(id));return `<section class="panel content-block lab-section"><div class="section-heading"><h2>活動記録</h2><a class="button small" href="#activity-record/${encodeURIComponent(id)}">${icon('plus')}活動記録を書く</a></div><div class="stack">${records.map(articleCard).join('')||'<p class="fine">この組織・集団の活動記録はまだありません。</p>'}</div></section>`;}
function organizationAffiliationSection(e){
  const parents=out(e,'所属する').map(entity).filter(Boolean);
  const members=data.entities.filter(item=>out(item,'所属する').includes(e.id));
  const links=items=>items.map(item=>`<a class="tag" href="#entity/${encodeURIComponent(item.id)}">${esc(title(item))}</a>`).join('');
  const groups=[['所属先の組織',parents,'所属先は未設定です。'],['所属する組織',members.filter(item=>item.types.includes('Laboratory')),'所属する組織はまだありません。'],['所属メンバー',members.filter(item=>item.types.includes('User')),'所属メンバーはまだありません。']];
  return `<section class="organization-affiliations"><div class="section-heading"><h2>所属関係</h2></div><div class="affiliation-groups">${groups.map(([label,items,emptyText])=>`<div class="affiliation-group"><h3>${label}</h3>${items.length?`<div class="tags">${links(items)}</div>`:`<p class="fine">${emptyText}</p>`}</div>`).join('')}</div></section>`;
}
function organizationAdminHeaders(token=organizationAdminToken){
  return token?{Authorization:'Bearer '+token}:{};
}
function organizationAdminButton(){
  if(organizationAdminToken)return '<button class="button small" data-action="organization-admin-logout">管理者モードを終了</button>';
  if(accountIsAdmin){
    const pending=(adminPendingCounts.claims||0)+(adminPendingCounts.organization_requests||0);
    return `<a class="button small" href="/account">管理者（@${esc(currentAccountLoginId)}）${pending?` · 承認待ち ${pending}件`:''}</a>`;
  }
  return '<button class="button small" data-action="organization-admin-login">管理者として認証</button>';
}
function openOrganizationAdmin(){
  if(location.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
    notify('管理者認証には HTTPS またはサーバー端末の localhost が必要です');
    return;
  }
  $('organization-admin-form').reset();
  $('organization-admin-error').hidden=true;
  $('organization-admin-dialog').showModal();
}
async function authenticateOrganizationAdmin(event){
  event.preventDefault();
  const token=$('organization-admin-token').value.trim();
  const errorBox=$('organization-admin-error');
  const button=$('organization-admin-submit');
  errorBox.hidden=true;
  button.disabled=true;
  try{
    const response=await fetch('/api/permissions',{headers:organizationAdminHeaders(token),cache:'no-store'});
    if(!response.ok||!(await response.json()).organization_admin)throw new Error('管理者キーを確認できませんでした');
    organizationAdminToken=token;
    $('organization-admin-dialog').close();
    if($('profile-dialog').open && $('profile-form')){
      enableProfileAdminEditing();
    }else{
      route();
    }
    notify('管理者モードに切り替えました');
  }catch(error){
    errorBox.textContent=error.message;
    errorBox.hidden=false;
  }finally{
    $('organization-admin-token').value='';
    button.disabled=false;
  }
}
function renderOrganizations(){
  const q=search.toLowerCase();
  const organizations=data.entities.filter(e=>e.types.includes('Laboratory')&&(title(e)+' '+literal(e,'概要')+' '+out(e,'所属する').map(id=>title(entity(id))||id).join(' ')).toLowerCase().includes(q));
  const actionButton=isOrganizationAdmin()?`<button class="button primary" data-action="new-organization">${icon('plus')}組織を追加</button>`:`<button class="button primary" data-action="request-new-organization">${icon('plus')}組織の追加を管理者に申請</button>`;
  setPage('組織・研究室',`<div class="page"><div class="page-heading"><div><p class="eyebrow">ORGANIZATIONS</p><h1>組織・研究室</h1><p>学校・研究室・地域団体などの情報と、所属関係をまとめます。</p></div><div class="detail-actions">${organizationAdminButton()}${actionButton}</div></div><div id="organization-requests-area"></div><div class="searchbar">${icon('search')}<input id="organization-search" type="text" aria-label="組織を検索" placeholder="組織名や所属先で検索" value="${esc(search)}"></div><div id="organization-results"><p class="result-count">${organizations.length}件</p><div class="entity-grid">${organizations.map(e=>`<a class="panel entity-card" href="#entity/${encodeURIComponent(e.id)}"><p class="eyebrow">組織・研究室</p><h3>${esc(title(e))}</h3><p class="fine">${esc(out(e,'所属する').map(id=>title(entity(id))||id).join('・'))}</p></a>`).join('')}</div>${organizations.length?'':empty('組織が見つかりません','別の検索語でお試しください。',null)}</div></div>`,'organizations');
  loadOrganizationRequestsArea();
}
function renderOrganizationRequestCard(req,canReview){
  const p=req.payload||{};
  const badge=req.action==='promote'?'組織（公認）への昇格リクエスト':req.action==='edit'?'編集リクエスト':'新規追加リクエスト';
  const heading=req.action==='edit'||req.action==='promote'?`${req.current_name||req.entity_id}${p.name&&p.name!==req.current_name?` → ${p.name}`:''}`:(p.name||'');
  const who=req.requester_name?`${req.requester_name}@${req.requester_login_id}`:req.requester_login_id;
  const affNames=(p.affiliations||[]).map(id=>title(entity(id))||id).filter(Boolean);
  const memberNames=(p.member_ids||[]).map(id=>title(entity(id))||id).filter(Boolean);
  const childNames=(p.child_organization_ids||[]).map(id=>title(entity(id))||id).filter(Boolean);
  return `<article class="panel org-request-card"><div class="org-request-head"><span class="tag">${badge}</span><strong>${esc(heading)}</strong><span class="fine">${esc((req.created_at||'').replace('T',' ').slice(0,16))}</span></div><p class="fine">申請者：${esc(who)}</p>${p.summary?`<p class="org-request-summary">${esc(p.summary.slice(0,180))}</p>`:''}${affNames.length?`<p class="fine">所属先：${esc(affNames.join('・'))}</p>`:''}${memberNames.length?`<p class="fine">所属メンバー：${esc(memberNames.join('・'))}</p>`:''}${childNames.length?`<p class="fine">所属する組織：${esc(childNames.join('・'))}</p>`:''}${req.note?`<p class="fine">申請メモ：${esc(req.note)}</p>`:''}${canReview?`<div class="org-request-actions"><button type="button" class="button primary small" data-action="review-org-request" data-decision="approve" data-id="${esc(req.id)}">承認して反映</button><button type="button" class="button small" data-action="review-org-request" data-decision="reject" data-id="${esc(req.id)}">却下</button></div>`:'<p class="fine">管理者の承認待ちです。</p>'}</article>`;
}
async function loadOrganizationRequestsArea(){
  const area=$('organization-requests-area');
  if(!area)return;
  const isAdmin=isOrganizationAdmin();
  try{
    const response=await fetch(isAdmin?'/api/organization-requests':'/api/organization-requests/mine',{headers:{'X-Ritou-Account':'1',...organizationAdminHeaders()},cache:'no-store'});
    if(!response.ok)return;
    const list=await response.json();
    if(!$('organization-requests-area'))return;
    if(!list.length){area.innerHTML='';return;}
    area.innerHTML=`<section class="lab-section org-requests-section"><div class="section-heading"><h2>${isAdmin?'承認待ちの組織リクエスト':'送信済みの組織リクエスト'} <span class="fine">${list.length}件</span></h2></div><div class="stack">${list.map(r=>renderOrganizationRequestCard(r,isAdmin)).join('')}</div></section>`;
  }catch{}
}
async function reviewOrganizationRequest(id,decision){
  const label=decision==='approve'?'承認して反映':'却下';
  if(typeof window!=='undefined'&&window.confirm&&!window.confirm(`この組織リクエストを${label}しますか？`))return;
  try{
    await request(`/api/organization-requests/${encodeURIComponent(id)}/${decision}`,{});
    await load();
    renderOrganizations();
    notify(decision==='approve'?'組織リクエストを承認し、反映しました':'組織リクエストを却下しました');
  }catch(error){notify(error.message);}
}
function organizationSummary(e){return uniq([literal(e,'概要').trim(),(e?.wiki_content||'').trim()]).join('\n\n');}
function renderOrganization(e){
  const projects=projectsFor(e.id);
  const editControl=isOrganizationAdmin()?`<button class="button small" data-action="edit-organization" data-id="${esc(e.id)}">${icon('edit')}組織情報を編集</button>`:`<button class="button small" data-action="request-edit-organization" data-id="${esc(e.id)}">${icon('edit')}編集を管理者に申請</button>`;
  setPage('組織・研究室',`<div class="page"><a class="back-link" href="#organizations">${icon('arrow')}組織一覧に戻る</a><section class="panel detail-header"><div class="detail-heading"><p class="eyebrow">組織・研究室</p><div class="detail-actions">${aiEntryLink(e.id,'この組織についてAIに聞く')}${organizationAdminButton()}${editControl}</div></div><h1>${esc(title(e))}</h1><div class="prose markdown-body organization-summary">${articleMarkdown(organizationSummary(e))}</div>${out(e,'外部リンク').length?`<div class="organization-links"><h2>関連リンク</h2>${out(e,'外部リンク').map(url=>`<a class="quiet-link" href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(url)} ↗</a>`).join('')}</div>`:''}${organizationAffiliationSection(e)}</section><div class="section-heading lab-section"><h2>参加している研究・活動</h2></div>${activityCollection(projects, projects.length ? '<p class="fine">進行中・未設定の研究・活動はありません。</p>' : empty('参加している研究・活動はまだありません','研究・活動のメンバーにこの組織を追加すると表示されます。',null))}${portfolioRecordSection(e.id)}</div>`,'organizations');
}
function openOrganizationEditor(id='',requestMode=false,prefillName='',promoteFromGroup=false){
  if(!requestMode&&!isOrganizationAdmin())return;
  const e=id?entity(id):null;
  if(id&&promoteFromGroup&&!e?.types.includes('ActorGroup'))return;
  if(id&&!promoteFromGroup&&!e?.types.includes('Laboratory'))return;
  const members=id&&!promoteFromGroup?data.entities.filter(item=>out(item,'所属する').includes(id)):[];
  profileDraft={member_ids:members.filter(item=>item.types.includes('User')).map(item=>item.id),child_organization_ids:members.filter(item=>item.types.includes('Laboratory')).map(item=>item.id),entity_id:id,name:e?title(e):prefillName,summary:organizationSummary(e),description:'',affiliations:out(e,'所属する'),external_links:out(e,'外部リンク'),note:'',promote_from_group:Boolean(promoteFromGroup),_requestMode:Boolean(requestMode),_pending:{}};
  const p=profileDraft;
  const dialogTitle=promoteFromGroup?(requestMode?'組織（公認）への昇格を管理者に申請':'チーム・集団を組織（公認）へ昇格'):requestMode?(id?'組織情報の編集を管理者に申請':'組織（公認）の追加を管理者に申請'):(id?'組織情報を編集':'組織（公認）を追加');
  const submitLabel=requestMode?'承認リクエストを送信':(promoteFromGroup?'組織（公認）へ昇格する':'保存する');
  const requestBanner=requestMode?`<p class="hint">${promoteFromGroup?'このチーム・集団のIDや参加研究・活動記録を引き継いだまま、組織（公認）へ昇格するリクエストを管理者へ送ります。':'入力した内容は管理者へ承認リクエストとして送信され、承認後に反映されます。'}${personId?'':'申請には<a class="quiet-link" href="/account">ログイン</a>が必要です。'}</p>`:(promoteFromGroup?'<p class="hint">既存のID・参加研究・活動記録を引き継いだまま、組織（公認）へ昇格します。</p>':'');
  $('profile-dialog-content').innerHTML=`<form id="organization-form"><div class="dialog-header"><h2 id="profile-dialog-title">${dialogTitle}</h2><button type="button" class="icon-button" data-action="close-profile" aria-label="閉じる">×</button></div><div class="dialog-body">${requestBanner}<div id="organization-error" class="form-error" hidden role="alert"></div><div class="field"><label for="organization-name">組織名<span class="required">必須</span></label><input id="organization-name" data-organization-key="name" value="${esc(p.name)}" required maxlength="300" placeholder="学校・研究室・団体の名前"></div><div class="field"><label for="organization-summary">概要 <span class="optional">Markdown対応</span></label><textarea id="organization-summary" data-organization-key="summary" rows="8">${esc(p.summary)}</textarea><p class="hint">見出し（##）、箇条書き（-）、太字（**文字**）、リンク・画像・表などを使えます。</p><details class="organization-summary-preview"><summary>プレビュー</summary><div id="organization-summary-preview" class="prose markdown-body markdown-edit-preview">${articleMarkdown(p.summary)}</div></details></div>${chipField('affiliations',p)}${chipField('child_organization_ids',p)}${chipField('member_ids',p)}<p class="hint">登録済みの人物・組織を選択してください。</p><div class="field"><label for="organization-links">関連リンク（1行に1件）</label><textarea id="organization-links" data-organization-key="external_links" rows="3" placeholder="https://...">${esc(p.external_links.join('\n'))}</textarea></div>${requestMode?`<div class="field"><label for="organization-note">申請メモ <span class="optional">任意</span></label><textarea id="organization-note" data-organization-key="note" rows="2" placeholder="追加・変更の理由や補足があれば記入してください">${esc(p.note)}</textarea></div>`:''}</div><div class="dialog-actions"><button class="button" type="button" data-action="close-profile">キャンセル</button><button class="button primary" type="submit" id="save-organization">${submitLabel}</button></div></form>`;
  $('profile-dialog').showModal();
}
async function saveOrganization(event){
  event.preventDefault();const p={...profileDraft};
  const isRequest=Boolean(p._requestMode);
  const isPromote=Boolean(p.promote_from_group);
  document.querySelectorAll('#organization-form [data-organization-key]').forEach(input=>p[input.dataset.organizationKey]=input.dataset.organizationKey==='external_links'?input.value.split('\n').map(v=>v.trim()).filter(Boolean):input.value);
  delete p._pending;delete p._requestMode;
  const button=$('save-organization');button.disabled=true;$('organization-error').hidden=true;
  try{
    for(const key of ['affiliations','child_organization_ids','member_ids'])p[key]=selectedOrganizationEntities(key,p);
    if(isRequest){
      delete p.promote_from_group;
      await request('/api/organization-requests',p);
      $('profile-dialog').close();
      loadOrganizationRequestsArea();
      notify(isPromote?'管理者へ組織（公認）への昇格リクエストを送信しました':'管理者へ組織の承認リクエストを送信しました');
    }else{
      delete p.note;
      const result=await request('/api/portfolio/organization',p);$('profile-dialog').close();await load();location.hash='#entity/'+encodeURIComponent(result.entity_id);route();notify(isPromote?'チーム・集団を組織（公認）へ昇格しました':'組織情報を保存しました');
    }
  }catch(error){$('organization-error').textContent=error.message;$('organization-error').hidden=false;button.disabled=false;}
}
function renderCondition(e){
  const issues=data.entities.filter(item=>item.types.includes('Issue')&&out(item,'要因とする').includes(e.id));
  const projects=data.entities.filter(item=>item.types.includes('Research')&&(out(item,'直面する制約').includes(e.id)||out(item,'解決を試みる').some(iid=>issues.some(i=>i.id===iid))));
  const decisions=data.entities.filter(item=>item.types.includes('DesignDecision')&&out(item,'契機とする').includes(e.id));
  const places=data.entities.filter(item=>item.types.includes('Target')&&out(item,'持つ条件').includes(e.id));
  const resources=out(e,'資源側面').map(entity).filter(Boolean);
  const condType=literal(e,'条件種別');
  setPage('地域条件・制約',`<div class="page"><a class="back-link" href="#explore">${icon('arrow')}地域・課題から探す</a><section class="panel detail-header"><div class="detail-heading"><p class="eyebrow">CONDITION · 地域条件・制約</p><div class="detail-actions">${aiEntryLink(e.id,'この条件についてAIに聞く')}<button class="button small" data-action="edit-condition" data-id="${esc(e.id)}">${icon('edit')}条件を編集</button></div></div><h1>${esc(title(e))}</h1>${condType?`<div class="tags" style="margin:8px 0 12px"><span class="tag">${esc(condType)}</span></div>`:''}<p class="description">${esc(literal(e,'概要')||'この条件に関する概要はまだ登録されていません。')}</p>${e.wiki_content?`<div class="prose">${prose(e.wiki_content)}</div>`:''}${resources.length?`<div class="lab-section"><h3>表裏一体となる資源側面</h3><div class="tags">${resources.map(r=>`<a class="tag" href="#entity/${encodeURIComponent(r.id)}">${esc(title(r))}</a>`).join('')}</div></div>`:''}${places.length?`<div class="lab-section"><h3>関連する地域・現場</h3><div class="tags">${places.map(p=>`<a class="tag" href="#entity/${encodeURIComponent(p.id)}">${esc(title(p))}</a>`).join('')}</div></div>`:''}</section><section class="lab-section"><div class="section-heading"><h2>この条件から生じている地域課題 <span class="fine">${issues.length}件</span></h2></div><div class="entity-grid">${issues.map(i=>`<a class="panel entity-card" href="#issue/${encodeURIComponent(i.id)}"><p class="eyebrow">地域課題</p><h3>${esc(title(i))}</h3><p>${esc(literal(i,'概要')||literal(i,'説明'))}</p></a>`).join('')||'<p class="hint">この条件を要因とする課題はまだ登録されていません。</p>'}</div></section><section class="lab-section"><div class="section-heading"><h2>関連する研究・活動 <span class="fine">${projects.length}件</span></h2></div>${activityCollection(projects,'<p class="hint">この条件に直面する研究・活動はまだ登録されていません。</p>')}</section>${decisions.length?`<section class="lab-section"><div class="section-heading"><h2>この条件を契機とした設計判断・転換 <span class="fine">${decisions.length}件</span></h2></div><div class="entity-grid">${decisions.map(d=>`<a class="panel entity-card" href="#entity/${encodeURIComponent(d.id)}"><p class="eyebrow">設計判断・転換</p><h3>${esc(title(d))}</h3><p>${esc(literal(d,'契機理由')||literal(d,'概要'))}</p></a>`).join('')}</div></section>`:''}</div>`,'explore');
}
function renderDesignDecision(e){
  const research=out(e,'対象活動').map(entity).filter(Boolean)[0];
  const triggers=out(e,'契機とする').map(entity).filter(Boolean);
  const fromItems=out(e,'見直し元').map(entity).filter(Boolean);
  const toItems=out(e,'採用展開先').map(entity).filter(Boolean);
  const evidences=out(e,'根拠記述').map(entity).filter(Boolean);
  const period=literal(e,'活動時期');
  const reason=literal(e,'契機理由');
  const body=literal(e,'説明')||literal(e,'概要');
  const itemLink=item=>`<a class="tag" href="${item.types.includes('Research')?activityHref(item.id):item.types.includes('Issue')?'#issue/'+encodeURIComponent(item.id):'#entity/'+encodeURIComponent(item.id)}">${esc(title(item))}</a>`;
  setPage('設計判断・転換',`<div class="page"><a class="back-link" href="${research?activityHref(research.id):'#explore'}">${icon('arrow')}${research?esc(title(research))+'に戻る':'地域・課題から探す'}</a><section class="panel detail-header"><div class="detail-heading"><p class="eyebrow">DESIGN DECISION · 設計判断・転換</p><div class="detail-actions">${aiEntryLink(e.id,'この設計判断についてAIに聞く')}<button type="button" class="button small" data-record-action="edit" data-id="${esc(e.id)}">${icon('edit')}編集</button><button type="button" class="button small" data-record-action="delete" data-id="${esc(e.id)}">削除</button></div></div><h1>${esc(title(e))}</h1>${period||research?`<div class="tags" style="margin:8px 0 12px">${period?`<span class="fine">${esc(period)}</span>`:''}${research?`<a class="tag" href="${activityHref(research.id)}">${esc(title(research))}</a>`:''}</div>`:''}<div class="prose markdown-body lab-section decision-main-body">${articleMarkdown(body)||'<p class="muted">詳細は未入力です。</p>'}</div>${reason?`<div class="lab-section decision-reason"><h3>契機・判断の理由</h3><p>${esc(reason)}</p></div>`:''}${triggers.length?`<div class="lab-section"><h3>契機となった制約・結果・課題</h3><div class="tags">${triggers.map(itemLink).join('')}</div></div>`:''}${fromItems.length||toItems.length?`<div class="lab-section"><h3>見直し元 → 採用・展開先</h3><div class="tags">${fromItems.length?fromItems.map(itemLink).join(''):'<span class="fine">（新規採用）</span>'} <span aria-hidden="true">→</span> ${toItems.length?toItems.map(itemLink).join(''):'<span class="fine">（未指定）</span>'}</div></div>`:''}</section>${evidences.length?`<section class="panel content-block lab-section"><h2>根拠・出典</h2>${evidences.map(ev=>`<div class="record-metadata"><p>確認状況：${esc(literal(ev,'確認状況')||'未設定')}${literal(ev,'該当箇所')?` ／ 該当箇所：${esc(literal(ev,'該当箇所'))}`:''}</p>${out(ev,'出典').map(entity).filter(Boolean).map(sourceReference).join('')}</div>`).join('')}</section>`:''}</div>`,'explore');
}
function openConditionEditor(id=''){
  const e=id?entity(id):null;
  if(id&&!e?.types.includes('Condition'))return;
  profileDraft={entity_id:id,title:e?title(e):'',summary:e?literal(e,'概要'):'',description:e?.wiki_content||'',condition_type:e?literal(e,'条件種別'):'',condition_resources:e?out(e,'資源側面'):[],_pending:{}};
  const p=profileDraft;
  $('profile-dialog-content').innerHTML=`<form id="condition-form"><div class="dialog-header"><h2 id="profile-dialog-title">${id?'地域条件・制約を編集':'地域条件・制約を登録'}</h2><button type="button" class="icon-button" data-action="close-profile" aria-label="閉じる">×</button></div><div class="dialog-body"><div id="condition-error" class="form-error" hidden role="alert"></div><div class="field"><label for="condition-title">条件・制約の名称<span class="required">必須</span></label><input id="condition-title" data-condition-key="title" value="${esc(p.title)}" required maxlength="200"></div><div class="field"><label for="condition-type">条件の種類 <span class="optional">任意</span></label><select id="condition-type" data-condition-key="condition_type"><option value="">未設定</option>${['自然・地理','インフラ・交通','人口・暮らし','体制・運用','技術・物理'].map(v=>`<option value="${v}" ${p.condition_type===v?'selected':''}>${v}</option>`).join('')}</select></div><div class="field"><label for="condition-summary">概要 <span class="optional">任意</span></label><textarea id="condition-summary" data-condition-key="summary" rows="3" placeholder="この条件が暮らしや設計にどう関わるか">${esc(p.summary)}</textarea></div><details ${p.condition_resources.length?'open':''}><summary>表裏一体となる資源を関連付ける <span class="optional">任意・詳細</span></summary><p class="hint">制約が資源として活用できる側面を持つ場合に関連付けます。</p>${chipField('condition_resources',p)}</details></div><div class="dialog-actions"><button class="button" type="button" data-action="close-profile">キャンセル</button><button class="button primary" type="submit" id="save-condition">保存する</button></div></form>`;
  $('profile-dialog').showModal();
}
async function saveCondition(event){
  event.preventDefault();
  const p={...profileDraft};
  document.querySelectorAll('#condition-form [data-condition-key]').forEach(input=>p[input.dataset.conditionKey]=input.value);
  const pending=$('chip-condition_resources')?.value||'';
  p.resources=uniq([...(p.condition_resources||[]),...split(pending)]);
  delete p.condition_resources;delete p._pending;
  const button=$('save-condition');button.disabled=true;$('condition-error').hidden=true;
  try{const result=await request('/api/portfolio/condition',p);$('profile-dialog').close();await load();location.hash='#entity/'+encodeURIComponent(result.entity_id);route();notify('地域条件・制約を保存しました');}
  catch(error){$('condition-error').textContent=error.message;$('condition-error').hidden=false;button.disabled=false;}
}
function renderEntity(id){const e=entity(id);if(!e)return notFound();if(e.types.includes('Target'))return renderPlace(id);if(e.types.includes('Issue')){location.hash='#issue/'+encodeURIComponent(id);return;}if(e.types.includes('Research'))return renderActivity(id);if(e.types.includes('User'))return renderPortfolio(id);if(e.types.includes('Laboratory'))return renderOrganization(e);if(e.types.includes('Condition'))return renderCondition(e);if(e.types.includes('DesignDecision'))return renderDesignDecision(e);if(e.types.some(t=>['Source','Evidence','Result','Goal','Participation'].includes(t)))return renderKnowledgeRecord(e);const projects=data.entities.filter(p=>p.types.includes('Research')&&p.outgoing.some(o=>o.object_id===id));const isGroup=e.types.includes('ActorGroup');const promoteControl=isGroup?(isOrganizationAdmin()?`<button class="button small" data-action="promote-group" data-id="${esc(e.id)}">${icon('building')}組織（公認）へ昇格</button>`:`<button class="button small" data-action="request-promote-group" data-id="${esc(e.id)}">${icon('building')}組織（公認）への昇格を管理者に申請</button>`):'';setPage(isGroup?'チーム・集団':'知識を探す',`<div class="page"><a class="back-link" href="#explore">${icon('arrow')}地域・課題から探す</a><section class="panel detail-header"><div class="detail-heading"><p class="eyebrow">${esc(isGroup?'チーム・集団':e.type_info.short)}</p><div class="detail-actions">${aiEntryLink(id,'この項目についてAIに聞く')}${promoteControl}</div></div><h1>${esc(title(e))}</h1><p class="description">${esc(literal(e,'概要'))}</p>${e.wiki_content?`<div class="prose">${prose(e.wiki_content)}</div>`:''}</section><div class="section-heading lab-section"><h2>関連する研究・活動</h2></div>${activityCollection(projects, projects.length ? '' : empty('関連する取り組みはまだありません','研究・活動の登録時に、この項目を選択すると関連付けられます。',null))}${e.types.some(t=>['Laboratory','ActorGroup'].includes(t))?portfolioRecordSection(id):''}</div>`,'explore');}
function articlePageContext(a){
  if(a.article_type==='研究・実践記事'){
    const project=articleResearchIds(a)[0];
    return {nav:'activities',breadcrumb:'研究・活動 / 研究ノート',href:project?activityHref(project):'#activities',label:'研究・活動に戻る'};
  }
  if(a.article_type==='活動記録'){
    const owner=(a.record_subjects||[])[0];
    return {nav:'portfolio',breadcrumb:'ポートフォリオ / 活動記録',href:owner?'#entity/'+encodeURIComponent(owner):'#portfolio',label:'ポートフォリオに戻る'};
  }
  return {nav:'articles',breadcrumb:'ニュース・お知らせ',href:'#articles',label:'ニュース・お知らせの一覧へ'};
}
function renderArticle(id){const a=data.articles.find(a=>a.id===id);if(!a)return notFound();const pageContext=articlePageContext(a);const research=articleResearchIds(a);const extras=articleSupplementIds(a);setPage(pageContext.breadcrumb,`<div class="page"><a class="back-link" href="${pageContext.href}">${icon('arrow')}${pageContext.label}</a><article class="panel content-block"><div class="card-topline detail-heading"><p class="fine">${esc(a.date)} · ${esc(articleKindLabel(a.article_type))}${a.modified_at?`<br>更新：${esc(a.modified_at.replace('T',' ').slice(0,16))}`:''}</p><div class="detail-actions">${aiEntryLink(a.id,'この記事についてAIに聞く')}${data.article_editing_enabled!==false?`<a class="button small" href="#article-edit/${encodeURIComponent(a.id)}">${icon('edit')}記事を編集 <span class="temporary-label">一時対応</span></a>`:''}</div></div><h1>${esc(a.title)}</h1><div class="article-byline"><span>著者</span>${a.authors.map(id=>`<a class="article-author" href="${personHref(id)}">${esc(title(entity(id))||id)}</a>`).join('・')||'<span>未登録</span>'}</div>${(a.record_subjects||[]).length?`<p class="hint">活動記録の記録先：${a.record_subjects.map(id=>`<a class="article-author" href="#entity/${encodeURIComponent(id)}">${esc(title(entity(id))||id)}</a>`).join('・')}</p>`:''}${articleImage(a,'article-cover')}<div class="prose markdown-body lab-section" id="article-reader-content">${articleMarkdown(a.content)}</div>${researchArticleTools(a)}${research.length?`<section class="article-related"><h2>この記事の研究・活動</h2><div class="stack">${research.map(id=>{const project=entity(id);return `<a class="article-research-card" href="${activityHref(id)}"><span>${icon('layers')}</span><div><h3>${esc(title(project)||id)}</h3>${literal(project,'概要')?`<p>${esc(literal(project,'概要'))}</p>`:''}<small>研究の詳細・メンバー・課題・技術を見る →</small></div></a>`;}).join('')}</div></section>`:''}${extras.length?`<section class="article-related"><h2>補足の関連項目</h2><div class="tags">${extras.map(id=>`<a class="tag" href="#entity/${encodeURIComponent(id)}">${esc(title(entity(id))||id)} →</a>`).join('')}</div></section>`:''}${(a.external_links||[]).length?`<section class="article-related"><h2>関連リンク</h2>${a.external_links.map(url=>`<a class="quiet-link" href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(url)} ↗</a>`).join('')}</section>`:''}</article></div>`,pageContext.nav);}

function notFound(){setPage('見つかりません',`<div class="page">${empty('情報が見つかりませんでした','一覧からもう一度選択してください。',null)}<a class="button" href="#portfolio">ポートフォリオへ</a></div>`);}

// 入力中の項目はローカルの下書きとして保存し、明示的な保存時だけDBに反映する。
function activityModel(id){const e=entity(id);return e?{entity_id:e.id,title:title(e),summary:literal(e,'概要'),description:e.wiki_content||'',period:literal(e,'実施時期'),status:literal(e,'進行状況'),goal:out(e,'目指す').includes(e.id+'_portfolio_goal')?literal(entity(e.id+'_portfolio_goal'),'概要'):'',livelihood:literal(e,'支える暮らし'),stakeholders:literal(e,'当事者'),criteria:literal(e,'達成基準'),targets:out(e,'対象とする'),issues:out(e,'解決を試みる'),conditions:out(e,'直面する制約'),technologies:uniq(out(e,['用いる','扱う'])).filter(v=>entity(v)?.types.includes('Technology')),resources:out(e,'活用する'),participants:participants(e.id),external_links:out(e,'外部リンク'),_pending:{}}:{entity_id:'',title:'',summary:'',description:'',period:'',status:'進行中',goal:'',livelihood:'',stakeholders:'',criteria:'',targets:[],issues:[],conditions:[],technologies:[],resources:[],participants:personId?[{name:personId,role:'担当',actor_class:'User'}]:[],external_links:[],_pending:{}};}
function startEditor(id='',resume=false){const saved=resume?latestDraft():drafts()[id||'new'];if(!resume&&saved&&(saved.entity_id||'')===id&&(!id||entity(id))){resume=true;}editor=resume&&saved?saved:activityModel(id);editor._pending=editor._pending||{};location.hash='#editor';renderEditor();}
function chipMarkup(key,model){const spec=chipSpecs[key];const list=model[key]||[];const candidates=chipCandidates(key,model).filter(e=>!list.includes(e.id)).slice(0,4);return `<div class="chip-entry" data-chip-area="${key}"><div class="chip-box"><span class="chip-selected" style="display:contents">${key==='basic_tags'?fixedProfileChips(isOrganizationAdmin()?[]:[...model.affiliations.map(id=>title(entity(id))||id),...model.fixed_basic_tags]):''}${list.map((value,i)=>`<span class="selected-chip">${esc(['basic_tags','fixed_basic_tags'].includes(key)?value:title(entity(value))||value)}${key==='related_research'&&['research','news'].includes(model._entry_point)&&model._context_id===value?'<span class="fine">記録先</span>':`<button type="button" data-action="remove-chip" data-field="${key}" data-index="${i}" aria-label="${esc(value)}を外す">×</button>`}</span>`).join('')}</span><input id="chip-${key}" data-chip-input="${key}" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="suggest-${key}" aria-label="${spec.label}を追加" placeholder="${list.length?'追加する…':spec.placeholder}" value="${esc(model._pending?.[key]||'')}"></div><div class="suggestions" id="suggest-${key}" role="listbox" hidden></div></div>${candidates.length?`<div class="examples">${candidates.map(e=>`<button type="button" class="example-chip" data-action="add-chip" data-field="${key}" data-value="${esc(e.id)}">＋ ${esc(title(e))}</button>`).join('')}</div>`:''}`;}
function chipField(key,model){return `<div class="field"><label for="chip-${key}">${chipSpecs[key].label}</label><div id="chip-wrap-${key}">${chipMarkup(key,model)}</div><p class="hint">入力してEnterで追加。登録済みの候補からも選べます。</p></div>`;}
function personOptionLabel(e){
  if(!e)return '';
  const name=title(e);
  if(!e.types?.includes('User'))return name;
  const handle=e.login_id||(e.id!==name?e.id:'');
  return handle?`${name}@${handle}`:name;
}
const actorClasses=['User','Laboratory','ActorGroup'];
const actorClassLabels={User:'個人',Laboratory:'組織（公認）',ActorGroup:'チーム・集団'};
function resolveMemberActor(value){
  const v=String(value||'').trim().replace(/^:/,'');
  if(!v)return null;
  const actors=data.entities.filter(e=>e.types.some(t=>actorClasses.includes(t)));
  const direct=actors.find(e=>e.id===v);
  if(direct)return direct;
  const byLabel=actors.find(e=>personOptionLabel(e)===v);
  if(byLabel)return byLabel;
  if(v.includes('@')){
    const handle=v.slice(v.lastIndexOf('@')+1).trim().toLowerCase();
    const byLogin=actors.find(e=>e.login_id&&e.login_id.toLowerCase()===handle);
    if(byLogin)return byLogin;
  }
  const byTitle=actors.filter(e=>title(e)===v);
  return byTitle.length===1?byTitle[0]:null;
}
function memberDisplayValue(e){
  if(!e)return '';
  const cls=e.types.find(t=>actorClasses.includes(t))||'User';
  return cls==='User'?personOptionLabel(e):title(e);
}
function memberOptionLabel(e){
  const cls=e.types.find(t=>actorClasses.includes(t))||'User';
  if(cls==='User'&&e.login_id)return `${personOptionLabel(e)}（確定個人）`;
  return `${cls==='User'?personOptionLabel(e):title(e)}（${actorClassLabels[cls]}）`;
}
function memberRowState(m){
  if(m.new_person_id){
    return {found:null,actorClass:'User',locked:true,allowOrg:false,badge:'新規の個人として追加',tone:'new'};
  }
  const found=resolveMemberActor(m.name);
  if(!found){
    const raw=String(m.name||'').trim();
    const allowOrg=isOrganizationAdmin();
    const chosen=m.actor_class||'User';
    return {found:null,actorClass:!allowOrg&&chosen==='Laboratory'?'User':chosen,locked:false,allowOrg,badge:raw?'新規追加（種別を選択可）':'',tone:'new'};
  }
  const registeredCls=found.types.find(t=>actorClasses.includes(t))||'User';
  if(registeredCls==='User'&&found.login_id){
    return {found,actorClass:'User',locked:true,allowOrg:false,badge:`確定個人（@${found.login_id}）`,tone:'verified'};
  }
  const creatorId=found.created_by||data.admin_entity_id||'石橋治樹';
  const isCreator=Boolean(personId&&creatorId===personId);
  const canEdit=registeredCls==='Laboratory'?isOrganizationAdmin():Boolean(isOrganizationAdmin()||isCreator);
  if(canEdit){
    const allowOrg=isOrganizationAdmin();
    const chosen=m.actor_class||registeredCls;
    return {found,actorClass:!allowOrg&&chosen==='Laboratory'?registeredCls:chosen,locked:false,allowOrg,badge:`あなたが追加（種別変更可）`,tone:'editable'};
  }
  return {found,actorClass:registeredCls,locked:true,allowOrg:false,badge:`登録済み（${actorClassLabels[registeredCls]}・変更不可）`,tone:'locked'};
}
function updateMemberSuggestions(input){
  const list=$('member-options');
  if(!input||!list)return;
  const row=input.closest('[data-member]');
  const q=String(input.value||'').trim().toLowerCase();
  if(!q||row?.querySelector('[data-new-person]')?.checked){
    input.removeAttribute('list');
    list.innerHTML='';
    return;
  }
  const matches=data.entities
    .filter(e=>e.types.some(t=>actorClasses.includes(t)))
    .filter(e=>[title(e),memberDisplayValue(e),e.id,e.login_id||''].join(' ').toLowerCase().includes(q))
    .slice(0,6);
  list.innerHTML=matches.map(e=>`<option value="${esc(memberDisplayValue(e))}">${esc(memberOptionLabel(e))}</option>`).join('');
  if(matches.length)input.setAttribute('list','member-options');
  else input.removeAttribute('list');
}
function syncMemberRow(row,resetClassToRegistered=false){
  const input=row.querySelector('[data-member-key="name"]');
  const select=row.querySelector('[data-member-key="actor_class"]');
  const newCheck=row.querySelector('[data-new-person]');
  const statusEl=row.querySelector('.member-status');
  const isNew=Boolean(newCheck?.checked);
  updateMemberSuggestions(input);
  const found=!isNew?resolveMemberActor(input.value):null;
  const registeredCls=found?.types.find(t=>actorClasses.includes(t))||'';
  const currentClass=resetClassToRegistered&&registeredCls?registeredCls:select.value;
  const state=memberRowState({name:input.value,actor_class:currentClass,new_person_id:isNew?'pending':''});
  select.value=state.actorClass;
  select.disabled=state.locked;
  const orgOpt=select.querySelector('option[value="Laboratory"]');
  if(orgOpt)orgOpt.disabled=!state.allowOrg&&state.actorClass!=='Laboratory';
  if(statusEl){statusEl.textContent=state.badge;statusEl.dataset.tone=state.tone;statusEl.hidden=!state.badge;}
}
function memberMarkup(m,index){
  const state=memberRowState(m);
  const displayName=!m.new_person_id&&state.found?memberDisplayValue(state.found):m.name;
  return `<div class="member-inputs" data-member="${index}"><input data-member-key="name" value="${esc(displayName)}" autocomplete="off" aria-label="メンバー${index+1}の名前" placeholder="名前・組織名"><select class="actor-class" ${state.locked?'disabled':''} data-member-key="actor_class" aria-label="メンバー${index+1}の種類">${[['User','個人'],['Laboratory','組織（公認）'],['ActorGroup','チーム・集団']].map(([v,t])=>`<option value="${v}" ${state.actorClass===v?'selected':''} ${v==='Laboratory'&&!state.allowOrg&&state.actorClass!=='Laboratory'?'disabled':''}>${t}</option>`).join('')}</select><input data-member-key="role" value="${esc(m.role)}" list="role-options" aria-label="メンバー${index+1}の役割" placeholder="役割"><button class="icon-button" type="button" data-action="remove-member" data-index="${index}" aria-label="メンバー${index+1}を外す">×</button><div class="member-meta-row"><label class="member-new-person"><input type="checkbox" data-new-person ${m.new_person_id?'checked':''}> 別の人物として追加</label><span class="member-status" data-tone="${state.tone}" ${state.badge?'':'hidden'}>${esc(state.badge)}</span></div></div>`;
}
function renderEditor(){if(!editor){editor=latestDraft()||activityModel('');editor._pending=editor._pending||{};}const e=editor;e.status??=e.entity_id?literal(entity(e.entity_id),'進行状況'):'進行中';setPage(e.entity_id?'研究・活動を編集':'研究・活動を追加',`<div class="page editor-page"><div class="editor-heading"><a class="back-link" href="${e.entity_id?activityHref(e.entity_id):'#portfolio'}">${icon('arrow')}${e.entity_id?'研究・活動に戻る':'ポートフォリオに戻る'}</a><div class="eyebrow">RECORD YOUR PRACTICE</div><h1>${e.entity_id?'研究・活動を編集':'新しい研究・活動を記録する'}</h1><p class="fine">まずは名称と概要から。詳しい情報は、あとから書き足せます。</p></div><div class="editor-layout"><form id="activity-form" class="editor-form"><div id="activity-error" class="form-error" role="alert" hidden></div><section class="panel form-section"><div class="section-title"><span class="section-number">01</span><h2>どんな取り組みですか？</h2></div><div class="field"><label for="activity-title">研究・活動の名称<span class="required">必須</span></label><input id="activity-title" data-key="title" required maxlength="300" value="${esc(e.title)}" placeholder="取り組みを表す名前をつけてください"></div><div class="field"><label for="activity-summary">ひとことで伝えると<span class="field-action" id="summary-count">${e.summary.length}文字</span></label><textarea id="activity-summary" data-key="summary" rows="3" placeholder="誰の、どんな課題に、何を使って取り組んでいますか？">${esc(e.summary)}</textarea><p class="hint">研究を知らない人にも伝わるように、2〜3文で。空欄のままでも保存できます。</p></div><div class="field"><label for="activity-status">進行状況</label><select id="activity-status" data-key="status">${!e.status?'<option value="" selected disabled>未設定</option>':''}${['進行中','構想','実証','運用','分岐','終了'].map(s=>`<option value="${s}" ${e.status===s?'selected':''}>${s}</option>`).join('')}</select></div><div class="field"><label for="activity-period">取り組んでいる時期</label><input id="activity-period" data-key="period" value="${esc(e.period)}"><p class="hint">まだ決まっていなければ、空欄で大丈夫です。</p></div></section><section class="panel form-section"><div class="section-title"><span class="section-number">02</span><h2>どこで、何に取り組みますか？</h2><span class="optional">任意</span></div>${chipField('targets',e)}${chipField('issues',e)}<details class="activity-structured-goal" ${(e.conditions||[]).length||e.livelihood||e.stakeholders||e.criteria?'open':''}><summary>この研究での問題設定・島の条件を整理する <span class="optional">任意・詳細</span></summary><p class="hint">同じお困りごとでも、研究ごとに狙いや条件は異なります。書ける範囲で整理しておくと、他事例と横断比較しやすくなります。</p>${chipField('conditions',e)}<div class="field"><label for="activity-livelihood">支える暮らし・生業</label><input id="activity-livelihood" data-key="livelihood" value="${esc(e.livelihood||'')}"></div><div class="field"><label for="activity-stakeholders">想定する当事者</label><input id="activity-stakeholders" data-key="stakeholders" value="${esc(e.stakeholders||'')}"></div><div class="field"><label for="activity-criteria">満たしたい機能・達成基準</label><textarea id="activity-criteria" data-key="criteria" rows="3">${esc(e.criteria||'')}</textarea></div></details></section><section class="panel form-section"><div class="section-title"><span class="section-number">03</span><h2>どんな方法・資源を使いますか？</h2><span class="optional">任意</span></div>${chipField('technologies',e)}${chipField('resources',e)}<p class="hint">技術・手法には「進め方」、資源には「活用するもの」を記録します。</p></section><section class="panel form-section"><div class="section-title"><span class="section-number">04</span><h2>誰と取り組みますか？</h2><span class="optional">任意</span></div><div id="member-rows">${e.participants.map(memberMarkup).join('')}</div><datalist id="member-options"></datalist><datalist id="role-options"><option>担当</option><option>指導</option><option>協力</option><option>運営</option><option>講師</option><option>調査</option></datalist><button type="button" class="add-member" data-action="add-member">＋ メンバー・協力組織を追加</button><p class="hint">活動の中での役割を記録します。組織・研究室は登録済みの候補から選んでください。${isOrganizationAdmin()?'':' 候補にない組織は<button type="button" class="button text small inline-request-btn" data-action="request-new-organization">管理者に追加を申請</button>できます。'}</p></section><section class="panel form-section"><details ${e.goal||e.description||e.external_links.length?'open':''}><summary>${icon('file')}もう少し詳しく書く<span class="optional">任意</span></summary><div class="field"><label for="activity-description">研究の紹介 <span class="optional">Markdown・構成は自由</span></label><p class="hint activity-overview-hint">好きな見出しや順番で、文章・箇条書き・画像・表を使って紹介できます。短いメモからでも大丈夫です。</p><div class="markdown-editor-tabs" role="tablist" aria-label="研究紹介の表示"><button type="button" id="activity-overview-write-tab" role="tab" aria-selected="true" aria-controls="activity-overview-write-pane" data-overview-view="write">書く</button><button type="button" id="activity-overview-preview-tab" role="tab" aria-selected="false" aria-controls="activity-overview-preview" data-overview-view="preview">プレビュー</button><span>Markdown</span></div><div id="activity-overview-write-pane" role="tabpanel" aria-labelledby="activity-overview-write-tab"><div class="markdown-tools" role="group" aria-label="研究紹介の書式">${[['heading','見出し'],['bold','太字'],['list','箇条書き'],['link','リンク'],['image','画像'],['table','表'],['code','コード']].map(([format,label])=>`<button type="button" data-overview-format="${format}">${label}</button>`).join('')}<button type="button" data-overview-related aria-expanded="false" aria-controls="activity-overview-related">関連項目へのリンク</button></div><div id="activity-overview-related" class="activity-overview-related" hidden></div><textarea id="activity-description" data-key="description" rows="14" placeholder="伝えたいことを、自由な構成で書いてください。

## 見出し
本文や **強調**、箇条書き、画像、表などが使えます。">${esc(e.description)}</textarea></div><div id="activity-overview-preview" class="prose markdown-body markdown-edit-preview activity-overview-preview" role="tabpanel" aria-labelledby="activity-overview-preview-tab" hidden></div><details class="markdown-guide"><summary>Markdownの書き方を見る</summary><p>見出し：<code>## 見出し</code> ／ 強調：<code>**太字**</code> ／ 箇条書き：<code>- 項目</code><br>リンク：<code>[文字](URL)</code> ／ 画像：<code>![説明](画像のURL)</code><br>表は上の「表」ボタンでひな型を挿入できます。</p></details></div><details class="activity-structured-goal"><summary>目標を関連情報として管理する <span class="optional">任意</span></summary><p class="hint">本文とは別に、目標を独立した関連情報として残したい場合だけ入力します。既存の目標もここで保持します。</p><div class="field"><label for="activity-goal">関連付ける目標</label><textarea id="activity-goal" data-key="goal" rows="3" placeholder="必要な場合だけ、関連付ける目標を記入">${esc(e.goal)}</textarea></div></details><div class="field"><label for="activity-links">関連リンク</label><textarea id="activity-links" data-key="external_links" rows="2" placeholder="https://...（1行に1件）">${esc(e.external_links.join('\n'))}</textarea><p class="hint">研究紹介ページ、GitHub、報告資料など。リンクだけで記述の根拠が確認済みになることはありません。</p></div></details></section></form><aside class="editor-aside"><p class="preview-label">${icon('eye')}ポートフォリオでの見え方</p><div id="live-preview"></div><p class="preview-help">入力内容は、保存するまでこのブラウザの下書きに残ります。<br>名称だけでも登録できます。</p><div class="panel aside-card"><h3>書いたあとから、整理する</h3>${e.entity_id?`<p>考察や試したことは記事に残せます。実績・評価や資料は、必要になったときに整理できます。</p><a class="quiet-link" href="${activityHref(e.entity_id)}">研究ページへ →</a>`:'<p>保存後の研究ページから記事を書き、必要な部分を実績・評価として整理できます。</p>'}</div></aside></div></div><div class="savebar"><span class="savebar-state" id="draft-state">${icon('check')}このブラウザに下書きを保存</span><div class="savebar-actions"><button class="button" type="button" data-action="preview-activity">${icon('eye')}プレビュー</button><button class="button primary" id="save-activity" type="submit" form="activity-form">保存して反映する ${icon('check')}</button></div></div>`,'activities');updatePreview();}
function currentChipModel(){return $('profile-dialog').open?profileDraft:$('article-form')?articleDraft:editor;}
function invalidOrganizationAffiliation(value,model){
  if(!model||(!Object.hasOwn(model,'name')&&!entity(model.entity_id)?.types.includes('Laboratory')))return false;
  const clean=String(value).trim().replace(/^:/,'');
  const name=($('organization-name')?.value||model.name||'').trim();
  if(clean===model.entity_id||(name&&clean===name))return true;
  const pending=data.entities.filter(e=>e.types.includes('Laboratory')&&(e.id===clean||title(e)===clean)).map(e=>e.id);
  const visited=new Set();
  while(pending.length){const id=pending.pop();if(id===model.entity_id)return true;if(visited.has(id))continue;visited.add(id);pending.push(...out(entity(id),'所属する'));}
  return false;
}
function selectedOrganizationEntities(key,model){
  const candidates=chipCandidates(key,model);
  const pending=split($('chip-'+key)?.value||'');
  const selected=pending.map(value=>{
    const clean=value.replace(/^:/,'');
    if(key==='affiliations'&&invalidOrganizationAffiliation(clean,model)){
      throw new Error('自分自身や下位の組織は所属先に指定できません');
    }
    const match=candidates.find(e=>e.id===clean||title(e)===clean);
    if(!match)throw new Error('登録済みの人物・組織を候補から選択してください');
    return match.id;
  });
  return uniq([...model[key],...selected]);
}
function chipCandidates(key,model=currentChipModel()){const spec=chipSpecs[key];const candidates= spec.cls==='Any'?data.entities.filter(e=>!e.is_external&&e.types.some(t=>['Target','Issue','Technology','Resource','User','Laboratory','ActorGroup'].includes(t))):spec.cls?data.entities.filter(e=>e.types.includes(spec.cls)):[];if(key==='child_organization_ids')return candidates.filter(e=>e.id!==model.entity_id);return key==='affiliations'?candidates.filter(e=>!invalidOrganizationAffiliation(e.id,model)):candidates;}
function refreshChips(key){const model=currentChipModel();$('chip-wrap-'+key).innerHTML=chipMarkup(key,model);const input=$('chip-'+key);input.focus();suggest(key,input.value);if(key==='affiliations'&&$('profile-organization-options')){const selected=selectedProfileOrganizations();$('profile-organization-options').innerHTML=profileOrganizationOptions(model.affiliations,selected);}persist();}
function addChips(key,value){const model=currentChipModel();const values=split(value);if(!values.length)return;if(key==='affiliations'&&values.some(v=>invalidOrganizationAffiliation(v,model))){notify('自分自身や下位の組織は所属先に指定できません');return;}const spec=chipSpecs[key];const normalized=values.map(v=>{const found=chipCandidates(key).find(e=>e.id===v||title(e)===v);return found?.id||(spec.existingOnly?'':v);});model[key]=uniq([...(model[key]||[]),...normalized.filter(Boolean)]);model._pending[key]='';refreshChips(key);}
function suggest(key,value){const area=$('suggest-'+key);if(!area)return;const q=value.trim();if(!q){area.innerHTML='';area.hidden=true;$('chip-'+key)?.setAttribute('aria-expanded','false');return;}const spec=chipSpecs[key];const selected=currentChipModel()[key]||[];const matches=chipCandidates(key).filter(e=>!selected.includes(e.id)&&(title(e)+' '+e.id).toLowerCase().includes(q.toLowerCase())).slice(0,6);const canCreate=!(key==='affiliations'&&invalidOrganizationAffiliation(q,currentChipModel()))&&!spec.existingOnly&&!selected.includes(q)&&!matches.some(e=>e.id===q||title(e)===q);area.innerHTML=matches.map(e=>`<button type="button" role="option" aria-selected="false" data-action="add-chip" data-field="${key}" data-value="${esc(e.id)}">${esc(title(e))}<small>登録済み</small></button>`).join('')+(canCreate?`<button type="button" role="option" aria-selected="false" class="suggestion-new" data-action="add-chip" data-field="${key}" data-value="${esc(q)}">＋「${esc(q)}」を追加<small>保存時に新規登録</small></button>`:'');area.hidden=!area.innerHTML;$('chip-'+key).setAttribute('aria-expanded',String(!area.hidden));}
function capture(){if(!editor||!$('activity-form'))return;document.querySelectorAll('#activity-form [data-key]').forEach(input=>editor[input.dataset.key]=input.dataset.key==='external_links'?input.value.split('\n').map(v=>v.trim()).filter(Boolean):input.value);editor.participants=[...document.querySelectorAll('[data-member]')].map((row,index)=>{
  const member=Object.fromEntries([...row.querySelectorAll('[data-member-key]')].map(input=>[input.dataset.memberKey,input.value]));
  if(row.querySelector('[data-new-person]')?.checked){
    const bytes=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
    const previous=editor.participants[index];
    member.new_person_id=previous?.name===member.name&&previous.new_person_id||'person_'+bytes();
    member.actor_class='User';
  }else{
    const state=memberRowState(member);
    if(state.found)member.name=state.found.id;
    member.actor_class=state.actorClass;
  }
  return member;
});document.querySelectorAll('#activity-form [data-chip-input]').forEach(input=>editor._pending[input.dataset.chipInput]=input.value);}
function persist(){if($('profile-dialog').open)return;if($('article-form')){persistArticle();return;}if(!editor||!$('activity-form'))return;capture();editor._updated=Date.now();const all=drafts();all[editor.entity_id||'new']=editor;const ok=storage.set('ritou-activity-drafts:'+personId,all);$('draft-state').innerHTML=icon(ok?'check':'file')+(ok?'このブラウザに下書きを保存しました':'下書きを保存できません。画面を閉じる前に保存してください');updatePreview();}
function previewHtml(){const e=editor;return `<article class="panel preview-card"><div class="preview-strip"></div><div class="preview-content"><p class="category-label">研究・活動</p><h3 style="margin-top:12px">${esc(e.title||'研究・活動の名称が入ります')}</h3><p class="preview-summary">${esc(e.summary||'取り組みの概要がここに表示されます。')}</p><div class="tags">${e.issues.slice(0,2).map(v=>`<span class="tag issue">${esc(title(entity(v))||v)}</span>`).join('')}${e.technologies.slice(0,3).map(v=>`<span class="tag">${esc(title(entity(v))||v)}</span>`).join('')}</div><div class="preview-divider"></div>${e.period?`<div class="preview-item">${icon('calendar')}<span>${esc(e.period)}</span></div>`:''}<div class="preview-item">${icon('pin')}<span>${esc(e.targets.map(v=>title(entity(v))||v).join('・')||'地域・現場は未設定')}</span></div><div class="preview-item">${icon('users')}<span>${esc(e.participants.filter(p=>p.name.trim()).map(p=>title(entity(p.name))||p.name).join('・')||'メンバーは未設定')}</span></div></div></article>`;}
function updatePreview(){if(!editor||!$('live-preview'))return;updateActivityOverviewPreview();$('live-preview').innerHTML=previewHtml();if($('summary-count'))$('summary-count').textContent=editor.summary.length+'文字';}
function flushPending(){capture();for(const [key,value] of Object.entries(editor._pending)){if(chipSpecs[key]&&value.trim()){editor[key]=uniq([...editor[key],...split(value)]);editor._pending[key]='';}}}
async function saveActivity(event){
  event.preventDefault();
  if(saving)return;

  const button=$('save-activity');
  const errorBox=$('activity-error');
  saving=true;
  button.disabled=true;
  button.textContent='保存しています…';
  errorBox.hidden=true;
  try{
    flushPending();
    if(!editor.entity_id&&!editor._new_id){
      const bytes=crypto.getRandomValues(new Uint8Array(8));
      editor._new_id='research_'+Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    }
    const draftKey=editor.entity_id||'new';
    const payload={...editor,entity_id:editor.entity_id||editor._new_id,participants:editor.participants.filter(p=>p.name.trim())};
    if(!payload.status)delete payload.status;
    for(const key of Object.keys(payload))if(key.startsWith('_'))delete payload[key];
    persist();
    const result=await request('/api/portfolio/activity',payload);
    deleteDraft(draftKey);
    editor=null;
    location.hash=activityHref(result.entity_id);
    await load();
    renderActivity(result.entity_id);
    window.scrollTo({top:0});
    notify('研究・活動を保存しました');
  }catch(error){
    if(!errorBox.isConnected){
      notify('保存処理の後に画面を更新できませんでした。再読み込みで確認してください。');
      return;
    }
    errorBox.textContent=error.message;
    errorBox.hidden=false;
    errorBox.scrollIntoView({behavior:'smooth',block:'center'});
  }finally{
    saving=false;
    if(button.isConnected){
      button.disabled=false;
      button.innerHTML='保存して反映する '+icon('check');
    }
  }
}
function profileOrganizationOptions(affiliations, selected){
  return uniq(affiliations).map(entity).filter(org=>org?.types.includes('Laboratory')).map(org=>
    `<label><input type="checkbox" name="profile-organization-project" value="${esc(org.id)}" ${selected.includes(org.id)?'checked':''}> ${esc(title(org))}</label>`
  ).join('')||'<p class="fine">選択できる所属組織がありません。</p>';
}
function selectedProfileOrganizations(){
  return [...document.querySelectorAll('#profile-organization-options input:checked')].map(input=>input.value);
}
function fixedProfileChips(values){
  return uniq(values).map(value=>`<span class="selected-chip profile-readonly-chip" title="管理者が設定">${esc(value)}</span>`).join('');
}
function profileTagField(field,profile){
  const headline=field==='headline';
  const label=headline?'肩書':'所属';
  const groups=headline?['statuses','headline']:['affiliations','fixed_basic_tags','basic_tags'];
  const selected=new Set();
  const tags=groups.flatMap(key=>{
    const values=key==='headline'?split(profile.headline):profile[key];
    return values.map((value,index)=>{
      const text=['statuses','affiliations'].includes(key)?title(entity(value))||value:value;
      selected.add(text);
      if(!isOrganizationAdmin() && !['headline','basic_tags'].includes(key))return fixedProfileChips([text]);
      return `<span class="selected-chip">${esc(text)}<button type="button" data-profile-remove="${key}" data-index="${index}" aria-label="${esc(text)}を外す">×</button></span>`;
    });
  }).join('');
  const candidates=isOrganizationAdmin()?data.entities.filter(e=>e.types.includes(headline?'Status':'Laboratory')&&!selected.has(title(e)||e.id)):[];
  return `<label for="profile-tag-${field}">${label}</label><div class="chip-box">${tags}<input id="profile-tag-${field}" data-profile-add="${field}" autocomplete="off" ${candidates.length?'data-profile-options="profile-options-'+field+'"':''}></div><datalist id="profile-options-${field}">${candidates.map(e=>`<option value="${esc(title(e)||e.id)}"></option>`).join('')}</datalist>`;
}
function addProfileTags(field,text){
  const headline=field==='headline';
  for(const value of split(text)){
    const match=isOrganizationAdmin() && data.entities.find(e=>e.types.includes(headline?'Status':'Laboratory')&&(e.id===value||title(e)===value));
    const key=headline?(isOrganizationAdmin()?'statuses':'headline'):(match?'affiliations':isOrganizationAdmin()?'fixed_basic_tags':'basic_tags');
    if(key==='headline')profileDraft.headline=uniq([...split(profileDraft.headline),value]).join('、');
    else profileDraft[key]=uniq([...profileDraft[key],match?match.id:value]);
  }
}
function refreshProfileTags(field){
  $('profile-field-'+field).innerHTML=profileTagField(field,profileDraft);
  if(field==='membership'){
    const selected=selectedProfileOrganizations();
    $('profile-organization-options').innerHTML=profileOrganizationOptions(profileDraft.affiliations,selected);
  }
}
document.addEventListener('input',event=>{
  const input=event.target;
  if(!input.dataset?.profileOptions)return;
  if(input.value.trim())input.setAttribute('list',input.dataset.profileOptions);
  else input.removeAttribute('list');
});
document.addEventListener('keydown',event=>{
  const field=event.target.dataset?.profileAdd;
  if(!field||event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
  event.preventDefault();
  addProfileTags(field,event.target.value);
  refreshProfileTags(field);
  $('profile-tag-'+field).focus();
});
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-profile-remove]');
  if(!button)return;
  const key=button.dataset.profileRemove;
  if(key==='headline')profileDraft.headline=split(profileDraft.headline).filter((_,i)=>i!==Number(button.dataset.index)).join('、');
  else profileDraft[key].splice(Number(button.dataset.index),1);
  const field=['headline','statuses'].includes(key)?'headline':'membership';
  const pending=$('profile-tag-'+field).value;
  refreshProfileTags(field);
  $('profile-tag-'+field).value=pending;
});
function profileLoginControl(){
  if(isOrganizationAdmin())return '';
  if(location.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
    return '<button type="button" class="button small" data-action="organization-admin-login">管理者として認証して編集</button>';
  }
  return '<p class="hint">灰色の肩書・所属を編集するには、サーバーのPCで http://127.0.0.1:8000 を開くか、HTTPSで接続して管理者認証してください。</p>';
}
function enableProfileAdminEditing(){
  $('profile-name').readOnly=false;
  $('profile-login-control').hidden=true;
  for(const field of ['headline','membership']){
    const input=$('profile-tag-'+field);
    const pending=input.value;
    // Keep text entered before authentication as a personal tag.
    if(pending.trim()){
      if(field==='headline')profileDraft.headline=uniq([...split(profileDraft.headline),...split(pending)]).join('、');
      else profileDraft.basic_tags=uniq([...profileDraft.basic_tags,...split(pending)]);
    }
    refreshProfileTags(field);
  }
}
function openProfile(id){const e=entity(id);profileDraft={entity_id:id,display_name:literal(e,'表示名')||id,headline:literal(e,'肩書'),summary:literal(e,'概要'),description:e.wiki_content||'',affiliations:out(e,'所属する'),organization_project_ids:out(e,'活動を表示する所属組織'),statuses:out(e,'である'),basic_tags:split(literal(e,'基本情報タグ')),fixed_basic_tags:split(literal(e,'固定基本情報タグ')),keywords:split(literal(e,'研究キーワード')),external_links:out(e,'外部リンク'),_pending:{}};const p=profileDraft;$('profile-dialog-content').innerHTML=`<form id="profile-form"><div class="dialog-header"><h2 id="profile-dialog-title">プロフィールを編集</h2><button type="button" class="icon-button" data-action="close-profile" aria-label="閉じる">×</button></div><div class="dialog-body"><div id="profile-login-control">${profileLoginControl()}</div><div id="profile-error" class="form-error" hidden role="alert"></div><div class="two-fields"><div class="field"><label for="profile-name">表示名</label><input id="profile-name" data-profile-key="display_name" value="${esc(p.display_name)}" ${!isOrganizationAdmin()?'readonly':''} required></div><div class="field" id="profile-field-headline">${profileTagField('headline',p)}</div></div><div class="field" id="profile-field-membership">${profileTagField('membership',p)}</div>${chipField('keywords',p)}<div class="field"><label for="profile-summary">短い自己紹介</label><textarea id="profile-summary" data-profile-key="summary" rows="3">${esc(p.summary)}</textarea></div><div class="field"><label for="profile-description">詳しいプロフィール</label><textarea id="profile-description" data-profile-key="description" rows="5">${esc(p.description)}</textarea></div><div class="field"><label for="profile-links">関連リンク（1行に1件）</label><textarea id="profile-links" data-profile-key="external_links" rows="2" placeholder="https://...">${esc(p.external_links.join('\n'))}</textarea></div><fieldset class="field"><legend>所属組織の研究・活動</legend><p class="hint">選んだ組織と、その下位組織の研究・活動を表示します。選択なしで、この欄を非表示にできます。</p><div id="profile-organization-options" class="stack">${profileOrganizationOptions(p.affiliations,p.organization_project_ids)}</div></fieldset></div><div class="dialog-actions"><button class="button" type="button" data-action="close-profile">キャンセル</button><button class="button primary" type="submit" id="save-profile">保存する</button></div></form>`;$('profile-dialog').showModal();}
async function saveProfile(event){event.preventDefault();for(const field of ['headline','membership']){addProfileTags(field,$('profile-tag-'+field).value);refreshProfileTags(field);}const p={...profileDraft};document.querySelectorAll('[data-profile-key]').forEach(input=>p[input.dataset.profileKey]=input.dataset.profileKey==='external_links'?input.value.split('\n').map(v=>v.trim()).filter(Boolean):input.value);if(!isOrganizationAdmin())delete p.affiliations;for(const key of ['keywords']){const pending=$('chip-'+key)?.value||'';p[key]=uniq([...p[key],...split(pending)]);}if(!isOrganizationAdmin()){delete p.statuses;delete p.display_name;delete p.fixed_basic_tags;}delete p._pending;$('save-profile').disabled=true;try{p.organization_project_ids=selectedProfileOrganizations().filter(id=>(p.affiliations||profileDraft.affiliations).includes(id));await request('/api/portfolio/profile',p);$('profile-dialog').close();await load();route();notify('プロフィールを保存しました');}catch(error){$('profile-error').textContent=error.message;$('profile-error').hidden=false;$('profile-error').scrollIntoView();$('save-profile').disabled=false;}}
function route(){issuePageToken++;destroyIssueMap();const [hash,query='']=(location.hash.slice(1)||'articles').split('?');let [view,...ids]=hash.split('/');let id;try{id=decodeURIComponent(ids.join('/'));}catch{return notFound();}if(view!=='editor')editor=null;if(view==='organizations'){search=new URLSearchParams(query).get('q')||'';renderOrganizations();}else if(view==='portfolio')renderPortfolio();else if(view==='person')renderPortfolio(id);else if(['activities','people','articles','explore'].includes(view)){const params=new URLSearchParams(query);search=params.get('q')||'';filter='all';const status=params.get('status');activityListStatus=activityListStatuses.some(([value])=>value===status)?status:'current';renderList(view);}else if(view==='issues')renderIssues(id);else if(view==='issue')renderIssue(id);else if(view==='place-new')renderPlaceEditor();else if(view==='place-edit')renderPlaceEditor(id);else if(view==='issue-new')renderIssueEditor();else if(view==='issue-edit')renderIssueEditor(id);else if(view==='ai')renderIslandAI(id);else if(view==='activity')renderActivity(id);else if(view==='editor')renderEditor();else if(view==='entity')renderEntity(id);else if(view==='article')renderArticle(id);else if(view==='article-edit')renderArticleEditor(id);else if(view==='article-new')renderArticleEditor('','news');else if(view==='activity-record')renderArticleEditor('','portfolio',id);else if(view==='research-news')renderArticleEditor('','news',id);else if(view==='research-note')renderArticleEditor('','research',id);else notFound();window.scrollTo({top:0});}

function updateActivityOverviewPreview(){const pane=$('activity-overview-preview');if(pane&&editor)pane.innerHTML=editor.description.trim()?articleMarkdown(editor.description):'<p class="muted">本文を入力すると、ここに表示されます。</p>';}
function setActivityOverviewView(view){capture();const preview=view==='preview';updateActivityOverviewPreview();$('activity-overview-write-pane').hidden=preview;$('activity-overview-preview').hidden=!preview;$('activity-overview-write-tab').setAttribute('aria-selected',String(!preview));$('activity-overview-preview-tab').setAttribute('aria-selected',String(preview));}
function activityOverviewRelatedItems(){return uniq([...(editor?.targets||[]),...(editor?.issues||[]),...(editor?.conditions||[]),...(editor?.technologies||[]),...(editor?.resources||[]),...(editor?.participants||[]).map(p=>p.name)]).map(entity).filter(Boolean);}
function showActivityOverviewRelated(){capture();const panel=$('activity-overview-related');panel.hidden=!panel.hidden;document.querySelector('[data-overview-related]')?.setAttribute('aria-expanded',String(!panel.hidden));const items=activityOverviewRelatedItems();panel.innerHTML='<p class="hint">上で選択した登録済みの地域・課題・技術・人などを、本文から参照できます。</p>'+items.map(e=>`<button class="button small" type="button" data-overview-link="${esc(e.id)}">${esc(title(e))}</button>`).join('')+(items.length?'':'<p class="hint">関連項目を上の入力欄で選ぶと、ここに表示されます。</p>');}
function insertActivityOverviewLink(id){const e=entity(id),input=$('activity-description');if(!e||!input)return;const label=title(e).replace(/[\\[\]]/g,'\\$&'),href=e.types.includes('Research')?activityHref(id):e.types.includes('User')?personHref(id):'#entity/'+encodeURIComponent(id);input.setRangeText('['+label+']('+href+')',input.selectionStart,input.selectionEnd,'end');input.focus();persist();}
document.addEventListener('click',event=>{const view=event.target.closest('[data-overview-view]');if(view)setActivityOverviewView(view.dataset.overviewView);const format=event.target.closest('[data-overview-format]');if(format)insertMarkdownFormat($('activity-description'),format.dataset.overviewFormat,persist);if(event.target.closest('[data-overview-related]'))showActivityOverviewRelated();const link=event.target.closest('[data-overview-link]');if(link)insertActivityOverviewLink(link.dataset.overviewLink);});
document.addEventListener('keydown',event=>{if(event.target.id!=='activity-description'||!(event.metaKey||event.ctrlKey)||event.isComposing)return;const format={b:'bold',i:'italic',k:'link'}[event.key.toLowerCase()];if(format){event.preventDefault();insertMarkdownFormat(event.target,format,persist);}});
// イベントは委譲して、画面を切り替えても二重登録しない。
document.addEventListener('click',event=>{const button=event.target.closest('[data-action]');if(!button){if(!event.target.closest('.chip-entry'))document.querySelectorAll('.suggestions').forEach(s=>{s.hidden=true;const input=s.parentElement.querySelector('input');input?.setAttribute('aria-expanded','false');});return;}const action=button.dataset.action;if(action==='activity-status-filter'){
  const params=new URLSearchParams({status:button.dataset.value});
  if(search)params.set('q',search);
  const hash='#activities?'+params.toString();
  if(location.hash!==hash)location.hash=hash;
}else if(action==='organization-admin-login')openOrganizationAdmin();else if(action==='organization-admin-logout'){organizationAdminToken='';route();}else if(action==='new-organization')openOrganizationEditor();else if(action==='edit-organization')openOrganizationEditor(button.dataset.id);else if(action==='request-new-organization'){let prefill='';if($('activity-form')){capture();const unmatched=[...(editor?.participants||[])].reverse().find(p=>p.name.trim()&&!resolveMemberActor(p.name));prefill=unmatched?.name.trim()||'';}openOrganizationEditor('',true,prefill);}else if(action==='request-edit-organization')openOrganizationEditor(button.dataset.id,true);else if(action==='promote-group')openOrganizationEditor(button.dataset.id,false,'',true);else if(action==='request-promote-group')openOrganizationEditor(button.dataset.id,true,'',true);else if(action==='review-org-request')reviewOrganizationRequest(button.dataset.id,button.dataset.decision);else if(action==='new-condition')openConditionEditor();else if(action==='edit-condition')openConditionEditor(button.dataset.id);else if(action==='new-activity')startEditor();else if(action==='edit-activity')startEditor(button.dataset.id);else if(action==='resume-draft')startEditor('',true);else if(action==='discard-draft'){const draft=latestDraft();if(draft){storage.set('ritou-discarded-draft:'+personId,draft);deleteDraft(draft.entity_id||'new');}renderPortfolio();notify('下書きを削除しました（直前の1件は「下書きを復元」から戻せます）');}else if(action==='restore-draft'){const draft=storage.get('ritou-discarded-draft:'+personId);if(draft){const all=drafts();all[draft.entity_id||'new']=draft;storage.set('ritou-activity-drafts:'+personId,all);storage.remove('ritou-discarded-draft:'+personId);renderPortfolio();}}else if(action==='portfolio-tab'){portfolioTab=button.dataset.value;renderPortfolio(button.dataset.person);}else if(action==='edit-profile')openProfile(button.dataset.id);else if(action==='close-profile')$('profile-dialog').close();else if(action==='filter'){filter=button.dataset.value;document.querySelectorAll('.filter').forEach(b=>b.classList.toggle('active',b.dataset.value===filter));renderListResults('explore');}else if(action==='add-chip')addChips(button.dataset.field,button.dataset.value);else if(action==='remove-chip'){const key=button.dataset.field;currentChipModel()[key].splice(Number(button.dataset.index),1);refreshChips(key);}else if(action==='add-member'){capture();editor.participants.push({name:'',role:'担当',actor_class:'User'});$('member-rows').innerHTML=editor.participants.map(memberMarkup).join('');$('member-rows').lastElementChild.querySelector('input').focus();persist();}else if(action==='remove-member'){capture();editor.participants.splice(Number(button.dataset.index),1);$('member-rows').innerHTML=editor.participants.map(memberMarkup).join('');persist();}else if(action==='preview-activity'){capture();const content=`<div class="dialog-header"><h2 id="profile-dialog-title">掲載内容のプレビュー</h2><button type="button" class="icon-button" data-action="close-profile" aria-label="閉じる">×</button></div><div class="dialog-body">${previewHtml()}${editor.goal?`<div class="field lab-section"><h3>目指していること</h3><p class="prose">${esc(editor.goal)}</p></div>`:''}${editor.description?`<div class="prose lab-section">${prose(editor.description)}</div>`:''}<p class="hint">まだデータベースには保存されていません。</p></div>`;$('profile-dialog-content').innerHTML=content;$('profile-dialog').showModal();}});
document.addEventListener('input',event=>{const el=event.target;if(el.matches('[data-chip-input]')){const key=el.dataset.chipInput;currentChipModel()._pending[key]=el.value;suggest(key,el.value);}if(el.matches('[data-member-key="name"]'))syncMemberRow(el.closest('[data-member]'),true);if(el.closest('#activity-form')||el.closest('#article-form'))persist();if(el.id==='organization-summary')$('organization-summary-preview').innerHTML=articleMarkdown(el.value);if(el.id==='organization-search'){search=el.value;const cursor=el.selectionStart;renderOrganizations();const input=$('organization-search');input.focus();if(cursor!==null)input.setSelectionRange(cursor,cursor);}if(el.id==='list-search'){search=el.value;renderListResults(location.hash.slice(1).split('?')[0]||'articles');}});
document.addEventListener('focusin',event=>{if(event.target.matches('[data-chip-input]'))suggest(event.target.dataset.chipInput,event.target.value);if(event.target.matches('[data-member-key="name"]'))updateMemberSuggestions(event.target);});
document.addEventListener('keydown',event=>{const el=event.target;if(el.matches('[data-chip-input]')){if(event.isComposing||event.keyCode===229)return;if(event.key==='Enter'){event.preventDefault();addChips(el.dataset.chipInput,el.value);}else if(event.key==='Escape'){const area=$('suggest-'+el.dataset.chipInput);area.hidden=true;el.setAttribute('aria-expanded','false');}else if(event.key==='ArrowDown'){event.preventDefault();$('suggest-'+el.dataset.chipInput).querySelector('button')?.focus();}}});
document.addEventListener('change',event=>{if(event.target.matches('[data-new-person]')){
  syncMemberRow(event.target.closest('[data-member]'),true);
  persist();
}else if(event.target.matches('[data-member-key="name"]')){
  syncMemberRow(event.target.closest('[data-member]'),true);
  persist();
}else if(event.target.closest('#activity-form')||event.target.closest('#article-form'))persist();});
document.addEventListener('submit',event=>{if(event.target.id==='activity-form')saveActivity(event);if(event.target.id==='profile-form')saveProfile(event);if(event.target.id==='organization-admin-form')authenticateOrganizationAdmin(event);if(event.target.id==='organization-form')saveOrganization(event);if(event.target.id==='condition-form')saveCondition(event);});
$('mobile-menu').addEventListener('click',()=>{const open=document.querySelector('.sidebar').classList.toggle('open');$('mobile-menu').setAttribute('aria-expanded',String(open));});
window.addEventListener('hashchange',route);window.addEventListener('beforeunload',persist);
paintIcons();document.addEventListener('DOMContentLoaded',()=>{load().then(route).catch(error=>setPage('読み込みエラー',`<div class="page"><div class="form-error">${esc(error.message)}</div><button class="button" onclick="location.reload()">再読み込み</button></div>`));});
