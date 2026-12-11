"""研究・活動の進捗、実績、資料を用途別フォームから記録する。"""
from datetime import datetime
import hashlib
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4
from zoneinfo import ZoneInfo
from rdflib import Literal, RDF, URIRef
import rdf_manager as db


KINDS = {
    'progress': '実施状況',
    'implementation': '実施実績',
    'evaluation': '評価結果',
    'failure': '失敗・未達',
    'limitation': '継続課題',
    'decision': '設計判断・転換',
    'source': '根拠資料',
}
RESULT_KINDS = {'implementation', 'evaluation', 'failure', 'limitation'}
CONFIRMATIONS = {'未確認', '原資料確認済み', '二次資料で確認', '口頭聞き取りで確認', '追加確認が必要'}
SOURCE_KINDS = {'参考資料', '一次公刊資料', '公式文書・報告書', '口頭聞き取り（未公刊）'}


@db.serialized_write
def save_record(body):
    g = db.load_graph()
    activity = db.RITOU[body.activity_id]
    if (activity, RDF.type, db.RITOU.Research) not in g:
        raise ValueError('記録先の研究・活動が見つかりません')
    if body.record_kind not in KINDS:
        raise ValueError('記録の種類を選択してください')
    if body.source_mode not in {'self', 'new', 'existing', 'article'}:
        raise ValueError('記録の根拠を選択してください')
    is_source = body.record_kind == 'source'
    content = body.content.strip()
    if body.source_mode != 'article' and not is_source and not content:
        raise ValueError('進捗・実績の内容を入力してください')
    if is_source and body.source_mode == 'self':
        raise ValueError('追加する資料を選択するか、資料名を入力してください')
    author = db.RITOU[body.recorded_by] if body.recorded_by else None
    if author and (author, RDF.type, db.RITOU.User) not in g:
        raise ValueError('記録者は登録済みの研究者から選択してください')
    if body.source_mode == 'self' and author is None:
        raise ValueError('入力内容を記録する研究者を選択してください')
    now = datetime.now(ZoneInfo('Asia/Tokyo')).isoformat(timespec='seconds')
    touched = {activity}

    article = None
    article_content = ''
    if body.source_mode == 'article':
        from articles import associations, revision
        article = db.RITOU[body.article_id]
        if ((article, RDF.type, db.RITOU.Article) not in g
                or str(g.value(article, db.RITOU['種別'])) != '研究・実践記事'
                or activity not in associations(g, article)['research']):
            raise ValueError('この研究に紐付く研究・実践記事を選択してください')
        if body.record_kind not in RESULT_KINDS:
            raise ValueError('記事から整理する種類は実施実績・評価結果・失敗・未達・継続課題から選択してください')
        filename = str(g.value(article, db.RITOU['ファイルパス']) or (body.article_id + '.md'))
        if Path(filename).name != filename:
            raise ValueError('記事のファイルパスが不正です')
        path = db.ARTICLES_DIR / filename
        article_content = path.read_text(encoding='utf-8') if path.exists() else ''
        if not body.article_revision or body.article_revision != revision(g, article, article_content):
            raise ValueError('記事が更新されています。記事を開き直してから整理してください')
        content = body.article_excerpt.strip()
        if not content or content not in article_content:
            raise ValueError('元の記事の本文から、整理する箇所を選択してください')
        # 同じ箇所・種類・時期を再送した場合も、一件の整理として扱う。
        key = '\n'.join([body.activity_id, body.article_id, body.article_revision,
                         content, body.record_kind, body.activity_period.strip()])
        evidence_id = 'evidence_article_' + hashlib.sha256(key.encode()).hexdigest()[:24]
        existing = db.RITOU[evidence_id]
        if (existing, RDF.type, db.RITOU.Evidence) in g:
            return {'record_id': evidence_id,
                    'result_id': db.node_to_id(g.value(existing, db.RITOU['記述対象'])),
                    'decision_id': None,
                    'source_id': db.node_to_id(g.value(existing, db.RITOU['出典']))}

    def text(node, key, value):
        if value and value.strip():
            g.add((node, db.RITOU[key], Literal(value.strip())))

    if body.source_mode == 'article':
        source_key = hashlib.sha256((body.article_id + body.article_revision).encode()).hexdigest()[:24]
        source = db.RITOU['source_article_' + source_key]
        if (source, RDF.type, db.RITOU.Source) not in g:
            g.add((source, RDF.type, db.RITOU.Source))
            g.add((source, db.RITOU['原記事'], article))
            text(source, 'タイトル', str(g.value(article, db.RITOU['タイトル']) or body.article_id))
            text(source, '資料区分', '記事記録')
            text(source, '記事版', body.article_revision)
            text(source, '発行時点', str(g.value(article, db.RITOU['日付']) or ''))
            g.add((source, db.RITOU['説明'], Literal(article_content)))
            text(source, '記録時点', now)
            for creator in g.objects(article, db.RITOU['作成者']):
                g.add((source, db.RITOU['作成者'], creator))
            if author:
                g.add((source, db.RITOU['記録者'], author))
        touched.add(source)
    elif body.source_mode == 'existing':
        source = db.RITOU[body.source_id]
        if (source, RDF.type, db.RITOU.Source) not in g:
            raise ValueError('登録済みの資料を選択してください')
    else:
        source = db.RITOU['source_record_' + uuid4().hex[:16]]
        g.add((source, RDF.type, db.RITOU.Source))
        if body.source_mode == 'self':
            display_name = str(g.value(author, db.RITOU['表示名']) or db.node_to_id(author))
            text(source, 'タイトル', display_name + 'による入力記録')
            text(source, '資料区分', '入力記録')
            text(source, '発行時点', now[:10])
            text(source, '説明', body.content)
            g.add((source, db.RITOU['作成者'], author))
        else:
            if not body.source_title.strip():
                raise ValueError('資料名を入力してください')
            source_kind = (getattr(body, 'source_kind', '') or '参考資料').strip()
            if source_kind not in SOURCE_KINDS:
                raise ValueError('資料区分が不正です')
            text(source, 'タイトル', body.source_title)
            text(source, '資料区分', source_kind)
            text(source, '発行時点', body.source_published)
            text(source, '説明', body.source_description)
            url = body.source_url.strip()
            if url:
                parsed = urlsplit(url)
                if parsed.scheme not in {'http', 'https'} or not parsed.hostname:
                    raise ValueError('資料のURLはhttp://またはhttps://で入力してください')
                g.add((source, db.RITOU['外部リンク'], URIRef(url)))
        text(source, '記録時点', now)
        if author:
            g.add((source, db.RITOU['記録者'], author))
        touched.add(source)
    if body.source_mode not in {'self', 'article'}:
        g.add((activity, db.RITOU['参照資料'], source))
    if is_source:
        # 資料を登録しただけでは、その内容の検証や成果を主張しない。
        for node in touched:
            db.validate_entity(g, node)
        db.save_graph(g)
        return {'source_id': db.node_to_id(source), 'record_id': None}

    location = ('本文の引用箇所：\n' + content if article else
                'この画面への入力内容' if body.source_mode == 'self' else body.source_locator.strip())
    if not location:
        raise ValueError('資料の該当箇所を入力してください（ページ・節・図表名、または「資料全体」）')
    input_source = str(g.value(source, db.RITOU['資料区分'])) in {'入力記録', '記事記録'}
    confirmation = '未確認' if input_source or body.source_mode in {'self', 'article'} else body.confirmation
    if confirmation not in CONFIRMATIONS:
        raise ValueError('資料の確認状況を選択してください')
    headline = body.headline.strip() or content.splitlines()[0][:60]
    evidence = db.RITOU[evidence_id if article else 'evidence_' + uuid4().hex[:16]]
    g.add((evidence, RDF.type, db.RITOU.Evidence))
    target = activity
    result = None
    decision = None
    if body.record_kind == 'decision':
        decision = db.RITOU['decision_' + uuid4().hex[:16]]
        g.add((decision, RDF.type, db.RITOU.DesignDecision))
        g.add((decision, db.RITOU['対象活動'], activity))
        g.add((activity, db.RITOU['設計判断を持つ'], decision))
        text(decision, 'タイトル', headline)
        text(decision, '契機理由', getattr(body, 'decision_trigger', ''))
        text(decision, '概要', content)
        text(decision, '説明', content)
        text(decision, '活動時期', body.activity_period)
        text(decision, '記録時点', now)
        if author:
            g.add((decision, db.RITOU['記録者'], author))
        link_specs = [
            ('契機とする', getattr(body, 'trigger_ids', []) or [], {'Condition', 'Result', 'Issue'}),
            ('見直し元', getattr(body, 'from_ids', []) or [], {'Technology', 'Resource', 'Research'}),
            ('採用展開先', getattr(body, 'to_ids', []) or [], {'Technology', 'Resource', 'Research'}),
        ]
        for predicate, ref_ids, allowed in link_specs:
            for ref_id in dict.fromkeys(str(v).strip().lstrip(':') for v in ref_ids if str(v).strip()):
                ref_node = db.RITOU[ref_id]
                ref_types = {db.node_to_id(t) for t in g.objects(ref_node, RDF.type)}
                if not ref_types.intersection(allowed):
                    raise ValueError(f'{predicate}に指定された項目が見つからないか種類が一致しません')
                g.add((decision, db.RITOU[predicate], ref_node))
        target = decision
        touched.add(decision)
    elif body.record_kind in RESULT_KINDS:
        result = db.RITOU['result_' + uuid4().hex[:16]]
        g.add((result, RDF.type, db.RITOU.Result))
        text(result, 'タイトル', headline)
        text(result, '種別', KINDS[body.record_kind])
        text(result, '概要', content)
        text(result, '説明', content)
        text(result, '活動時期', body.activity_period)
        text(result, '記録時点', now)
        if author:
            g.add((result, db.RITOU['記録者'], author))
        g.add((activity, db.RITOU['実績を持つ'], result))
        target = result
        touched.add(result)
    g.add((evidence, db.RITOU['記述対象'], target))
    g.add((evidence, db.RITOU['出典'], source))
    g.add((target, db.RITOU['根拠記述'], evidence))
    text(evidence, 'タイトル', headline)
    text(evidence, '対象述語', '実施状況' if body.record_kind == 'progress' else '説明')
    text(evidence, '値', content)
    text(evidence, '記述内容', content)
    text(evidence, '記述区分', KINDS[body.record_kind])
    text(evidence, '確認状況', confirmation)
    text(evidence, '該当箇所', location)
    text(evidence, '活動時期', body.activity_period)
    text(evidence, '記録時点', now)
    if author:
        g.add((evidence, db.RITOU['記録者'], author))
    touched.add(evidence)
    for node in touched:
        db.validate_entity(g, node)
    db.save_graph(g)
    return {
        'record_id': db.node_to_id(evidence),
        'result_id': db.node_to_id(result) if result else None,
        'decision_id': db.node_to_id(decision) if decision else None,
        'source_id': db.node_to_id(source),
    }


def _set_literal(g, node, key, value):
    g.remove((node, db.RITOU[key], None))
    if value and str(value).strip():
        g.add((node, db.RITOU[key], Literal(str(value).strip())))


def _find_parent_activity_id(g, node):
    for research in g.objects(node, db.RITOU['対象活動']):
        if (research, RDF.type, db.RITOU.Research) in g:
            return db.node_to_id(research)
    for pred in ('設計判断を持つ', '実績を持つ', '根拠記述', '参照資料'):
        for research in g.subjects(db.RITOU[pred], node):
            if (research, RDF.type, db.RITOU.Research) in g:
                return db.node_to_id(research)
    target = g.value(node, db.RITOU['記述対象'])
    if target is not None and target != node:
        return _find_parent_activity_id(g, target)
    return None


@db.serialized_write
def update_record(record_id: str, body):
    clean_id = record_id.strip().lstrip(':')
    if not clean_id:
        raise ValueError('編集対象の記録IDを指定してください')
    g = db.load_graph()
    node = db.RITOU[clean_id]
    types = {db.node_to_id(t) for t in g.objects(node, RDF.type)}
    if not types:
        raise ValueError('編集対象の記録が見つかりません')
    touched = set()
    now = datetime.now(ZoneInfo('Asia/Tokyo')).isoformat(timespec='seconds')

    def sync_evidences(evidences, *, headline, content, period, kind_label=None):
        for ev in evidences:
            _set_literal(g, ev, 'タイトル', headline)
            if str(g.value(ev, db.RITOU['対象述語']) or '') in db.SCHEMA['attributes']:
                _set_literal(g, ev, '値', content)
            _set_literal(g, ev, '記述内容', content)
            _set_literal(g, ev, '活動時期', period)
            if kind_label:
                _set_literal(g, ev, '記述区分', kind_label)
            source = g.value(ev, db.RITOU['出典'])
            source_kind = str(g.value(source, db.RITOU['資料区分']) or '') if source else ''
            if source_kind not in {'入力記録', '記事記録'}:
                if getattr(body, 'confirmation', None) is not None:
                    conf = body.confirmation.strip()
                    if conf not in CONFIRMATIONS:
                        raise ValueError('資料の確認状況を選択してください')
                    _set_literal(g, ev, '確認状況', conf)
                if getattr(body, 'source_locator', None) is not None:
                    loc = body.source_locator.strip()
                    if not loc:
                        raise ValueError('資料の該当箇所を入力してください')
                    _set_literal(g, ev, '該当箇所', loc)
            touched.add(ev)

    if 'Source' in types:
        existing_kind = str(g.value(node, db.RITOU['資料区分']) or '')
        if existing_kind in {'入力記録', '記事記録'}:
            raise ValueError('入力記録や記事由来の自動資料は直接編集できません')
        src_title = (getattr(body, 'source_title', None) or getattr(body, 'headline', '') or '').strip()
        if not src_title:
            raise ValueError('資料名を入力してください')
        src_kind = (getattr(body, 'source_kind', None) or existing_kind or '参考資料').strip()
        if src_kind not in SOURCE_KINDS:
            raise ValueError('資料区分が不正です')
        _set_literal(g, node, 'タイトル', src_title)
        _set_literal(g, node, '資料区分', src_kind)
        if getattr(body, 'source_published', None) is not None:
            _set_literal(g, node, '発行時点', body.source_published)
        if getattr(body, 'source_description', None) is not None:
            _set_literal(g, node, '説明', body.source_description)
        if getattr(body, 'source_url', None) is not None:
            url = body.source_url.strip()
            g.remove((node, db.RITOU['外部リンク'], None))
            if url:
                parsed = urlsplit(url)
                if parsed.scheme not in {'http', 'https'} or not parsed.hostname:
                    raise ValueError('資料のURLはhttp://またはhttps://で入力してください')
                g.add((node, db.RITOU['外部リンク'], URIRef(url)))
        touched.add(node)
    else:
        # If editing an Evidence attached to a Result or DesignDecision, edit the parent and sync together.
        target_node = node
        if 'Evidence' in types:
            parent = g.value(node, db.RITOU['記述対象'])
            parent_types = {db.node_to_id(t) for t in g.objects(parent, RDF.type)} if parent else set()
            if 'DesignDecision' in parent_types or 'Result' in parent_types:
                target_node = parent
                types = parent_types

        content = (getattr(body, 'content', '') or '').strip()
        if not content:
            raise ValueError('記録する内容を入力してください')
        headline = (getattr(body, 'headline', '') or '').strip() or content.splitlines()[0][:60]
        period = (getattr(body, 'activity_period', '') or '').strip()

        if 'DesignDecision' in types:
            _set_literal(g, target_node, 'タイトル', headline)
            _set_literal(g, target_node, '概要', content)
            _set_literal(g, target_node, '説明', content)
            _set_literal(g, target_node, '契機理由', getattr(body, 'decision_trigger', '') or '')
            _set_literal(g, target_node, '活動時期', period)
            link_specs = [
                ('契機とする', getattr(body, 'trigger_ids', None), {'Condition', 'Result', 'Issue'}),
                ('見直し元', getattr(body, 'from_ids', None), {'Technology', 'Resource', 'Research'}),
                ('採用展開先', getattr(body, 'to_ids', None), {'Technology', 'Resource', 'Research'}),
            ]
            for predicate, ref_ids, allowed in link_specs:
                if ref_ids is None:
                    continue
                g.remove((target_node, db.RITOU[predicate], None))
                for ref_id in dict.fromkeys(str(v).strip().lstrip(':') for v in ref_ids if str(v).strip()):
                    ref_node = db.RITOU[ref_id]
                    ref_types = {db.node_to_id(t) for t in g.objects(ref_node, RDF.type)}
                    if not ref_types.intersection(allowed):
                        raise ValueError(f'{predicate}に指定された項目が見つからないか種類が一致しません')
                    g.add((target_node, db.RITOU[predicate], ref_node))
            touched.add(target_node)
            evidences = set(g.objects(target_node, db.RITOU['根拠記述'])) | set(g.subjects(db.RITOU['記述対象'], target_node))
            sync_evidences(evidences, headline=headline, content=content, period=period)
        elif 'Result' in types:
            kind_key = getattr(body, 'record_kind', None)
            kind_label = None
            if kind_key:
                if kind_key not in RESULT_KINDS:
                    raise ValueError('ラベルは実施実績・評価結果・失敗・未達・継続課題から選択してください')
                kind_label = KINDS[kind_key]
                _set_literal(g, target_node, '種別', kind_label)
            _set_literal(g, target_node, 'タイトル', headline)
            _set_literal(g, target_node, '概要', content)
            _set_literal(g, target_node, '説明', content)
            _set_literal(g, target_node, '活動時期', period)
            touched.add(target_node)
            evidences = set(g.objects(target_node, db.RITOU['根拠記述'])) | set(g.subjects(db.RITOU['記述対象'], target_node))
            sync_evidences(evidences, headline=headline, content=content, period=period, kind_label=kind_label)
        elif 'Evidence' in types:
            sync_evidences({target_node}, headline=headline, content=content, period=period)
        else:
            raise ValueError('この種類の項目はこのフォームから編集できません')

    for item in touched:
        db.validate_entity(g, item)
    db.save_graph(g)
    return {
        'entity_id': db.node_to_id(node),
        'activity_id': _find_parent_activity_id(g, node),
        'updated_at': now,
    }


@db.serialized_write
def delete_record(record_id: str):
    clean_id = record_id.strip().lstrip(':')
    if not clean_id:
        raise ValueError('削除対象の記録IDを指定してください')
    g = db.load_graph()
    node = db.RITOU[clean_id]
    types = {db.node_to_id(t) for t in g.objects(node, RDF.type)}
    if not types:
        raise ValueError('削除対象の記録が見つかりません')
    activity_id = _find_parent_activity_id(g, node)
    to_remove = set()
    candidate_self_sources = set()

    if 'Source' in types:
        if any(True for _ in g.subjects(db.RITOU['出典'], node)):
            raise ValueError('この資料を参照している研究ノートがあるため削除できません。先に該当の記録を削除してください')
        to_remove.add(node)
    elif 'DesignDecision' in types or 'Result' in types:
        to_remove.add(node)
        evidences = set(g.objects(node, db.RITOU['根拠記述'])) | set(g.subjects(db.RITOU['記述対象'], node))
        for ev in evidences:
            to_remove.add(ev)
            for src in g.objects(ev, db.RITOU['出典']):
                if str(g.value(src, db.RITOU['資料区分']) or '') == '入力記録':
                    candidate_self_sources.add(src)
    elif 'Evidence' in types:
        to_remove.add(node)
        for src in g.objects(node, db.RITOU['出典']):
            if str(g.value(src, db.RITOU['資料区分']) or '') == '入力記録':
                candidate_self_sources.add(src)
        parent = g.value(node, db.RITOU['記述対象'])
        if parent is not None:
            parent_types = {db.node_to_id(t) for t in g.objects(parent, RDF.type)}
            if parent_types & {'DesignDecision', 'Result'}:
                other_evs = (set(g.objects(parent, db.RITOU['根拠記述'])) | set(g.subjects(db.RITOU['記述対象'], parent))) - {node}
                if not other_evs:
                    to_remove.add(parent)
    else:
        raise ValueError('この種類の項目はこの操作で削除できません')

    affected = set()
    for target in list(to_remove):
        affected.update(g.subjects(None, target))
        g.remove((target, None, None))
        g.remove((None, None, target))
    for src in candidate_self_sources:
        if not any(True for _ in g.subjects(db.RITOU['出典'], src)):
            g.remove((src, None, None))
            g.remove((None, None, src))
    affected -= to_remove
    for subject in affected:
        if any(True for _ in g.triples((subject, RDF.type, None))):
            db.validate_entity(g, subject)
    db.save_graph(g)
    return {'deleted_id': clean_id, 'activity_id': activity_id}
