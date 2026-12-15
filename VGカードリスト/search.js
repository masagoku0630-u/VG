// ========================================
// ========================================
// ヴァンガード
// カード検索画面（JSON方式）
// ========================================
// ========================================


// ========================================
// カードデータ
// ========================================

// cards_data.jsonから読み込んだカードを格納する配列
let cards = [];


// cards_data.jsonを読み込む
if (document.getElementById("cardList") && !document.body.hasAttribute("data-deck-builder")) {

  CardCatalog.fetch("cards_data.json")
    .then(function (response) {
      if (!response.ok) {
        throw new Error(
          "cards_data.jsonを読み込めませんでした"
        );
      }
      return response.json();
    })
    .then(async function (data) {
      if (!Array.isArray(data)) {
        throw new Error(
          "cards_data.jsonのデータが配列ではありません"
        );
      }
      cards = await CardCatalog.withLocal(data, "VanguardCardDB");
      populatePackFilter();
      console.log(
        "JSONからカードを読み込みました:",
        cards.length,
        "件"
      );
      displayCards(cards);
    })
    .catch(function (error) {
      console.error(
        "カードデータの読み込みに失敗しました:",
        error
      );
      alert(
        "カードデータを読み込めませんでした。\n" +
        "cards_data.jsonが正しい場所にあるか確認してください。"
      );
    });

}


// ========================================
// 削除ボタンの表示設定
// ========================================
// true  = 表示
// false = 非表示
// ========================================

const SHOW_DELETE_BUTTON = false;


// ========================================
// 収録パック情報
// ========================================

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


// ========================================
// カード個別情報
// ========================================

// 任意項目："legionMate": ["メイトのカード番号"]
// rideLineの下に追加。国家別設定の場合はKS・DSなど各国家の中へ追加します。
// 任意項目："dressSource": ["ドレス元のカード番号"]
// 任意項目："otherVersions": ["別バージョンのカード番号", "別バージョンのカード番号"]
// 別バージョンは同名カードを自動取得してライドラインの上に表示します。
// otherVersionsによる手動追加も可能です。ドレス元はレギオンメイトの後に表示します。
// 通常は各カードの設定内へ、国家別ならKS・DSなど各国家の設定内へ追加してください。
// 未設定または空配列 [] の項目は表示しません。



// ========================================
// カードセットの並び順設定
// ========================================




// ========================================
// DOM要素の取得
// ========================================

const cardList =
  document.getElementById(
    "cardList"
  );


const keywordNameOnly = document.getElementById("keywordNameOnly");
const keyword =
  document.getElementById(
    "keyword"
  );


const searchButton =
  document.getElementById(
    "searchButton"
  );


const resetButton =
  document.getElementById(
    "resetButton"
  );


// ========================================
// 選択中のフィルター
// ========================================

let selectedGrades = [];

let selectedNations = [];

let selectedCardTypes = [];

let selectedTriggerTypes = [];


// 未選択は全カード。D・Vは各カードの使用レギュレーションを参照。
// それ以前は旧国家またはクランのみ登録・V非対応。検索用国家は登録国家に含めない。
let selectedRegulation = "";
const LIST_CLANS = ["ロイヤルパラディン", "オラクルシンクタンク", "エンジェルフェザー", "シャドウパラディン", "ゴールドパラディン", "ジェネシス", "かげろう", "ぬばたま", "たちかぜ", "むらくも", "なるかみ", "ノヴァグラップラー", "ディメンジョンポリス", "リンクジョーカー", "スパイクブラザーズ", "ダークイレギュラーズ", "ペイルムーン", "ギアクロニクル", "グランブルー", "バミューダ△", "アクアフォース", "メガコロニー", "グレートネイチャー", "ネオネクタール", "クレイエレメンタル"];
const listRegulationButtons = document.getElementById("regulationButtons");
const listNationButtons = listRegulationButtons ? document.getElementById("nationButtons") : null;
const listNationMarkup = listNationButtons?.innerHTML;
function matchesListRegulation(card) {
  const formats = VGCardMetadata.regulations(card);
  if (["D", "V"].includes(selectedRegulation)) return formats.includes(selectedRegulation);
  const hasRegistration = value => (Array.isArray(value) ? value : [value])
    .some(item => item && String(item).trim() !== "" && String(item).trim() !== "なし");
  const registeredNations = Array.isArray(card.nation) ? card.nation : [card.nation];
  const modernNations = ["ケテルサンクチュアリ", "ドラゴンエンパイア", "ダークステイツ", "ブラントゲート", "ストイケイア", "リリカルモナステリオ", "無国家"];
  const legacyNations = ["ユナイテッドサンクチュアリ", "ドラゴンエンパイア（Pスタンダード）", "ダークゾーン", "ズー", "メガラニカ", "スターゲート"];
  const hasModernNation = registeredNations.some(nation => modernNations.includes(nation));
  if (selectedRegulation === "legacy") {
    return !formats.includes("D") && !formats.includes("V") && !hasModernNation
      && (registeredNations.some(nation => legacyNations.includes(nation))
        || (hasRegistration(card.clan) && !hasRegistration(card.nation)));
  }
  return true;
}
function updateListAffiliationButtons() {
  if (!listNationButtons) return;
  const clans = ["V", "legacy"].includes(selectedRegulation);
  selectedNations.length = 0;
  listNationButtons.closest(".search-item").querySelector(".search-title").textContent = clans ? "クラン" : "国家";
  if (clans) {
    listNationButtons.replaceChildren();
    LIST_CLANS.forEach(clan => {
      const button = document.createElement("button");
      button.type = "button"; button.className = "filter-button";
      button.dataset.value = clan; button.textContent = clan;
      listNationButtons.append(button);
    });
  } else listNationButtons.innerHTML = listNationMarkup;
  setupFilterButtons("nationButtons", selectedNations);
}
if (listRegulationButtons) {
  listRegulationButtons.querySelectorAll("button").forEach(button => {
    button.addEventListener("click", () => {
      selectedRegulation = selectedRegulation === button.dataset.value ? "" : button.dataset.value;
      listRegulationButtons.querySelectorAll("button").forEach(item => {
        const active = item.dataset.value === selectedRegulation;
        item.classList.toggle("selected", active);
        item.setAttribute("aria-pressed", String(active));
      });
      updateListAffiliationButtons();
      updateGradeFilterAvailability();
      filterCards();
    });
  });
}

// ========================================
// フィルターボタンの設定
// ========================================

// 複数グレード選択時は、いずれかのグレードに対応する候補を残す。
function vgGradeAllowsFilter(grades, kind, value) {
  const selected = Array.from(grades, String);
  if (!selected.length) return true;
  if (kind === "cardType") {
    if (["ライドデッキクレスト", "マーカー", "エネルギー"].includes(value)) return false;
    if (value === "トリガーユニット") return selected.includes("0") || selected.includes("3");
    if (value === "Gユニット") return selected.includes("4");
  }
  if (kind === "triggerType") return selected.includes("0") || (selected.includes("3") && value === "ヒール");
  return true;
}
function updateGradeFilterAvailability() {
  for (const [id, kind, values] of [
    ["cardTypeButtons", "cardType", selectedCardTypes],
    ["triggerTypeButtons", "triggerType", selectedTriggerTypes],
  ]) {
    document.getElementById(id)?.querySelectorAll(".filter-button").forEach(button => {
      if (kind === "triggerType") button.hidden = VGCardMetadata.hidesTrigger(selectedRegulation, button.dataset.value);
      const allowed = !button.hidden && vgGradeAllowsFilter(selectedGrades, kind, button.dataset.value)
        && (kind !== "triggerType" || selectedCardTypes.length === 0 || selectedCardTypes.includes("トリガーユニット"));
      button.disabled = !allowed;
      button.title = allowed ? "" : "選択中のグレード・カードの種類では選べません";
      if (!allowed) {
        const index = values.indexOf(button.dataset.value);
        if (index !== -1) values.splice(index, 1);
        button.classList.remove("selected");
      }
    });
  }
}

function setupFilterButtons(
  containerId,
  selectedArray
) {

  const container =
    document.getElementById(
      containerId
    );


  if (!container) {

    return;

  }


  const buttons =
    container.querySelectorAll(
      ".filter-button"
    );


  buttons.forEach(
    function (button) {

      button.addEventListener(
        "click",
        function () {

          const value =
            button.dataset.value;


          const index =
            selectedArray.indexOf(
              value
            );


          // ========================================
          // すでに選択されている場合
          // ========================================

          if (
            index !== -1
          ) {

            selectedArray.splice(
              index,
              1
            );


            button.classList.remove(
              "selected"
            );

          }


          // ========================================
          // 選択されていない場合
          // ========================================

          else {

            selectedArray.push(
              value
            );


            button.classList.add(
              "selected"
            );

          }


          updateGradeFilterAvailability();

          // ========================================
          // ここでは検索しない
          // ========================================
          //
          // 「この条件で検索」を押すまで
          // カード一覧は変更しない
          // ========================================

        }
      );

    }
  );

}


// ========================================
// グレードフィルター
// ========================================

setupFilterButtons(
  "gradeButtons",
  selectedGrades
);


// ========================================
// 国家フィルター
// ========================================

setupFilterButtons(
  "nationButtons",
  selectedNations
);


// ========================================
// カード種類フィルター
// ========================================

setupFilterButtons(
  "cardTypeButtons",
  selectedCardTypes
);


// ========================================
// トリガー種類フィルター
// ========================================

setupFilterButtons(
  "triggerTypeButtons",
  selectedTriggerTypes
);


// ========================================
// 検索ボタン
// ========================================

document.getElementById("resetKeyword")?.addEventListener("click", () => {
  keyword.value = "";
  filterCards();
  keyword.focus();
});

if (searchButton) {

  searchButton.addEventListener(
    "click",
    filterCards
  );

}


// ========================================
// キーワード入力
// ========================================
// 
// キーワードを入力しただけでは
// 検索しない
//
// 「この条件で検索」を押したときだけ
// filterCards()を実行する
// ========================================


// ========================================
// リセットボタン
// ========================================

if (resetButton) {

  resetButton.addEventListener(
    "click",
    function () {

      // ========================================
      // キーワードをリセット
      // ========================================

      if (keyword) {

        keyword.value = "";
        if (keywordNameOnly) keywordNameOnly.checked = false;

      }


      // ========================================
      // 選択中のフィルターをリセット
      // ========================================

      if (document.getElementById('packFilter')) document.getElementById('packFilter').value = '';
      selectedGrades.length = 0;

      selectedNations.length = 0;

      selectedCardTypes.length = 0;

      selectedTriggerTypes.length = 0;
      selectedRegulation = "";
      updateGradeFilterAvailability();
      updateListAffiliationButtons();
      listRegulationButtons?.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", "false"));


      // ========================================
      // フィルターボタンの選択状態を解除
      // ========================================

      document
        .querySelectorAll(
          ".filter-button"
        )
        .forEach(
          function (btn) {

            btn.classList.remove(
              "selected"
            );

          }
        );


      // ========================================
      // 全カードを表示
      // ========================================

      displayCards(
        cards
      );

    }
  );

}


// ========================================
// カード詳細ポップアップ関連
// ========================================

const cardModal =
  document.getElementById(
    "cardModal"
  );


const closeModalButton =
  document.getElementById(
    "closeModalButton"
  );


const cardModalOverlay =
  document.querySelector(
    ".card-modal-overlay"
  );


// ========================================
// カード詳細ポップアップを閉じる
// ========================================

function closeCardModal() {

  if (!cardModal) {

    return;

  }


  cardModal.classList.remove(
    "open"
  );


  cardModal.setAttribute(
    "aria-hidden",
    "true"
  );


  document.body.style.overflow =
    "";

}


// ========================================
// カード詳細ポップアップを開く
// ========================================

function openCardModal(
  card
) {
  document.dispatchEvent(new CustomEvent("vg-card-open", { detail: card }));

  // ========================================
  // カード画像
  // ========================================

  const modalCardImage =
    document.getElementById(
      "modalCardImage"
    );


  if (modalCardImage) {

    modalCardImage.src =
      card.image || "";


    modalCardImage.alt =
      card.name || "";

  }


  // ========================================
  // カード名
  // ========================================

  const modalCardName =
    document.getElementById(
      "modalCardName"
    );

  if (modalCardName) {

    modalCardName.innerHTML = "";

    // ========================================
    // カード名
    // ========================================

    const nameElement =
      document.createElement("div");

    nameElement.textContent =
      card.name || "";

    modalCardName.appendChild(
      nameElement
    );


    // ========================================
    // フリガナ
    // ========================================

    if (
      card.furigana
    ) {

      const furiganaElement =
        document.createElement("div");

      furiganaElement.textContent =
        `(${card.furigana})`;

      furiganaElement.style.fontSize =
        "0.65em";

      furiganaElement.style.fontWeight =
        "normal";

      furiganaElement.style.marginTop =
        "4px";

      furiganaElement.style.opacity =
        "0.8";

      modalCardName.appendChild(
        furiganaElement
      );

    }

  }


  // ========================================
  // カード番号
  // ========================================

  const display = value => (Array.isArray(value) ? value : [value])
    .map(item => String(item ?? '').trim()).filter(item => item && item !== 'なし').join(' / ');
  const { cardType, race, orderSubtype } = VGCardMetadata.normalizeOrderSubtype(card);
  const cardTypeRow = document.getElementById('modalCardType')?.closest('p');
  if (orderSubtype && cardTypeRow && !document.getElementById('modalOrderSubtype')) {
    const row = document.createElement('p');
    const label = document.createElement('strong');
    const value = document.createElement('span');
    label.textContent = 'オーダーの種類：';
    value.id = 'modalOrderSubtype';
    row.append(label, value);
    cardTypeRow.after(row);
  }
  for (const [id, value] of Object.entries({
    modalCardId: VGCardMetadata.number(card), modalGrade: card.grade, modalCardType: cardType,
    modalOrderSubtype: orderSubtype,
    modalTriggerType: card.triggerType, modalPower: card.power, modalShield: card.shield,
    modalNation: card.nation, modalClan: card.clan, modalRace: race, modalRarity: card.rarity
  })) {
    const field = document.getElementById(id);
    if (!field) continue;
    field.textContent = display(value);
    const row = field.closest('p');
    if (row) row.hidden = !field.textContent;
  }
  const rarity = document.getElementById('modalRarity')?.closest('p');
  if (rarity) {
    let metadata = document.getElementById('modalCardMetadata');
    if (!metadata) {
      metadata = document.createElement('div');
      metadata.id = 'modalCardMetadata';
      rarity.after(metadata);
    }
    const fields = [
      ['ペルソナライドアイコン', VGCardMetadata.personaIcon(card) ? 'あり' : ''],
      ['イマジナリーギフト', VGCardMetadata.gift(card) || VGCardMetadata.markerGift(card)],
      ['使用できるレギュレーション', VGCardMetadata.regulations(card).map(id => id + 'スタンダード').join(' / ')]
    ];
    metadata.replaceChildren(...fields.filter(([, value]) => value).map(([label, value]) => {
      const row = document.createElement('p'), title = document.createElement('strong');
      title.textContent = label + '：';
      row.append(title, value);
      return row;
    }));
  }
  const effect = document.getElementById('modalEffect');
  if (effect) {
    effect.textContent = display(card.effect);
    const section = effect.closest('.modal-section');
    if (section) section.hidden = !effect.textContent;
  }

  // ========================================
  // 収録パック
  // ========================================

  const cardSet =
    getCardSet(
      card.cardId
    );


  const packName =
    CARD_PACKS[
    cardSet
    ];


  const packSection =
    document.getElementById(
      "modalPackSection"
    );


  const pack =
    document.getElementById(
      "modalPack"
    );


  if (
    packSection &&
    pack &&
    packName
  ) {

    pack.textContent =
      packName;


    packSection.style.display =
      "block";

  }

  else if (
    packSection &&
    pack
  ) {

    pack.textContent =
      "";


    packSection.style.display =
      "none";

  }


  // ========================================
  // 相性のいいカード情報
  // ========================================

  const detail = card.relatedCards;


  displayCompatibleCards(
    card,
    detail
  );


  // ========================================
  // モーダルが存在しない場合
  // ========================================

  if (!cardModal) {

    return;

  }


  // ========================================
  // モーダル内部
  // ========================================

  const modalContent =
    cardModal.querySelector(
      ".card-modal-content"
    ) || cardModal;


  // ========================================
  // モーダルを開く前に
  // スクロール位置を一番上へ
  // ========================================

  cardModal.scrollTop =
    0;


  modalContent.scrollTop =
    0;


  // ========================================
  // モーダルを表示
  // ========================================

  cardModal.classList.add(
    "open"
  );


  cardModal.setAttribute(
    "aria-hidden",
    "false"
  );


  document.body.style.overflow =
    "hidden";


  // ========================================
  // 表示後にも一番上へ
  // ========================================

  requestAnimationFrame(
    function () {

      cardModal.scrollTop =
        0;


      modalContent.scrollTop =
        0;

    }
  );

}


// ========================================
// 相性のいいカード＆ライドライン表示
// （国家別ライドライン連動版）
// ========================================

// ドレス元の見出し例外はカード名で設定します。再録でも同じ名前なら適用します。
// 比較時は全角・半角と空白の違いを吸収します。
const DRESS_SOURCE_LABELS_BY_NAME = {
  "ヴェルリーナ・エクスペクター": "オーバードレス状態のユニット",
  "武装焔聖剣ストラヴェルリーナ": "ドレス元(トリクスタ1枚とそれぞれ別名のプレアドラゴンを2枚以上望む枚数)",
  "武装裁刃アルスヴェルリーナ": "ドレス元(トリクスタとそれぞれ別名のプレアドラゴンを1枚以上望む枚数)",
};

function getDressSourceLabel(card) {
  const normalizeName = value => String(value || "").normalize("NFKC").replace(/\s+/g, "");
  const override = Object.entries(DRESS_SOURCE_LABELS_BY_NAME)
    .find(([name]) => normalizeName(name) === normalizeName(card.name));
  if (override) return override[1];
  const effect = String(card.effect || "");
  // クロスオーバードレスにも「オーバードレス」が含まれるので先に判定。
  if (effect.includes("クロスオーバードレス")) return "ドレス元(トリクスタとプレアドラゴンそれぞれ1枚)";
  if (effect.includes("オーバードレス")) return "ドレス元(トリクスタ)";
  return "ドレス元";
}

// 別バージョンの表示順。左から優先したいレアリティを並べ替えてください。
// ここにないレアリティは末尾。同じレアリティ内はカード番号順です。
const OTHER_VERSION_RARITY_ORDER = ["DSR", "SEC", "FFR", "FR", "SR", "RRR", "RR", "R", "C"];

function getOtherVersionIds(currentCard, detail) {
  const normalizeName = name => String(name || "").normalize("NFKC").replace(/\s+/g, "");
  const name = normalizeName(currentCard.name);
  // 手動登録された関連カードも、同名・同じ種類という条件を迂回させない。
  const type = card => normalizeName(card.cardType);
  const trigger = card => normalizeName(card.triggerType);
  const rank = rarity => {
    const index = OTHER_VERSION_RARITY_ORDER.indexOf(String(rarity || "").trim());
    return index < 0 ? OTHER_VERSION_RARITY_ORDER.length : index;
  };
  return [...new Map(cards.filter(card => card.cardId && card.cardId !== currentCard.cardId &&
    (name && normalizeName(card.name) === name && type(currentCard) && type(card) === type(currentCard) &&
      (type(currentCard) !== "トリガーユニット" || trigger(card) === trigger(currentCard))))
    .map(card => [card.cardId, card])).values()]
    .sort((a, b) => rank(a.rarity) - rank(b.rarity) ||
      String(a.cardId).localeCompare(String(b.cardId), "ja", { numeric: true }))
    .map(card => card.cardId);
}

function displayCompatibleCards(
  currentCard,
  detail
) {

  const section =
    document.getElementById(
      "compatibleCardsSection"
    );


  if (!section) {

    return;

  }


  section.innerHTML = "";
  const otherVersionIds = getOtherVersionIds(currentCard, detail);
  if (otherVersionIds.length) {
    renderCompatible(section, "別バージョン", otherVersionIds);
  }
  if (!detail) {
    section.style.display = otherVersionIds.length ? "block" : "none";
    return;
  }

  // ========================================
  // 国家別データかどうか確認
  // ========================================

  const isNationType =
    detail.KS ||
    detail.DS ||
    detail.DE ||
    detail.BG ||
    detail.SK ||
    detail.LM;


  // ========================================
  // 通常の配列形式
  // ========================================

  if (!isNationType) {

    // ========================================
    // ライドライン
    // ========================================

    if (
      detail.rideLine &&
      Array.isArray(
        detail.rideLine
      )
    ) {

      renderRideLine(
        section,
        detail.rideLine
      );

    }

    if (Array.isArray(detail.legionMate) && detail.legionMate.some(Boolean)) {
      renderCompatible(section, "レギオンメイト", detail.legionMate);
    }
    for (const [key, label] of [["dressSource", getDressSourceLabel(currentCard)]]) {
      if (Array.isArray(detail[key]) && detail[key].some(Boolean)) {
        renderCompatible(section, label, detail[key]);
      }
    }


    // ========================================
    // 必須カード
    // ========================================

    if (
      detail.required &&
      Array.isArray(
        detail.required
      )
    ) {

      renderCompatible(
        section,
        "必須級カード",
        detail.required
      );

    }


    // ========================================
    // おすすめカード
    // ========================================

    if (
      detail.recommended &&
      Array.isArray(
        detail.recommended
      )
    ) {

      renderCompatible(
        section,
        "おすすめカード",
        detail.recommended
      );

    }


    // ========================================
    // 配列そのものの場合
    // ========================================

    else if (
      Array.isArray(detail)
    ) {

      renderCompatible(
        section,
        "相性のいいカード",
        detail
      );

    }


    section.style.display =
      "block";


    return;

  }


  // ========================================
  // 国家名
  // ========================================

  const nationNames = {

    "DE":
      "ドラゴンエンパイア",

    "KS":
      "ケテルサンクチュアリ",

    "DS":
      "ダークステイツ",

    "BG":
      "ブラントゲート",

    "SK":
      "ストイケイア",

    "LM":
      "リリカルモナステリオ"

  };

  // ========================================
  // 国家ごとのボタン色
  // ========================================

  const nationColors = {

    "DE": {
      background: "#e74c3c",
      color: "#fff",
      border: "#c0392b"
    },

    "KS": {
      background: "#f1c40f",
      color: "#333",
      border: "#d4ac0d"
    },

    "DS": {
      background: "#8e44ad",
      color: "#fff",
      border: "#71368a"
    },

    "BG": {
      background: "#3498db",
      color: "#fff",
      border: "#2980b9"
    },

    "SK": {
      background: "#27ae60",
      color: "#fff",
      border: "#1e8449"
    },

    "LM": {
      background: "#e84393",
      color: "#fff",
      border: "#c2185b"
    }

  };


  // ========================================
  // 国家一覧を取得
  // ========================================

  const nations =
    Object.keys(
      detail
    ).filter(
      function (k) {

        return (
          ["KS", "DS", "DE", "BG", "SK", "LM"].includes(k)
        );

      }
    );


  // ========================================
  // 国家ボタンを作成
  // ========================================

  if (
    nations.length > 0
  ) {

    let buttonsHTML =
      "";


    nations.forEach(
      function (nationCode) {

        const nationName =
          nationNames[
          nationCode
          ] ||
          nationCode;


        buttonsHTML += `
                    <button
                        class="nation-btn"
                        data-nation="${nationCode}"
                        style="
                            padding:6px 12px;
                            cursor:pointer;
                            border:1px solid #ccc;
                            background-color:#f0f0f0;
                            border-radius:4px;
                            font-weight:bold;
                        "
                    >
                        ${nationName}
                    </button>
                `;

      }
    );


    // ========================================
    // 国家切り替えエリア
    // ========================================

    const containerHTML = `
            <div
                id="nationButtons"
                style="
                    margin-bottom:15px;
                    display:flex;
                    gap:10px;
                    flex-wrap:wrap;
                "
            >
                ${buttonsHTML}
            </div>

            <div id="nationContentArea"></div>
        `;


    section.insertAdjacentHTML(
      "beforeend",
      containerHTML
    );


    const contentArea =
      section.querySelector(
        "#nationContentArea"
      );


    // ========================================
    // 国家を切り替える処理
    // ========================================

    const updateNationView =
      function (nation) {

        // ========================================
        // 国家ボタンの色を変更
        // ========================================

        section
          .querySelectorAll(
            ".nation-btn"
          )
          .forEach(
            function (btn) {

              if (
                btn.dataset.nation === nation
              ) {

                // ========================================
                // 選択中の国家
                // ========================================

                const color =
                  nationColors[
                  btn.dataset.nation
                  ];

                if (color) {

                  btn.style.backgroundColor =
                    color.background;

                  btn.style.color =
                    color.color;

                  btn.style.borderColor =
                    color.border;

                }

              }

              else {

                // ========================================
                // 選択されていない国家
                // ========================================

                btn.style.backgroundColor =
                  "#f0f0f0";

                btn.style.color =
                  "#333";

                btn.style.borderColor =
                  "#ccc";

              }

            }
          );


        // ========================================
        // 国家データを取得
        // ========================================

        const nationData =
          detail[
          nation
          ];


        contentArea.innerHTML =
          "";


        if (!nationData) {

          return;

        }


        // ========================================
        // オブジェクト形式
        // ========================================

        if (
          typeof nationData === "object" &&
          !Array.isArray(nationData)
        ) {

          // ========================================
          // ライドライン
          // ========================================

          if (
            nationData.rideLine &&
            Array.isArray(
              nationData.rideLine
            )
          ) {

            renderRideLine(
              contentArea,
              nationData.rideLine
            );

          }

          if (Array.isArray(nationData.legionMate) && nationData.legionMate.some(Boolean)) {
            renderCompatible(contentArea, "レギオンメイト", nationData.legionMate);
          }
          for (const [key, label] of [["dressSource", getDressSourceLabel(currentCard)]]) {
            if (Array.isArray(nationData[key]) && nationData[key].some(Boolean)) {
              renderCompatible(contentArea, label, nationData[key]);
            }
          }


          // ========================================
          // 必須カード
          // ========================================

          if (
            nationData.required &&
            Array.isArray(
              nationData.required
            )
          ) {

            renderCompatible(
              contentArea,
              "必須級カード",
              nationData.required
            );

          }


          // ========================================
          // おすすめカード
          // ========================================

          if (
            nationData.recommended &&
            Array.isArray(
              nationData.recommended
            )
          ) {

            renderCompatible(
              contentArea,
              "おすすめカード",
              nationData.recommended
            );

          }

        }


        // ========================================
        // 配列形式
        // ========================================

        else if (
          Array.isArray(
            nationData
          )
        ) {

          renderCompatible(
            contentArea,
            "相性のいいカード",
            nationData
          );

        }

      };


    // ========================================
    // 国家ボタンにクリックイベント
    // ========================================

    section
      .querySelectorAll(
        ".nation-btn"
      )
      .forEach(
        function (btn) {

          btn.onclick =
            function () {

              updateNationView(
                btn.dataset.nation
              );

            };

        }
      );


    // ========================================
    // 最初の国家を表示
    // ========================================

    updateNationView(
      nations[0]
    );

  }


  section.style.display =
    "block";

}


// ========================================
// ライドラインを描画する
// ========================================

function renderRideLine(
  container,
  ids
) {

  const html = `
        <div style="margin-bottom:20px;">

            <h3>ライドライン</h3>

            <div
                class="rideLineList"
                style="
                    display:flex;
                    flex-wrap:wrap;
                    gap:5px;
                    margin-top:10px;
                "
            ></div>

        </div>

        <hr
            style="
                border:0;
                border-top:1px solid #eee;
                margin:15px 0;
            "
        >
    `;


  container.insertAdjacentHTML(
    "beforeend",
    html
  );


  const listContainer =
    container.lastElementChild
      .previousElementSibling
      .querySelector(
        ".rideLineList"
      );


  // ========================================
  // ライドラインカードを表示
  // ========================================

  const byId = new Map(cards.map(card => [card.cardId, card]));
  const line = ids.map(id => byId.get(id)).filter(Boolean);
  line.sort(VGDeckRules.compareRideCards);
  line.forEach(function (foundCard) {
      if (foundCard) {

        const img =
          document.createElement(
            "img"
          );


        img.src =
          foundCard.image || "";


        img.alt =
          foundCard.name || "";


        img.style.width =
          "200px";


        img.style.cursor =
          "pointer";


        img.onclick =
          function () {

            openCardModal(
              foundCard
            );

          };


        listContainer.appendChild(
          img
        );

      }

    }
  );

}


// ========================================
// 必須カード・おすすめカードを描画
// ========================================

function renderCompatible(
  container,
  title,
  ids
) {

  const html = `
        <div style="margin-bottom:20px;">

            <h3>${title}</h3>

            <div
                class="compList"
                style="
                    display:flex;
                    flex-wrap:wrap;
                    gap:5px;
                    margin-top:10px;
                "
            ></div>

        </div>
    `;


  container.insertAdjacentHTML(
    "beforeend",
    html
  );


  const listContainer =
    container
      .lastElementChild
      .querySelector(
        ".compList"
      );


  // ========================================
  // データがない場合
  // ========================================

  if (
    !ids ||
    ids.length === 0
  ) {

    listContainer.innerHTML =
      "<p>データはありません。</p>";


    return;

  }


  // ========================================
  // カードを表示
  // ========================================

  ids.forEach(
    function (id) {

      if (!id) {

        return;

      }


      const foundCard =
        cards.find(
          function (c) {

            return (
              c.cardId === id
            );

          }
        );


      if (foundCard) {

        const img =
          document.createElement(
            "img"
          );


        img.src =
          foundCard.image || "";


        img.alt =
          foundCard.name || "";


        img.style.width =
          "200px";


        img.style.cursor =
          "pointer";


        img.onclick =
          function () {

            openCardModal(
              foundCard
            );

          };


        listContainer.appendChild(
          img
        );

      }

    }
  );

}


// ========================================
// モーダルを閉じるボタン
// ========================================

if (
  closeModalButton
) {

  closeModalButton.addEventListener(
    "click",
    closeCardModal
  );

}


// ========================================
// モーダルの外側をクリック
// ========================================

if (
  cardModalOverlay
) {

  cardModalOverlay.addEventListener(
    "click",
    closeCardModal
  );

}


// ========================================
// ESCキーでモーダルを閉じる
// ========================================

document.addEventListener(
  "keydown",
  function (event) {

    if (
      event.key === "Escape"
    ) {

      closeCardModal();

    }

  }
);


// ========================================
// カードを表示する関数
// ========================================

function displayCards(
  cardData
) {

  if (!cardList) {

    return;

  }


  // ========================================
  // 現在の表示をクリア
  // ========================================

  // ========================================
  // カードが0件の場合
  // ========================================

  if (
    !cardData ||
    cardData.length === 0
  ) {

    cardList.innerHTML =
      "<p>該当するカードがありません。</p>";


    return;

  }


  // ========================================
  // カードを並び替え
  // ========================================

  const sortedCards =
    [
      ...cardData
    ].sort(
      compareCards
    );


  // ========================================
  // カードを1枚ずつ表示
  // ========================================

  CardCatalog.renderCardList(cardList, sortedCards,
    function (card) {

      const div =
        document.createElement(
          "div"
        );


      div.className =
        "card";


      // ========================================
      // カード画像
      // ========================================

      const image =
        document.createElement(
          "img"
        );


      image.loading = "lazy";
      image.decoding = "async";
      image.src =
        card.image || "";


      image.alt =
        card.name || "";

      // ========================================
      // 画像をクリック
      // ========================================

      image.addEventListener(
        "click",
        function () {

          openCardModal(
            card
          );

        }
      );

      // ========================================
      // カードを画面に追加
      // ========================================

      div.appendChild(
        image
      );

      // ========================================
      // 削除ボタン
      // ========================================

      if (
        SHOW_DELETE_BUTTON
      ) {

        const deleteButton =
          document.createElement(
            "button"
          );


        deleteButton.textContent =
          "このカードを削除";


        deleteButton.className =
          "delete-button";


        // ========================================
        // 削除ボタンをクリック
        // ========================================

        deleteButton.addEventListener(
          "click",
          function (event) {

            event.stopPropagation();


            // ========================================
            // 削除確認
            // ========================================

            const answer =
              confirm(
                `「${card.name}」を削除しますか？`
              );


            if (!answer) {

              return;

            }


            // ========================================
            // JSON方式
            // ========================================
            //
            // JSONファイル自体は変更できないため、
            // 現在読み込んでいるcards配列から削除
            // ========================================

            cards =
              cards.filter(
                function (c) {

                  return (
                    c.cardId !==
                    card.cardId
                  );

                }
              );


            // ========================================
            // 現在の検索条件で再表示
            // ========================================

            filterCards();


            alert(
              "カードを削除しました。\n\n" +
              "※JSONファイル自体は変更されません。"
            );

          }
        );


        div.appendChild(
          deleteButton
        );

      }


      // ========================================
      // カード一覧に追加
      // ========================================

      return div;
    }
  );

}


// ========================================
// 検索・フィルター処理
// ========================================

function filterCards() {

  // ========================================
  // キーワードを取得
  // ========================================

  const keywordText =
    keyword
      ? keyword.value
        .toLowerCase()
        .trim()
      : "";
  const pack = document.getElementById('packFilter')?.value;
  const nameOnly = keywordNameOnly?.checked;


  // ========================================
  // カードをフィルター
  // ========================================

  const result =
    cards.filter(
      function (card) {
        if (pack && getCardSet(card.cardId) !== pack) return false;

        const text = !keywordText ? "" : nameOnly ? [card.name, card.furigana].filter(Boolean).join(" ").toLowerCase() : `
                    ${VGCardMetadata.number(card)}
                    ${card.name || ""}
                    ${card.furigana || ""}
                    ${card.effect || ""}
                    ${card.grade || ""}
                    ${card.power || ""}
                    ${card.shield || ""}
                    ${Array.isArray(card.nation)
            ? card.nation.join(" ")
            : card.nation || ""
          }
                    ${card.clan || ""}
                    ${card.race || ""}
                    ${VGCardMetadata.normalizeOrderSubtype(card).orderSubtype || ""}
                    ${card.rarity || ""}
                    ${card.cardType || ""}
                    ${card.triggerType || ""}
                `.toLowerCase();


        const keywordOK =
          text.includes(
            keywordText
          );


        // ========================================
        // グレード判定
        // ========================================
        //
        // グレードボタンで選択した場合は
        // card.grade の値だけを比較する
        //
        // 効果欄(card.effect)は一切見ない
        // ========================================

        let gradeOK = true;

        if (selectedGrades.length > 0) {

          gradeOK =
            selectedGrades.includes(
              String(card.grade).trim()
            );

        }

        // ========================================
        // 国家判定
        // ========================================
        //
        // 国家ボタンによる絞り込みでは
        // card.nationだけを参照する
        //
        // card.effectは参照しない
        // ========================================

        let cardNations = [];


        if (
          Array.isArray(
            card.nation
          )
        ) {

          cardNations =
            card.nation;

        }

        else if (
          card.nation
        ) {

          cardNations = [
            card.nation
          ];

        }


        const nationMatch =
          selectedNations.length === 0 ||
          cardNations.includes("無国家") ||
          cardNations.some(
            function (nation) {

              return (
                selectedNations.includes(
                  nation
                )
              );

            }
          ) ||
          (
            Array.isArray(card.searchNation) &&
            card.searchNation.some(
              function (nation) {

                return (
                  selectedNations.includes(
                    nation
                  )
                );

              }
            )
          );


        const cardClans = Array.isArray(card.clan) ? card.clan : [card.clan];
        const nationOK = ["V", "legacy"].includes(selectedRegulation)
          ? selectedNations.length === 0 || cardClans.some(clan => selectedNations.includes(clan))
          : nationMatch;

        // ========================================
        // カード種類判定
        // ========================================
        //
        // カード種類ボタンによる絞り込みでは
        // card.cardTypeだけを参照する
        //
        // card.effectは参照しない
        // ========================================

        const cardTypeOK =
          selectedCardTypes.length === 0 ||
          selectedCardTypes.includes(
            card.cardType
          );


        // ========================================
        // トリガー種類判定
        // ========================================
        //
        // トリガー種類ボタンによる絞り込みでは
        // card.triggerTypeだけを参照する
        //
        // card.effectは参照しない
        // ========================================

        const triggerTypeOK =
          selectedTriggerTypes.length === 0 ||
          selectedTriggerTypes.includes(
            card.triggerType
          );


        // ========================================
        // すべての条件を満たしているか
        // ========================================

        return (
          matchesListRegulation(card) &&
          keywordOK &&
          gradeOK &&
          nationOK &&
          cardTypeOK &&
          triggerTypeOK
        );

      }
    );


  // ========================================
  // 結果を表示
  // ========================================

  displayCards(
    result
  );

}

// ========================================
// 一番上へ戻るボタン
// ========================================

const backToTopButton =
  document.getElementById("backToTopButton");

backToTopButton?.addEventListener(
  "click",
  function () {

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

  }
);

// 検索入力欄ではEnterでも検索する。日本語の変換確定では実行しない。
document.querySelectorAll('.search-area input[type="text"], .search-area input[type="search"], .search-area input[type="number"]').forEach(input => {
  input.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || event.repeat) return;
    event.preventDefault();
    searchButton?.click();
  });
});

// 登録カードに存在する収録弾を候補にする。新しい弾も番号から自動追加。
function populatePackFilter() {
  const select = document.getElementById('packFilter');
  if (!select) return;
  const previous = select.value;
  const sets = [...new Set(cards.map(card => getCardSet(card.cardId)).filter(Boolean))];
  const rank = code => { const i = CARD_SET_ORDER.indexOf(code); return i < 0 ? Infinity : i; };
  sets.sort((a,b) => rank(a)-rank(b) || b.localeCompare(a, 'ja', {numeric:true}));
  select.replaceChildren(new Option('すべての弾・商品', ''));
  for (const code of sets) select.add(new Option(CARD_PACKS[code] || code, code));
  if (sets.includes(previous)) select.value = previous;
}
document.getElementById('packFilter')?.addEventListener('change', () => filterCards());
