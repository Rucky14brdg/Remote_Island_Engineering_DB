"""第3章で分析した4つの実践事例を、現行DB（data/）から完全に分離した
専用データディレクトリ（data_thesis_cases/）へ構築・スキーマ検証するスクリプト。

使い方:
    cd Remote_Island_Engineering_DB
    .venv/bin/python scripts/build_thesis_cases_db.py

構築した4事例専用DBでWebアプリを起動する場合（現行DBは変更されない）:
    RITOU_DATA_DIR=data_thesis_cases .venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8001
"""
from pathlib import Path
import sys
from rdflib import Graph, Literal, RDF, URIRef

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import rdf_manager as db  # noqa: E402

OUT_DIR = ROOT / "data_thesis_cases"
RECORDED_AT = "2026-12-04T13:45:00+09:00"


def add_entity(g: Graph, entity_id: str, cls: str, *, title: str = "", summary: str = "",
               literals: dict | None = None, relations: list[tuple[str, str]] | None = None,
               external_links: list[str] | None = None):
    node = db.RITOU[entity_id]
    g.add((node, RDF.type, db.RITOU[cls]))
    if title:
        g.add((node, db.RITOU["タイトル"], Literal(title)))
    if summary:
        g.add((node, db.RITOU["概要"], Literal(summary)))
    for key, val in (literals or {}).items():
        if isinstance(val, list):
            for v in val:
                if str(v).strip():
                    g.add((node, db.RITOU[key], Literal(str(v).strip())))
        elif str(val).strip():
            g.add((node, db.RITOU[key], Literal(str(val).strip())))
    for pred, obj_id in (relations or []):
        g.add((node, db.RITOU[pred], db.RITOU[obj_id]))
    for url in (external_links or []):
        g.add((node, db.RITOU["外部リンク"], URIRef(url)))
    return node


def add_participation(g: Graph, pid: str, activity_id: str, actor_id: str, role: str, period: str = ""):
    lits = {"役割": role}
    if period:
        lits["活動時期"] = period
    add_entity(
        g, pid, "Participation",
        literals=lits,
        relations=[("活動", activity_id), ("主体", actor_id)],
    )
    g.add((db.RITOU[activity_id], db.RITOU["参加関係"], db.RITOU[pid]))


def add_evidence(g: Graph, eid: str, target_id: str, predicate: str, *,
                 source_id: str, locator: str, claim_kind: str, confirmation: str,
                 value: str = "", relation_target: str = "", period: str = "",
                 headline: str = "", original_source_id: str = ""):
    lits = {
        "対象述語": predicate,
        "該当箇所": locator,
        "記述区分": claim_kind,
        "確認状況": confirmation,
        "記録時点": RECORDED_AT,
    }
    if value:
        lits["値"] = value
        lits["記述内容"] = value
    if period:
        lits["活動時期"] = period
    rels = [("記述対象", target_id), ("出典", source_id)]
    if relation_target:
        rels.append(("関係先", relation_target))
    if original_source_id:
        rels.append(("原資料", original_source_id))
    add_entity(g, eid, "Evidence", title=headline or f"{claim_kind}の根拠記録", literals=lits, relations=rels)
    g.add((db.RITOU[target_id], db.RITOU["根拠記述"], db.RITOU[eid]))


def build_dataset(out_dir: Path = OUT_DIR) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    wiki_dir = out_dir / "wiki"
    articles_dir = out_dir / "articles"
    wiki_dir.mkdir(parents=True, exist_ok=True)
    articles_dir.mkdir(parents=True, exist_ok=True)

    g = Graph()
    g.bind("", db.RITOU)
    g.bind("rdf", RDF)

    for cls_name in db.CLASS_INFO:
        g.add((db.RITOU[cls_name], RDF.type, db.RDF_CLASS_URI))

    # =========================
    # 身分・立場
    # =========================
    for st in ["教員", "学生", "地域住民"]:
        add_entity(g, f"status_{st}", "Status", title=st)

    # =========================
    # 組織・研究室・集団・個人
    # =========================
    add_entity(g, "org_yuge_kosen", "Laboratory", title="弓削商船高等専門学校",
               summary="愛媛県越智郡上島町（弓削島）に所在し、離島工学を提唱・実践する国立高等専門学校。")
    add_entity(g, "org_kamijima", "Laboratory", title="上島町",
               summary="愛媛県越智郡の離島自治体。本校と連携協議会を通じて地域課題解決に取り組む。")
    add_entity(g, "org_chiiki_sousei", "Laboratory", title="地域創生推進室",
               summary="弓削商船高専内で地域連携・地域創生演習のシフト管理と学生指導を担う組織。",
               relations=[("所属する", "org_yuge_kosen")])
    add_entity(g, "org_renkei", "Laboratory", title="上島町・弓削商船高専連携協議会",
               summary="上島町と弓削商船高専が地域課題解決や人材育成で連携する協議組織。")
    add_entity(g, "org_matsue_kosen", "Laboratory", title="松江工業高等専門学校",
               summary="産学官連携で木炭電気二重層キャパシタ（木炭EDLC）を研究開発した高専。")
    add_entity(g, "org_yuge_highschool", "Laboratory", title="弓削高校",
               summary="上島町の避難所ともなる高等学校。可動式木炭EDLC街灯を設置。")
    add_entity(g, "org_welfare_facility", "Laboratory", title="上島町内の介護福祉施設",
               summary="コロナ禍にリモート面会支援を実施した町内の介護福祉施設。")

    add_entity(g, "伊藤武志", "User",
               literals={"表示名": "伊藤 武志", "肩書": "総合教育科 教員", "研究キーワード": "防災\nロケットストーブ\n環境教育"},
               relations=[("所属する", "org_yuge_kosen"), ("である", "status_教員")])
    add_entity(g, "森耕太郎", "User",
               literals={"表示名": "森 耕太郎", "肩書": "電子機械工学科 教員", "研究キーワード": "竹カスケード利用\nバイオマス\n海洋環境"},
               relations=[("所属する", "org_yuge_kosen"), ("である", "status_教員")])
    add_entity(g, "田房友典", "User",
               literals={"表示名": "田房 友典", "肩書": "情報工学科 教員・地域創生推進室長", "研究キーワード": "LPWA\nIoT\n地域創生\n離島工学"},
               relations=[("所属する", "org_yuge_kosen"), ("所属する", "org_chiiki_sousei"), ("である", "status_教員")])

    add_entity(g, "group_suishintai", "ActorGroup", title="離島工学推進隊",
               summary="WiCON2021へ小型船舶見守りシステムを提案・実証した本校学生チーム。")
    add_entity(g, "group_bamboo_students", "ActorGroup", title="森・伊藤研究室の卒業研究学生",
               summary="竹・竹炭魚礁の製作、海中沈下実験、顕微鏡観察、MPs海域調査を担う学生。")
    add_entity(g, "group_hitoconnect_students", "ActorGroup", title="地域創生演習「ひとこねくと」参加学生",
               summary="高齢者向けスマホ教室・リモート接続支援・講義マニュアル整備を担う学生集団。")

    # =========================
    # 地域・現場（Target）
    # =========================
    add_entity(g, "target_kamijima", "Target", title="上島町",
               summary="愛媛県越智郡の離島自治体（面積3,038ha、林野面積1,489ha、高齢化率45.6%［2019年時点］）。")
    add_entity(g, "target_yugejima", "Target", title="弓削島",
               summary="上島町の中核島の一つ。弓削商船高専やせとうち交流館が所在する。")
    add_entity(g, "target_takaikamishima", "Target", title="高井神島",
               summary="上島町の離島の一つ。漂着ごみ回収・分別で木材が多く確認された現場。")
    add_entity(g, "target_shirasuna_sea", "Target", title="白砂寮前堤防近く（水深約8m）",
               summary="竹・竹炭魚礁を設置し水中ドローンで経過観察する計画の海域。")
    add_entity(g, "target_yugemaru_sea", "Target", title="弓削丸管理室前の海",
               summary="2025年度卒業研究で竹炭試料の海中沈下実験を実施した海域。")
    add_entity(g, "target_setouchi_koryukan", "Target", title="せとうち交流館",
               summary="弓削島内にあり、スマホ教室の会場として平日16:00〜17:00に利用された施設。")
    add_entity(g, "target_yuge_hs_bike", "Target", title="弓削高校自転車置き場（避難所）",
               summary="出前授業時に木炭EDLC可動式LED街灯を設置した避難所現場。")

    # =========================
    # 資源（Resource：共有ノード＋カスケード関係）
    # =========================
    add_entity(g, "res_bamboo", "Resource", title="放置竹",
               summary="上島町内に約41ha分布する放置竹林の竹。事例1では災害時燃料、事例2では多段階カスケード資源として活用。")
    add_entity(g, "res_driftwood", "Resource", title="漂着木材・松かさ",
               summary="高井神島等の海岸漂着木材や松かさなど、島内で調達可能な未利用固形燃料。")
    add_entity(g, "res_bamboo_house", "Resource", title="バンブーハウス・建材・竹ペレット",
               summary="竹稈の一次利用（災害時にも活用できるバンブーハウス・建材、先端・根元の竹ペレット）。")
    add_entity(g, "res_bamboo_charcoal", "Resource", title="竹炭",
               summary="解体後の竹や未利用部を炭化して得る二次利用資源。")
    add_entity(g, "res_bamboo_reef", "Resource", title="竹・竹炭魚礁",
               summary="縦1m×横1m×高さ1.5m・約100kgの三層構造（竹炭・藻・鉄アングル籠）による三次利用の人工魚礁。")
    add_entity(g, "res_bamboo_prep", "Resource", title="竹炭プレパラート（環境教育教材）",
               summary="海中で多様な海洋微生物が付着した竹炭試料を用いる小中学生向け環境教育教材。")
    add_entity(g, "res_kosen_it_students", "Resource", title="ITに習熟した高専生（人的資源）",
               summary="島内に所在する高専の学生が持つIT機器操作・指導力。")

    # カスケード利用の関係（Resource -> Resource）
    g.add((db.RITOU["res_bamboo"], db.RITOU["用途"], db.RITOU["res_bamboo_house"]))
    g.add((db.RITOU["res_bamboo"], db.RITOU["加工先"], db.RITOU["res_bamboo_charcoal"]))
    g.add((db.RITOU["res_bamboo_house"], db.RITOU["加工先"], db.RITOU["res_bamboo_charcoal"]))
    g.add((db.RITOU["res_bamboo_charcoal"], db.RITOU["用途"], db.RITOU["res_bamboo_reef"]))
    g.add((db.RITOU["res_bamboo_charcoal"], db.RITOU["用途"], db.RITOU["res_bamboo_prep"]))

    # =========================
    # 共有の地域条件・制約（Condition）
    # =========================
    add_entity(g, "cond_aging", "Condition", title="高齢化（45.6%）",
               summary="上島町の高齢化率は45.6%（2019年時点）。竹林管理放棄、高齢者の単独乗船リスク、デジタル格差の三領域へ分岐する共有条件。",
               literals={"条件種別": "人口・暮らし"})
    add_entity(g, "cond_mainland_dep", "Condition", title="本土インフラ依存（送水・送電）",
               summary="電気・水道を本土や近隣島からの供給に依存しており、2018年7月豪雨では本州側取水場被災により上島町で11〜12日間の断水が発生。",
               literals={"条件種別": "インフラ・交通"})
    add_entity(g, "cond_abandoned_bamboo", "Condition", title="放置竹林の拡大（約41ha）",
               summary="管理放棄による竹害という制約である一方、島内で調達可能なバイオマス資源としての側面を持つ。",
               literals={"条件種別": "自然・地理"},
               relations=[("資源側面", "res_bamboo")])
    add_entity(g, "cond_marine_comm", "Condition", title="海上の波浪外乱・通信電波遮断",
               summary="船上の揺れ・波浪による加速度誤差や、複数端末の同時送信によるLPWAデータ衝突・電波遮断。",
               literals={"条件種別": "自然・地理"})
    add_entity(g, "cond_student_turnover", "Condition", title="学生の卒業・世代交代と人員変動",
               summary="高専特有の学年進行に伴う専攻科生卒業による海上実験人員減（事例3）や、学生ボランティア継続困難・応募数変動（事例4）。",
               literals={"条件種別": "体制・運用"})
    add_entity(g, "cond_bridge_schedule", "Condition", title="未架橋区間・放課後時間の移動制約",
               summary="2020年12月時点で岩城橋未開通のため弓削生名地区限定、会場は弓削島内、開催は学生放課後の平日16:00〜17:00に制約された。",
               literals={"条件種別": "インフラ・交通"})

    g.add((db.RITOU["target_kamijima"], db.RITOU["持つ条件"], db.RITOU["cond_aging"]))
    g.add((db.RITOU["target_kamijima"], db.RITOU["持つ条件"], db.RITOU["cond_mainland_dep"]))
    g.add((db.RITOU["target_kamijima"], db.RITOU["持つ条件"], db.RITOU["cond_abandoned_bamboo"]))
    g.add((db.RITOU["target_yugejima"], db.RITOU["持つ条件"], db.RITOU["cond_bridge_schedule"]))

    # =========================
    # 技術・手法（Technology）
    # =========================
    techs = [
        ("tech_rocket_stove", "ロケットストーブ", "構造が簡素で可搬性が高く、煙突長調整により避難地で使用可能なPM2.5値に抑えた固形燃料燃焼装置。"),
        ("tech_copper_hx", "銅管製熱交換器・手押しポンプ浄水系", "外部電源不要の手押しポンプ付き浄水器・三方弁・銅管熱交換器による温水・蒸気・蒸留水供給系。"),
        ("tech_stirling", "スターリングエンジン発電機", "ロケットストーブの熱源と台車上で一体化して可搬式発電を目指した外燃機関。"),
        ("tech_charcoal_edlc", "木炭EDLC可動式LED街灯", "50W単結晶ソーラーパネル（AT-MA50A）と松江高専開発の木炭電気二重層キャパシタを組み合わせた循環型非常用照明。"),
        ("tech_tg_device", "自作高重量型熱重量測定装置", "バイオマスの熱分解過程（300〜900K）を評価するために自作した装置。"),
        ("tech_underwater_drone", "水中ドローン（FIFISH V6）", "水深約8mに設置する竹・竹炭魚礁の経過観察に用いる水中観察機器。"),
        ("tech_carbonization", "電気炉・簡易炭化器による炭化処理", "自然乾燥させた竹（20mm×90mm）を500/600/700℃や簡易炭化器で炭化する手法。"),
        ("tech_motion_madgwick", "複数モーション認識・Madgwickフィルタ", "ライフジャケット着用状態でしかできない一連の動作を3次元加速度センサとMadgwickフィルタ（ロール・ピッチ相互判定）で識別する手法。"),
        ("tech_lpwa", "LPWA海上通信ネットワーク", "海上から船舶位置情報や異常状態を陸上クラウドへ定期送信する低消費電力・長距離無線通信。"),
        ("tech_gps_tdma", "GPS-TDMA送信制御方式", "GPSクロックを用いた時分割多元接続により複数船舶管理端末のデータ衝突を解消する送信制御プログラム。"),
        ("tech_credit_system", "正課科目単位化（地域創生演習1・2）", "1〜3年次および4〜5年次で通算30時間の活動と報告書提出により各1単位を合否認定する制度。"),
        ("tech_manual_dx", "5ジャンル講義マニュアルとDX情報共有", "講義内容を5ジャンルに標準化したスライド・要項と、Teams/SharePointによる上島町・高専間の情報共有。"),
        ("tech_hybrid_booking", "Web予約・電話受付併設運用", "IT機器に不慣れな高齢者向けにQRコード予約と高専総務係での平日電話受付を併設する運用設計。"),
    ]
    for tid, tname, tsum in techs:
        add_entity(g, tid, "Technology", title=tname, summary=tsum)

    # =========================
    # 地域課題（Issue：生の声＋要因とするCondition）
    # =========================
    add_entity(g, "issue_disaster_lifeline", "Issue",
               title="災害断水・停電時の生活用水とエネルギー確保",
               summary="2018年7月豪雨の本土取水場被災による長期断水・停電リスクのもと、避難所等で温水・衛生・非常用電力を自立確保する必要がある。",
               literals={"課題分野": "防災", "課題状況": "取組中"},
               relations=[("要因とする", "cond_mainland_dep")])
    g.add((db.RITOU["target_kamijima"], db.RITOU["抱える"], db.RITOU["issue_disaster_lifeline"]))

    add_entity(g, "issue_bamboo_marine", "Issue",
               title="放置竹林の拡大と海洋MPs汚染・水産資源減少",
               summary="高齢化に伴う管理放棄で放置竹林（約41ha）が拡大する一方、海岸のプラスチック漂着・海洋MPs汚染・水産資源減少が課題となっている。",
               literals={"課題分野": "環境・エネルギー", "課題状況": "取組中"},
               relations=[("要因とする", "cond_aging"), ("要因とする", "cond_abandoned_bamboo")])
    g.add((db.RITOU["target_kamijima"], db.RITOU["抱える"], db.RITOU["issue_bamboo_marine"]))

    add_entity(g, "issue_elderly_boat", "Issue",
               title="高齢者の単独乗船における海難・急病の早期発見困難",
               summary="レジャーや漁業で小型船舶へ単独乗船する高齢者が多く、ライフジャケット未着用での転落や船上での急病発症時に発見が遅れる。",
               literals={"課題分野": "防災", "課題状況": "取組中"},
               relations=[("要因とする", "cond_aging")])
    g.add((db.RITOU["target_kamijima"], db.RITOU["抱える"], db.RITOU["issue_elderly_boat"]))

    add_entity(g, "issue_digital_divide", "Issue",
               title="高齢者の孤立と行政DXに伴うデジタル格差",
               summary="核家族化とコロナ禍の移動・面会制限により家族と会えず、行政サービス電子化が進む中でスマホ操作を気軽に聞ける相手がいない。",
               literals={"課題分野": "暮らし・福祉", "課題状況": "取組中"},
               relations=[("要因とする", "cond_aging"), ("要因とする", "cond_bridge_schedule")])
    g.add((db.RITOU["target_kamijima"], db.RITOU["抱える"], db.RITOU["issue_digital_divide"]))
    g.add((db.RITOU["target_yugejima"], db.RITOU["抱える"], db.RITOU["issue_digital_divide"]))

    # =========================
    # 根拠資料（Source：一次公刊・公式文書・口頭聞き取りを厳密に区別）
    # =========================
    sources = [
        ("src_kaken_21k04619", "科研費21K04619 実績報告書・最終研究成果報告書", "公式文書・報告書", "2021〜2024年",
         "伊藤武志ほか「離島工学に基づいたロケートストーブースターリング発電・温水器の防災活用研究」（基盤研究(C)、2021〜2023年度）。"),
        ("src_ito_2026", "Ito et al. (2026) EcoDesign Volume II, pp.347-361（公開Abstract）", "一次公刊資料", "2026年",
         "Development of an Environmentally Friendly Portable Lifeline Support System for Disaster Response and Underdeveloped Regions, Springer Nature Singapore."),
        ("src_ise_2019", "井瀬潔（2019）「離島工学に基づく人材育成」『工学教育』67(4), pp.33-34", "一次公刊資料", "2019年7月",
         "前校長による離島工学の定義、ロケットストーブPM2.5抑制、弓削島12日間断水等の報告。"),
        ("src_bamboo_poster_2023", "植田ほか（2023）発表ポスター「放置竹林から里海環境改善へ 離島で取り組む竹・竹炭魚礁の開発」", "公式文書・報告書", "2023年12月9日",
         "超異分野学会香川フォーラム2023発表ポスター。三層構造魚礁仕様と微生物付着観察・今後の耐久性課題を記載。"),
        ("src_bamboo_grad_2025", "藤木・宮澤（2026年1月）令和7年度電子機械工学科卒業研究発表会ポスター", "公式文書・報告書", "2026年1月",
         "竹炭海中沈下実験（2025年7月〜8月、12月〜翌1月）による海洋微生物付着と竹炭プレパラート教材化、KOH処理・MPs分析の今後課題。"),
        ("src_oral_20261127", "2026年11月27日 担当教員（森耕太郎・伊藤武志）および担当卒研生への口頭聞き取り（未公刊）", "口頭聞き取り（未公刊）", "2026-11-27",
         "事例2の当初目的（MPs捕集）から微生物付着観察による魚礁展開、および2026年度のMPs海域調査への再展開に関する補足聞き取り。"),
        ("src_kaken_23k04317", "科研費23K04317 実施状況報告書（2023・2024年度）", "公式文書・報告書", "2024〜2025年",
         "田房友典「モーション認識によるライフジャケット着用検知と小型船舶安全管理見守りシステム」（基盤研究(C)、2023〜2025年度）。"),
        ("src_wicon_news", "弓削商船高専公式記事（WiCON2021採択・海上安全技術大賞・四国ビジネスデザイン）", "公式文書・報告書", "2021〜2022年",
         "本校公式サイト掲載の採択・受賞報告（archives/12341, 13246, 13474, 13890）。"),
        ("src_ls_shikoku_2025", "田房友典（2025）ローカルSDGs四国表彰発表資料（2025年2月26日公開版）", "公式文書・報告書", "2025年2月26日",
         "「離島工学に基づく持続可能な地域課題解決プログラム」PDF pp.16-26。ひとこねくと実績、4つの制度化、年度別開催・応募数推移を記載。"),
        ("src_hitoconnect_flyer", "「ひとこねくと」支援センター事業 上島町募集チラシPDF・シラバス", "公式文書・報告書", "2020年12月〜2023年度",
         "弓削生名地区限定・平日16:00〜17:00・電話受付併設および地域創生演習1・2（30時間1単位合否評価）の公式資料。"),
        ("src_report_18", "弓削商船高等専門学校『第18回運営諮問会議報告書』", "公式文書・報告書", "2021年12月",
         "冊子p.15にて上島町の高齢化率45.6%（2019年時点）を記録。"),
    ]
    for sid, stitle, skind, spub, sdesc in sources:
        add_entity(g, sid, "Source", title=stitle,
                   literals={"資料区分": skind, "発行時点": spub, "説明": sdesc, "記録時点": RECORDED_AT})

    # =========================================================================
    # 事例1：可搬式ライフライン支援装置の開発と展開
    # =========================================================================
    add_entity(
        g, "case1_lifeline", "Research",
        title="可搬式ライフライン支援装置の開発と展開",
        summary="停電・断水下の避難所等で島内未利用固形燃料（放置竹・漂着木材）を用い、温水・蒸気・非常用照明を自立的に確保する可搬式装置の開発と代替設計への展開。",
        literals={
            "実施時期": "2018〜2026年",
            "進行状況": "実証",
            "支える暮らし・生業": "災害断水・停電時における避難所の生活用水・温水・調理・衛生・非常用照明の確保",
            "当事者": "上島町の住民・避難所利用者・小学生（防災教材）",
            "達成基準": "外部電源や島外燃料搬入に依存せず、成人1人で短時間組立でき、避難地で安全なPM2.5値のまま温水・非常用照明を安定供給できること",
        },
        relations=[
            ("対象とする", "target_kamijima"),
            ("対象とする", "target_yugejima"),
            ("対象とする", "target_takaikamishima"),
            ("対象とする", "target_yuge_hs_bike"),
            ("解決を試みる", "issue_disaster_lifeline"),
            ("直面する制約", "cond_mainland_dep"),
            ("活用する", "res_bamboo"),
            ("活用する", "res_driftwood"),
            ("用いる", "tech_rocket_stove"),
            ("用いる", "tech_copper_hx"),
            ("用いる", "tech_stirling"),
            ("用いる", "tech_charcoal_edlc"),
            ("参照資料", "src_kaken_21k04619"),
            ("参照資料", "src_ito_2026"),
            ("参照資料", "src_ise_2019"),
        ],
    )
    add_participation(g, "part_c1_ito", "case1_lifeline", "伊藤武志", "研究代表・開発担当", "2018〜2026年")
    add_participation(g, "part_c1_mori", "case1_lifeline", "森耕太郎", "共同研究・開発担当", "2021〜2026年")
    add_participation(g, "part_c1_matsue", "case1_lifeline", "org_matsue_kosen", "木炭EDLC技術提供", "2023年")

    add_entity(g, "res_c1_hotwater", "Result", title="可搬式温水・蒸気供給の野外稼働実証",
               literals={"種別": "評価結果", "活動時期": "2023年度", "記録時点": RECORDED_AT,
                         "説明": "野外実験にて成人男性1人で約20分で組み立て、燃焼開始後約5分で40〜60℃の温水（流量1.5〜2.0L/min）を安定供給し、蒸気冷却による蒸留水獲得にも成功。"})
    add_entity(g, "res_c1_stirling_fail", "Result", title="スターリングエンジン発電機の過熱による動作停止",
               literals={"種別": "失敗・未達", "活動時期": "2021〜2023年度", "記録時点": RECORDED_AT,
                         "説明": "500℃程度では発電動作を確認したが600℃付近で過度な加熱による内部部品の膨張と摩擦で動作停止が頻発し、メーカー修理後も持続的な電力供給に至らなかった。"})
    add_entity(g, "res_c1_edlc_impl", "Result", title="木炭EDLC可動式LED街灯の製作と避難所設置",
               literals={"種別": "実施実績", "活動時期": "2023年度", "記録時点": RECORDED_AT,
                         "説明": "50W単結晶ソーラーパネル（AT-MA50A）と木炭EDLCを組み合わせた低廃棄・循環型の可動式LED街灯を製作し、出前授業時に避難所の弓削高校自転車置き場へ設置。"})
    add_entity(g, "res_c1_limits", "Result", title="持続的非常用発電の未達とポンプ規模・組立簡易化の残課題",
               literals={"種別": "継続課題", "活動時期": "2024〜2026年", "記録時点": RECORDED_AT,
                         "説明": "スターリングエンジンによる持続的な非常用発電は未達であり、ポンプ規模の拡大とさらなる簡易組立化が課題として残されている。"})
    for rid in ["res_c1_hotwater", "res_c1_stirling_fail", "res_c1_edlc_impl", "res_c1_limits"]:
        g.add((db.RITOU["case1_lifeline"], db.RITOU["実績を持つ"], db.RITOU[rid]))

    add_entity(
        g, "dec_c1_stirling_to_edlc", "DesignDecision",
        title="スターリング発電から木炭EDLC非常用街灯への代替転換",
        summary="燃焼発電による汎用的な電力供給から非常用照明の確保へ機能を絞り込み、ソーラーパネル＋木炭EDLC可動式LED街灯へ代替転換した。",
        literals={
            "判断区分": "代替転換",
            "契機・理由": "スターリングエンジン発電機が600℃付近の過熱と冷却効率の課題により動作停止を繰り返し、持続発電に至らなかったため。",
            "説明": "劣化後も土壌改良材や燃料に再利用できる木炭EDLCを採用することで、島内の循環性と非常用照明機能を両立させた。",
            "活動時期": "2023年度",
            "記録時点": RECORDED_AT,
        },
        relations=[
            ("対象活動", "case1_lifeline"),
            ("契機とする", "res_c1_stirling_fail"),
            ("契機とする", "cond_mainland_dep"),
            ("見直し元", "tech_stirling"),
            ("採用・展開先", "tech_charcoal_edlc"),
        ],
    )
    g.add((db.RITOU["case1_lifeline"], db.RITOU["設計判断を持つ"], db.RITOU["dec_c1_stirling_to_edlc"]))

    add_evidence(g, "ev_c1_fail", "res_c1_stirling_fail", "説明", source_id="src_kaken_21k04619",
                 locator="2022年度実施状況報告書・最終研究成果報告書 pp.1, 4", claim_kind="失敗・未達",
                 confirmation="原資料確認済み", period="2021〜2023年度",
                 headline="スターリング発電過熱停止の一次記録",
                 value="500℃程度で発電動作を確認したが600℃付近で停止し、持続的な電力供給には至らなかった。")
    add_evidence(g, "ev_c1_dec", "dec_c1_stirling_to_edlc", "説明", source_id="src_ito_2026",
                 locator="公開Abstractおよび科研費21K04619最終研究成果報告書 pp.1, 4", claim_kind="設計判断・転換",
                 confirmation="原資料確認済み", period="2023年度",
                 headline="木炭EDLC街灯への代替転換の根拠",
                 value="スターリング発電の不成功を受け、50Wソーラーパネルと木炭EDLCによる可動式LED街灯へ代替した。")

    # =========================================================================
    # 事例2：竹のカスケード利用と竹炭の海洋活用
    # =========================================================================
    add_entity(
        g, "case2_bamboo", "Research",
        title="竹のカスケード利用と竹炭の海洋活用",
        summary="上島町の放置竹林（約41ha）を一次（建材・バンブーハウス）・二次（竹炭）・三次（竹炭魚礁・環境教育教材・MPs調査）へ段階的に使い切る資源循環と海洋環境研究。",
        literals={
            "実施時期": "2017〜2026年度",
            "進行状況": "分岐",
            "支える暮らし・生業": "里山・放置竹林の管理負担軽減、沿岸水産資源と里海環境の保全、小中学生の環境教育",
            "当事者": "上島町住民、地元漁業者、小中学生・高専生",
            "達成基準": "島内に大量賦存する放置竹を島外搬出に頼らず多段階に使い切り、自然由来材料で海洋環境保全と教育へ接続すること",
        },
        relations=[
            ("対象とする", "target_kamijima"),
            ("対象とする", "target_shirasuna_sea"),
            ("対象とする", "target_yugemaru_sea"),
            ("解決を試みる", "issue_bamboo_marine"),
            ("直面する制約", "cond_aging"),
            ("直面する制約", "cond_abandoned_bamboo"),
            ("活用する", "res_bamboo"),
            ("活用する", "res_bamboo_house"),
            ("活用する", "res_bamboo_charcoal"),
            ("活用する", "res_bamboo_reef"),
            ("活用する", "res_bamboo_prep"),
            ("用いる", "tech_tg_device"),
            ("用いる", "tech_underwater_drone"),
            ("用いる", "tech_carbonization"),
            ("参照資料", "src_bamboo_poster_2023"),
            ("参照資料", "src_bamboo_grad_2025"),
            ("参照資料", "src_oral_20261127"),
        ],
    )
    add_participation(g, "part_c2_mori", "case2_bamboo", "森耕太郎", "研究代表・指導教員", "2017〜2026年度")
    add_participation(g, "part_c2_ito", "case2_bamboo", "伊藤武志", "共同研究・指導教員", "2017〜2026年度")
    add_participation(g, "part_c2_students", "case2_bamboo", "group_bamboo_students", "製作・沈下実験・観察担当", "2023〜2026年度")

    add_entity(g, "res_c2_microbe_obs", "Result", title="竹炭表面への海洋微生物付着・集魚の観察と教材化確認",
               literals={"種別": "評価結果", "活動時期": "2023〜2025年度", "記録時点": RECORDED_AT,
                         "説明": "海中沈下実験で竹炭表面にプランクトンや微細藻類等の海洋微生物が豊富に付着し魚が集まる現象を観察。2025年度実験（500/600/700℃・簡易炭化器）でも温度差なく良好な付着を確認し、竹炭プレパラート教材の可能性を示した。"})
    add_entity(g, "res_c2_reef_impl", "Result", title="三層構造の竹・竹炭魚礁の学生一貫製作",
               literals={"種別": "実施実績", "活動時期": "2023年度", "記録時点": RECORDED_AT,
                         "説明": "縦1m×横1m×高さ1.5m・約100kgの三層構造魚礁（竹炭ゾーン・藻ゾーン・鉄アングル籠）を竹伐採から溶接まで学生が一貫製作。"})
    add_entity(g, "res_c2_unverified", "Result", title="魚礁の耐久性・集魚効果評価およびMPs捕集効率分析の未検証",
               literals={"種別": "継続課題", "活動時期": "2023〜2026年1月", "記録時点": RECORDED_AT,
                         "説明": "経過観察による竹の耐久性・集魚効果の定量的評価、および2回目回収試料の前処理・KOH処理による捕集効率差・MPs観察は今後の課題として計画段階。"})
    for rid in ["res_c2_microbe_obs", "res_c2_reef_impl", "res_c2_unverified"]:
        g.add((db.RITOU["case2_bamboo"], db.RITOU["実績を持つ"], db.RITOU[rid]))

    add_entity(
        g, "dec_c2_mps_to_reef", "DesignDecision",
        title="MPs吸着実験の観察から竹炭魚礁・環境教育教材への用途展開",
        summary="当初の海洋マイクロプラスチック（MPs）捕集実験中に竹炭への微生物付着・集魚を観察したことを契機に、竹・竹炭魚礁および小中学生向け教材「竹炭プレパラート」へ展開した。",
        literals={
            "判断区分": "用途展開",
            "契機・理由": "先行の竹炭海中沈下実験で、竹炭を入れたスカリ表面に海洋微生物が豊富に付着し魚が寄ってくる現象が観察されたため。",
            "説明": "実験中の予期しない観察から新たな用途を切り拓き、さらに2026年度には再びMPs海域採取調査へ立ち戻る循環的展開を見せた。",
            "活動時期": "2023〜2026年度",
            "記録時点": RECORDED_AT,
        },
        relations=[
            ("対象活動", "case2_bamboo"),
            ("契機とする", "res_c2_microbe_obs"),
            ("見直し元", "res_bamboo_charcoal"),
            ("採用・展開先", "res_bamboo_reef"),
            ("採用・展開先", "res_bamboo_prep"),
        ],
    )
    g.add((db.RITOU["case2_bamboo"], db.RITOU["設計判断を持つ"], db.RITOU["dec_c2_mps_to_reef"]))

    add_evidence(g, "ev_c2_poster", "res_c2_microbe_obs", "説明", source_id="src_bamboo_grad_2025",
                 locator="2023年発表ポスターおよび令和7年度卒研発表会ポスター", claim_kind="評価結果",
                 confirmation="原資料確認済み", period="2023〜2025年度",
                 headline="竹炭への微生物付着と教材化可能性の記録",
                 value="500〜700℃および簡易炭化器の竹炭いずれにも多様な海洋微生物が良好に付着した。")
    add_evidence(g, "ev_c2_oral_2026", "case2_bamboo", "実施状況", source_id="src_oral_20261127",
                 locator="2026年11月27日 担当教員・担当卒研生への口頭聞き取りメモ", claim_kind="実施状況",
                 confirmation="口頭聞き取りで確認", period="2026年度",
                 headline="2026年度MPs海域調査への再展開（未公刊・口頭補足）",
                 value="当初のMPs捕集研究から魚礁・教材化へ展開した後、2026年度には再びどの海域でどの程度のMPsが採取できるかを調べる段階へ進展している。")

    # =========================================================================
    # 事例3：小型船舶安全管理見守りシステムの開発
    # =========================================================================
    add_entity(
        g, "case3_ship_safety", "Research",
        title="小型船舶安全管理見守りシステムの開発",
        summary="高齢者の単独乗船における海中転落・急病の早期発見に向け、複数モーション認識によるライフジャケット着用検知とLPWA・GPS-TDMA海上見守りシステムを開発。",
        literals={
            "実施時期": "2021〜2025年度",
            "進行状況": "実証",
            "支える暮らし・生業": "高齢者が漁業やレジャーで小型船舶を安全に利用し続けられる環境",
            "当事者": "単独で小型船舶に乗船する高齢漁業者・レジャー利用者・陸上家族",
            "達成基準": "乗船者の意識的操作に依存せずライフジャケット着用と異常を自動検知し、波浪や複数端末環境でも位置・異常情報を陸上へ確実に通知できること",
        },
        relations=[
            ("対象とする", "target_kamijima"),
            ("解決を試みる", "issue_elderly_boat"),
            ("直面する制約", "cond_aging"),
            ("直面する制約", "cond_marine_comm"),
            ("直面する制約", "cond_student_turnover"),
            ("用いる", "tech_motion_madgwick"),
            ("用いる", "tech_lpwa"),
            ("用いる", "tech_gps_tdma"),
            ("参照資料", "src_kaken_23k04317"),
            ("参照資料", "src_wicon_news"),
        ],
    )
    add_participation(g, "part_c3_tabusa", "case3_ship_safety", "田房友典", "研究代表・指導教員", "2021〜2025年度")
    add_participation(g, "part_c3_team", "case3_ship_safety", "group_suishintai", "開発・実証担当", "2021〜2022年度")
    add_participation(g, "part_c3_kamijima", "case3_ship_safety", "org_kamijima", "技術実証連携", "2021〜2022年度")

    add_entity(g, "res_c3_collision_fail", "Result", title="複数船舶管理端末の同時送信によるLPWAデータ衝突",
               literals={"種別": "失敗・未達", "活動時期": "2024年度", "記録時点": RECORDED_AT,
                         "説明": "複数の船舶管理端末が同時に送信すると、電波遮断やデータ衝突によってパケットの取りこぼしが生じることが実験で判明した。"})
    add_entity(g, "res_c3_tdma_eval", "Result", title="GPS-TDMA導入による受信率改善（3台実証）",
               literals={"種別": "評価結果", "活動時期": "2024年度", "記録時点": RECORDED_AT,
                         "説明": "船舶管理端末3台による実証実験で、受信率が30秒間隔で53%から73%、1分間隔で85%から90%へ改善。占有可能時間20秒以上で受信率83%以上の設計目安を得た。"})
    add_entity(g, "res_c3_limits", "Result", title="24時間駆動・双方向一斉送信未完および実験人員減少",
               literals={"種別": "継続課題", "活動時期": "2023〜2024年度", "記録時点": RECORDED_AT,
                         "説明": "①ライフジャケット側の24時間以上バッテリー駆動は未達（1〜2時間乗船の観光船等は対応可）、②周辺船舶への救難信号ブロードキャスト双方向LPWA網は未完成、③専攻科生卒業により海上実験人員が減少。"})
    for rid in ["res_c3_collision_fail", "res_c3_tdma_eval", "res_c3_limits"]:
        g.add((db.RITOU["case3_ship_safety"], db.RITOU["実績を持つ"], db.RITOU[rid]))

    add_entity(
        g, "dec_c3_motion", "DesignDecision",
        title="バックル誤認・船上波浪対策としての複数モーション認識＋Madgwickフィルタ採用",
        summary="ワンタッチバックルセンサでは未着用のまま留めても誤認され得るため、着衣時特有の複数モーション認識と波浪外乱を抑えるMadgwickフィルタを採用した。",
        literals={
            "判断区分": "技術選択",
            "契機・理由": "バックル設置型センサの誤認リスクと、船上の波浪・揺れによる積分誤差蓄積を克服するため。",
            "説明": "ロール角とピッチ角の相互判定により上半身の前後左右の傾きを高精度に識別できることを実験的に確認した。",
            "活動時期": "2023年度",
            "記録時点": RECORDED_AT,
        },
        relations=[
            ("対象活動", "case3_ship_safety"),
            ("契機とする", "cond_marine_comm"),
            ("採用・展開先", "tech_motion_madgwick"),
        ],
    )
    add_entity(
        g, "dec_c3_gps_tdma", "DesignDecision",
        title="LPWAデータ衝突対策としてのGPS-TDMA方式導入",
        summary="複数船舶端末の同時送信によるパケット欠損に対し、GPSクロックに基づく時分割多元接続（GPS-TDMA）を送信プログラムへ導入した。",
        literals={
            "判断区分": "代替転換",
            "契機・理由": "2024年度実験で複数端末の同時送信によるLPWAデータ衝突とパケット取りこぼしが判明したため。",
            "説明": "電波遮断は基地局追加等の物理対策と切り分け、ソフトウェア側のGPS-TDMA制御によって受信率を大幅に改善した。",
            "活動時期": "2024年度",
            "記録時点": RECORDED_AT,
        },
        relations=[
            ("対象活動", "case3_ship_safety"),
            ("契機とする", "res_c3_collision_fail"),
            ("契機とする", "cond_marine_comm"),
            ("見直し元", "tech_lpwa"),
            ("採用・展開先", "tech_gps_tdma"),
        ],
    )
    g.add((db.RITOU["case3_ship_safety"], db.RITOU["設計判断を持つ"], db.RITOU["dec_c3_motion"]))
    g.add((db.RITOU["case3_ship_safety"], db.RITOU["設計判断を持つ"], db.RITOU["dec_c3_gps_tdma"]))

    add_evidence(g, "ev_c3_tdma", "res_c3_tdma_eval", "説明", source_id="src_kaken_23k04317",
                 locator="2024年度実施状況報告書（現在までの進捗状況）", claim_kind="評価結果",
                 confirmation="原資料確認済み", period="2024年度",
                 headline="GPS-TDMAによる受信率改善の実証データ",
                 value="3台実証で30秒間隔53%→73%、1分間隔85%→90%へ改善。")
    add_evidence(g, "ev_c3_limits", "res_c3_limits", "説明", source_id="src_kaken_23k04317",
                 locator="2023・2024年度実施状況報告書（進捗・今後の推進方策）", claim_kind="継続課題",
                 confirmation="原資料確認済み", period="2023〜2024年度",
                 headline="未達事項と人員減制約の一次記録",
                 value="24時間駆動未達、周辺船舶への一斉送信双方向LPWA網未完成、専攻科生卒業による人員減が記録されている。")

    # =========================================================================
    # 事例4：地域創生演習「ひとこねくと」支援事業とスマホ教室
    # =========================================================================
    add_entity(
        g, "case4_hitoconnect", "Research",
        title="地域創生演習「ひとこねくと」支援事業とスマホ教室",
        summary="ITに習熟した高専生という島の人的資源を活かし、高齢者の遠隔面会支援と対面スマホ教室を正課科目単位化・マニュアル化・DX共有により5年間継続運用した実践。",
        literals={
            "実施時期": "2020〜2024年度（継続）",
            "進行状況": "運用",
            "支える暮らし・生業": "島外家族との交流維持と、行政DX化の中で高齢者が日常的にIT機器・行政サービスを使える暮らし",
            "当事者": "上島町の高齢者・介護福祉施設入所者・地域創生演習履修学生",
            "達成基準": "ITに不慣れな高齢者でも無理なく参加でき、学生の卒業・世代交代を経ても属人化せず継続できる支援体制を島内で維持すること",
        },
        relations=[
            ("対象とする", "target_kamijima"),
            ("対象とする", "target_yugejima"),
            ("対象とする", "target_setouchi_koryukan"),
            ("解決を試みる", "issue_digital_divide"),
            ("直面する制約", "cond_aging"),
            ("直面する制約", "cond_bridge_schedule"),
            ("直面する制約", "cond_student_turnover"),
            ("活用する", "res_kosen_it_students"),
            ("用いる", "tech_credit_system"),
            ("用いる", "tech_manual_dx"),
            ("用いる", "tech_hybrid_booking"),
            ("参照資料", "src_ls_shikoku_2025"),
            ("参照資料", "src_hitoconnect_flyer"),
            ("参照資料", "src_report_18"),
        ],
    )
    add_participation(g, "part_c4_tabusa", "case4_hitoconnect", "田房友典", "事業統括・指導教員", "2020〜2024年度")
    add_participation(g, "part_c4_office", "case4_hitoconnect", "org_chiiki_sousei", "シフト管理・学生指導", "2020〜2024年度")
    add_participation(g, "part_c4_kamijima", "case4_hitoconnect", "org_kamijima", "広報誌での告知連携", "2020〜2024年度")
    add_participation(g, "part_c4_renkei", "case4_hitoconnect", "org_renkei", "連携協議基盤", "2020〜2024年度")
    add_participation(g, "part_c4_students", "case4_hitoconnect", "group_hitoconnect_students", "講師・対面支援・マニュアル整備", "2020〜2024年度")

    add_entity(g, "res_c4_impl", "Result", title="5年間の継続実施実績と外部最高賞受賞",
               literals={"種別": "実施実績", "活動時期": "2020〜2024年度", "記録時点": RECORDED_AT,
                         "説明": "介護施設リモート面会23回（2021年1〜3月、入所者10名）。スマホ教室は5年間で計72日計画（うち未実施9日）、受講者延べ177名、学生延べ488名参加。第29回高専シンポジウム機構理事長賞および第4回ローカルSDGs四国表彰ユース部門賞を受賞。"})
    add_entity(g, "res_c4_limits", "Result", title="学生応募数の年度変動・生活定着評価の未確認",
               literals={"種別": "継続課題", "活動時期": "2020〜2024年度", "記録時点": RECORDED_AT,
                         "説明": "①未実施日（9日）や学生応募数の年度変動（2021年度58名→2024年度16名）への不断の運営努力が必要、②受講後に高齢者が自律操作を継続できたかの生活効果評価は公開資料から未確認、③岩城橋開通後の対象地区拡大有無と5ジャンル詳細は要追加確認。"})
    for rid in ["res_c4_impl", "res_c4_limits"]:
        g.add((db.RITOU["case4_hitoconnect"], db.RITOU["実績を持つ"], db.RITOU[rid]))

    add_entity(
        g, "dec_c4_institutionalization", "DesignDecision",
        title="活動継続のための四つの運用制度化（推進室・単位化・マニュアル・DX）",
        summary="学生ボランティア依存による中断や世代交代を克服するため、組織分担、正課科目「地域創生演習1・2」の単位化、5ジャンル講義マニュアル整備、Teams/SharePoint共有を制度化した。",
        literals={
            "判断区分": "運用・制度化",
            "契機・理由": "コロナ禍による中断、学生の卒業・世代交代、および未架橋・放課後時間・高齢者の予約手段制約への対応のため。",
            "説明": "上島町（告知）—高専総務（電話受付）—地域創生推進室（シフト管理）—学生（講義実施）の役割分担と、30時間1単位合否評価により持続運用を実現した。",
            "活動時期": "2020〜2024年度",
            "記録時点": RECORDED_AT,
        },
        relations=[
            ("対象活動", "case4_hitoconnect"),
            ("契機とする", "cond_student_turnover"),
            ("契機とする", "cond_bridge_schedule"),
            ("採用・展開先", "tech_credit_system"),
            ("採用・展開先", "tech_manual_dx"),
            ("採用・展開先", "tech_hybrid_booking"),
        ],
    )
    g.add((db.RITOU["case4_hitoconnect"], db.RITOU["設計判断を持つ"], db.RITOU["dec_c4_institutionalization"]))

    add_evidence(g, "ev_c4_impl", "res_c4_impl", "説明", source_id="src_ls_shikoku_2025",
                 locator="PDF pp.19, 22および第29回高専シンポジウム公式賞一覧", claim_kind="実施実績",
                 confirmation="原資料確認済み", period="2020〜2024年度",
                 headline="スマホ教室5年間実績と受賞の根拠",
                 value="計72日計画（未実施9日）、受講者延べ177名、学生延べ488名参加。")
    add_evidence(g, "ev_c4_dec", "dec_c4_institutionalization", "説明", source_id="src_hitoconnect_flyer",
                 locator="2020年12月募集チラシおよび地域創生演習1・2シラバス、LS四国発表資料 pp.23-26",
                 claim_kind="設計判断・転換", confirmation="原資料確認済み", period="2020〜2024年度",
                 headline="四つの継続制度化と運用設計の根拠",
                 value="弓削生名地区限定・平日16〜17時・電話受付併設、および推進室運営・30時間1単位化・5ジャンル教材・DX共有を整備。")

    # =========================
    # 全エンティティを現行スキーマで厳密検証してから保存
    # =========================
    validated = 0
    for subject in set(g.subjects()):
        if not str(subject).startswith(db.BASE_URI):
            continue
        if any(db.is_class_uri(t) for t in g.objects(subject, RDF.type)):
            continue
        db.validate_entity(g, subject)
        validated += 1

    ttl_text = db.serialize_clean_turtle(g)
    ttl_path = out_dir / "knowledge.ttl"
    ttl_path.write_text(ttl_text, encoding="utf-8")

    # 4事例の概要Wikiも生成
    wiki_texts = {
        "case1_lifeline": "## 事例1の概要\n\n2018年7月豪雨による上島町の長期断水を契機に、放置竹や漂着木材などの島内未利用固形燃料を活用して温水・蒸気・非常用照明を自立確保する可搬式ライフライン支援装置を開発した。\n\nスターリングエンジン発電機は600℃付近での過熱停止により持続発電に至らなかったが、非常用照明へ機能を絞り込み、50Wソーラーパネルと松江高専開発の木炭EDLCを組み合わせた可動式LED街灯へ代替転換した。\n",
        "case2_bamboo": "## 事例2の概要\n\n上島町に約41ha分布する放置竹林（竹害）を、一次（バンブーハウス・建材・竹ペレット）、二次（竹炭）、三次（竹・竹炭魚礁、竹炭プレパラート教材）と多段階に使い切るカスケード利用研究。\n\n当初は海洋マイクロプラスチック（MPs）の吸着捕集を目的に開始したが、海中沈下実験で竹炭表面に海洋微生物が付着し魚が集まる現象を観察したことを契機に魚礁・環境教育教材へ展開し、2026年度には再びMPs海域調査へ進展している（2026年11月27日口頭聞き取り補足）。\n",
        "case3_ship_safety": "## 事例3の概要\n\n高齢化率45.6%の離島において、小型船舶へ単独乗船する高齢者の海中転落・急病を早期発見するための安全管理見守りシステム。\n\nバックル誤認や船上波浪外乱に対して複数モーション認識とMadgwickフィルタを採用し、複数端末同時送信によるLPWAデータ衝突に対してGPS-TDMA送信制御を導入して受信率を改善した。24時間駆動、周辺船舶への双方向一斉送信、専攻科生卒業に伴う実験人員減が継続課題として記録されている。\n",
        "case4_hitoconnect": "## 事例4の概要\n\nコロナ禍の面会制限と行政DX化の中で顕在化した高齢者の孤立・デジタル格差に対し、ITに習熟した高専生という島の人的資源を活かして遠隔面会支援と対面スマホ教室を実施した実践。\n\n未架橋区間や放課後時間に合わせた運用設計に加え、地域創生推進室による組織運営、正課科目「地域創生演習1・2」の単位化、5ジャンル講義マニュアル、Teams/SharePointによるDX共有の四つを制度化し、5年間で受講者延べ177名・学生延べ488名の継続運用を実現した。\n",
    }
    for cid, text in wiki_texts.items():
        (wiki_dir / f"{cid}.md").write_text(text, encoding="utf-8")

    return {"out_dir": str(out_dir), "validated_entities": validated, "triples": len(g)}


if __name__ == "__main__":
    summary = build_dataset()
    print(f"Built isolated thesis 4-case dataset: {summary}")
