// ========================================
// ========================================
// ヴァンガード
// デッキ作成
// 作成方法・国家・キャラクター選択
// ========================================
// ========================================



// ========================================
// 基本設定
// ========================================

// デッキメニューページ
const DECK_MENU_URL = "./VG-Deck-menu.html";

// ========================================
// カードデータ
// ========================================

let cardData = [];
let publishedCardDataPromise;
let deckPreviewCardIndexPromise;

function loadPublishedCardData() {
  publishedCardDataPromise ??= CardCatalog.fetch("../VGカードリスト/cards_data.json").then(async response => {
    if (!response.ok) throw new Error("カードデータを読み込めませんでした。");
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("カードデータの形式を確認してください。");
    return data;
  }).catch(error => {
    publishedCardDataPromise = undefined;
    throw error;
  });
  return publishedCardDataPromise;
}

function loadDeckPreviewCardIndex() {
  deckPreviewCardIndexPromise ??= loadPublishedCardData()
    .then(data => CardCatalog.withLocal(data, "VanguardCardDB"))
    .then(data => new Map(data.map(card => [card.cardId, card])))
    .catch(error => {
      deckPreviewCardIndexPromise = undefined;
      throw error;
    });
  return deckPreviewCardIndexPromise;
}

// ========================================
// cards_data.jsonを読み込む
// ========================================

async function loadCardData() {

  try {

    cardData = await loadPublishedCardData();

  } catch (error) {

    console.error(
      "カードデータの読み込みエラー:",
      error
    );

  }

}

// ========================================
// カード番号からカード情報を取得
// ========================================

function getCardByNumber(cardNumber) {

  return cardData.find(
    card =>
      card.cardId === cardNumber
  );

}

// ========================================
// カード番号から収録パック名を取得
// ========================================

function getCardPackName(card) {

  if (!card || !card.cardId) {
    return "";
  }

  // ========================================
  // カード番号の先頭部分を取得
  // 例：
  // BT05/002
  // → BT05
  // ========================================

  const packCode =
    String(card.cardId).split("/")[0];

  // ========================================
  // CARD_PACKSが存在しない場合
  // ========================================

  if (typeof CARD_PACKS === "undefined") {
    return "";
  }

  // ========================================
  // 収録パック名を取得
  // ========================================

  return CARD_PACKS[packCode] || "";
}

// ========================================
// キャラクターデータ
// ========================================
//
// image
// → キャラクターの立ち絵
//
// overDressImage
// → overDressシリーズ選択時に表示する立ち絵
//
// sceneImage
// → キャラクター選択画面で表示する場面写
//
// overDressSceneImage
// → overDressシリーズ選択時に表示する場面写
//
// reading
// → キャラクターの読み方
//
// cv
// → CV
//
// series
// → 登場シリーズ
//
// episodes
// → 登場話数
//
// changeTo
// → 別キャラクターへ切り替える場合に使用
//
// sameCharacterTo
// → 同一人物の別名義・別立ち絵へ切り替える場合に使用
//
// deckId
// → 同じデッキレシピを使用するキャラクターに同じIDを設定
//
// imageChangeTo
// → 同一キャラクターの別衣装などへ画像を切り替える場合に使用
//
// imageChangeName
// → imageChangeToへ切り替えたときの表示名
//
// faceCrop / overDressFaceCrop / imageChangeFaceCrop
// → Changeボタン用の顔の中心X・中心Yと切り抜き幅（元画像に対する割合、%）
//
// ========================================



// ========================================
// overDressシリーズ キャラクター並び順
// ========================================
//
// overDressシリーズを選択した場合のみ
// この順番でキャラクターを表示します。
//
// この配列に入っていないキャラクターは
// 現在のCHARACTERSの順番で後ろに表示されます。
//
// ========================================

const OVERDRESS_CHARACTER_ORDER = [
  "近導ユウユ",
  "桃山ダンジ",
  "江端トウヤ",
  "狐芝ライカ",
  "羽根山ウララ",
  "大倉メグミ",
  "石亀ザクサ",
  "瀬戸トマリ",
  "御薬袋ミレイ",
  "惣川ハルカ",
  "廻間ミチル",
  "清蔵タイゾウ",
  "向江ジンキ",
  "伊勢木マサノリ",
  "ソフィー・ベル",
  "ハロナ・ウォーカー",
  "ギィ",
  "サム",
];



// ========================================
// キャラクター一覧
// ========================================

// 各キャラのdescriptionに説明文を記入。改行は\n、空欄なら説明欄は非表示です。
// 写真例 photos: ["./場面写/写真1.webp", "./場面写/写真2.webp"]
// 動画例 videos: [{ src: "./動画/動画1.mp4", thumbnail: "./場面写/サムネ1.webp", title: "動画のタイトル" }]
// 動画はMP4/WebMなどブラウザで再生できるファイルを指定。空配列なら欄は非表示。
const CHARACTERS = [
  {
    name: "明導アキナ",
    image: "キャラクター画像/明導アキナ/明導アキナ.webp",
    sceneImage: "キャラクター画像/明導アキナ/場面写/アキナ&レザエル.webp",
    reading: "みょうどう あきな",
    cv: "宮田俊哉",
    photos: [
      "キャラクター画像/明導アキナ/場面写/奇跡の運命者14.webp",
      "キャラクター画像/明導アキナ/場面写/無双と奇跡11.webp",
      "キャラクター画像/明導アキナ/場面写/万化照らすは標の星3.webp",
      "キャラクター画像/明導アキナ/場面写/七つ目の願い14.webp",
      "キャラクター画像/明導アキナ/場面写/兄妹(きょうだい)10.webp",
      "キャラクター画像/明導アキナ/場面写/運命の時3.webp",
      "キャラクター画像/明導アキナ/場面写/運命の時6.webp",
      "キャラクター画像/明導アキナ/場面写/IMG_4157.webp",
      "キャラクター画像/明導アキナ/場面写/IMG_4757.webp",
      "キャラクター画像/明導アキナ/場面写/IMG_4809.webp",
      "キャラクター画像/明導アキナ/場面写/IMG_4731.webp",

    ],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"],
  },

  {
    name: "員弁ナオ",
    image: "キャラクター画像/員弁ナオ/員弁ナオ.webp",
    sceneImage: "キャラクター画像/員弁ナオ/場面写/ナオ.webp",
    reading: "いなべ なお",
    cv: "西尾夕香",
    photos: [
      "キャラクター画像/員弁ナオ/場面写/奇跡の運命者6.webp",
      "キャラクター画像/員弁ナオ/場面写/運命大戦5.webp",
      "キャラクター画像/員弁ナオ/場面写/運命大戦7.webp",
      "キャラクター画像/員弁ナオ/場面写/無双と奇跡2.webp",
      "キャラクター画像/員弁ナオ/場面写/無双と奇跡7.webp",
      "キャラクター画像/員弁ナオ/場面写/IMG_4490.webp",
      "キャラクター画像/員弁ナオ/場面写/夢想乙女3.webp",
      "キャラクター画像/員弁ナオ/場面写/IMG_4132.webp",
      "キャラクター画像/員弁ナオ/場面写/IMG_4474.webp",
      "キャラクター画像/員弁ナオ/場面写/IMG_4488.webp",
      "キャラクター画像/員弁ナオ/場面写/IMG_4815.webp",
    ],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"],
  },

  {
    name: "清蔵タイゾウ",
    image: "キャラクター画像/清蔵タイゾウ/清蔵タイゾウ.webp",
    sceneImage: "キャラクター画像/清蔵タイゾウ/場面写/タイゾウ.webp",
    overDressSceneImage: "キャラクター画像/清蔵タイゾウ/場面写/タイゾウ(will+Dress).webp",
    reading: "きよくら たいぞう",
    cv: "真野拓実",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"]
  },

  {
    name: "西塔ミコト",
    image: "キャラクター画像/西塔ミコト/西塔ミコト.webp",
    sceneImage: "キャラクター画像/西塔ミコト/場面写/ミコト.webp",
    reading: "さいとう みこと",
    cv: "岩田陽葵",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "伊勢木マサノリ",
    image: "キャラクター画像/伊勢木マサノリ/伊勢木マサノリ.webp",
    faceCrop: [50, 11.5, 21],
    sceneImage: "キャラクター画像/伊勢木マサノリ/場面写/マサノリ.webp",
    overDressSceneImage: "",
    reading: "いせき まさのり",
    cv: "森嶋秀太",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"],
    changeTo: "伊勢木マサノリ(幻影)"
  },

  {
    name: "呼続スオウ",
    image: "キャラクター画像/呼続スオウ/場面写/呼続スオウ.webp",
    faceCrop: [50, 13, 23],
    sceneImage: "キャラクター画像/呼続スオウ/場面写/スオウ.webp",
    reading: "よびつぎ すおう",
    cv: "川島零士",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"],
    changeTo: "呼続スオウ(幻影)"
  },

  {
    name: "明導ヒカリ(未来)",
    image: "キャラクター画像/明星エリカ/明導ヒカリ(未来).webp",
    faceCrop: [50, 12.4, 22],
    sceneImage: "キャラクター画像/明星エリカ/場面写/ヒカリ(未来).webp",
    reading: "みょうどう ひかり(みらい)",
    cv: "幸村恵理",
    photos: [
      "キャラクター画像/明星エリカ/場面写/ヒカリ(未来).webp",
      "キャラクター画像/明星エリカ/場面写/ヒカリ〈未来〉ファイトシーン.webp",
      "キャラクター画像/明星エリカ/場面写/ヒカリ(未来)ディヴァインスキル.webp",
      "キャラクター画像/明星エリカ/場面写/ヒカリ２.webp",
      "キャラクター画像/明星エリカ/場面写/IMG_4120.webp",
      "キャラクター画像/明星エリカ/場面写/IMG_1274.webp",
    ],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"],

    // 同一人物
    sameCharacterTo: "明星エリカ",

    // デッキは明星エリカと共有
    deckId: "hikari-erika"
  },

  {
    name: "藍川クオン",
    image: "キャラクター画像/藍川クオン/藍川クオン.webp",
    sceneImage: "キャラクター画像/藍川クオン/場面写/クオン.webp",
    reading: "あいかわ くおん",
    cv: "島崎信長",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "黒崎キョウマ",
    image: "キャラクター画像/黒崎キョウマ/黒崎キョウマ.webp",
    sceneImage: "キャラクター画像/黒崎キョウマ/場面写/キョウマ.webp",
    reading: "くろさき きょうま",
    cv: "水中雅章",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "向江ジンキ",
    image: "キャラクター画像/向江ジンキ/向江ジンキ.webp",
    sceneImage: "キャラクター画像/向江ジンキ/場面写/ジンキ.webp",
    overDressSceneImage: "キャラクター画像/向江ジンキ/場面写/ジンキ(will+Dress).webp",
    reading: "むかえ じんき",
    cv: "山下大輝",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"]
  },

  {
    name: "西園寺ユナ",
    image: "キャラクター画像/西園寺ユナ/西園寺ユナ.webp",
    sceneImage: "キャラクター画像/西園寺ユナ/場面写/ユナ.webp",
    reading: "さいおんじ ゆな",
    cv: "渡瀬結月",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "鼎センカ",
    image: "キャラクター画像/鼎センカ/鼎センカ.webp",
    sceneImage: "キャラクター画像/鼎センカ/場面写/センカ.webp",
    reading: "かなえ せんか",
    cv: "橘田いずみ/伊藤彩沙",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "明導ヒカリ",
    image: "キャラクター画像/明導ヒカリ/明導ヒカリ.webp",
    sceneImage: "キャラクター画像/明導ヒカリ/場面写/ヒカリ.webp",
    reading: "みょうどう ひかり",
    cv: "幸村恵理",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "シヴィルト(ナオ)",
    image: "キャラクター画像/シヴィルト/シヴィルト(ナオ).webp",
    sceneImage: "キャラクター画像/シヴィルト/場面写/シヴィルト(ナオ).webp",
    reading: "しゔぃると(なお)",
    cv: "釘宮理恵",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "御薬袋ミレイ",
    image: "キャラクター画像/御薬袋ミレイ/御薬袋ミレイ.webp",
    sceneImage: "キャラクター画像/御薬袋ミレイ/場面写/ミレイ.webp",
    overDressSceneImage: "",
    reading: "みなえ みれい",
    cv: "中島由貴",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"]
  },

  {
    name: "狐芝ライカ",
    image: "キャラクター画像/狐芝ライカ/狐芝ライカ(Divinez).webp",
    faceCrop: [50, 12.4, 22],
    sceneImage: "キャラクター画像/狐芝ライカ/場面写/ライカ(Divinez).webp",
    overDressSceneImage: "キャラクター画像/狐芝ライカ/場面写/ライカ(will+Dress).webp",
    reading: "こしば らいか",
    cv: "小笠原仁",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"],
    changeTo: "狐芝ライカ(幻影)"
  },

  {
    name: "大倉メグミ",
    image: "キャラクター画像/大倉メグミ/大倉メグミ(デラックス編).webp",
    faceCrop: [50, 12.8, 24],
    sceneImage: "キャラクター画像/大倉メグミ/場面写/メグミ.webp",
    overDressSceneImage: "キャラクター画像/大倉メグミ/場面写/メグミ(overDress).webp",
    reading: "おおくら めぐみ",
    cv: "進藤あまね",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"],
    changeTo: "大倉メグミ(幻影)"
  },

  {
    name: "ギィ",
    image: "キャラクター画像/ギィ/ギィ.webp",
    sceneImage: "キャラクター画像/ギィ/場面写/ギィ.webp",
    overDressSceneImage: "キャラクター画像/ギィ/場面写/ギィ(will+Dress).webp",
    reading: "ぎぃ",
    cv: "ギィ",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"]
  },

  {
    name: "八雲カゲツ",
    image: "キャラクター画像/八雲カゲツ/八雲カゲツ.webp",
    sceneImage: "キャラクター画像/八雲カゲツ/場面写/カゲツ.webp",
    reading: "やくも かげつ",
    cv: "大塚剛央",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "六王院スズネ",
    image: "キャラクター画像/六王院スズネ/六王院スズネ.webp",
    sceneImage: "キャラクター画像/六王院スズネ/場面写/スズネ.webp",
    reading: "ろくおういん すずね",
    cv: "千春",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "明星エリカ",
    image: "キャラクター画像/明星エリカ/明星エリカ.webp",
    faceCrop: [50, 12.8, 22],
    sceneImage: "キャラクター画像/明星エリカ/場面写/エリカ.webp",
    reading: "みょうじょう えりか",
    cv: "幸村恵理",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"],

    // 同一人物
    sameCharacterTo: "明導ヒカリ(未来)",

    // デッキは明導ヒカリ(未来)と共有
    deckId: "hikari-erika"
  },

  {
    name: "廻間ミチル",
    image: "キャラクター画像/廻間ミチル/廻間ミチル(Divinez).webp",
    overDressImage: "./キャラクター画像/廻間ミチル(overDress).webp",
    sceneImage: "キャラクター画像/廻間ミチル/場面写/ミチル.webp",
    overDressSceneImage: "キャラクター画像/廻間ミチル/場面写/ミチル(will+Dress).webp",
    reading: "はざま みちる",
    cv: "佐久間大介",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"]
  },

  {
    name: "美夜呼ルカ",
    image: "キャラクター画像/美夜呼ルカ/美夜呼ルカ.webp",
    sceneImage: "キャラクター画像/美夜呼ルカ/場面写/ルカ.webp",
    reading: "みやこ るか",
    cv: "日笠陽子",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "羽根山ウララ",
    image: "キャラクター画像/羽根山ウララ/羽根山ウララ.webp",
    sceneImage: "キャラクター画像/羽根山ウララ/場面写/ウララ.webp",
    overDressSceneImage: "キャラクター画像/羽根山ウララ/場面写/ウララ(will+Dress).webp",
    reading: "はねやま うらら",
    cv: "各務華梨",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"]
  },

  {
    name: "瀬戸トマリ",
    image: "./キャラクター画像/瀬戸トマリ.webp",
    sceneImage: "キャラクター画像/瀬戸トマリ/場面写/トマリ.webp",
    overDressSceneImage: "キャラクター画像/瀬戸トマリ/場面写/トマリ(will+Dress).webp",
    reading: "せと とまり",
    cv: "遠野ひかる",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"]
  },

  {
    name: "近導ユウユ",
    image: "キャラクター画像/近導ユウユ/近導ユウユ(Divinez).webp",
    overDressImage: "./キャラクター画像/近導ユウユ(overDress).webp",
    sceneImage: "キャラクター画像/近導ユウユ/場面写/ユウユ.webp",
    overDressSceneImage: "キャラクター画像/近導ユウユ/場面写/ユウユ(will+Dress).webp",
    reading: "こんどう ゆうゆ",
    cv: "蒼井翔太",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress", "Divinez"]
  },

  {
    name: "桃山ダンジ",
    image: "",
    sceneImage: "キャラクター画像/桃山ダンジ/場面写/ダンジ(will+Dress).webp",
    reading: "ももやま だんじ",
    cv: "小野友樹",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress"]
  },

  {
    name: "江端トウヤ",
    image: "",
    sceneImage: "キャラクター画像/江端トウヤ/場面写/トウヤ(will+Dress).webp",
    reading: "えばた とうや",
    cv: "内田雄馬",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress"]
  },

  {
    name: "石亀ザクサ",
    image: "",
    sceneImage: "キャラクター画像/石亀ザクサ/石亀ザクサ.webp",
    reading: "いしがめ ざくさ",
    cv: "伊藤昌弘",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress"]
  },

  {
    name: "惣川ハルカ",
    image: "",
    sceneImage: "キャラクター画像/惣川ハルカ/惣川ハルカ.webp",
    reading: "そうかわ はるか",
    cv: "大地葉",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress"]
  },

  {
    name: "ソフィー・ベル",
    image: "",
    sceneImage: "キャラクター画像/ソフィー・ベル/ソフィー・ベル.webp",
    reading: "ソフィー・ベル",
    cv: "三森すずこ",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress"]
  },

  {
    name: "サム",
    image: "",
    sceneImage: "キャラクター画像/サム/サム.webp",
    reading: "サミュエル・フレッドソン",
    cv: "前田誠二",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress"]
  },

  {
    name: "ハロナ・ウォーカー",
    image: "",
    sceneImage: "キャラクター画像/ハロナ・ウォーカー/ハロナ・ウォーカー.webp",
    reading: "ハロナ・ウォーカー",
    cv: "青木陽菜",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["overDress"]
  },


  {
    name: "石川カナミ",
    image: "キャラクター画像/石川カナミ/石川カナミ.webp",
    sceneImage: "キャラクター画像/石川カナミ/場面写/カナミ.webp",
    reading: "いしかわ かなみ",
    cv: "夏吉ゆうこ",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "石川クルミ",
    image: "キャラクター画像/石川クルミ/石川クルミ.webp",
    faceCrop: [50.4, 12.8, 24],
    sceneImage: "キャラクター画像/石川クルミ/場面写/クルミ.webp",
    // 一覧の画像と表示名。weightは抽選の比率（70:30なら70％と30％）。
    listImageVariants: [
      { src: "キャラクター画像/石川クルミ/場面写/クルミ.webp", name: "石川クルミ", weight: 70 },
      { src: "キャラクター画像/石川クルミ/場面写/クルミ(赫月).webp", name: "石川クルミ(赫月)", weight: 30 },
    ],
    imageChangeTo: "キャラクター画像/石川クルミ/石川クルミ(赫月).webp",
    imageChangeFaceCrop: [41, 12.8, 25.5],
    imageChangeName: "石川クルミ(赫月)",
    reading: "いしかわ くるみ",
    cv: "長谷川育美",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "明導ヒカリ(幻世界)",
    image: "キャラクター画像/明導ヒカリ/明導ヒカリ(幻世界).webp",
    sceneImage: "キャラクター画像/明導ヒカリ/場面写/ヒカリ(幻世界).webp",
    reading: "みょうどう ひかり(まぼろしせかい)",
    cv: "幸村恵理",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "呼続スオウ(幻影)",
    image: "キャラクター画像/呼続スオウ/呼続スオウ(幻影).webp",
    faceCrop: [49, 12.8, 24],
    sceneImage: "キャラクター画像/呼続スオウ/場面写/スオウ(幻影).webp",
    reading: "よびつぎ すおう(ふぁんとむ)",
    cv: "川島零士",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"],
    changeTo: "呼続スオウ"
  },

  {
    name: "伏見リュウガ",
    image: "キャラクター画像/伏見リュウガ/伏見リュウガ.webp",
    sceneImage: "キャラクター画像/伏見リュウガ/場面写/リュウガ.webp",
    reading: "ふしみ りゅうが",
    cv: "岡本信彦",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  },

  {
    name: "大倉メグミ(幻影)",
    image: "キャラクター画像/大倉メグミ/大倉メグミ(幻影).webp",
    faceCrop: [50, 12.8, 24],
    sceneImage: "キャラクター画像/大倉メグミ/場面写/メグミ(幻影).webp",
    reading: "おおくら めぐみ(ふぁんとむ)",
    cv: "進藤あまね",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"],
    changeTo: "大倉メグミ"
  },

  {
    name: "伊勢木マサノリ(幻影)",
    image: "キャラクター画像/伊勢木マサノリ/伊勢木マサノリ(幻影).webp",
    faceCrop: [50.4, 11.9, 22],
    sceneImage: "キャラクター画像/伊勢木マサノリ/場面写/マサノリ(幻影).webp",
    reading: "いせき まさのり(ふぁんとむ)",
    cv: "森嶋秀太",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"],
    changeTo: "伊勢木マサノリ"
  },

  {
    name: "狐芝ライカ(幻影)",
    image: "キャラクター画像/狐芝ライカ/狐芝ライカ(幻影).webp",
    faceCrop: [49, 12.8, 22],
    sceneImage: "キャラクター画像/狐芝ライカ/場面写/ライカ(幻影).webp",
    reading: "こしば らいか(ふぁんとむ)",
    cv: "小笠原仁",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"],
    changeTo: "狐芝ライカ"
  },

  {
    name: "ガブエリウス(幻影)",
    image: "キャラクター画像/ガブエリウス/ガブエリウス(幻影).webp",
    sceneImage: "キャラクター画像/ガブエリウス/場面写/ガブエリウス(幻影).webp",
    reading: "がぶえりうす(ふぁんとむ)",
    cv: "福山潤",
    photos: ["仮素材/仮画像.svg"],
    videos: [{ src: "仮素材/仮動画.webm", thumbnail: "仮素材/仮画像.svg", title: "仮動画（表示確認用・動画ファイル未配置）" }],

    description: "",
    series: ["Divinez"]
  }
];



// ========================================
// 状態管理
// ========================================

let selectedCreationMethod = "";
let selectedNation = "";
let selectedCharacter = "";
let selectedSeries = "all";

// ========================================
// デッキレシピデータ
// ========================================
//
// VG-registered-recipes.jsonから読み込んだ
// 再現デッキの情報を保存します。
//
// ========================================

let deckRecipes = [];



// ========================================
// デッキレシピ読み込み
// ========================================

// JSON文字列内のURLや // は保持し、文字列の外のコメントだけ空白に置き換える。
function parseRecipeJsonc(text) { return VGDeckRecipes.parse(text); }

async function loadDeckRecipes() {

  try {

    deckRecipes = await VGDeckRecipes.load({fresh: false});

  } catch (error) {

    deckRecipes = [];

    console.error(
      "デッキレシピJSONの読み込みに失敗しました。",
      error
    );

  }

}


// ========================================
// HTML要素取得
// ========================================

const creationMethodButtons =
  document.querySelectorAll(".creation-method-button");

const characterGrid =
  document.querySelector(".character-grid");



// ========================================
// シリーズボタン作成
// ========================================

function createSeriesButtons() {

  const seriesSelection =
    document.querySelector(".series-selection");

  if (!seriesSelection) {
    return;
  }

  const seriesButtonContainer =
    seriesSelection.querySelector(".series-button-container");

  if (!seriesButtonContainer) {
    return;
  }

  seriesButtonContainer.innerHTML = "";



  // ========================================
  // すべて
  // ========================================

  const allButton =
    document.createElement("button");

  allButton.type = "button";
  allButton.className = "series-button selected";
  allButton.textContent = "すべて";
  allButton.dataset.series = "all";

  seriesButtonContainer.appendChild(allButton);



  // ========================================
  // シリーズ一覧
  // ========================================

  const seriesList = [];

  CHARACTERS.forEach(character => {

    if (!character.series) {
      return;
    }

    character.series.forEach(series => {

      if (!seriesList.includes(series)) {
        seriesList.push(series);
      }

    });

  });



  // ========================================
  // シリーズボタン作成
  // ========================================

  seriesList.forEach(series => {

    const button =
      document.createElement("button");

    button.type = "button";
    button.className = "series-button";



    // ========================================
    // シリーズ名表示
    // ========================================

    button.textContent =
      `${series}シリーズ`;



    button.dataset.series =
      series;

    seriesButtonContainer.appendChild(button);

  });



  // ========================================
  // シリーズボタンイベント
  // ========================================

  const seriesButtons =
    seriesButtonContainer.querySelectorAll(
      ".series-button"
    );

  seriesButtons.forEach(button => {

    button.addEventListener("click", () => {

      seriesButtons.forEach(button => {

        button.classList.remove(
          "selected"
        );

      });

      button.classList.add(
        "selected"
      );



      selectedSeries =
        button.dataset.series;



      displayCharacters(
        selectedSeries
      );

    });

  });

}



// ========================================
// キャラクター表示
// ========================================

// ページを開いた際に一度だけ抽選し、シリーズの切り替えでは再抽選しない。
const characterListImageSelections = new Map();
function selectCharacterListImage(character, fallback, random = Math.random) {
  const choices = (character.listImageVariants || []).filter(item => item.src && Number.isFinite(item.weight) && item.weight > 0);
  if (!choices.length) return fallback;
  if (!characterListImageSelections.has(character.name)) {
    let pick = random() * choices.reduce((sum, item) => sum + item.weight, 0);
    let selected = choices[choices.length - 1].src;
    for (const item of choices) {
      pick -= item.weight;
      if (pick < 0) { selected = item.src; break; }
    }
    characterListImageSelections.set(character.name, selected);
  }
  return characterListImageSelections.get(character.name);
}

function displayCharacters(series = "all") {

  if (!characterGrid) {
    return;
  }

  characterGrid.innerHTML = "";



  // ========================================
  // 表示対象キャラクター
  // ========================================

  let filteredCharacters =
    CHARACTERS;

  if (series !== "all") {

    filteredCharacters =
      CHARACTERS.filter(character => {

        return character.series &&
          character.series.includes(series);

      });

  }



  // ========================================
  // overDressシリーズの場合
  // 専用の並び順に変更
  // ========================================

  if (series === "overDress") {

    filteredCharacters.sort((a, b) => {

      const aIndex =
        OVERDRESS_CHARACTER_ORDER.indexOf(
          a.name
        );

      const bIndex =
        OVERDRESS_CHARACTER_ORDER.indexOf(
          b.name
        );



      // 両方とも並び順に指定されていない
      // 場合は現在の順番を維持
      if (
        aIndex === -1 &&
        bIndex === -1
      ) {

        return 0;

      }



      // aだけ指定されている
      if (aIndex === -1) {

        return 1;

      }



      // bだけ指定されている
      if (bIndex === -1) {

        return -1;

      }



      // 指定された順番で並べる
      return aIndex - bIndex;

    });

  }



  // ========================================
  // キャラクターカード作成
  // ========================================

  filteredCharacters.forEach(character => {

    const card =
      document.createElement("article");

    card.className =
      "character-card";



    // ========================================
    // キャラクター画像
    // ========================================

    const imageContainer =
      document.createElement("div");

    imageContainer.className =
      "character-image";



    // ========================================
    // 表示する画像を決定
    // ========================================
    //
    // 通常
    // → sceneImage
    //
    // sceneImageが未設定の場合
    // → image（立ち絵）
    //
    // overDressシリーズを選択していて
    // overDressSceneImageが設定されている場合
    // → overDressSceneImage
    //
    // overDressSceneImageが未設定の場合
    // → overDressImage
    //
    // overDressImageも未設定の場合
    // → sceneImage
    //
    // sceneImageも未設定の場合
    // → image（立ち絵）
    //
    // ========================================

    let displayImage =
      character.sceneImage ||
      character.image ||
      "";



    if (
      series === "overDress"
    ) {

      displayImage =
        character.overDressSceneImage ||
        character.overDressImage ||
        character.sceneImage ||
        character.image ||
        "";

    }



    // ========================================
    // 画像表示
    // ========================================

    displayImage = selectCharacterListImage(character, displayImage);
    const displayName = (character.listImageVariants || []).find(item => item.src === displayImage)?.name || character.name;
    if (displayImage) {

      const image =
        document.createElement("img");

      image.src =
        displayImage;

      image.alt =
        displayName;

      imageContainer.appendChild(
        image
      );

    } else {

      imageContainer.textContent =
        "画像";

    }



    // ========================================
    // キャラクター名
    // ========================================

    const name =
      document.createElement("h3");

    name.className =
      "character-name";

    name.textContent =
      displayName;



    // ========================================
    // カードに追加
    // ========================================

    card.appendChild(
      imageContainer
    );

    card.appendChild(
      name
    );

    characterGrid.appendChild(
      card
    );



    // ========================================
    // キャラクタークリック
    // ========================================

    card.addEventListener("click", () => {

      selectedCharacter =
        character.name;

      openCharacterPopup(
        character
      );

    });

  });

}

// ========================================
// カード詳細ポップアップ
// ========================================

function openDeckCardDetailPopup(card) {

  // ========================================
  // カード情報がない場合
  // ========================================

  if (!card) {

    return;

  }


  // ========================================
  // 既存のカード詳細ポップアップを削除
  // ========================================

  const existingPopup =
    document.querySelector(
      ".deck-card-detail-popup-overlay"
    );

  if (existingPopup) {

    existingPopup.remove();

  }


  // ========================================
  // オーバーレイ
  // ========================================

  const overlay =
    document.createElement("div");

  overlay.className =
    "deck-card-detail-popup-overlay";


  // ========================================
  // ポップアップ本体
  // ========================================

  const popup =
    document.createElement("div");

  popup.className =
    "deck-card-detail-popup";


  // ========================================
  // 閉じるボタン
  // ========================================

  const closeButton =
    document.createElement("button");

  closeButton.type =
    "button";

  closeButton.className =
    "deck-card-detail-popup-close";

  closeButton.textContent =
    "×";


  // ========================================
  // 上部エリア
  // ========================================

  const topArea =
    document.createElement("div");

  topArea.className =
    "deck-card-detail-popup-top";


  // ========================================
  // カード画像
  // ========================================

  if (
    card.image
  ) {

    const cardImage =
      document.createElement("img");

    cardImage.className =
      "deck-card-detail-popup-image";


    // ========================================
    // cards_data.jsonは
    // VGカードリストフォルダにあるため
    // 相対パスを補正
    // ========================================

    if (
      card.image.startsWith("data:") ||
      card.image.startsWith("http://") ||
      card.image.startsWith("https://")
    ) {
      cardImage.src =
        card.image;
    } else {
      cardImage.src =
        "../VGカードリスト/" +
        card.image.replace(
          /^\.?\.?\//,
          ""
        );
    }


    cardImage.alt =
      card.name ||
      card.cardId ||
      "";


    topArea.appendChild(
      cardImage
    );

  }


  // ========================================
  // 基本情報
  // ========================================

  const basicInfo =
    document.createElement("div");

  basicInfo.className =
    "deck-card-detail-popup-info";


  // ========================================
  // 収録パック
  // ========================================

  const packTitle =
    document.createElement("h3");

  packTitle.className =
    "deck-card-detail-popup-heading";

  packTitle.textContent =
    "収録パック";

  basicInfo.appendChild(
    packTitle
  );


  // ========================================

  // 収録パック表示

  // ========================================

  const packText =
    document.createElement("p");

  packText.className =
    "deck-card-detail-popup-pack";

  packText.textContent =
    getCardPackName(card);

  if (
    packText.textContent
  ) {
    basicInfo.appendChild(
      packText
    );
  }

  // ========================================
  // カード名
  // ========================================

  const cardName =
    document.createElement("h2");

  cardName.className =
    "deck-card-detail-popup-name";

  cardName.textContent =
    card.name ||
    "";

  basicInfo.appendChild(
    cardName
  );


  // ========================================
  // 読み
  // ========================================

  if (
    card.furigana
  ) {

    const furigana =
      document.createElement("p");

    furigana.className =
      "deck-card-detail-popup-furigana";

    furigana.textContent =
      `（${card.furigana}）`;

    basicInfo.appendChild(
      furigana
    );

  }


  // ========================================
  // 区切り線
  // ========================================

  const topLine =
    document.createElement("hr");

  topLine.className =
    "deck-card-detail-popup-line";

  basicInfo.appendChild(
    topLine
  );


  // ========================================
  // 詳細情報作成
  // ========================================

  function addDetail(
    label,
    value
  ) {

    if (
      value === undefined ||
      value === null ||
      value === ""
    ) {

      return;

    }


    const detail =
      document.createElement("p");

    detail.className =
      "deck-card-detail-popup-detail";


    const labelElement =
      document.createElement("strong");

    labelElement.textContent =
      `${label}：`;


    detail.appendChild(
      labelElement
    );

    detail.appendChild(
      document.createTextNode(
        value
      )
    );


    basicInfo.appendChild(
      detail
    );

  }


  // ========================================
  // カード番号
  // ========================================

  addDetail(
    "カード番号",
    card.cardId
  );


  // ========================================
  // グレード
  // ========================================

  addDetail(
    "グレード",
    card.grade
  );


  // ========================================
  // カードの種類
  // ========================================

  addDetail(
    "カードの種類",
    card.cardType
  );
  const { race, orderSubtype } = VGCardMetadata.normalizeOrderSubtype(card);
  addDetail("オーダーの種類", orderSubtype);


  // ========================================
  // トリガー
  // ========================================

  addDetail(
    "トリガー",
    card.triggerType
  );


  // ========================================
  // パワー
  // ========================================

  addDetail(
    "パワー",
    card.power
  );


  // ========================================
  // ガード値
  // ========================================

  addDetail(
    "ガード値",
    card.shield
  );


  // ========================================
  // 国家
  // ========================================

  const nation =
    Array.isArray(card.nation)
      ? card.nation.join(" / ")
      : card.nation;

  addDetail(
    "国家",
    nation
  );


  // ========================================
  // クラン
  // ========================================

  addDetail(
    "クラン",
    card.clan
  );


  // ========================================
  // 種族・種類
  // ========================================

  addDetail(
    "種族・種類",
    race
  );


  // ========================================
  // レアリティ
  // ========================================

  addDetail(
    "レアリティ",
    card.rarity
  );


  topArea.appendChild(
    basicInfo
  );


  // ========================================
  // 効果テキスト
  // ========================================

  const effectArea =
    document.createElement("div");

  effectArea.className =
    "deck-card-detail-popup-effect";


  const effectTitle =
    document.createElement("h3");

  effectTitle.className =
    "deck-card-detail-popup-heading";

  effectTitle.textContent =
    "効果テキスト";


  effectArea.appendChild(
    effectTitle
  );


  const effectText =
    document.createElement("p");

  effectText.className =
    "deck-card-detail-popup-effect-text";

  effectText.textContent =
    card.effect ||
    "";


  effectArea.appendChild(
    effectText
  );


  // ========================================
  // ポップアップ構築
  // ========================================

  popup.appendChild(
    closeButton
  );

  popup.appendChild(
    topArea
  );

  popup.appendChild(
    effectArea
  );

  overlay.appendChild(
    popup
  );

  document.body.appendChild(
    overlay
  );


  // ========================================
  // 閉じる処理
  // ========================================

  closeButton.addEventListener(
    "click",
    () => {

      overlay.remove();

    }
  );


  // ========================================
  // 背景クリックで閉じる
  // ========================================

  overlay.addEventListener(
    "click",
    event => {

      if (
        event.target ===
        overlay
      ) {

        overlay.remove();

      }

    }
  );


  // ========================================
  // ESCキーで閉じる
  // ========================================

  function handleEscape(
    event
  ) {

    if (
      event.key === "Escape"
    ) {

      overlay.remove();

      document.removeEventListener(
        "keydown",
        handleEscape
      );

    }

  }

  document.addEventListener(
    "keydown",
    handleEscape
  );

}

// ========================================
// デッキレシピ確認ポップアップ
// ========================================

function openStoredDeckPopup(deck, cardById, navigation) {
  const entries = pairs => pairs.map(([cardNumber, quantity]) => ({
    cardNumber, quantity, cardData: cardById.get(cardNumber)
  }));
  const rideSlots = VGDeckRules.slots(deck, cardById);
  openDeckRecipePopup({
    title: deck.name,
    rideDeck: entries(rideSlots.filter(slot => deck.ride[slot.key]).map(slot => [deck.ride[slot.key], 1])),
    mainDeck: entries(Object.entries(deck.main || {})),
    gDeck: entries(Object.entries(deck.g || {})),
  }, {...navigation, warnings: VGDeckRules.completionWarnings(deck, cardById)});
}

function openDeckRecipePopup(recipe, { editUrl, createUrl, warnings = [] } = {}) {
  const deckUrl = editUrl || createUrl;

  // ========================================
  // 既存のデッキレシピポップアップ削除
  // ========================================

  const existingPopup =
    document.querySelector(
      ".deck-recipe-popup-overlay"
    );

  if (existingPopup) {

    existingPopup.remove();

  }



  // ========================================
  // オーバーレイ
  // ========================================

  const overlay =
    document.createElement("div");

  overlay.className =
    "deck-recipe-popup-overlay";



  // ========================================
  // ポップアップ本体
  // ========================================

  const popup =
    document.createElement("div");

  popup.className =
    "deck-recipe-popup";
  popup.setAttribute("role", "dialog");
  popup.setAttribute("aria-label", recipe.title || "デッキ内容");



  // ========================================
  // 閉じるボタン
  // ========================================

  const closeButton =
    document.createElement("button");

  closeButton.type =
    "button";

  closeButton.className =
    "deck-recipe-popup-close";

  closeButton.textContent =
    "×";

  closeButton.setAttribute(
    "aria-label",
    "閉じる"
  );



  // ========================================
  // レシピタイトル
  // ========================================

  const title =
    document.createElement("h2");

  title.className =
    "deck-recipe-popup-title";

  const recipeTitle =
    recipe.title ||
    recipe.recipeId ||
    "";

  if (deckUrl) title.textContent = recipeTitle;
  else title.append(formatVGRecipeTitle(recipeTitle));



  // ========================================
  // ポップアップ内容
  // ========================================

  const content =
    document.createElement("div");

  content.className =
    "deck-recipe-popup-content";
  if (!deckUrl) {
    const entries = [...(recipe.rideDeck || []), ...(recipe.mainDeck || []), ...(recipe.gDeck || [])];
    const historic = VGDeckRules.historicRecipe(recipeTitle);
    const restricted = VGDeckRules.usageErrors(recipe, entries.map(e => [e.cardNumber, e.quantity ?? e.count ?? 1]), getCardByNumber);
    if (historic || restricted.length) {
      const note = document.createElement("p");
      note.style.color = "#b00020";
      note.textContent = "※アニメ再現デッキレシピのため、現行のファイターズルールには沿わない内容となっています。 予めご了承ください。";
      content.append(note);
    }
  }
  if (warnings.length) {
    const warning = document.createElement("p");
    warning.className = "saved-deck-warning";
    warning.textContent = `⚠ 未完成：${warnings.join("／")}`;
    content.appendChild(warning);
  }



  // ========================================
  // ライドデッキ
  // ========================================

  // ========================================
  // デッキカード表示作成
  // ========================================

  function createDeckCardList(
    deckCards
  ) {

    const cardList =
      document.createElement("div");

    cardList.className =
      "deck-recipe-popup-card-list";


    // ========================================
    // カードを表示
    // ========================================

    deckCards.forEach(
      deckCard => {

        // ========================================
        // カード情報を取得
        // ========================================

        const card =
          deckCard.cardData ||
          getCardByNumber(
            deckCard.cardNumber
          );


        // ========================================
        // カード表示
        // ========================================

        const cardItem =
          document.createElement("div");

        cardItem.className =
          "deck-recipe-popup-card";

        // ========================================
        // カードクリック
        // ========================================

        cardItem.addEventListener(
          "click",
          () => {

            openDeckCardDetailPopup(
              card
            );

          }
        );

        // ========================================
        // カード画像
        // ========================================

        if (
          card &&
          card.image
        ) {

          const cardImage =
            document.createElement("img");

          cardImage.className =
            "deck-recipe-popup-card-image";

          cardImage.src =
            card.image;

          cardImage.alt =
            card.name ||
            deckCard.cardNumber ||
            "";

          cardItem.appendChild(
            cardImage
          );

        }


        // ========================================
        // カード情報
        // ========================================

        const cardInfo =
          document.createElement("div");

        cardInfo.className =
          "deck-recipe-popup-card-info";


        // ========================================
        // カード名
        // ========================================

        const cardName =
          document.createElement("div");

        cardName.className =
          "deck-recipe-popup-card-name";

        cardName.textContent =
          card
            ? card.name
            : deckCard.cardNumber;


        cardInfo.appendChild(
          cardName
        );


        // ========================================
        // カード番号
        // ========================================

        const cardNumber =
          document.createElement("div");

        cardNumber.className =
          "deck-recipe-popup-card-number";

        cardNumber.textContent =
          deckCard.cardNumber ||
          "";


        cardInfo.appendChild(
          cardNumber
        );


        // ========================================
        // 枚数
        // ========================================

        const cardQuantity =
          document.createElement("div");

        cardQuantity.className =
          "deck-recipe-popup-card-quantity";

        cardQuantity.textContent =
          `${deckCard.quantity ?? deckCard.count ?? 1}枚`;


        cardInfo.appendChild(
          cardQuantity
        );


        // ========================================
        // カード情報を追加
        // ========================================

        cardItem.appendChild(
          cardInfo
        );


        // ========================================
        // カードを一覧に追加
        // ========================================

        cardList.appendChild(
          cardItem
        );

      }
    );


    return cardList;

  }

  const rideDeckTitle =
    document.createElement("h3");

  rideDeckTitle.className =
    "deck-recipe-popup-section-title";

  rideDeckTitle.textContent =
    "ライドデッキ";



  content.appendChild(
    rideDeckTitle
  );

  // ========================================
  // ライドデッキカード表示エリア
  // ========================================

  const rideCard = entry => entry.cardData || getCardByNumber(entry.cardNumber);
  const rideCards = [...(recipe.rideDeck || [])].sort((a, b) => VGDeckRules.compareRideCards(rideCard(a), rideCard(b)));
  const rideDeck = createDeckCardList(rideCards);

  content.appendChild(
    rideDeck
  );



  // ========================================
  // メインデッキ
  // ========================================

  const mainDeckTitle =
    document.createElement("h3");

  mainDeckTitle.className =
    "deck-recipe-popup-section-title";

  mainDeckTitle.textContent =
    "メインデッキ";



  content.appendChild(
    mainDeckTitle
  );

  const gradeSummary = document.createElement("p");
  gradeSummary.className = "deck-grade-summary";
  const previewCards = new Map((recipe.mainDeck || []).map(entry => [entry.cardNumber, entry.cardData]));
  gradeSummary.textContent = VGDeckRecipes.gradeSummary(
    (recipe.mainDeck || []).map(card => [card.cardNumber, card.quantity ?? card.count ?? 1]),
    id => previewCards.get(id) || getCardByNumber(id)
  );
  content.appendChild(gradeSummary);



  // ========================================
  // メインデッキカード表示エリア
  // ========================================

  const mainDeck =
    createDeckCardList(
      [...(recipe.mainDeck || [])].sort((a, b) => VGDeckRules.compareDisplayCards(
        a.cardData || getCardByNumber(a.cardNumber) || { cardId: a.cardNumber },
        b.cardData || getCardByNumber(b.cardNumber) || { cardId: b.cardNumber }, compareCards, true))
    );

  content.appendChild(
    mainDeck
  );
  if (recipe.gDeck?.length) {
    const heading = document.createElement("h3");
    heading.className = "deck-recipe-popup-section-title";
    heading.textContent = "Gデッキ";
    content.append(heading, createDeckCardList(recipe.gDeck));
  }

  // ========================================
  // このレシピで作成ボタン
  // ========================================

  const createRecipeButton =
    document.createElement("button");

  createRecipeButton.type =
    "button";

  createRecipeButton.className =
    "deck-recipe-popup-create-button";

  createRecipeButton.textContent =
    createUrl ? "このデッキで作成" : editUrl ? "このデッキを編集" : "このレシピで作成";

  // ========================================
  // このレシピで作成ボタンクリック
  // ========================================

  createRecipeButton.addEventListener(
    "click",
    () => {
      if (deckUrl) {
        const link = document.createElement("a");
        link.href = deckUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        document.body.append(link);
        link.click();
        link.remove();
        if (createUrl) overlay.remove();
        return;
      }

      // ========================================
      // デッキ作成方法を保存
      // ========================================

      sessionStorage.setItem(
        "deckCreationMethod",
        "recipe"
      );

      // ========================================
      // デッキ種類を保存
      // ========================================

      sessionStorage.setItem(
        "deckType",
        "再現デッキ"
      );

      // ========================================
      // 国家を保存
      // ========================================

      sessionStorage.setItem(
        "selectedDeckNation",
        recipe.nation || ""
      );

      // ========================================
      // キャラクターを保存
      // ========================================

      sessionStorage.setItem(
        "selectedDeckCharacter",
        recipe.character || ""
      );

      // ========================================
      // 選択したレシピを保存
      // ========================================

      sessionStorage.setItem(
        "selectedDeckRecipe",
        JSON.stringify({ recipeId: recipe.recipeId })
      );

      // ========================================
      // ライドデッキを保存
      // ========================================

      const saveRideDeckCards =
        (recipe.rideDeck || []).map(
          deckCard => ({
            cardNumber:
              deckCard.cardNumber,
            quantity:
              deckCard.quantity ?? 1
          })
        );

      sessionStorage.setItem(
        "selectedRideDeckCards",
        JSON.stringify(
          saveRideDeckCards
        )
      );

      // ========================================
      // メインデッキを保存
      // ========================================

      const saveMainDeckCards =
        (recipe.mainDeck || []).map(
          deckCard => ({
            cardNumber:
              deckCard.cardNumber,
            quantity:
              deckCard.quantity ?? 1
          })
        );

      sessionStorage.setItem(
        "selectedMainDeckCards",
        JSON.stringify(
          saveMainDeckCards
        )
      );

      // ========================================
      // レシピ確認ポップアップを閉じる
      // ========================================

      overlay.remove();

      // ========================================
      // デッキメニューへ移動
      // ========================================

      goToDeckMenu();
    }
  );

  // ========================================
  // 作成ボタンを追加
  // ========================================

  content.appendChild(
    createRecipeButton
  );
  // 同じレシピを複数話で使う場合も、各話の写真・動画を分けて表示する。
  for (const episode of recipe.episodes || []) {
    if (!(episode.photos?.length || episode.videos?.length)) continue;
    const section = document.createElement("section");
    section.className = "recipe-episode-media";
    const title = document.createElement("h3");
    title.textContent = episode.title || `第${episode.episode}話`;
    section.append(title);
    appendCharacterMedia(section, {
      name: `${recipe.character || ""} ${title.textContent}`.trim(),
      photos: episode.photos,
      videos: episode.videos,
    });
    content.append(section);
  }



  // ========================================
  // ポップアップ構築
  // ========================================

  popup.appendChild(
    closeButton
  );

  popup.appendChild(
    title
  );

  popup.appendChild(
    content
  );

  overlay.appendChild(
    popup
  );

  document.body.appendChild(
    overlay
  );



  // ========================================
  // 閉じる処理
  // ========================================

  closeButton.addEventListener(
    "click",
    () => {

      overlay.remove();

    }
  );



  // ========================================
  // 背景クリックで閉じる
  // ========================================

  overlay.addEventListener(
    "click",
    event => {

      if (
        event.target ===
        overlay
      ) {

        overlay.remove();

      }

    }
  );



  // ========================================
  // ESCキーで閉じる
  // ========================================

  function handleEscape(event) {

    if (event.key === "Escape") {

      overlay.remove();

      document.removeEventListener(
        "keydown",
        handleEscape
      );

    }

  }

  document.addEventListener(
    "keydown",
    handleEscape
  );

}

// ========================================
// キャラクターポップアップ
// ========================================

function appendCharacterMedia(container, character) {
  const photos = (character.photos || []).filter(src => typeof src === "string" && src.trim());
  const videos = (character.videos || []).filter(item => item && typeof item.src === "string" && item.src.trim());
  if (!photos.length && !videos.length) return;
  const section = document.createElement("section");
  section.className = "character-media";
  if (photos.length) {
    const heading = document.createElement("h3"); heading.textContent = "写真";
    const viewport = document.createElement("div"); viewport.className = "character-photo-viewport";
    const track = document.createElement("div"); track.className = "character-photo-track";
    track.style.setProperty("--slide-duration", `${Math.max(15, photos.length * 6)}s`);
    const group = document.createElement("div"); group.className = "character-photo-group";
    photos.forEach((src, index) => {
      const img = document.createElement("img"); img.src = src; img.alt = `${character.name}の写真 ${index + 1}`;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "character-photo-button";
      button.setAttribute("aria-label", `${img.alt}を拡大`);
      button.append(img);
      group.append(button);
    });
    track.append(group); viewport.append(track);
    // 複製されたスライドも同じクリック処理で拡大する。
    viewport.addEventListener("click", event => {
      const button = event.target.closest(".character-photo-button");
      if (!button) return;
      const img = button.querySelector("img");
      openCharacterPhoto(img.src, img.alt);
    });
    // 写真が少なくても表示幅を埋め、最後の写真の直後に先頭をつなぐ。
    // 1組分だけ移動するので、ループの境目でも同じ順序・位置が続く。
    const loopObserver = new ResizeObserver(() => {
      const width = group.getBoundingClientRect().width;
      if (!width) return;
      track.style.setProperty("--slide-distance", `${-width}px`);
      const copies = Math.max(2, Math.ceil(viewport.clientWidth / width) + 1);
      while (track.children.length > copies) track.lastElementChild.remove();
      while (track.children.length < copies) {
        const copy = group.cloneNode(true);
        copy.setAttribute("aria-hidden", "true");
        copy.querySelectorAll("button").forEach(button => button.tabIndex = -1);
        track.append(copy);
      }
    });
    loopObserver.observe(viewport);
    const pause = document.createElement("button"); pause.type = "button"; pause.textContent = "スライドを一時停止";
    pause.setAttribute("aria-pressed", "false");
    pause.addEventListener("click", () => {
      const paused = track.classList.toggle("is-paused");
      pause.textContent = paused ? "スライドを再開" : "スライドを一時停止";
      pause.setAttribute("aria-pressed", String(paused));
    });
    section.append(heading, viewport, pause);
  }
  if (videos.length) {
    const heading = document.createElement("h3"); heading.textContent = "動画";
    const list = document.createElement("div"); list.className = "character-video-list";
    videos.forEach((item, index) => {
      const button = document.createElement("button"); button.type = "button";
      const title = item.title || `${character.name}の動画 ${index + 1}`;
      if (item.thumbnail) {
        const img = document.createElement("img"); img.src = item.thumbnail; img.alt = ""; img.loading = "lazy"; button.append(img);
      }
      const label = document.createElement("span"); label.className = "character-video-label";
      const icon = document.createElement("span"); icon.textContent = "▶"; icon.setAttribute("aria-hidden", "true");
      const caption = document.createElement("span"); caption.className = "character-video-title"; caption.textContent = title;
      label.append(icon, caption);
      button.append(label);
      button.addEventListener("click", () => openCharacterVideo(item, title));
      list.append(button);
    });
    section.append(heading, list);
  }
  container.append(section);
}

function openCharacterPhoto(src, title) {
  const dialog = document.createElement("dialog");
  dialog.className = "character-photo-dialog";
  dialog.setAttribute("aria-label", title);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "character-photo-dialog-close";
  close.textContent = "×";
  close.setAttribute("aria-label", "拡大画像を閉じる");
  const img = document.createElement("img");
  img.src = src;
  img.alt = title;
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("keydown", event => {
    if (event.key === "Escape") event.stopPropagation();
  });
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.append(close, img);
  document.body.append(dialog);
  dialog.showModal();
}

function openCharacterVideo(item, title) {
  const dialog = document.createElement("dialog"); dialog.className = "character-video-dialog"; dialog.setAttribute("aria-label", title);
  const heading = document.createElement("h3"); heading.textContent = title;
  const close = document.createElement("button"); close.type = "button"; close.textContent = "閉じる";
  dialog.append(close, heading);
  const youtube = VGRecipeStore.youtubeVideo(item.src);
  if (youtube) {
    const frame = document.createElement("iframe");
    frame.src = youtube.embed;
    frame.title = title;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.allow = "encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    const link = document.createElement("a");
    link.href = youtube.watch;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "YouTubeで見る";
    dialog.append(frame, link);
  } else {
    const video = document.createElement("video"); video.src = item.src; video.controls = true; video.playsInline = true; video.preload = "metadata";
    if (item.thumbnail) video.poster = item.thumbnail;
    const full = document.createElement("button"); full.type = "button"; full.textContent = "全画面";
    const status = document.createElement("p"); status.setAttribute("role", "status");
    full.hidden = !video.requestFullscreen && !video.webkitEnterFullscreen;
    full.addEventListener("click", async () => {
      try { if (video.requestFullscreen) await video.requestFullscreen(); else video.webkitEnterFullscreen(); }
      catch { status.textContent = "全画面にできませんでした。動画の再生コントロールもお試しください。"; }
    });
    video.addEventListener("error", () => { status.textContent = "動画を読み込めません。ファイルの場所と動画形式を確認してください。"; });
    dialog.addEventListener("close", () => { video.pause(); video.removeAttribute("src"); video.load(); });
    dialog.append(video, full, status);
  }
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("keydown", event => { if (event.key === "Escape") event.stopPropagation(); });
  dialog.addEventListener("click", event => {
    const r = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

function characterPortrait(character) {
  if (selectedSeries === "overDress" && character.overDressImage) {
    return { src: character.overDressImage, crop: character.overDressFaceCrop };
  }
  return { src: character.image || "", crop: character.faceCrop };
}

function setChangePortrait(button, name, { src, crop = [50, 13, 23] }) {
  const face = button.querySelector("img");
  const [x, y, width] = crop;
  face.style.width = `${10000 / width}%`;
  face.style.transform = `translate(-${x}%, -${y}%)`;
  if (src) face.src = src;
  else face.removeAttribute("src");
  button.setAttribute("aria-label", `Change：${name}に切り替え`);
}

function createCharacterChangeButton(name, portrait, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "character-popup-change";

  const frame = document.createElement("span");
  frame.className = "character-popup-change-portrait";
  const face = document.createElement("img");
  face.alt = "";
  face.decoding = "async";
  frame.append(face);

  const label = document.createElement("span");
  label.className = "character-popup-change-label";
  label.textContent = "Change";
  button.append(frame, label);
  setChangePortrait(button, name, portrait);
  button.addEventListener("click", onClick);
  return button;
}

function openCharacterPopup(character) {

  // ========================================
  // 既存ポップアップ削除
  // ========================================

  const existingPopup =
    document.querySelector(
      ".character-popup-overlay"
    );

  if (existingPopup) {

    existingPopup.remove();

  }



  // ========================================
  // オーバーレイ
  // ========================================

  const overlay =
    document.createElement("div");

  overlay.className =
    "character-popup-overlay";



  // ========================================
  // ポップアップ本体
  // ========================================

  const popup =
    document.createElement("div");

  popup.className =
    "character-popup";



  // ========================================
  // 閉じるボタン
  // ========================================

  const closeButton =
    document.createElement("button");

  closeButton.type =
    "button";

  closeButton.className =
    "character-popup-close";

  closeButton.textContent =
    "×";

  closeButton.setAttribute(
    "aria-label",
    "閉じる"
  );



  // ========================================
  // 画像エリア
  // ========================================

  const popupImage =
    document.createElement("div");

  popupImage.className =
    "character-popup-image";



  // ========================================
  // ポップアップで使用する画像
  // ========================================
  //
  // ポップアップでは場面写を使用せず
  // キャラクターの立ち絵を使用します。
  //
  // overDressシリーズを選択していて
  // overDressImageが設定されていれば
  // overDressImageを使用します。
  //
  // ========================================

  const basePortrait = characterPortrait(character);
  let currentImage = basePortrait.src;

  // ========================================
  // ポップアップ画像更新
  // ========================================

  function updatePopupImage(name = character.name) {

    popupImage.innerHTML = "";



    if (currentImage) {

      const image =
        document.createElement("img");

      image.src =
        currentImage;

      image.alt =
        name;

      popupImage.appendChild(
        image
      );

    } else {

      popupImage.textContent =
        "画像";

    }

  }



  updatePopupImage();



  // ========================================
  // 情報エリア
  // ========================================

  const popupInfo =
    document.createElement("div");

  popupInfo.className =
    "character-popup-info";



  // ========================================
  // キャラクター名
  // ========================================

  const popupName =
    document.createElement("h2");

  popupName.className =
    "character-popup-name";

  popupName.textContent =
    character.name;

  // ========================================
  // 読み方
  // ========================================

  const popupReading =
    document.createElement("p");

  popupReading.className =
    "character-popup-reading";

  popupReading.textContent =
    character.reading || "";



  // ========================================
  // CV
  // ========================================

  const popupCV =
    document.createElement("p");

  popupCV.className =
    "character-popup-cv";

  popupCV.textContent =
    character.cv
      ? `CV：${character.cv}`
      : "";



  // ========================================
  // 別衣装変更ボタン
  // ========================================

  const changeButtons = [];
  if (character.imageChangeTo) {
    const alternateName = character.imageChangeName || character.name;
    const alternatePortrait = { src: character.imageChangeTo, crop: character.imageChangeFaceCrop };
    let showingAlternate = false;
    const button = createCharacterChangeButton(alternateName, alternatePortrait, () => {
      showingAlternate = !showingAlternate;
      const shown = showingAlternate ? alternatePortrait : basePortrait;
      currentImage = shown.src;
      popupName.textContent = showingAlternate ? alternateName : character.name;
      updatePopupImage(popupName.textContent);
      setChangePortrait(button, showingAlternate ? character.name : alternateName,
        showingAlternate ? basePortrait : alternatePortrait);
    });
    button.classList.add("character-popup-image-change");
    changeButtons.push(button);
  }

  const linkedCharacters = new Set([character.sameCharacterTo, character.changeTo].filter(Boolean));
  for (const name of linkedCharacters) {
    const target = CHARACTERS.find(item => item.name === name);
    if (!target) continue;
    const button = createCharacterChangeButton(target.name, characterPortrait(target), () => {
      selectedCharacter = target.name;
      const restoreFocus = document.activeElement === button;
      document.removeEventListener("keydown", handleEscape);
      openCharacterPopup(target);
      if (restoreFocus) document.querySelector(".character-popup-overlay .character-popup-change")?.focus();
    });
    changeButtons.push(button);
  }

  // ========================================
  // 情報エリアへ追加
  // ========================================

  popupInfo.appendChild(
    popupName
  );

  popupInfo.appendChild(
    popupReading
  );

  popupInfo.appendChild(
    popupCV
  );

  if (typeof character.description === "string" && character.description.trim()) {
    const description = document.createElement("p");
    description.className = "character-popup-description";
    description.textContent = character.description;
    popupInfo.appendChild(description);
  }



  popupInfo.append(...changeButtons);

  // ========================================
  // 使用デッキ
  // ========================================
  //
  // ポップアップ内の
  // すべての要素の一番下に表示します。
  //
  // ========================================

  const popupRecipes =
    document.createElement("div");

  popupRecipes.className =
    "character-popup-recipes";



  const popupRecipesTitle =
    document.createElement("h3");

  popupRecipesTitle.className =
    "character-popup-recipes-title";

  popupRecipesTitle.textContent =
    "使用デッキ";



  popupRecipes.appendChild(
    popupRecipesTitle
  );



  // ========================================
  // キャラクターのデッキレシピを取得
  // ========================================

  const characterRecipes =
    deckRecipes.filter(
      recipe =>
        recipe.character === character.name ||
        recipe.character === character.sameCharacterTo
    );



  characterRecipes.forEach(
    recipe => {

      const recipeButton =
        document.createElement("button");

      recipeButton.type =
        "button";

      recipeButton.className =
        "character-popup-recipe-button";

      const recipeTitle =
        recipe.title ||
        recipe.recipeId ||
        "";

      recipeButton.append(formatVGRecipeTitle(recipeTitle));

      // ========================================
      // レシピボタンクリック
      // ========================================

      recipeButton.addEventListener("click", () => {
        // 閲覧は読み込み済みJSONだけで行う。保存容量や保存権限に依存させない。
        // 編集画面への引き継ぎは「このレシピで作成」を押したときに行う。
        openDeckRecipePopup(recipe);
      });



      // ========================================
      // レシピボタンを追加
      // ========================================

      popupRecipes.appendChild(
        recipeButton
      );

    }
  );



  // ========================================
  // 使用デッキを一番下に追加
  // ========================================

  if (
    characterRecipes.length > 0
  ) {

    popupInfo.appendChild(
      popupRecipes
    );

  }


  // ========================================
  // ポップアップ構築
  // ========================================

  popup.appendChild(
    closeButton
  );

  // 追従範囲を立ち絵・使用デッキの領域内に限定する。
  const upper = document.createElement("div");
  upper.className = "character-popup-upper";
  upper.append(popupImage, popupInfo);
  popup.appendChild(upper);

  // 立ち絵・プロフィール／レシピの両列の下に、全幅で写真と動画を置く。
  appendCharacterMedia(popup, {...character, ...VGRecipeStore.mediaFor(character.name)});

  overlay.appendChild(
    popup
  );

  document.body.appendChild(
    overlay
  );



  // ========================================
  // 閉じる処理
  // ========================================

  closeButton.addEventListener(
    "click",
    () => {

      overlay.remove();

    }
  );



  // ========================================
  // 背景クリックで閉じる
  // ========================================

  overlay.addEventListener(
    "click",
    event => {

      if (
        event.target ===
        overlay
      ) {

        overlay.remove();

      }

    }
  );



  // ========================================
  // ESCキーで閉じる
  // ========================================

  function handleEscape(event) {

    if (event.key === "Escape") {

      overlay.remove();

      document.removeEventListener(
        "keydown",
        handleEscape
      );

    }

  }



  document.addEventListener(
    "keydown",
    handleEscape
  );

}



// ========================================
// 作成方法選択
// ========================================

creationMethodButtons.forEach(button => {

  button.addEventListener(
    "click",
    event => {

      event.preventDefault();



      // ========================================
      // 選択した作成方法
      // ========================================

      selectedCreationMethod =
        button.dataset.method || "";



      // ========================================
      // 作成方法による分岐
      // ========================================

      if (
        selectedCreationMethod ===
        "recipe"
      ) {

        const characterSection =
          document.querySelector(
            "#character-selection"
          );



        if (characterSection) {

          characterSection.scrollIntoView({
            behavior: "smooth",
            block: "start"
          });

        }

        return;

      }



      if (
        selectedCreationMethod ===
        "nation"
      ) {

        const nationSection =
          document.querySelector(
            "#nation-selection"
          );



        if (nationSection) {

          nationSection.scrollIntoView({
            behavior: "smooth",
            block: "start"
          });

        }

        return;

      }

    }
  );

});



// ========================================
// 選択セクションへスクロール
// ========================================

function scrollToSelectionSection(
  sectionId
) {

  const section =
    document.querySelector(
      sectionId
    );

  if (!section) {
    return;
  }



  section.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

}



// ========================================
// 国家選択
// ========================================

function setupNationSelection() {

  const nationButtons =
    document.querySelectorAll(
      ".nation-button"
    );



  nationButtons.forEach(button => {

    button.addEventListener(
      "click",
      () => {

        nationButtons.forEach(
          button => {

            button.classList.remove(
              "selected"
            );

          }
        );



        button.classList.add(
          "selected"
        );



        selectedNation =
          button.dataset.nation ||
          button.textContent.trim();

      }
    );

  });

}



// ========================================
// デッキメニューへ移動
// ========================================

function goToDeckMenu() {

  const link =
    document.createElement("a");

  link.href =
    DECK_MENU_URL;

  const recipe = JSON.parse(sessionStorage.getItem("selectedDeckRecipe") || "null");
  if (recipe?.recipeId) {
    link.href += "?recipeId=" + encodeURIComponent(recipe.recipeId);
  } else {
    link.href += "?nation=" + encodeURIComponent(selectedNation);
  }

  link.target =
    "_blank";

  link.rel =
    "noopener noreferrer";

  document.body.appendChild(
    link
  );

  link.click();
  link.remove();
}

// ========================================
// 初期処理
// ========================================

document.addEventListener(
  "DOMContentLoaded",
  async () => {
    setupNationSelection();
    await Promise.all([loadDeckRecipes(), loadCardData()]);

    // ========================================
    // シリーズボタン作成
    // ========================================

    createSeriesButtons();

    // ========================================
    // キャラクター表示
    // ========================================

    displayCharacters(
      selectedSeries
    );

  }
);
