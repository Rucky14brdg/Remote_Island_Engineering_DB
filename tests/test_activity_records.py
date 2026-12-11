import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from rdflib import Literal, RDF

import activity_records
import rdf_manager as db
from app import app, ActivityInput, ActivityRecordInput
from portfolio import save_activity


class ActivityRecordTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.storage = patch.multiple(db, DATA_DIR=root, TTL_PATH=root / 'knowledge.ttl',
                                     WIKI_DIR=root / 'wiki', ARTICLES_DIR=root / 'articles')
        self.storage.start()
        db.ensure_dirs()
        db.upsert_entity_with_relations('担当者', 'User', attributes={'表示名': '担当者の名前'})
        self.activity = save_activity(ActivityInput(title='試験用の研究', goal='将来の目標'))

    def tearDown(self):
        self.storage.stop()
        self.tmp.cleanup()

    def save(self, **kwargs):
        return activity_records.save_record(ActivityRecordInput(**{
            'activity_id': self.activity, 'recorded_by': '担当者', 'content': '試験を進めた', **kwargs}))

    def test_progress_is_append_only_and_own_input_is_not_verified(self):
        first = self.save(confirmation='原資料確認済み', activity_period='2025年10月')
        second = self.save(content='次の試験を実施した')
        g = db.load_graph()
        root = db.RITOU[self.activity]
        for record in (first, second):
            evidence, source = db.RITOU[record['record_id']], db.RITOU[record['source_id']]
            self.assertIn((root, db.RITOU['根拠記述'], evidence), g)
            self.assertEqual('未確認', str(g.value(evidence, db.RITOU['確認状況'])))
            self.assertEqual('入力記録', str(g.value(source, db.RITOU['資料区分'])))
            self.assertIn((source, db.RITOU['作成者'], db.RITOU['担当者']), g)
            self.assertEqual(root, g.value(evidence, db.RITOU['記述対象']))
        self.assertNotEqual(first['record_id'], second['record_id'])
        self.assertFalse(list(g.objects(root, db.RITOU['実績を持つ'])))
        self.assertFalse(list(g.objects(root, db.RITOU['参照資料'])))
        self.assertTrue(list(g.objects(root, db.RITOU['目指す'])))

    def test_implementation_and_evaluation_are_distinct_with_exact_evidence(self):
        for kind, expected in [('implementation', '実施実績'), ('evaluation', '評価結果')]:
            saved = self.save(record_kind=kind, source_mode='new', source_title='報告書',
                              source_url='https://example.org/report', source_published='2024年12月',
                              source_locator='p.12 図3', confirmation='原資料確認済み', activity_period='2024年9月')
            g = db.load_graph()
            result, evidence, source = (db.RITOU[saved[key]] for key in ('result_id', 'record_id', 'source_id'))
            self.assertEqual(expected, str(g.value(result, db.RITOU['種別'])))
            self.assertEqual(result, g.value(evidence, db.RITOU['記述対象']))
            self.assertEqual(source, g.value(evidence, db.RITOU['出典']))
            self.assertEqual('p.12 図3', str(g.value(evidence, db.RITOU['該当箇所'])))
            self.assertEqual('2024年9月', str(g.value(evidence, db.RITOU['活動時期'])))
            self.assertEqual('2024年12月', str(g.value(source, db.RITOU['発行時点'])))
            self.assertIn((db.RITOU[self.activity], db.RITOU['実績を持つ'], result), g)
            self.assertIn((db.RITOU[self.activity], db.RITOU['参照資料'], source), g)
            self.assertTrue(g.value(evidence, db.RITOU['記録時点']))

    def test_source_only_and_reuse_dont_fabricate_claims_or_overwrite_metadata(self):
        saved = self.save(record_kind='source', content='', source_mode='new', source_title='先に登録する資料',
                          source_description='著者と発行元', recorded_by='')
        g = db.load_graph()
        self.assertFalse(list(g.subjects(RDF.type, db.RITOU.Evidence)))
        self.assertFalse(list(g.subjects(RDF.type, db.RITOU.Result)))
        source = db.RITOU[saved['source_id']]
        triples = set(g.triples((source, None, None)))
        self.save(source_mode='existing', source_id=saved['source_id'], source_locator='資料全体',
                  source_title='書き換えない')
        g = db.load_graph()
        self.assertEqual(triples, set(g.triples((source, None, None))))
        self.assertEqual(1, len(list(g.subjects(RDF.type, db.RITOU.Source))))

    def test_invalid_input_never_leaves_partial_records_or_sources(self):
        before = db.TTL_PATH.read_bytes()
        invalid = [dict(activity_id='不明'), dict(record_kind='other'), dict(content=' '),
                   dict(recorded_by=''), dict(recorded_by='不明'), dict(source_mode='other'),
                   dict(record_kind='source'), dict(source_mode='new', source_title=''),
                   dict(source_mode='new', source_title='資料', source_locator=''),
                   dict(source_mode='new', source_title='資料', source_locator='p.1', source_url='javascript:alert(1)'),
                   dict(source_mode='new', source_title='資料', source_locator='p.1', confirmation='確認したつもり'),
                   dict(source_mode='existing', source_id='不明', source_locator='資料全体')]
        for fields in invalid:
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                self.save(**fields)
            self.assertEqual(before, db.TTL_PATH.read_bytes())

    def test_api_returns_saved_record_and_rejects_invalid_request(self):
        async def run():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
                response = await client.post('/api/portfolio/activity-record', json={
                    'activity_id': self.activity, 'recorded_by': '担当者', 'content': 'APIから登録'})
                self.assertEqual(200, response.status_code, response.text)
                self.assertTrue(response.json()['record_id'])
                response = await client.post('/api/portfolio/activity-record', json={'activity_id': self.activity})
                self.assertEqual(400, response.status_code)
                self.assertEqual(200, (await client.get('/static/activity-records.js')).status_code)
        asyncio.run(run())

    def test_update_and_delete_structured_records_and_sources(self):
        # 1. DesignDecision をあとから編集して制約・見直し元・採用展開先を段階的に追加し、削除で根拠・自動入力資料も掃除する
        db.upsert_entity_with_relations('cond_slope', 'Condition', attributes={'タイトル': '急勾配道路'})
        db.upsert_entity_with_relations('tech_ground', 'Technology', attributes={'タイトル': '地面センサ'})
        db.upsert_entity_with_relations('tech_wall', 'Technology', attributes={'タイトル': '壁面センサ'})
        dec = self.save(
            record_kind='decision', headline='設置位置の見直し',
            content='地面から壁面へ変更した。', decision_trigger='道の真ん中に配線できない',
            activity_period='2026年12月',
        )
        res = self.save(
            record_kind='implementation', headline='初回試作',
            content='ブレッドボードで試作した。', source_mode='new',
            source_title='実験ノート1', source_locator='p.3', confirmation='原資料確認済み',
        )

        async def run():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
                # DesignDecision の段階的構造化（編集）
                upd = await client.put(f"/api/portfolio/activity-record/{dec['decision_id']}", json={
                    'headline': 'センサ設置位置を壁面へ変更',
                    'content': '車両通過センサを地面から壁面へ移設した。',
                    'decision_trigger': '道路中央への配線・給電が困難だったため',
                    'activity_period': '2026年12月4日',
                    'trigger_ids': ['cond_slope'],
                    'from_ids': ['tech_ground'],
                    'to_ids': ['tech_wall'],
                })
                self.assertEqual(200, upd.status_code, upd.text)
                g = db.load_graph()
                dnode = db.RITOU[dec['decision_id']]
                enode = db.RITOU[dec['record_id']]
                self.assertEqual('センサ設置位置を壁面へ変更', str(g.value(dnode, db.RITOU['タイトル'])))
                self.assertEqual('道路中央への配線・給電が困難だったため', str(g.value(dnode, db.RITOU['契機理由'])))
                self.assertIn((dnode, db.RITOU['契機とする'], db.RITOU['cond_slope']), g)
                self.assertIn((dnode, db.RITOU['見直し元'], db.RITOU['tech_ground']), g)
                self.assertIn((dnode, db.RITOU['採用展開先'], db.RITOU['tech_wall']), g)
                self.assertEqual('車両通過センサを地面から壁面へ移設した。', str(g.value(enode, db.RITOU['記述内容'])))

                # Result のラベル変更（実施実績→評価結果）と外部根拠の確認状況更新
                upd_res = await client.put(f"/api/portfolio/activity-record/{res['result_id']}", json={
                    'record_kind': 'evaluation',
                    'headline': '初回試作の評価',
                    'content': '検知率95%を確認した。',
                    'activity_period': '2026年12月5日',
                    'source_locator': 'p.4 表1',
                    'confirmation': '二次資料で確認',
                })
                self.assertEqual(200, upd_res.status_code, upd_res.text)
                g = db.load_graph()
                rnode = db.RITOU[res['result_id']]
                rev = db.RITOU[res['record_id']]
                self.assertEqual('評価結果', str(g.value(rnode, db.RITOU['種別'])))
                self.assertEqual('評価結果', str(g.value(rev, db.RITOU['記述区分'])))
                self.assertEqual('p.4 表1', str(g.value(rev, db.RITOU['該当箇所'])))
                self.assertEqual('二次資料で確認', str(g.value(rev, db.RITOU['確認状況'])))

                # 参照されている外部資料は編集可能だが削除は拒否される
                upd_src = await client.put(f"/api/portfolio/activity-record/{res['source_id']}", json={
                    'source_title': '実験ノート1（改訂版）',
                    'source_kind': '公式文書・報告書',
                    'source_published': '2026年12月',
                    'source_url': 'https://example.org/note1',
                })
                self.assertEqual(200, upd_src.status_code, upd_src.text)
                self.assertEqual('実験ノート1（改訂版）', str(db.load_graph().value(db.RITOU[res['source_id']], db.RITOU['タイトル'])))
                blocked_del = await client.delete(f"/api/portfolio/activity-record/{res['source_id']}")
                self.assertEqual(400, blocked_del.status_code)

                # DesignDecision 削除で紐づくEvidenceと自己入力Sourceも掃除される
                del_dec = await client.delete(f"/api/portfolio/activity-record/{dec['decision_id']}")
                self.assertEqual(200, del_dec.status_code, del_dec.text)
                self.assertEqual(self.activity, del_dec.json()['activity_id'])
                g = db.load_graph()
                self.assertNotIn((dnode, RDF.type, db.RITOU.DesignDecision), g)
                self.assertNotIn((enode, RDF.type, db.RITOU.Evidence), g)
                self.assertNotIn((db.RITOU[dec['source_id']], RDF.type, db.RITOU.Source), g)

                # Result 削除後は外部Sourceも参照ゼロになり削除できる
                del_res = await client.delete(f"/api/portfolio/activity-record/{res['result_id']}")
                self.assertEqual(200, del_res.status_code, del_res.text)
                del_src = await client.delete(f"/api/portfolio/activity-record/{res['source_id']}")
                self.assertEqual(200, del_src.status_code, del_src.text)
        asyncio.run(run())
