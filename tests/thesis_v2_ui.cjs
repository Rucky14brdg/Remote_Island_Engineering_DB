const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const elements = new Map();
function element(id) {
  if (!elements.has(id)) {
    elements.set(id, {
      id,
      innerHTML: '',
      textContent: '',
      hidden: false,
      disabled: false,
      required: false,
      open: false,
      value: '',
      dataset: {},
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {},
      closest() { return null; },
      querySelector() { return { disabled: false }; },
      querySelectorAll() { return []; },
      addEventListener() {},
      showModal() { this.open = true; },
      close() { this.open = false; },
    });
  }
  return elements.get(id);
}

const document = {
  getElementById: element,
  querySelectorAll() { return []; },
  querySelector: element,
  addEventListener() {},
};

const context = vm.createContext({
  document,
  window: { addEventListener() {}, scrollTo() {} },
  location: { hash: '' },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  setTimeout,
  clearTimeout,
  console,
  URLSearchParams,
});

vm.runInContext(fs.readFileSync('static/vendor/markdown-it/markdown-it.min.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('static/markdown.js', 'utf8'), context);
const source = fs.readFileSync('static/portfolio.js', 'utf8');
vm.runInContext(source.slice(0, source.lastIndexOf('\npaintIcons();')), context);
vm.runInContext(fs.readFileSync('static/issues.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('static/article-editor.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('static/activity-records.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('static/research-workspace.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('static/island-ai.js', 'utf8'), context);

vm.runInContext(`
  data = {
    entities: [
      {
        id: 'cond_aging',
        types: ['Condition'],
        type_info: { short: '条件・制約' },
        literals: { タイトル: ['高齢化（45.6%）'], 条件種別: ['人口・暮らし'], 概要: ['多様な課題の背景条件'] },
        outgoing: [{ predicate: '資源側面', object_id: 'res_bamboo' }],
        incoming: [],
      },
      {
        id: 'res_bamboo',
        types: ['Resource'],
        type_info: { short: '資源' },
        literals: { タイトル: ['放置竹'] },
        outgoing: [],
        incoming: [],
      },
      {
        id: 'tech_stirling',
        types: ['Technology'],
        type_info: { short: '技術' },
        literals: { タイトル: ['スターリングエンジン'] },
        outgoing: [],
        incoming: [],
      },
      {
        id: 'tech_edlc',
        types: ['Technology'],
        type_info: { short: '技術' },
        literals: { タイトル: ['木炭EDLC街灯'] },
        outgoing: [],
        incoming: [],
      },
      {
        id: 'issue_bamboo',
        types: ['Issue'],
        type_info: { short: '地域課題' },
        literals: { タイトル: ['放置竹林の拡大'], 概要: ['管理放棄による竹害'] },
        outgoing: [{ predicate: '要因とする', object_id: 'cond_aging' }],
        incoming: [],
      },
      {
        id: 'res_proj',
        types: ['Research'],
        type_info: { short: '研究・活動' },
        literals: {
          タイトル: ['可搬式ライフライン支援装置'],
          進行状況: ['実証'],
          概要: ['災害時温水・照明装置'],
          '支える暮らし': ['災害時の避難生活'],
          達成基準: ['停電・断水下でも温水と照明を確保すること'],
        },
        outgoing: [
          { predicate: '直面する制約', object_id: 'cond_aging' },
          { predicate: '設計判断を持つ', object_id: 'dec_edlc' },
          { predicate: '解決を試みる', object_id: 'issue_bamboo' },
        ],
        incoming: [],
      },
      {
        id: 'dec_edlc',
        types: ['DesignDecision'],
        type_info: { short: '設計判断' },
        literals: {
          タイトル: ['木炭EDLC街灯への代替転換'],
          '契機理由': ['600℃付近での過熱停止'],
          説明: ['非常用照明へ機能を絞り込んだ。'],
          活動時期: ['2023年度'],
          記録時点: ['2026-12-03T11:00:00+09:00'],
        },
        outgoing: [
          { predicate: '対象活動', object_id: 'res_proj' },
          { predicate: '契機とする', object_id: 'cond_aging' },
          { predicate: '見直し元', object_id: 'tech_stirling' },
          { predicate: '採用展開先', object_id: 'tech_edlc' },
        ],
        incoming: [],
      },
    ],
    users: [],
    articles: [],
    schema: { classes: {} },
  };
`, context);

// 1. 探索画面に Condition / DesignDecision フィルターとカードが出る
vm.runInContext("renderList('explore');", context);
assert.match(element('main').innerHTML, /data-value="Condition"/);
assert.match(element('main').innerHTML, /data-value="DesignDecision"/);
assert.match(element('list-results').innerHTML, /高齢化（45\.6%）/);
assert.match(element('list-results').innerHTML, /木炭EDLC街灯への代替転換/);

// 2. Condition詳細画面で分岐した課題・研究・設計判断・資源側面が表示され、学術語は出ない
vm.runInContext("renderEntity('cond_aging');", context);
assert.match(element('main').innerHTML, /人口・暮らし/);
assert.doesNotMatch(element('main').innerHTML, /現象的島嶼性|環境的島嶼性/);
assert.match(element('main').innerHTML, /表裏一体となる資源側面/);
assert.match(element('main').innerHTML, /放置竹林の拡大/);
assert.match(element('main').innerHTML, /可搬式ライフライン支援装置/);
assert.match(element('main').innerHTML, /木炭EDLC街灯への代替転換/);

// 3. DesignDecision詳細画面で内容メイン→理由の順、重複タグなし、見直し元→採用先が表示される
vm.runInContext("renderEntity('dec_edlc');", context);
const decHtml = element('main').innerHTML;
assert.match(decHtml, /DESIGN DECISION · 設計判断・転換/);
assert.doesNotMatch(decHtml, /<span class="tag">設計判断・転換<\/span>/);
assert.ok(decHtml.indexOf('非常用照明へ機能を絞り込んだ。') < decHtml.indexOf('600℃付近での過熱停止'));
assert.match(decHtml, /スターリングエンジン/);
assert.match(decHtml, /木炭EDLC街灯/);

// 4. 研究ページに問題設定・達成基準・制約・設計判断の導線があり、4タブ＋概要下タイムライン＋研究ノート内のラベル絞り込みで閲覧できる
vm.runInContext("researchView={id:'res_proj',tab:'overview'}; renderActivity('res_proj');", context);
assert.match(element('main').innerHTML, /この研究での問題設定・達成基準/);
assert.match(element('main').innerHTML, /災害時の避難生活/);
assert.match(element('main').innerHTML, /id="research-timeline"/);
assert.match(element('main').innerHTML, /木炭EDLC街灯への代替転換/);
assert.doesNotMatch(element('main').innerHTML, /id="research-tab-results"/);
vm.runInContext("researchView={id:'res_proj',tab:'articles'}; renderActivity('res_proj');", context);
assert.match(element('main').innerHTML, /島の条件・制約/);
assert.match(element('main').innerHTML, /設計判断・転換/);
assert.match(element('main').innerHTML, /class="record-entry note-record-card" href="#entity\/dec_edlc"/);
assert.doesNotMatch(element('main').innerHTML, /設計判断の詳細を見る|整理した日時|確認状況：/);
vm.runInContext("setResearchNoteFilter('res_proj', 'decision');", context);
assert.match(element('main').innerHTML, /木炭EDLC街灯への代替転換/);
vm.runInContext("setResearchNoteFilter('res_proj', 'failure');", context);
assert.match(element('main').innerHTML, /「失敗・未達」の記録はまだありません/);
vm.runInContext("setResearchNoteFilter('res_proj', 'all');", context);

// 5. 研究編集画面では問題設定・島の条件が折りたたみ（漸進的開示）され、6段階の進行状況がある
vm.runInContext("editor=activityModel(''); renderEditor();", context);
assert.match(element('main').innerHTML, /<details class="activity-structured-goal" ><summary>この研究での問題設定・島の条件を整理する/);
assert.match(element('main').innerHTML, /<option value="実証"/);
assert.match(element('main').innerHTML, /<option value="分岐"/);
assert.doesNotMatch(element('main').innerHTML, /島嶼性区分/);

// 6. お困りごと新規投稿には専門用語・達成基準が出ない
vm.runInContext("renderIssueEditor('');", context);
assert.doesNotMatch(element('main').innerHTML, /島嶼性区分|達成基準|支える暮らし/);

// 7. 記録ダイアログで設計判断（区分なし・見出し→内容→理由順）と資料区分（一次公刊・口頭聞き取り）が選択できる
vm.runInContext("openActivityRecord('res_proj', 'decision');", context);
const dialogHtml = element('record-dialog-content').innerHTML;
assert.doesNotMatch(dialogHtml, /判断・転換の区分|record-decision-kind/);
assert.match(dialogHtml, /契機・判断の理由/);
assert.ok(dialogHtml.indexOf('id="record-headline"') < dialogHtml.indexOf('id="record-content"'));
assert.ok(dialogHtml.indexOf('id="record-content"') < dialogHtml.indexOf('id="record-decision-trigger"'));
assert.match(dialogHtml, /口頭聞き取り（未公刊）/);
assert.match(dialogHtml, /口頭聞き取りで確認/);

// 8. メンバー登録欄：確定個人・登録済み項目はロックされ、追加者本人と新規入力のみ種別編集可
vm.runInContext(`
  data.admin_entity_id = '石橋治樹';
  data.entities.push(
    { id: '石橋治樹', types: ['User'], login_id: 'i22002', created_by: '石橋治樹', literals: { 表示名: ['石橋治樹'] }, outgoing: [], incoming: [] },
    { id: '中坂莉菜', types: ['User'], login_id: 'i22023', created_by: '石橋治樹', literals: { 表示名: ['中坂莉菜'] }, outgoing: [], incoming: [] },
    { id: 'バトボルド', types: ['User'], created_by: '石橋治樹', literals: {}, outgoing: [], incoming: [] },
    { id: '田房研究室', types: ['Laboratory'], created_by: '石橋治樹', literals: {}, outgoing: [], incoming: [] },
  );
  personId = '中坂莉菜';
  organizationAdminToken = '';
`, context);
const verifiedState = vm.runInContext("memberRowState({name:'石橋治樹@i22002', actor_class:'ActorGroup'})", context);
assert.equal(verifiedState.locked, true);
assert.equal(verifiedState.actorClass, 'User');
assert.match(verifiedState.badge, /確定個人（@i22002）/);

const otherUserExisting = vm.runInContext("memberRowState({name:'バトボルド', actor_class:'Laboratory'})", context);
assert.equal(otherUserExisting.locked, true);
assert.equal(otherUserExisting.actorClass, 'User');
assert.match(otherUserExisting.badge, /変更不可/);

const newMemberState = vm.runInContext("memberRowState({name:'新規メンバー', actor_class:'User'})", context);
assert.equal(newMemberState.locked, false);
assert.equal(newMemberState.allowOrg, false);

vm.runInContext("personId = '石橋治樹';", context);
const creatorExisting = vm.runInContext("memberRowState({name:'バトボルド', actor_class:'User'})", context);
assert.equal(creatorExisting.locked, false);
assert.match(creatorExisting.badge, /種別変更可/);
const creatorOnLinked = vm.runInContext("memberRowState({name:'中坂莉菜', actor_class:'ActorGroup'})", context);
assert.equal(creatorOnLinked.locked, true);
assert.equal(creatorOnLinked.actorClass, 'User');

// 9. 組織（公認）・チーム・集団サジェスト表示名と昇格・承認リクエストUI
vm.runInContext(`
  data.entities.push(
    { id: 'org_hoikusho', types: ['Laboratory'], created_by: '石橋治樹', literals: { タイトル: ['弓削保育所'] }, outgoing: [], incoming: [] },
    { id: 'procon_2026', types: ['ActorGroup'], type_info: { short: 'チーム・集団' }, created_by: '中坂莉菜', literals: { タイトル: ['プロコン2026自由部門'] }, outgoing: [], incoming: [] },
  );
  personId = '中坂莉菜';
  organizationAdminToken = '';
  editor = activityModel('');
  renderEditor();
`, context);
assert.doesNotMatch(element('main').innerHTML, /<option value="弓削保育所">/);
assert.match(element('main').innerHTML, /data-action="request-new-organization"/);
vm.runInContext(`
  const fakeInput = { value: '', attrs: {}, closest(){ return null; }, setAttribute(k,v){ this.attrs[k]=v; }, removeAttribute(k){ delete this.attrs[k]; } };
  updateMemberSuggestions(fakeInput);
  globalThis.__emptyListAttr = fakeInput.attrs.list || '';
  globalThis.__emptyOptions = document.getElementById('member-options').innerHTML;
  fakeInput.value = '弓削';
  updateMemberSuggestions(fakeInput);
  globalThis.__yugeListAttr = fakeInput.attrs.list || '';
  globalThis.__yugeOptions = document.getElementById('member-options').innerHTML;
  fakeInput.value = 'プロコン';
  updateMemberSuggestions(fakeInput);
  globalThis.__proconOptions = document.getElementById('member-options').innerHTML;
`, context);
assert.equal(context.__emptyListAttr, '');
assert.equal(context.__emptyOptions, '');
assert.equal(context.__yugeListAttr, 'member-options');
assert.match(context.__yugeOptions, /<option value="弓削保育所">弓削保育所（組織（公認））<\/option>/);
assert.doesNotMatch(context.__yugeOptions, /バトボルド/);
assert.match(context.__proconOptions, /<option value="プロコン2026自由部門">プロコン2026自由部門（チーム・集団）<\/option>/);
const orgMatch = vm.runInContext("memberRowState({name:'弓削保育所', actor_class:'User'})", context);
assert.equal(orgMatch.found.id, 'org_hoikusho');
assert.equal(orgMatch.actorClass, 'Laboratory');
assert.equal(orgMatch.locked, true);
vm.runInContext("renderOrganizations();", context);
assert.match(element('main').innerHTML, /組織の追加を管理者に申請/);
vm.runInContext("renderEntity('procon_2026');", context);
assert.match(element('main').innerHTML, /組織（公認）への昇格を管理者に申請/);
vm.runInContext("openOrganizationEditor('procon_2026', true, '', true);", context);
assert.match(element('profile-dialog-content').innerHTML, /組織（公認）への昇格を管理者に申請/);
assert.match(element('profile-dialog-content').innerHTML, /value="プロコン2026自由部門"/);
assert.match(element('profile-dialog-content').innerHTML, /data-organization-key="note"/);

// 8. 設計判断・転換の詳細画面から編集・削除でき、アカウント管理者セッションでトークンなしに管理者UIが有効になる
vm.runInContext("renderEntity('dec_edlc');", context);
assert.match(element('main').innerHTML, /data-record-action="edit" data-id="dec_edlc"/);
assert.match(element('main').innerHTML, /data-record-action="delete" data-id="dec_edlc"/);
vm.runInContext("openEditActivityRecord('dec_edlc');", context);
assert.match(element('record-dialog-content').innerHTML, /id="activity-record-edit-form"/);
assert.match(element('record-dialog-content').innerHTML, /600℃付近での過熱停止/);
assert.match(element('record-dialog-content').innerHTML, /data-record-checks="to_ids" value="tech_edlc" checked/);
vm.runInContext("accountIsAdmin=true; currentAccountLoginId='i22002'; adminPendingCounts={claims:1,organization_requests:2}; renderOrganizations();", context);
assert.match(element('main').innerHTML, /組織を追加/);
assert.match(element('main').innerHTML, /管理者（@i22002） · 承認待ち 3件/);
vm.runInContext("accountIsAdmin=false; currentAccountLoginId=''; adminPendingCounts={claims:0,organization_requests:0};", context);

console.log('Thesis v2 progressive UI (Condition, DesignDecision, failure/limitation, oral source): OK');
