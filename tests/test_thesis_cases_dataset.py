"""現行DB（data/）とは分離された4事例専用データセット（data_thesis_cases/）の
スキーマ整合性および第3・4章で設計した横断探索クエリの検証テスト。"""
import asyncio
import unittest
from pathlib import Path
from rdflib import RDF

import knowledge_search
import rdf_manager
from scripts import build_thesis_cases_db


class ThesisFourCasesDatasetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out_dir = Path(__file__).resolve().parent.parent / "data_thesis_cases"
        cls.summary = build_thesis_cases_db.build_dataset(cls.out_dir)

    def setUp(self):
        self.orig = (
            rdf_manager.DATA_DIR,
            rdf_manager.TTL_PATH,
            rdf_manager.ARTICLES_DIR,
            rdf_manager.WIKI_DIR,
        )
        rdf_manager.DATA_DIR = self.out_dir
        rdf_manager.TTL_PATH = self.out_dir / "knowledge.ttl"
        rdf_manager.ARTICLES_DIR = self.out_dir / "articles"
        rdf_manager.WIKI_DIR = self.out_dir / "wiki"

    def tearDown(self):
        (
            rdf_manager.DATA_DIR,
            rdf_manager.TTL_PATH,
            rdf_manager.ARTICLES_DIR,
            rdf_manager.WIKI_DIR,
        ) = self.orig

    def test_all_entities_validate_against_schema_and_separate_from_main_db(self):
        g = rdf_manager.load_graph()
        count = 0
        for s in set(g.subjects()):
            if not str(s).startswith(rdf_manager.BASE_URI):
                continue
            if any(rdf_manager.is_class_uri(t) for t in g.objects(s, RDF.type)):
                continue
            rdf_manager.validate_entity(g, s)
            count += 1
        self.assertGreaterEqual(count, 60)
        # 現行DB（data/knowledge.ttl）とは別ファイルであること
        main_ttl = Path(__file__).resolve().parent.parent / "data" / "knowledge.ttl"
        self.assertNotEqual(rdf_manager.TTL_PATH.resolve(), main_ttl.resolve())
        self.assertNotIn("case1_lifeline", main_ttl.read_text(encoding="utf-8"))

    def test_cross_case_queries_for_thesis_evaluation(self):
        all_data = rdf_manager.get_all_data()
        tools = knowledge_search.SearchTools(all_data)

        # 1) 共有条件「高齢化」から事例2・3・4の3事例へ横断到達
        aging = asyncio.run(tools.run("get_related", {"ids": ["cond_aging"], "relation": "researches"}))
        aging_ids = {item["id"] for item in aging["result"]["items"]}
        self.assertEqual(aging_ids, {"case2_bamboo", "case3_ship_safety", "case4_hitoconnect"})

        # 2) 共有資源「放置竹」から事例1（燃料）と事例2（多段階資源）へ横断到達
        bamboo = asyncio.run(tools.run("get_related", {"ids": ["res_bamboo"], "relation": "researches"}))
        bamboo_ids = {item["id"] for item in bamboo["result"]["items"]}
        self.assertEqual(bamboo_ids, {"case1_lifeline", "case2_bamboo"})

        # 3) 共有制約「学生の卒業・世代交代」から事例3と事例4へ横断到達
        turnover = asyncio.run(tools.run("get_related", {"ids": ["cond_student_turnover"], "relation": "researches"}))
        turnover_ids = {item["id"] for item in turnover["result"]["items"]}
        self.assertEqual(turnover_ids, {"case3_ship_safety", "case4_hitoconnect"})

        # 4) 設計判断・転換の一覧取得（4事例すべてから計5件の設計判断が取れる）
        all_dec = asyncio.run(tools.run("find_entities", {"terms": [], "goal": "decisions"}))
        dec_ids = {item["id"] for item in all_dec["result"]["items"]}
        self.assertEqual(
            dec_ids,
            {
                "dec_c1_stirling_to_edlc",
                "dec_c2_mps_to_reef",
                "dec_c3_motion",
                "dec_c3_gps_tdma",
                "dec_c4_institutionalization",
            },
        )

        # 5) 失敗・未達と口頭聞き取り（未公刊）の厳密な区別
        by_id = {e["id"]: e for e in all_data["entities"]}
        self.assertEqual(by_id["res_c1_stirling_fail"]["literals"]["種別"], ["失敗・未達"])
        self.assertEqual(by_id["res_c3_limits"]["literals"]["種別"], ["継続課題"])
        self.assertEqual(by_id["src_oral_20261127"]["literals"]["資料区分"], ["口頭聞き取り（未公刊）"])
        self.assertEqual(by_id["ev_c2_oral_2026"]["literals"]["確認状況"], ["口頭聞き取りで確認"])


if __name__ == "__main__":
    unittest.main()
