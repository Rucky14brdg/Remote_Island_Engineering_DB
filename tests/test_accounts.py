import sqlite3
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from rdflib import RDF

import accounts
import rdf_manager as db
from app import app


class AccountTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.enterContext(patch.multiple(db, DATA_DIR=root, TTL_PATH=root / 'knowledge.ttl',
                                         WIKI_DIR=root / 'wiki', ARTICLES_DIR=root / 'articles'))
        self.headers = {'X-Ritou-Account': '1'}
        token = 'a' * 32
        self.enterContext(patch.dict('os.environ', RITOU_ADMIN_TOKEN=token))
        self.admin_headers = self.headers | {'Authorization': 'Bearer ' + token}
        self.client = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url='https://testserver', headers=self.headers))
        self.guest = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url='https://testserver', headers=self.headers))

    async def register(self, client, login_id):
        data = {'login_id': login_id, 'password': '1234ABCDabcd'}
        response = await client.post('/api/account/register', json=data)
        self.assertEqual(200, response.status_code, response.text)
        self.assertIn('HttpOnly', response.headers['Set-Cookie'])
        self.assertIn('Secure', response.headers['Set-Cookie'])
        duplicate = await self.guest.post('/api/account/register', json=data | {'login_id': login_id.upper()})
        self.assertEqual(409, duplicate.status_code)

    async def test_lan_http_allows_account_registration_and_login(self):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, client=('192.168.10.20', 51000)),
            base_url='http://192.168.10.10:8000',
        ) as client:
            credentials = {'login_id': 'i22003', 'password': '1234ABCDabcd'}
            blocked = await client.post('/api/account/register', json=credentials)
            self.assertEqual(403, blocked.status_code)
            client.headers.update(self.headers)
            created = await client.post('/api/account/register', json=credentials)
            self.assertEqual(200, created.status_code, created.text)
            self.assertNotIn('Secure', created.headers['Set-Cookie'])
            self.assertEqual(200, (await client.post('/api/account/logout')).status_code)
            self.assertEqual(200, (await client.post('/api/account/login', json=credentials)).status_code)
            account = (await client.get('/api/account')).json()['account']
            self.assertEqual('i22003', account['login_id'])

    async def test_new_password_requires_twelve_characters_and_three_categories(self):
        for password in ('1234ABCDabc', '12345678ABCD', '123456789012'):
            for endpoint, body, headers in (
                ('register', {'login_id': 'i22003', 'password': password}, self.headers),
                ('setup-ishibashi', {'password': password}, self.admin_headers),
            ):
                with self.subTest(endpoint=endpoint, password=password):
                    response = await self.client.post('/api/account/' + endpoint, json=body, headers=headers)
                    self.assertEqual(400, response.status_code, response.text)
                    self.assertIn('うち3種類以上', response.json()['detail'])
        await self.register(self.client, 'i22003')

    async def test_only_admin_can_set_up_reserved_login(self):
        self.assertTrue((await self.guest.get('/api/account')).json()['ishibashi_setup_required'])
        password = {'password': '1234ABCDabcd'}
        credentials = password | {'login_id': 'I22002'}
        self.assertEqual(409, (await self.client.post('/api/account/register', json=credentials)).status_code)
        self.assertEqual(403, (await self.client.post('/api/account/setup-ishibashi', json=password)).status_code)
        response = await self.guest.post('/api/account/setup-ishibashi', json=password, headers=self.admin_headers)
        self.assertEqual(200, response.status_code, response.text)
        self.assertFalse((await self.guest.get('/api/account')).json()['ishibashi_setup_required'])
        response = await self.guest.post('/api/account/setup-ishibashi', json=password, headers=self.admin_headers)
        self.assertEqual(409, response.status_code)
        self.assertEqual(200, (await self.client.post('/api/account/login', json=credentials)).status_code)
        account = (await self.client.get('/api/account')).json()['account']
        self.assertEqual('i22002', account['login_id'])
        self.assertEqual(db.ADMIN_ENTITY_ID, account['person_id'])
        self.assertTrue(account['is_admin'])
        edit = await self.client.post('/api/portfolio/profile', json={
            'entity_id': db.ADMIN_ENTITY_ID, 'summary': '自己紹介'
        })
        self.assertEqual(200, edit.status_code, edit.text)
        # 管理者アカウント（i22002）のセッションはトークンなしで管理者エンドポイントを利用でき、未ログインや一般アカウントは403
        self.assertEqual(200, (await self.client.get('/api/account/claims')).status_code)
        self.assertTrue((await self.client.get('/api/permissions')).json()['organization_admin'])
        self.assertEqual(403, (await self.guest.get('/api/account/claims')).status_code)
        # Cookieによる管理者変更リクエストでもCSRFヘッダ（X-Ritou-Account: 1）が無い場合は403で拒否される
        no_csrf = await self.client.post('/api/portfolio/organization', json={'name': '無ヘッダ組織'}, headers={'X-Ritou-Account': ''})
        self.assertEqual(403, no_csrf.status_code)

    async def test_legacy_email_session_is_revoked_and_profile_can_be_claimed_again(self):
        db.upsert_entity_with_relations('tanaka', 'User')
        with sqlite3.connect(db.DATA_DIR / 'accounts.sqlite3') as connection:
            connection.executescript("""
                CREATE TABLE accounts (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL,
                    salt TEXT NOT NULL, password_hash TEXT NOT NULL, person_id TEXT UNIQUE);
                CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL, expires INTEGER NOT NULL);
                INSERT INTO accounts VALUES (1, 'old@example.org', 'salt', 'hash', 'tanaka');
            """)
            connection.execute('INSERT INTO sessions VALUES (?, 1, ?)',
                               (accounts.digest('legacy-cookie'), int(time.time()) + 600))
        self.client.cookies.set(accounts.COOKIE, 'legacy-cookie')
        self.assertIsNone((await self.client.get('/api/account')).json()['account'])
        self.client.cookies.clear()
        self.assertEqual(404, (await self.client.post('/api/account/code', json={})).status_code)

        await self.register(self.client, 'tanaka')
        claim = await self.client.post('/api/account/claim', json={'person_id': 'tanaka'})
        self.assertEqual(200, claim.status_code, claim.text)
        pending = (await self.guest.get('/api/account/claims', headers=self.admin_headers)).json()[0]
        self.assertEqual('tanaka', pending['login_id'])
        approved = await self.guest.post('/api/account/claims/' + pending['id'] + '/approve', headers=self.admin_headers)
        self.assertEqual(200, approved.status_code, approved.text)
        self.assertEqual('tanaka', (await self.client.get('/api/account')).json()['account']['person_id'])

    async def test_pending_claim_preserves_links_and_only_approved_owner_can_edit(self):
        for identifier in ('tanaka_a', 'tanaka_b'):
            db.upsert_entity_with_relations(identifier, 'User', attributes={'表示名': '田中 太郎', '肩書': '学生'})
        person = db.RITOU.tanaka_a
        graph = db.load_graph()
        graph.add((db.RITOU.article, RDF.type, db.RITOU.Article))
        graph.add((db.RITOU.article, db.RITOU['作成者'], person))
        db.save_graph(graph)

        await self.register(self.client, 'tanaka')
        candidates = (await self.client.get('/api/account/people', params={'q': '田中太郎'})).json()
        self.assertEqual(['tanaka_a', 'tanaka_b'], [person['id'] for person in candidates])
        self.assertEqual('学生', candidates[0]['headline'])
        self.assertNotIn('records', candidates[0])
        self.assertEqual([], (await self.client.get('/api/account/people', params={'q': 'tanaka_a'})).json())
        claim = {'person_id': 'tanaka_a'}
        result = await self.client.post('/api/account/claim', json=claim)
        self.assertEqual(200, result.status_code, result.text)
        self.assertEqual(403, (await self.client.get('/api/account/claims')).status_code)
        self.assertIsNone((await self.client.get('/api/account')).json()['account']['person_id'])

        pending = (await self.guest.get('/api/account/claims', headers=self.admin_headers)).json()
        review = '/api/account/claims/' + pending[0]['id'] + '/approve'
        self.assertEqual(403, (await self.client.post(review)).status_code)
        self.assertEqual(200, (await self.guest.post(review, headers=self.admin_headers)).status_code)
        self.assertEqual('tanaka_a', (await self.client.get('/api/account')).json()['account']['person_id'])
        self.assertIn((db.RITOU.article, db.RITOU['作成者'], person), db.load_graph())

        edit = {'entity_id': 'tanaka_a', 'summary': '自己紹介'}
        self.assertEqual(403, (await self.guest.post('/api/portfolio/profile', json=edit)).status_code)
        self.assertEqual(200, (await self.client.post('/api/portfolio/profile', json=edit)).status_code)
        self.assertEqual(200, (await self.client.post('/api/account/logout')).status_code)
        self.assertEqual(403, (await self.client.post('/api/portfolio/profile', json=edit | {'summary': ''})).status_code)
        self.assertEqual(200, (await self.client.post('/api/account/login', json={
            'login_id': 'tanaka', 'password': '1234ABCDabcd'
        })).status_code)
        self.assertEqual('tanaka_a', (await self.client.get('/api/account')).json()['account']['person_id'])

    async def test_new_profile_claim_creates_a_distinct_person_after_approval(self):
        db.upsert_entity_with_relations('known_tanaka', 'User', attributes={'表示名': '田中 太郎'})
        await self.register(self.client, 'other')
        requested = await self.client.post('/api/account/claim', json={
            'name': '田中 太郎'
        })
        self.assertEqual(200, requested.status_code, requested.text)
        before = set(db.load_graph().subjects(RDF.type, db.RITOU.User))
        self.assertEqual({db.RITOU.known_tanaka, db.RITOU[db.ADMIN_ENTITY_ID]}, before)
        account = (await self.client.get('/api/account')).json()['account']
        review = '/api/account/claims/' + account['claim']['id'] + '/approve'
        approved = await self.guest.post(review, headers=self.admin_headers)
        self.assertEqual(200, approved.status_code, approved.text)
        linked = (await self.client.get('/api/account')).json()['account']['person_id']
        self.assertNotEqual('known_tanaka', linked)
        graph = db.load_graph()
        self.assertEqual('田中 太郎', str(graph.value(db.RITOU[linked], db.RITOU['表示名'])))

    async def test_same_name_can_be_entered_twice_with_stable_ids(self):
        people = ['person_' + value * 32 for value in 'ab']
        activity = {'entity_id': 'research_test', 'title': '研究', 'participants': [
            {'name': '田中 太郎', 'new_person_id': person, 'role': '担当'} for person in people
        ]}
        for _ in range(2):
            result = await self.client.post('/api/portfolio/activity', json=activity)
            self.assertEqual(200, result.status_code, result.text)
        graph = db.load_graph()
        self.assertEqual({db.RITOU[person] for person in people},
                         set(graph.subjects(RDF.type, db.RITOU.User)) - {db.RITOU[db.ADMIN_ENTITY_ID]})

    async def test_member_class_editing_is_limited_to_creator_and_blocks_linked_users(self):
        # 1. 石橋治樹（i22002）と中坂莉菜（i22023）の連携アカウントを用意し、作成者不明の既存人物「バトボルド」を置く
        db.upsert_entity_with_relations('バトボルド', 'User')
        db.upsert_entity_with_relations('中坂莉菜', 'User', attributes={'表示名': '中坂莉菜'})
        password = {'password': '1234ABCDabcd'}
        self.assertEqual(200, (await self.guest.post(
            '/api/account/setup-ishibashi', json=password, headers=self.admin_headers
        )).status_code)
        self.assertEqual(200, (await self.client.post(
            '/api/account/login', json=password | {'login_id': 'i22002'}
        )).status_code)
        await self.register(self.guest, 'i22023')
        self.assertEqual(200, (await self.guest.post('/api/account/claim', json={'person_id': '中坂莉菜'})).status_code)
        pending = (await self.client.get('/api/account/claims', headers=self.admin_headers)).json()[0]
        self.assertEqual(200, (await self.client.post(
            '/api/account/claims/' + pending['id'] + '/approve', headers=self.admin_headers
        )).status_code)

        # 作成者不明の既存人物は既定で石橋治樹に紐づく
        data_payload = (await self.guest.get('/api/data')).json()
        by_id = {e['id']: e for e in data_payload['entities']}
        self.assertEqual('石橋治樹', by_id['バトボルド']['created_by'])
        self.assertEqual('i22002', by_id['石橋治樹']['login_id'])
        self.assertEqual('i22023', by_id['中坂莉菜']['login_id'])

        # 2. 中坂莉菜が既存の「バトボルド（個人）」をそのまま選択するのは成功するが、組織や集団への変更は拒否される
        ok = await self.guest.post('/api/portfolio/activity', json={
            'title': '活動A', 'participants': [
                {'name': 'バトボルド', 'actor_class': 'User', 'role': '主体'},
                {'name': '石橋治樹@i22002', 'actor_class': 'User', 'role': '協力'},
            ]
        })
        self.assertEqual(200, ok.status_code, ok.text)
        aid = ok.json()['entity_id']
        for wrong_cls, expected_code in (('Laboratory', 403), ('ActorGroup', 400)):
            denied = await self.guest.post('/api/portfolio/activity', json={
                'entity_id': aid, 'title': '活動A',
                'participants': [{'name': 'バトボルド', 'actor_class': wrong_cls, 'role': '主体'}]
            })
            self.assertEqual(expected_code, denied.status_code, denied.text)
        # 確定個人（中坂莉菜@i22023）は管理者であっても種別変更不可
        linked_denied = await self.client.post('/api/portfolio/activity', json={
            'entity_id': aid, 'title': '活動A',
            'participants': [{'name': '中坂莉菜', 'actor_class': 'ActorGroup', 'role': '主体'}]
        }, headers=self.admin_headers)
        self.assertEqual(400, linked_denied.status_code, linked_denied.text)

        # 3. 中坂莉菜が新しく追加した未連携項目は、中坂莉菜本人だけが個人⇔集団を編集でき、他の一般ユーザーは変更できない
        added = await self.guest.post('/api/portfolio/activity', json={
            'entity_id': aid, 'title': '活動A',
            'participants': [{'name': '地域チーム', 'actor_class': 'User', 'role': '協力'}]
        })
        self.assertEqual(200, added.status_code, added.text)
        self.assertEqual('中坂莉菜', accounts.actor_creator('地域チーム'))
        creator_edit = await self.guest.post('/api/portfolio/activity', json={
            'entity_id': aid, 'title': '活動A',
            'participants': [{'name': '地域チーム', 'actor_class': 'ActorGroup', 'role': '協力'}]
        })
        self.assertEqual(200, creator_edit.status_code, creator_edit.text)
        self.assertIn((db.RITOU['地域チーム'], RDF.type, db.RITOU.ActorGroup), db.load_graph())
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url='https://testserver', headers=self.headers
        ) as third_user:
            await self.register(third_user, 'i22099')
            other_denied = await third_user.post('/api/portfolio/activity', json={
                'entity_id': aid, 'title': '活動A',
                'participants': [{'name': '地域チーム', 'actor_class': 'User', 'role': '協力'}]
            })
            self.assertEqual(400, other_denied.status_code, other_denied.text)

        # 4. 作成者不明→石橋治樹（管理者）に帰属した「バトボルド」は、石橋治樹のログインセッションで個人→集団へ変更可能
        ishibashi_edit = await self.client.post('/api/portfolio/activity', json={
            'entity_id': aid, 'title': '活動A',
            'participants': [{'name': 'バトボルド', 'actor_class': 'ActorGroup', 'role': '主体'}]
        })
        self.assertEqual(200, ishibashi_edit.status_code, ishibashi_edit.text)
        self.assertIn((db.RITOU['バトボルド'], RDF.type, db.RITOU.ActorGroup), db.load_graph())

    async def test_organization_approval_request_lifecycle_and_target_coexistence(self):
        # 同名の地域・現場（Target）が既に存在しても、組織追加リクエスト→管理者承認で別IDのLaboratoryとして共存できる
        db.upsert_entity_with_relations('弓削保育所', 'Target')
        await self.register(self.client, 'i22023')
        # 未ログインは申請不可（401）
        anon = await self.guest.post('/api/organization-requests', json={'name': '弓削保育所'})
        self.assertEqual(401, anon.status_code)
        # ログイン済み一般ユーザーが追加申請を送る
        created = await self.client.post('/api/organization-requests', json={
            'name': '弓削保育所', 'summary': '弓削地区の保育所', 'note': '研究の協力先として追加したい'
        })
        self.assertEqual(200, created.status_code, created.text)
        req_id = created.json()['request']['id']
        # 自分の申請一覧で確認でき、管理者一覧は非管理者には403
        mine = (await self.client.get('/api/organization-requests/mine')).json()
        self.assertEqual([req_id], [r['id'] for r in mine])
        self.assertEqual(403, (await self.client.get('/api/organization-requests')).status_code)
        self.assertEqual(403, (await self.client.post(f'/api/organization-requests/{req_id}/approve')).status_code)
        # 管理者が一覧を取得して承認すると、Target「弓削保育所」を壊さず新しいLaboratoryが登録される
        pending = (await self.guest.get('/api/organization-requests', headers=self.admin_headers)).json()
        self.assertEqual(1, len(pending))
        self.assertEqual('create', pending[0]['action'])
        approved = await self.guest.post(f'/api/organization-requests/{req_id}/approve', headers=self.admin_headers)
        self.assertEqual(200, approved.status_code, approved.text)
        org_id = approved.json()['entity_id']
        self.assertNotEqual('弓削保育所', org_id)
        g = db.load_graph()
        self.assertIn((db.RITOU['弓削保育所'], RDF.type, db.RITOU.Target), g)
        self.assertIn((db.RITOU[org_id], RDF.type, db.RITOU.Laboratory), g)
        self.assertEqual('弓削保育所', str(g.value(db.RITOU[org_id], db.RITOU['タイトル'])))

        # 既存組織に対する編集リクエスト→却下するとRDFは変化しない
        edit_req = await self.client.post('/api/organization-requests', json={
            'entity_id': org_id, 'name': '弓削保育所（変更案）', 'summary': '変更概要', 'note': '名称更新'
        })
        self.assertEqual(200, edit_req.status_code, edit_req.text)
        edit_id = edit_req.json()['request']['id']
        rejected = await self.guest.post(f'/api/organization-requests/{edit_id}/reject', headers=self.admin_headers)
        self.assertEqual(200, rejected.status_code)
        self.assertEqual('弓削保育所', str(db.load_graph().value(db.RITOU[org_id], db.RITOU['タイトル'])))
        self.assertEqual([], (await self.guest.get('/api/organization-requests', headers=self.admin_headers)).json())

        # チーム・集団（ActorGroup）から組織（公認）への昇格リクエスト→承認でID・参加記録を保持したままLaboratoryへ昇格
        db.upsert_entity_with_relations('マイコン部', 'Laboratory')
        act_res = await self.client.post('/api/portfolio/activity', json={
            'title': 'プロコン2026応募作品',
            'participants': [{'name': 'プロコン2026自由部門', 'actor_class': 'ActorGroup', 'role': '開発チーム'}],
        })
        self.assertEqual(200, act_res.status_code, act_res.text)
        aid = act_res.json()['entity_id']
        promote_req = await self.client.post('/api/organization-requests', json={
            'entity_id': 'プロコン2026自由部門',
            'name': 'プロコン2026自由部門',
            'summary': 'マイコン部内の自由部門チーム',
            'affiliations': ['マイコン部'],
            'note': '継続的な公認チームへ昇格したい',
        })
        self.assertEqual(200, promote_req.status_code, promote_req.text)
        self.assertEqual('promote', promote_req.json()['request']['action'])
        promote_id = promote_req.json()['request']['id']
        promoted = await self.guest.post(f'/api/organization-requests/{promote_id}/approve', headers=self.admin_headers)
        self.assertEqual(200, promoted.status_code, promoted.text)
        self.assertEqual('プロコン2026自由部門', promoted.json()['entity_id'])
        g = db.load_graph()
        node = db.RITOU['プロコン2026自由部門']
        self.assertIn((node, RDF.type, db.RITOU.Laboratory), g)
        self.assertNotIn((node, RDF.type, db.RITOU.ActorGroup), g)
        self.assertIn((node, db.RITOU['所属する'], db.RITOU['マイコン部']), g)
        # 既存の参加記録はそのまま維持されている
        self.assertTrue(any(
            (rec, db.RITOU['活動'], db.RITOU[aid]) in g
            for rec in g.subjects(db.RITOU['主体'], node)
        ))
