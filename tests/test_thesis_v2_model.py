import asyncio
import shutil
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

import activity_records
import app as web_app
import issues
import knowledge_search
import portfolio
import rdf_manager


class ThesisV2ModelTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.orig = (
            rdf_manager.DATA_DIR,
            rdf_manager.TTL_PATH,
            rdf_manager.ARTICLES_DIR,
            rdf_manager.WIKI_DIR,
        )
        rdf_manager.DATA_DIR = self.tmp
        rdf_manager.TTL_PATH = self.tmp / "knowledge.ttl"
        rdf_manager.ARTICLES_DIR = self.tmp / "articles"
        rdf_manager.WIKI_DIR = self.tmp / "wiki"
        rdf_manager.ensure_dirs()
        self.client = TestClient(web_app.app)

    def tearDown(self):
        (
            rdf_manager.DATA_DIR,
            rdf_manager.TTL_PATH,
            rdf_manager.ARTICLES_DIR,
            rdf_manager.WIKI_DIR,
        ) = self.orig
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_shared_condition_branches_issues_and_cross_case_ai_search(self):
        # 共有の地域条件「高齢化」を登録（日常語の条件種別のみ・学術語なし）
        cond_resp = self.client.post(
            "/api/portfolio/condition",
            json={
                "title": "高齢化（45.6%）",
                "condition_type": "人口・暮らし",
                "summary": "上島町の高齢化率は45.6%に達し、多様な地域課題の背景となっている。",
                "resources": ["放置竹"],
            },
        )
        self.assertEqual(cond_resp.status_code, 200, cond_resp.text)
        aging_id = cond_resp.json()["entity_id"]

        # 同じ「高齢化」から分岐する2つの生の地域課題を登録（お困りごと自体はシンプル）
        issue1_resp = self.client.post(
            "/api/issues",
            json={
                "title": "放置竹林の拡大",
                "description": "高齢化による管理放棄で放置竹林が拡大している。",
                "condition_ids": [aging_id],
            },
        )
        self.assertEqual(issue1_resp.status_code, 200, issue1_resp.text)
        issue1_id = issue1_resp.json()["issue_id"]

        issue2_resp = self.client.post(
            "/api/issues",
            json={
                "title": "高齢者の単独乗船リスク",
                "description": "高齢者が単独で小型船舶に乗船し、転落・急病の発見が遅れる。",
                "condition_ids": [aging_id],
            },
        )
        self.assertEqual(issue2_resp.status_code, 200, issue2_resp.text)
        issue2_id = issue2_resp.json()["issue_id"]

        # それぞれの研究・活動側で、支える暮らし・当事者・達成基準・直面する制約を定義
        r1 = self.client.post(
            "/api/portfolio/activity",
            json={
                "title": "竹のカスケード利用と海洋活用",
                "status": "分岐",
                "livelihood": "里山・沿岸環境の維持",
                "stakeholders": "上島町住民・漁業者",
                "criteria": "伐採した竹を島内で段階的に使い切ること",
                "issues": [issue1_id],
                "conditions": [aging_id],
                "resources": ["放置竹", "竹炭", "竹炭魚礁"],
            },
        )
        self.assertEqual(r1.status_code, 200, r1.text)
        r1_id = r1.json()["entity_id"]

        # 同じ「放置竹林の拡大」に対して、別の達成基準を持つ研究も共存できる
        r1_alt = self.client.post(
            "/api/portfolio/activity",
            json={
                "title": "可搬式ライフライン支援装置（竹燃料活用）",
                "status": "実証",
                "livelihood": "災害時の避難生活",
                "stakeholders": "避難所利用者",
                "criteria": "停電・断水下でも島内の竹燃料で温水・照明を確保すること",
                "issues": [issue1_id],
                "resources": ["放置竹"],
            },
        )
        self.assertEqual(r1_alt.status_code, 200, r1_alt.text)

        r2 = self.client.post(
            "/api/portfolio/activity",
            json={
                "title": "小型船舶安全管理見守りシステム",
                "status": "実証",
                "livelihood": "漁業・レジャーの安全な継続",
                "stakeholders": "単独乗船する高齢漁業者",
                "criteria": "本人の操作なしで着用状態と異常を検知し陸上へ通知できること",
                "issues": [issue2_id],
                "conditions": [aging_id],
                "technologies": ["LPWA", "GPS-TDMA"],
            },
        )
        self.assertEqual(r2.status_code, 200, r2.text)
        r2_id = r2.json()["entity_id"]

        # 課題一覧に背景条件が返り、各研究ごとに独立した達成基準が保持される
        listed = self.client.get("/api/issues").json()["items"]
        by_id = {item["id"]: item for item in listed}
        self.assertEqual([c["id"] for c in by_id[issue1_id]["conditions"]], [aging_id])

        all_data = rdf_manager.get_all_data()
        ent_by_id = {e["id"]: e for e in all_data["entities"]}
        self.assertEqual(ent_by_id[r1_id]["literals"]["支える暮らし"], ["里山・沿岸環境の維持"])
        self.assertEqual(ent_by_id[r2_id]["literals"]["達成基準"], ["本人の操作なしで着用状態と異常を検知し陸上へ通知できること"])

        # AI検索ツールが Condition を起点に複数の研究と課題を横断取得できる
        tools = knowledge_search.SearchTools(all_data)
        found = asyncio.run(tools.run("find_entities", {"terms": ["高齢化"]}))
        self.assertEqual(found["result"]["status"], "found")
        self.assertIn(aging_id, [item["id"] for item in found["result"]["items"]])

        rel_issues = asyncio.run(tools.run("get_related", {"ids": [aging_id], "relation": "issues"}))
        rel_issue_ids = {item["id"] for item in rel_issues["result"]["items"]}
        self.assertEqual(rel_issue_ids, {issue1_id, issue2_id})

        rel_researches = asyncio.run(tools.run("get_related", {"ids": [aging_id], "relation": "researches"}))
        rel_research_ids = {item["id"] for item in rel_researches["result"]["items"]}
        self.assertEqual(rel_research_ids, {r1_id, r1_alt.json()["entity_id"], r2_id})

    def test_failure_limitation_design_decision_and_oral_source_distinction(self):
        # 事例1に相当する研究・技術・資源を登録
        r = self.client.post(
            "/api/portfolio/activity",
            json={
                "title": "可搬式ライフライン支援装置",
                "status": "実証",
                "technologies": ["スターリングエンジン発電機", "木炭EDLC街灯"],
                "resources": ["放置竹"],
            },
        )
        self.assertEqual(r.status_code, 200, r.text)
        research_id = r.json()["entity_id"]

        # 1) 失敗・未達の記録（一次公刊・報告書ベース）
        fail_resp = self.client.post(
            "/api/portfolio/activity-record",
            json={
                "activity_id": research_id,
                "record_kind": "failure",
                "headline": "スターリングエンジンの過熱による動作停止",
                "content": "600℃付近で内部部品の膨張と摩擦により停止し、持続的な電力供給に至らなかった。",
                "activity_period": "2022年度",
                "source_mode": "new",
                "source_title": "科研費21K04619 最終研究成果報告書",
                "source_kind": "公式文書・報告書",
                "source_published": "2024年",
                "source_locator": "pp.1, 4",
                "confirmation": "原資料確認済み",
            },
        )
        self.assertEqual(fail_resp.status_code, 200, fail_resp.text)
        fail_data = fail_resp.json()
        self.assertIsNotNone(fail_data["result_id"])

        # 2) 設計判断・転換の記録（失敗を契機とし、スターリング→木炭EDLCへ転換）
        dec_resp = self.client.post(
            "/api/portfolio/activity-record",
            json={
                "activity_id": research_id,
                "record_kind": "decision",
                "decision_trigger": "スターリング発電の過熱停止により持続発電が困難と判明したため",
                "headline": "非常用照明へ絞り込み木炭EDLC街灯へ転換",
                "content": "50Wソーラーパネルと木炭EDLCを組み合わせた可動式LED街灯へ代替転換した。",
                "activity_period": "2023年度",
                "trigger_ids": [fail_data["result_id"]],
                "from_ids": ["スターリングエンジン発電機"],
                "to_ids": ["木炭EDLC街灯"],
                "source_mode": "existing",
                "source_id": fail_data["source_id"],
                "source_locator": "p.4",
                "confirmation": "原資料確認済み",
            },
        )
        self.assertEqual(dec_resp.status_code, 200, dec_resp.text)
        dec_data = dec_resp.json()
        self.assertIsNotNone(dec_data["decision_id"])

        # 3) 口頭聞き取り（未公刊）による継続課題の記録
        oral_resp = self.client.post(
            "/api/portfolio/activity-record",
            json={
                "activity_id": research_id,
                "record_kind": "limitation",
                "headline": "ポンプ規模拡大と簡易組立化が残課題",
                "content": "担当教員への口頭聞き取りで今後の改良点を確認。",
                "source_mode": "new",
                "source_title": "2026年11月27日 担当教員への口頭聞き取り",
                "source_kind": "口頭聞き取り（未公刊）",
                "source_published": "2026-11-27",
                "source_locator": "聞き取りメモ全体",
                "confirmation": "口頭聞き取りで確認",
            },
        )
        self.assertEqual(oral_resp.status_code, 200, oral_resp.text)

        # RDFに正しく保存され、AI検索ツールで設計判断・出典をたどれることを確認
        all_data = rdf_manager.get_all_data()
        by_id = {e["id"]: e for e in all_data["entities"]}
        dec_ent = by_id[dec_data["decision_id"]]
        self.assertNotIn("判断区分", dec_ent["literals"])
        self.assertEqual(
            dec_ent["literals"]["契機理由"],
            ["スターリング発電の過熱停止により持続発電が困難と判明したため"],
        )
        self.assertIn(
            {"predicate": "設計判断を持つ", "object_id": dec_data["decision_id"]},
            [{"predicate": o["predicate"], "object_id": o["object_id"]} for o in by_id[research_id]["outgoing"]],
        )
        oral_source = by_id[oral_resp.json()["source_id"]]
        self.assertEqual(oral_source["literals"]["資料区分"], ["口頭聞き取り（未公刊）"])
        oral_ev = by_id[oral_resp.json()["record_id"]]
        self.assertEqual(oral_ev["literals"]["確認状況"], ["口頭聞き取りで確認"])

        tools = knowledge_search.SearchTools(all_data)
        dec_rel = asyncio.run(tools.run("get_related", {"ids": [research_id], "relation": "decisions"}))
        self.assertIn(dec_data["decision_id"], [item["id"] for item in dec_rel["result"]["items"]])

        by_tech = asyncio.run(tools.run("get_related", {"ids": ["木炭EDLC街灯"], "relation": "decisions"}))
        self.assertIn(dec_data["decision_id"], [item["id"] for item in by_tech["result"]["items"]])

        read_doc = asyncio.run(tools.run("read_documents", {"ids": [dec_data["decision_id"]]}))
        fields = {row["predicate"]["value"].rsplit("/", 1)[-1] for row in read_doc["result"]["rows"]}
        self.assertIn("契機理由", fields)

    def test_simple_issue_submission_stays_frictionless_for_residents(self):
        # 住民はタイトルだけで困りごとを投稿でき、専門項目は一切求められない
        resp = self.client.post("/api/issues", json={"title": "夜道が暗くて危ない"})
        self.assertEqual(resp.status_code, 200, resp.text)
        listed = self.client.get("/api/issues").json()["items"]
        self.assertEqual(len(listed), 1)
        self.assertEqual(listed[0]["conditions"], [])

    def test_concurrent_rdf_writes_legacy_predicate_migration_and_ontology_export(self):
        from concurrent.futures import ThreadPoolExecutor
        from rdflib import Graph

        # 1. 同時並列書き込みが排他制御によりロストアップデートを起こさないこと
        def worker(idx):
            rdf_manager.upsert_entity_with_relations(f"tech_concurrent_{idx}", "Technology", summary=f"技術{idx}")

        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(worker, range(12)))
        g = rdf_manager.load_graph()
        for idx in range(12):
            self.assertIn((rdf_manager.RITOU[f"tech_concurrent_{idx}"], rdf_manager.RDF.type, rdf_manager.RITOU.Technology), g)

        # 2. 旧中黒述語を含むTurtleを読み込んでも自動正規化され、保存後はフルIRI述語が残らないこと
        raw = rdf_manager.get_raw_turtle() + (
            '\n:dec_legacy a :DesignDecision ;\n'
            '    :タイトル "旧述語テスト" ;\n'
            '    :対象活動 :research_legacy ;\n'
            '    <https://example.org/ritou/契機・理由> "旧理由" ;\n'
            '    <https://example.org/ritou/採用・展開先> :tech_concurrent_0 .\n'
            ':research_legacy a :Research ;\n'
            '    :タイトル "旧研究" ;\n'
            '    <https://example.org/ritou/支える暮らし・生業> "漁業" .\n'
        )
        rdf_manager.TTL_PATH.write_text(raw, encoding="utf-8")
        migrated = rdf_manager.load_graph()
        self.assertEqual("旧理由", str(migrated.value(rdf_manager.RITOU["dec_legacy"], rdf_manager.RITOU["契機理由"])))
        self.assertEqual("漁業", str(migrated.value(rdf_manager.RITOU["research_legacy"], rdf_manager.RITOU["支える暮らし"])))
        self.assertIn((rdf_manager.RITOU["dec_legacy"], rdf_manager.RITOU["採用展開先"], rdf_manager.RITOU["tech_concurrent_0"]), migrated)
        rdf_manager.save_graph(migrated)
        saved_ttl = rdf_manager.get_raw_turtle()
        self.assertNotIn("<https://example.org/ritou/契機・理由>", saved_ttl)
        self.assertNotIn("<https://example.org/ritou/採用・展開先>", saved_ttl)
        self.assertNotIn("<https://example.org/ritou/支える暮らし・生業>", saved_ttl)

        # 3. /api/ontology がW3C標準語彙（RDFS/OWL/PROV-O/DCTERMS）対応の有効なTurtleを返すこと
        ont_resp = self.client.get("/api/ontology")
        self.assertEqual(ont_resp.status_code, 200)
        self.assertIn("text/turtle", ont_resp.headers["content-type"])
        ont_graph = Graph().parse(data=ont_resp.text, format="turtle")
        self.assertGreater(len(ont_graph), 200)
        self.assertIn("prov:Activity", ont_resp.text)
        self.assertIn("dcterms:title", ont_resp.text)


if __name__ == "__main__":
    unittest.main()
