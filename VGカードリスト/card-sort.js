const CARD_PACKS = {
  "VL-BT01": "【VL-BT01】 魔導降臨",
  "VL-SS02": "【VL-SS02】 月導ヨル",
  "VL-SS01": "【VL-SS01】 道夢アルカ",
  "DZ-SS23": "【DZ-SS23】 トリプルドライブブースター Dクライマックス",
  "DZ-SS23": "【DZ-SS23】 トリプルドライブブースター Dクライマックス",
  "DZ-SS22": "【DZ-SS22】 ランダムマスターデッキ 26人の先導者",
  "DZ-SS21": "【DZ-SS21】 Stride Deckset Ahsha",
  "DZ-SS20": "【DZ-SS20】 Stride Deckset Altmile",
  "DZ-LBT03": "【DZ-LBT03】 リリカルモナステリオ 伝説のアイドル!",
  "DZ-BT17": "【DZ-BT17】 運命星戦",
  "DZ-SS19": "【DZ-SS19】 ごーすと・みーつ・ぎゃる",
  "DZ-BT16": "【DZ-BT16】 幻真覚醒",
  "DZ-BT15": "【DZ-BT15】 虚影襲雷",
  "DZ-SS16": "【DZ-SS16】 伝説の先導者達",
  "DZ-BT14": "【DZ-BT14】 赫月の使者",
  "DZ-SS15": "【DZ-SS15】 帝国の暴竜",
  "DZ-SS14": "【DZ-SS14】 聖域の光剣士",
  "DZ-BT13": "【DZ-BT13】 幻真星戦",
  "DZ-SS13": "【DZ-SS13】 Master Deckset 明星エリカ",
  "DZ-SS12": "【DZ-SS12】 Master Deckset 明導ヒカリ",
  "DZ-BT12": "【DZ-BT12】 冥淵葬空",
  "DZ-LBT02": "【DZ-LBT02】 リリカルモナステリオ あわてんぼうのクリスマス",
  "DZ-BT11": "【DZ-BT11】 武奏烈華",
  "DZ-BT10": "【DZ-BT10】 竜魂鳴導",
  "DZ-BT09": "【DZ-BT09】 超勇爆裂",
  "DZ-SS11": "【DZ-SS11】 フェスティバルブースター2025",
  "DZ-BT08": "【DZ-BT08】 零騎転生",
  "DZ-SS10": "【DZ-SS10】 Master Deckset 廻間ミチル",
  "DZ-SS09": "【DZ-SS09】 Master Deckset 羽根山ウララ",
  "DZ-SS08": "【DZ-SS08】 技で勝負だ! 央亭シキ",
  "DZ-SS07": "【DZ-SS07】 力で勝負だ! 天導ゼロ",
  "DZ-BT07": "【DZ-BT07】 月牙蒼焔",
  "DZ-BT06": "【DZ-BT06】 時空創竜",
  "DZ-BT05": "【DZ-BT05】 天智覚命",
  "DZ-SS03": "【DZ-SS03】 Stride Deckset Nightrose",
  "DZ-SS02": "【DZ-SS02】 Stride Deckset Harri",
  "DZ-BT04": "【DZ-BT04】 宿命決戦",
  "DZ-LBT01": "【DZ-LBT01】 リリカルモナステリオ ほしがきらきら!",
  "DZ-BT03": "【DZ-BT03】 次元超躍",
  "DZ-SS01": "【DZ-SS01】 フェスティバルブースター2024",
  "DZ-BT02": "【DZ-BT02】 無幻双刻",
  "DZ-BT01": "【DZ-BT01】 運命大戦",
  "DZ-SD06": "【DZ-SD06】 リリカルモナステリオ",
  "DZ-SD05": "【DZ-SD05】 ストイケイア",
  "DZ-SD04": "【DZ-SD04】 ケテルサンクチュアリ",
  "DZ-SD03": "【DZ-SD03】 ブラントゲート",
  "DZ-SD02": "【DZ-SD02】 ダークステイツ",
  "DZ-SD01": "【DZ-SD01】 ドラゴンエンパイア",

  "D-SS11": "【D-SS11】 トリプルドライブブースター",
  "D-SS10": "【D-SS10】 Stride Deckset Luard",
  "D-SS09": "【D-SS09】 Stride Deckset Shiranui",
  "D-LBT04": "【D-LBT04】 リリカルモナステリオ いたずらしちゃうぞっ~",
  "D-BT13": "【D-BT13】 天輪飛翔",
  "D-BT12": "【D-BT12】 夜天凶襲",
  "D-BT11": "【D-BT11】 英雄激突",
  "D-SS05": "【D-SS05】 フェスティバルブースター2023",
  "D-BT10": "【D-BT10】 仮面竜奏",
  "D-SS04": "【D-SS04】 Stride Deckset Messiah",
  "D-BT09": "【D-BT09】 龍樹侵攻",
  "D-BT08": "【D-BT08】 女神再臨",
  "D-SS03": "【D-SS03】 Stride Deckset Chronojet",
  "D-BT07": "【D-BT07】 烈火翠嵐",
  "D-LBT03": "【D-LBT03】 リリカルモナステリオ なつのおもいでっ!~",
  "D-BT06": "【D-BT06】 鳳竜焔舞",
  "D-TD03": "【D-TD03】 狐芝ライカ -破天執行-",
  "D-TD02": "【D-TD02】 廻間ミチル -四炎の魔宝竜-",
  "D-TD01": "【D-TD01】 羽根山ウララ -絆の花咲く楽団長-",
  "D-SS02": "【D-SS02】 フェスティバルコレクション2022",
  "D-BT05": "【D-BT05】 群雄凱旋",
  "D-LBT02": "【D-LBT02】 リリカルモナステリオ ～新学期はじまるよ!～",
  "D-BT04": "【D-BT04】 覚醒する天輪",
  "D-SD06": "【D-SD06】 御薬袋ミレイ -封焔の巫女-",
  "D-BT03": "【D-BT03】 共進する双星",
  "D-LBT01": "【D-LBT01】 Lyrical Melody",
  "D-LTD01": "【D-LTD01】 出航! リリカルモナステリオ",
  "D-BT02": "【D-BT02】 伝説との邂逅",
  "D-SS01": "【D-SS01】 フェスティバルコレクション2021",
  "D-BT01": "【D-BT01】 五大世紀の黎明",
  "D-SD05": "【D-SD05】 瀬戸トマリ -極光戦姫-",
  "D-SD04": "【D-SD04】 大倉メグミ -樹角獣王-",
  "D-SD03": "【D-SD03】 江端トウヤ -頂の天帝-",
  "D-SD02": "【D-SD02】 桃山ダンジ -暴虐の虎-",
  "D-SD01": "【D-SD01】 近導ユウユ -天輪聖竜-",

  "DZ-PS03": "【DZ-PS03】 銃士",
  "DZ-PS02": "【DZ-PS02】 撃退者",
  "DZ-PS01": "【DZ-PS01】 宝石騎士",
  "D-PV01": "【D-PV01】 ヒストリーコレクション",
  "D-VS04": "【D-VS04】 Vクランコレクション Vol.4",
  "D-VS03": "【D-VS03】 Vクランコレクション Vol.3",
  "D-VS02": "【D-VS02】 Vクランコレクション Vol.2",
  "D-VS01": "【D-VS01】 Vクランコレクション Vol.1",
  "V-SS10": "【V-SS10】クランセレクションプラス Vol.2",
  "V-SS09": "【V-SS09】クランセレクションプラス Vol.1",
  "V-EB15": "【V-EB15】Twinkle Melody",
  "V-BT12": "【V-BT12】天輝神雷",
  "V-BT11": "【V-BT11】蒼騎天嵐",
  "V-FS01": "【V-FS01】銀華竜炎&蝶魔月影",
  "V-BT10": "【V-BT10】虚幻竜刻",
  "V-BT09": "【V-BT09】蝶魔月影",
  "V-BT08": "【V-BT08】銀華竜炎",
  "V-SS07": "【V-SS07】プレミアムコレクション2020",
  "V-SS06": "【V-SS06】マジェスティ・ロードブラスター",
  "V-SS05": "【V-SS05】フェスティバルコレクション",
  "V-EB14": "【V-EB14】The Next Stage",
  "V-TD12": "【V-TD12】Ahsha",
  "V-TD11": "【V-TD11】Altmile",
  "V-TD10": "【V-TD10】Chronojet",
  "V-EB13": "【V-EB13】The Astral Force",
  "V-EB12": "【V-EB12】Team 竜牙独尊!",
  "V-EV11": "【V-EV11】Crystal Melody",
  "V-EB10": "【V-EB10】The Mysterious Fotune",
  "V-BT07": "【V-BT07】神羅創星",
  "V-TD09": "【V-TD09】新田新右衛門",
  "V-EB09": "【V-EB09】The Raging Tactics",
  "V-BT06": "【V-BT06】幻馬再臨",
  "V-BT05": "【V-BT05】天馬解放",
  "V-EB08": "【V-EB08】My Glorious Justice",
  "V-SS03": "【V-SS03】ブラスター・ダーク",
  "V-SS02": "【V-SS02】ブラスター・ブレード",
  "V-EB07": "【V-EB07】The Heroic Evolution",
  "V-SS01": "【V-SS01】プレミアムコレクション2019",
  "V-EB06": "【V-EB06】救世の光 破滅の理",
  "V-EB05": "【V-EB05】Primary Melody",
  "V-TD08": "【V-TD08】Schokolade Melody",
  "V-BT04": "【V-BT04】最凶! 根絶者",
  "V-TD07": "【V-TD07】伊吹コウジ",
  "V-BT03": "【V-BT03】宮地学園CF部",
  "V-TD06": "【V-TD06】石田ナオキ",
  "V-TD05": "【V-TD05】戸倉ミサキ",
  "V-EB04": "【V-EB04】The Answer of Truth",
  "V-EB03": "【V-EB03】ULTRARARE MIRACLE COLLECTION",
  "V-MB01": "【V-MB01】相剋のPSYクオリア",
  "V-BT02": "【V-BT02】最強!チームAL4",
  "V-TD04": "【V-TD04】鈴ヶ森レン",
  "V-EB02": "【V-EB02】アジアサーキットの覇者",
  "V-TD03": "【V-TD03】蒼龍レオン",
  "V-EB01": "【V-EB01】The Destruction Roar",
  "V-BT01": "【V-BT01】結成!チームQ4",
  "V-TD02": "【V-TD02】櫂トシキ",
  "V-TD01": "【V-TD01】先導アイチ",

  "G-CB07": "【G-CB07】歌姫の祝祭",
  "G-BT14": "【G-BT14】竜神烈伝",
  "G-EB03": "【G-EB03】The GALAXY STAR GATE",
  "G-EB02": "【G-EB02】The AWAKENING ZOO",
  "G-BT13": "【G-BT13】究極超越",
  "G-CB06": "【G-CB06】混沌と救世の輪舞曲",
  "G-TD15": "【G-TD15】再誕の救世竜",
  "G-BT12": "【G-BT12】竜皇覚醒",
  "G-CB05": "【G-CB05】七色の歌姫",
  "G-TD14": "【G-TD14】歌姫の初舞台",
  "G-BT11": "【G-BT11】鬼神降臨",
  "G-TD13": "【G-TD13】 邪眼の支配者",
  "G-FC04": "【G-FC04】ファイターズコレクション2017",
  "G-LD03": "【G-LD03】The Blaster Aichi Sendou",
  "G-CHB03": "【G-CHB03】月夜のラミーラビリンス",
  "G-BT10": "【G-BT10】剣牙激突",
  "G-CHB02": "【G-CHB02】俺達!!!トリニティドラゴン",
  "G-CHB01": "【G-CHB01】トライスリーNEXT",
  "G-TD12": "【G-TD12】 繚乱の花乙姫",
  "G-TD11": "【G-TD11】 天命の聖騎士",
  "G-BT09": "【G-BT09】 天舞竜神",
  "G-TD10": "【G-TD10】 竜魔導の儀式",
  "G-CB04": "【G-CB04】運命の歯車",
  "G-TD09": "【G-TD09】真生の十二支刻獣",
  "G-BT08": "【G-BT08】超極審判",
  "G-TCB02": "【G-TCB02】The GENIUS STRATEGY",
  "G-CB03": "【G-CB03】祝福の歌姫",
  "G-BT07": "【G-BT07】勇輝剣爛",
  "G-FC03": "【G-FC03】ファイターズコレクション2016",
  "G-DG01": "【G-DG01】DAIGOスペシャルセットG",
  "G-FTD01": "【G-FTD01】太陽の騎士",
  "G-LD02": "【G-LD02】The Overlordblaze Toshiki kai",
  "G-BT06": "【G-BT06】刃華超克",
  "G-TD08": "【G-TD08】 冥刻の吸血鬼",
  "G-TCB01": "【G-TCB01】The RECKLESS RAMPGE",
  "G-FC02": "【G-FC02】ファイターズコレクション2015 Winter",
  "G-TD07": "【G-TD07】 弧月の奇術師",
  "G-TD06": "【G-TD06】 鳴導の時幻竜",
  "G-BT05": "【G-BT05】 月煌竜牙",
  "G-CB02": "【G-CB02】連波の指揮官",
  "G-CMB01": "【G-CMB01】先導者と根絶者",
  "G-BT04": "【G-BT04】討神魂撃",
  "G-CB01": "【G-CB01】歌姫の学園",
  "G-BT03": "【G-BT03】覇道竜星",
  "G-TD05": "【G-TD05】 宿星の救世竜",
  "G-FC01": "【G-FC01】ファイターズコレクション2015",
  "G-LD01": "【】The Dark Ren Suzugamori",
  "G-EB01": "【G-EB01】宇宙の咆哮",
  "G-BT02": "【G-BT02】風華天翔",
  "G-TD04": "【G-TD04】海神の蒼騎兵",
  "G-TD03": "【G-TD03】 純真の花乙姫",
  "G-BT01": "【G-BT01】時空超越",
  "G-TD02": "【G-TD02】 明星の聖剣士",
  "G-TD01": "【G-TD01】 覚醒の時空竜",

  "MTD01": "【MTD01】凶星の根絶者",
  "MBT01": "【MBT01】ネオンメサイア",
  "BT17": "【BT17】煉獄焔舞",
  "TD17": "【TD17】決意の呪縛竜",
  "TD16": "【TD16】聖裁の青き炎",
  "RB12": "【EB12】女神の円舞曲",
  "EB11": "【EB11】宵闇の鎮魂歌",
  "BT16": "【BT16】竜剣双闘",
  "FC02": "【FC02】ファイターズコレクション2014",
  "TD15": "【TD15】友情の喧嘩屋",
  "TB14": "【TB14】希望の探索者",
  "EB10": "【EB10】歌姫の二重奏",
  "BT15": "【BT15】無限転生",
  "BT14": "【BT14】光輝迅雷",
  "EB09": "【EB09】創世の竜神",
  "EB08": "【EB08】銀河の闘士",
  "TD13": "【TD13】神器の伝承者",
  "BT13": "【BT13】絶渦繚乱",
  "EB07": "【EB07】神秘の預言者",
  "TD12": "【TD12】超次元の勇者",
  "BT12": "【BT12】黒輪縛鎖",
  "TD11": "【TD11】侵略の星輝兵",
  "TD10": "【TD10】奈落の撃退者",
  "DG01": "【DG01】DAIGOスペシャルセット",
  "FC01": "【FC01】ファイターズコレクション2013",
  "BT11": "【BT11】封竜解放",
  "EB06": "【EB06】綺羅の歌姫",
  "BT10": "【BT10】騎士王凱旋",
  "TD09": "【TD09】帝国の抹消者",
  "TD08": "【TD08】聖域の解放者",
  "BT09": "【BT09】竜騎激突",
  "EB05": "【EB05】神託の戦乙女",
  "EB04": "【EB04】無幻の兵団",
  "BT08": "【BT08】蒼嵐艦隊",
  "TD07": "【TD07】海皇の末裔",
  "BT07": "【BT07】獣王爆進",
  "EB03": "【EB03】黒網の戦騎",
  "BT06": "【BT06】極限突破",
  "TD06": "【TD06】雷竜の鳴動",
  "TD05": "【TD05】銀狼の爪撃",
  "EB02": "【EB02】歌姫の饗宴",
  "BT05": "【BT05】双剣覚醒",
  "EB01": "【EB01】コミックスタイルvol.1",
  "BT04": "【BT04】虚影神蝕",
  "BT03": "【BT03】魔侯襲来",
  "TD04": "【TD04】桜花の姫巫女",
  "TD03": "【TD03】黄金の機兵",
  "BT02": "【BT02】竜魂乱舞",
  "BT01": "【BT01】騎士王降臨",
  "TD02": "【TD02】帝国の暴竜",
  "TD01": "【TD01】聖域の光剣士",
  "PR": "【PR】 プロモーションカード"
};

const CARD_SET_ORDER = [
  "VL-BT01",
  "VL-SS02",
  "VL-SS01",
  "DZ-SS23",
  "DZ-SS22",
  "DZ-SS21",
  "DZ-SS20",
  "DZ-LBT03",
  "DZ-BT17",
  "DZ-SS19",
  "DZ-BT16",
  "DZ-BT15",
  "DZ-SS16",
  "DZ-BT14",
  "DZ-SS15",
  "DZ-SS14",
  "DZ-BT13",
  "DZ-SS13",
  "DZ-SS12",
  "DZ-BT12",
  "DZ-LBT02",
  "DZ-BT11",
  "DZ-BT10",
  "DZ-BT09",
  "DZ-SS11",
  "DZ-BT08",
  "DZ-SS10",
  "DZ-SS09",
  "DZ-SS08",
  "DZ-SS07",
  "DZ-BT07",
  "DZ-BT06",
  "DZ-BT05",
  "DZ-SS03",
  "DZ-SS02",
  "DZ-BT04",
  "DZ-LBT01",
  "DZ-BT03",
  "DZ-SS01",
  "DZ-BT02",
  "DZ-BT01",
  "DZ-SD06",
  "DZ-SD05",
  "DZ-SD04",
  "DZ-SD03",
  "DZ-SD02",
  "DZ-SD01",

  "D-SS11",
  "D-SS10",
  "D-SS09",
  "D-LBT04",
  "D-BT13",
  "D-BT12",
  "D-BT11",
  "D-SS05",
  "D-BT10",
  "D-SS04",
  "D-BT09",
  "D-BT08",
  "D-SS03",
  "D-BT07",
  "D-LBT03",
  "D-BT06",
  "D-TD03",
  "D-TD02",
  "D-TD01",
  "D-SS02",
  "D-BT05",
  "D-LBT02",
  "D-BT04",
  "D-SD06",
  "D-BT03",
  "D-LBT01",
  "D-LTD01",
  "D-BT02",
  "D-SS01",
  "D-BT01",
  "D-SD05",
  "D-SD04",
  "D-SD03",
  "D-SD02",
  "D-SD01",

  "DZ-PS03",
  "DZ-PS02",
  "DZ-PS01",
  "D-PV01",
  "D-VS04",
  "D-VS03",
  "D-VS02",
  "D-VS01",
  "V-SS10",
  "V-SS09",
  "V-EB15",
  "V-BT12",
  "V-BT11",
  "V-FS01",
  "V-BT10",
  "V-BT09",
  "V-BT08",
  "V-SS07",
  "V-SS06",
  "V-SS05",
  "V-EB14",
  "V-TD12",
  "V-TD11",
  "V-TD10",
  "V-EB13",
  "V-EB12",
  "V-EV11",
  "V-EB10",
  "V-BT07",
  "V-TD09",
  "V-EB09",
  "V-BT06",
  "V-BT05",
  "V-EB08",
  "V-SS03",
  "V-SS02",
  "V-EB07",
  "V-SS01",
  "V-EB06",
  "V-EB05",
  "V-TD08",
  "V-BT04",
  "V-TD07",
  "V-BT03",
  "V-TD06",
  "V-TD05",
  "V-EB04",
  "V-EB03",
  "V-MB01",
  "V-BT02",
  "V-TD04",
  "V-EB02",
  "V-TD03",
  "V-EB01",
  "V-BT01",
  "V-TD02",
  "V-TD01",

  "G-CB07",
  "G-BT14",
  "G-EB03",
  "G-EB02",
  "G-BT13",
  "G-CB06",
  "G-TD15",
  "G-BT12",
  "G-CB05",
  "G-TD14",
  "G-BT11",
  "G-TD13",
  "G-FC04",
  "G-LD03",
  "G-CHB03",
  "G-BT10",
  "G-CHB02",
  "G-CHB01",
  "G-TD12",
  "G-TD11",
  "G-BT09",
  "G-TD10",
  "G-CB04",
  "G-TD09",
  "G-BT08",
  "G-TCB02",
  "G-CB03",
  "G-BT07",
  "G-FC03",
  "G-DG01",
  "G-FTD01",
  "G-LD02",
  "G-BT06",
  "G-TD08",
  "G-TCB01",
  "G-FC02",
  "G-TD07",
  "G-TD06",
  "G-BT05",
  "G-CB02",
  "G-CMB01",
  "G-BT04",
  "G-CB01",
  "G-BT03",
  "G-TD05",
  "G-FC01",
  "G-LD01",
  "G-EB01",
  "G-BT02",
  "G-TD04",
  "G-TD03",
  "G-BT01",
  "G-TD02",
  "G-TD01",

  "MTD01",
  "MBT01",
  "BT17",
  "TD17",
  "TD16",
  "RB12",
  "EB11",
  "BT16",
  "FC02",
  "TD15",
  "TB14",
  "EB10",
  "BT15",
  "BT14",
  "EB09",
  "EB08",
  "TD13",
  "BT13",
  "EB07",
  "TD12",
  "BT12",
  "TD11",
  "TD10",
  "DG01",
  "FC01",
  "BT11",
  "EB06",
  "BT10",
  "TD09",
  "TD08",
  "BT09",
  "EB05",
  "EB04",
  "BT08",
  "TD07",
  "BT07",
  "EB03",
  "BT06",
  "TD06",
  "TD05",
  "EB02",
  "BT05",
  "EB01",
  "BT04",
  "BT03",
  "TD04",
  "TD03",
  "BT02",
  "BT01",
  "TD02",
  "TD01",

  "PR"

];


// ========================================
// ユーティリティ関数
// ========================================


// ========================================
// カード番号から収録セットを取得
// ========================================

function populateVGPackOptions(select, cards) {
  const previous = select.value;
  const sets = [...new Set(cards.map(card=>getCardSet(card.cardId)).filter(Boolean))];
  const rank = code => { const i = CARD_SET_ORDER.indexOf(code); return i < 0 ? Infinity : i; };
  sets.sort((a,b)=>rank(a)-rank(b) || b.localeCompare(a,'ja',{numeric:true}));
  select.replaceChildren(new Option('すべての弾・商品',''));
  for (const code of sets) select.add(new Option(CARD_PACKS[code] || code,code));
  if (sets.includes(previous)) select.value = previous;
}

function getCardSet(cardId) {

  if (!cardId) {

    return "";

  }


  const slashIndex =
    cardId.indexOf("/");


  if (slashIndex === -1) {

    return cardId.trim();

  }


  return cardId
    .substring(
      0,
      slashIndex
    )
    .trim();

}


// ========================================
// カード番号から番号部分を取得
// ========================================

function getCardNumber(cardId) {

  if (!cardId) {

    return Number.MAX_SAFE_INTEGER;

  }


  const slashIndex =
    cardId.indexOf("/");


  if (slashIndex === -1) {

    return Number.MAX_SAFE_INTEGER;

  }


  const numberPart =
    cardId
      .substring(
        slashIndex + 1
      )
      .trim();


  const number =
    parseInt(
      numberPart,
      10
    );


  if (Number.isNaN(number)) {

    return Number.MAX_SAFE_INTEGER;

  }


  return number;

}


// ========================================
// カードの並び順を比較
// ========================================

function compareCards(
  cardA,
  cardB
) {

  const idA =
    cardA.cardId || "";


  const idB =
    cardB.cardId || "";


  const setA =
    getCardSet(idA);


  const setB =
    getCardSet(idB);


  const orderA =
    CARD_SET_ORDER.indexOf(
      setA
    );


  const orderB =
    CARD_SET_ORDER.indexOf(
      setB
    );


  // ========================================
  // セットの並び順を比較
  // ========================================

  if (
    orderA !== -1 &&
    orderB !== -1
  ) {

    if (
      orderA !== orderB
    ) {

      return (
        orderA -
        orderB
      );

    }

  }


  // ========================================
  // Aだけ登録されている場合
  // ========================================

  if (
    orderA === -1 &&
    orderB !== -1
  ) {

    return 1;

  }


  // ========================================
  // Bだけ登録されている場合
  // ========================================

  if (
    orderA !== -1 &&
    orderB === -1
  ) {

    return -1;

  }


  // ========================================
  // 両方とも登録されていない場合
  // ========================================

  if (
    orderA === -1 &&
    orderB === -1
  ) {

    const setCompare =
      setA.localeCompare(
        setB,
        "ja"
      );


    if (
      setCompare !== 0
    ) {

      return setCompare;

    }

  }


  // ========================================
  // カード番号を比較
  // ========================================

  const numberA =
    getCardNumber(idA);


  const numberB =
    getCardNumber(idB);


  if (
    numberA !== numberB
  ) {

    return (
      numberA -
      numberB
    );

  }


  // ========================================
  // 最後にカードIDを比較
  // ========================================

  return idA.localeCompare(
    idB,
    "ja"
  );

}
