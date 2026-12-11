"""用途別フォームを既存のRDFモデルへ変換する。画面に述語の選択を要求しない。"""
from uuid import uuid4
from urllib.parse import quote
from rdflib import RDF, Graph, Literal, URIRef
import rdf_manager as db
import accounts


def _name(value):
    return value.strip().lstrip(':')


def _links(values):
    result = []
    for value in values:
        value = value.strip()
        if value and not value.startswith(('https://', 'http://')):
            raise ValueError('関連リンクは http:// または https:// で入力してください')
        if value and value not in result:
            result.append(value)
    return result


def _reference(g, name, cls):
    name = _name(name)
    if not name:
        raise ValueError('項目名を入力してください')
    # 自由に入力した名称の空白・記号を、RDFの識別子へそのまま流さない。
    local_id = name
    existing = next((s for s in g.subjects(RDF.type, None) if str(s) == db.BASE_URI + name), None)
    if existing is None:
        try:
            probe = Graph().parse(data=f'@prefix : <{db.BASE_URI}> . :{name} a :Resource .', format='turtle')
            valid = len(probe) == 1 and str(next(probe.subjects())) == db.BASE_URI + name
        except Exception:
            valid = False
        if not valid:
            local_id = 'named_' + quote(name, safe='').replace('.', '%2E')
    node = db.RITOU[local_id]
    types = set(g.objects(node, RDF.type))
    if types and db.RITOU[cls] not in types:
        raise ValueError(f'「{name}」は別の種類で登録されています。同名の項目を選び直してください')
    g.add((node, RDF.type, db.RITOU[cls]))
    if local_id != name and not list(g.objects(node, db.RITOU['タイトル'])):
        g.add((node, db.RITOU['タイトル'], Literal(name)))
    return node


def _literal(g, node, key, value):
    g.remove((node, db.RITOU[key], None))
    if value.strip():
        g.add((node, db.RITOU[key], Literal(value.strip())))


def _relationships(g, node, predicate, values, cls):
    g.remove((node, db.RITOU[predicate], None))
    for value in dict.fromkeys(_name(v) for v in values if v.strip()):
        g.add((node, db.RITOU[predicate], _reference(g, value, cls)))


def _external_links(g, node, values):
    g.remove((node, db.RITOU['外部リンク'], None))
    for value in _links(values):
        g.add((node, db.RITOU['外部リンク'], URIRef(value)))


def _validate_and_save(g, nodes, *, retyped_actors=None):
    for node in set(nodes):
        db.validate_entity(g, node)
    db.save_graph(g, retyped_actors=retyped_actors)


def _resolve_existing_actor(g, name):
    cleaned = _name(name)
    if not cleaned:
        return None
    direct = next((s for s in g.subjects(RDF.type, None) if str(s) == db.BASE_URI + cleaned), None)
    if direct is not None:
        return direct
    if '@' in cleaned:
        _, _, handle = cleaned.rpartition('@')
        handle_clean = handle.strip()
        handle_lower = handle_clean.lower()
        for person_id, login_id in accounts.person_login_ids().items():
            if login_id.lower() == handle_lower:
                node = db.RITOU[person_id]
                if (node, RDF.type, db.RITOU.User) in g:
                    return node
        by_id = next((s for s in g.subjects(RDF.type, None) if str(s) == db.BASE_URI + handle_clean), None)
        if by_id is not None:
            return by_id
    encoded = db.RITOU['named_' + quote(cleaned, safe='').replace('.', '%2E')]
    if any(g.objects(encoded, RDF.type)):
        return encoded
    return None


@db.serialized_write
def save_profile(body):
    g = db.load_graph()
    node = _reference(g, body.entity_id, 'User')
    if not db.can_manage_organizations.get():
        display_name = str(g.value(node, db.RITOU['表示名']) or db.node_to_id(node))
        if body.display_name is not None and body.display_name.strip() not in {'', display_name}:
            db.require_organization_admin()
    elif body.display_name is not None:
        _literal(g, node, '表示名', body.display_name)
    for key, value in [('肩書', body.headline), ('概要', body.summary),
                       ('研究キーワード', '\n'.join(body.keywords))]:
        _literal(g, node, key, value)
    for key, tags in [('基本情報タグ', body.basic_tags), ('固定基本情報タグ', body.fixed_basic_tags)]:
        if tags is not None:
            values = dict.fromkeys(tag.strip() for tag in tags if tag.strip())
            _literal(g, node, key, '\n'.join(values))
    if body.affiliations is not None:
        _relationships(g, node, '所属する', body.affiliations, 'Laboratory')
    preference = db.RITOU['活動を表示する所属組織']
    memberships = set(g.objects(node, db.RITOU['所属する']))
    if body.organization_project_ids is not None:
        selected = {db.RITOU[_name(value)] for value in body.organization_project_ids}
        if not selected <= memberships or any((org, RDF.type, db.RITOU.Laboratory) not in g for org in selected):
            raise ValueError('研究・活動の表示対象には現在の所属組織を選択してください')
        g.remove((node, preference, None))
        for org in selected:
            g.add((node, preference, org))
    elif body.affiliations is not None:
        for org in set(g.objects(node, preference)) - memberships:
            g.remove((node, preference, org))
    if body.statuses is not None:
        _relationships(g, node, 'である', body.statuses, 'Status')
    _external_links(g, node, body.external_links)
    saved_id = db.node_to_id(node)
    db.check_wiki_permissions(saved_id, profile_subject=node)
    db.validate_entity(g, node)
    db.save_graph(g, profile_subject=node)
    db.save_wiki_content(saved_id, body.description, profile_subject=node)
    return saved_id


@db.serialized_write
def save_organization(body, *, promote_from_group=False):
    db.require_organization_admin()
    if not body.name.strip():
        raise ValueError('組織名を入力してください')
    g = db.load_graph()
    existing = set(g.subjects(RDF.type, db.RITOU.Laboratory))
    clean_name = _name(body.name)
    promote = bool(promote_from_group or getattr(body, 'promote_from_group', False))
    if not body.entity_id:
        for org in existing:
            org_title = str(g.value(org, db.RITOU['タイトル']) or db.node_to_id(org)).strip()
            if db.node_to_id(org) == clean_name or org_title == clean_name:
                raise ValueError('同名の組織が登録済みです。組織一覧から編集してください')
        existing_any = next((s for s in g.subjects(RDF.type, None) if str(s) == db.BASE_URI + clean_name), None)
        if existing_any is None:
            encoded = db.RITOU['named_' + quote(clean_name, safe='').replace('.', '%2E')]
            if any(g.objects(encoded, RDF.type)):
                existing_any = encoded
        target_id = 'org_' + uuid4().hex[:16] if existing_any is not None else clean_name
        node = _reference(g, target_id, 'Laboratory')
    elif promote:
        node = db.RITOU[_name(body.entity_id)]
        if (node, RDF.type, db.RITOU.ActorGroup) not in g:
            raise ValueError('昇格対象のチーム・集団が見つかりません')
        for org in existing:
            if org == node:
                continue
            org_title = str(g.value(org, db.RITOU['タイトル']) or db.node_to_id(org)).strip()
            if db.node_to_id(org) == clean_name or org_title == clean_name:
                raise ValueError('同名の組織がすでに登録されています')
        g.remove((node, RDF.type, db.RITOU.ActorGroup))
        g.add((node, RDF.type, db.RITOU.Laboratory))
    else:
        node = _reference(g, body.entity_id, 'Laboratory')
    _literal(g, node, 'タイトル', body.name)
    _literal(g, node, '概要', body.summary)
    if body.affiliations is not None:
        _relationships(g, node, '所属する', body.affiliations, 'Laboratory')
    _external_links(g, node, body.external_links)
    touched = [node]
    for ids, cls in ((body.member_ids, db.RITOU.User),
                     (body.child_organization_ids, db.RITOU.Laboratory)):
        if ids is None:
            continue
        membership = db.RITOU['所属する']
        desired = {db.RITOU[_name(value)] for value in ids}
        if any((item, RDF.type, cls) not in g for item in desired):
            raise ValueError('登録済みの人物・組織を選択してください')
        current = {item for item in g.subjects(membership, node)
                   if (item, RDF.type, cls) in g}
        for item in current - desired:
            g.remove((item, membership, node))
        for item in desired - current:
            g.add((item, membership, node))
        touched.extend(current ^ desired)
    _validate_and_save(g, touched)
    saved_id = db.node_to_id(node)
    db.save_wiki_content(saved_id, body.description)
    return saved_id


@db.serialized_write
def save_activity(body):
    if not body.title.strip():
        raise ValueError('研究・活動の名称を入力してください')
    g = db.load_graph()
    # 名称を変更しても、識別子と既存の関係を維持する。
    activity_id = _name(body.entity_id) if body.entity_id else 'research_' + uuid4().hex[:16]
    existing = set(g.subjects(RDF.type, db.RITOU.Research))
    node = _reference(g, activity_id, 'Research')
    is_new = node not in existing
    if body.status is not None or is_new:
        _literal(g, node, '進行状況', body.status or '進行中')
    for key, value in [('タイトル', body.title), ('概要', body.summary), ('実施時期', body.period)]:
        _literal(g, node, key, value)
    for key, attr in [('支える暮らし', 'livelihood'), ('当事者', 'stakeholders'), ('達成基準', 'criteria')]:
        val = getattr(body, attr, None)
        if val is not None:
            _literal(g, node, key, val)
    for predicate, values, cls in [('対象とする', body.targets, 'Target'),
                                    ('解決を試みる', body.issues, 'Issue'),
                                    ('用いる', body.technologies, 'Technology'),
                                    ('活用する', body.resources, 'Resource')]:
        _relationships(g, node, predicate, values, cls)
    if getattr(body, 'conditions', None) is not None:
        _relationships(g, node, '直面する制約', body.conditions, 'Condition')
    # 従来の技術利用を、新しい述語へ置き換える（他の関係は保持）。
    for value in list(g.objects(node, db.RITOU['扱う'])):
        if (value, RDF.type, db.RITOU.Technology) in g:
            g.remove((node, db.RITOU['扱う'], value))
    _external_links(g, node, body.external_links)
    touched = [node]
    # 他の登録経路の目標を消さず、このフォームで管理する目標だけを更新。
    goal = db.RITOU[activity_id + '_portfolio_goal']
    if body.goal.strip():
        g.add((goal, RDF.type, db.RITOU.Goal))
        _literal(g, goal, '概要', body.goal)
        g.add((node, db.RITOU['目指す'], goal))
        touched.append(goal)
    else:
        g.remove((node, db.RITOU['目指す'], goal))
        # 根拠等から参照される可能性があるので目標自体は削除しない。

    # 省略時は既存の参加者を保持する。画面は読み込んだ参加者一覧を送る。
    created_actor_ids = []
    retyped_actors = set()
    linked_nodes, current_owner = accounts.profile_ownership(db.profile_session.get())
    is_admin = db.can_manage_organizations.get()
    actor_class_uris = (db.RITOU.User, db.RITOU.Laboratory, db.RITOU.ActorGroup)
    if body.participants is not None:
        desired = {}
        for participant in body.participants:
            if participant.actor_class not in {'User', 'Laboratory', 'ActorGroup'}:
                raise ValueError('メンバーの種類が不正です')
            name = _name(participant.name)
            if not participant.role.strip():
                raise ValueError('メンバーの役割を入力してください')
            new_person_id = getattr(participant, 'new_person_id', None)
            if new_person_id:
                if participant.actor_class != 'User' or not name or len(name) > 100:
                    raise ValueError('新しい人物の氏名を100文字以内で入力してください')
                actor = db.RITOU[new_person_id]
                if any(g.predicate_objects(actor)):
                    if ((actor, RDF.type, db.RITOU.User) not in g
                            or g.value(actor, db.RITOU['表示名']) != Literal(name)):
                        raise ValueError('追加する人物の識別子がすでに使われています')
                else:
                    g.add((actor, RDF.type, db.RITOU.User))
                    _literal(g, actor, '表示名', name)
                    created_actor_ids.append(new_person_id)
            else:
                existing_actor = _resolve_existing_actor(g, name)
                existing_types = set(g.objects(existing_actor, RDF.type)) if existing_actor is not None else set()
                existing_actor_cls = next((t for t in actor_class_uris if t in existing_types), None)
                if existing_actor is not None and existing_actor_cls is not None:
                    actor = existing_actor
                    current_cls = db.node_to_id(existing_actor_cls)
                    if participant.actor_class != current_cls:
                        if actor in linked_nodes:
                            raise ValueError('ID連携済みの確定個人の種類は変更できません')
                        if current_cls == 'Laboratory' or participant.actor_class == 'Laboratory':
                            if not is_admin:
                                raise db.OrganizationPermissionError(db.ADMIN_REQUIRED)
                        creator_id = accounts.actor_creator(db.node_to_id(actor))
                        is_creator = current_owner is not None and db.node_to_id(current_owner) == creator_id
                        if not (is_admin or is_creator):
                            raise ValueError(f'「{name}」はすでに登録されているため、種類（個人・組織・集団）は変更できません')
                        g.remove((actor, RDF.type, existing_actor_cls))
                        g.add((actor, RDF.type, db.RITOU[participant.actor_class]))
                        retyped_actors.add(actor)
                else:
                    actor = _reference(g, name, participant.actor_class)
                    created_actor_ids.append(db.node_to_id(actor))
            actor_id = db.node_to_id(actor)
            if actor_id in desired:
                raise ValueError('同じメンバーは一つの行にまとめてください')
            desired[actor_id] = (actor, participant.role.strip())
            touched.append(actor)
        existing = list(g.subjects(db.RITOU['活動'], node))
        by_actor = {}
        for record in existing:
            actor = g.value(record, db.RITOU['主体'])
            if actor:
                by_actor.setdefault(db.node_to_id(actor), []).append(record)
        # 除外した参加者について、活動との関連だけを解除する。根拠記述の
        # 付いた参加記録は履歴として残し、別活動の役割へ影響させない。
        for name, records in by_actor.items():
            if name not in desired:
                if any(list(g.subjects(db.RITOU['記述対象'], record)) for record in records):
                    raise ValueError(f'「{name}」の役割には根拠記録があります。詳細編集で確認してください')
                for record in records:
                    g.remove((record, None, None))
                    g.remove((None, db.RITOU['参加関係'], record))
        for name, (actor, role) in desired.items():
            records = by_actor.get(name, [])
            # 複数の既存役割をひとまとめに上書きしない。
            if len(records) > 1:
                old_roles = '・'.join(dict.fromkeys(str(v) for rec in records for v in g.objects(rec, db.RITOU['役割'])))
                if role != old_roles:
                    raise ValueError(f'「{name}」には複数の役割記録があります。詳細編集で確認してください')
                continue
            record = records[0] if records else db.RITOU['participation_' + uuid4().hex[:16]]
            g.add((record, RDF.type, db.RITOU.Participation))
            g.set((record, db.RITOU['主体'], actor))
            g.set((record, db.RITOU['活動'], node))
            _literal(g, record, '役割', role)
            g.add((node, db.RITOU['参加関係'], record))
            touched.append(record)
        # 従来の担当関係も一覧に含め、除外したものだけを解除。
        for predicate in ['担当する', '扱う']:
            for actor in list(g.subjects(db.RITOU[predicate], node)):
                if db.node_to_id(actor) not in desired:
                    g.remove((actor, db.RITOU[predicate], node))
    db.check_wiki_permissions(activity_id)
    _validate_and_save(g, touched, retyped_actors=retyped_actors)
    if created_actor_ids:
        creator_id = db.node_to_id(current_owner) if current_owner else db.ADMIN_ENTITY_ID
        for created_id in dict.fromkeys(created_actor_ids):
            accounts.record_actor_creator(created_id, creator_id)
    db.save_wiki_content(activity_id, body.description)
    return activity_id


@db.serialized_write
def save_condition(body):
    if not body.title.strip():
        raise ValueError('地域条件・制約の名称を入力してください')
    g = db.load_graph()
    condition_id = _name(body.entity_id) if body.entity_id else ''
    node = _reference(g, condition_id or body.title, 'Condition')
    _literal(g, node, 'タイトル', body.title)
    _literal(g, node, '概要', body.summary)
    _literal(g, node, '条件種別', body.condition_type)
    if body.resources is not None:
        _relationships(g, node, '資源側面', body.resources, 'Resource')
    saved_id = db.node_to_id(node)
    db.check_wiki_permissions(saved_id)
    _validate_and_save(g, [node])
    if body.description is not None:
        db.save_wiki_content(saved_id, body.description)
    return saved_id
