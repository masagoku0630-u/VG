/* デッキ構築ルール。カード名は完全一致。別番号・別レアリティも同名で合算します。
 * 設定例（実際の制限カードは、確認したものだけ下記へ追加してください）:
 * rideExtensions: {
 *   "追加を許可するライドカード名": [
 *     { key: "extra1", label: "追加ライド", grade: "2", names: ["追加カード名"] }
 *   ]
 * }
 * 追加スロットは、そのカードが基本ライド枠に入ったときだけ有効（各枠1枚）。
 * gradeまたはnamesを指定して候補を制限します。基本の0〜3各1枚は常に必須です。
 */
const VGDeckRules = (() => {
  const regulations = ["Dスタンダード", "Vスタンダード", "Pスタンダード"];
  const supportedNations = ["ドラゴンエンパイア", "ダークステイツ", "ブラントゲート", "ケテルサンクチュアリ", "ストイケイア", "リリカルモナステリオ"];
  const clans = ["ロイヤルパラディン", "オラクルシンクタンク", "エンジェルフェザー", "シャドウパラディン", "ゴールドパラディン", "ジェネシス", "かげろう", "ぬばたま", "たちかぜ", "むらくも", "なるかみ", "ノヴァグラップラー", "ディメンジョンポリス", "リンクジョーカー", "スパイクブラザーズ", "ダークイレギュラーズ", "ペイルムーン", "ギアクロニクル", "グランブルー", "バミューダ△", "アクアフォース", "メガコロニー", "グレートネイチャー", "ネオネクタール", "クレイエレメンタル"];
  // Pスタンダードで選択クランに追加できる国家。検索用国家ではなく登録国家を参照。
  const clanNationMap = {
    "ロイヤルパラディン": "ケテルサンクチュアリ",
    "ゴールドパラディン": "ケテルサンクチュアリ",
    "オラクルシンクタンク": "ケテルサンクチュアリ",
    "エンジェルフェザー": "ケテルサンクチュアリ",
    "シャドウパラディン": "ケテルサンクチュアリ",
    "ジェネシス": "ケテルサンクチュアリ",
  
    "かげろう": "ドラゴンエンパイア",
    "ぬばたま": "ドラゴンエンパイア",
    "たちかぜ": "ドラゴンエンパイア",
    "むらくも": "ドラゴンエンパイア",
    "なるかみ": "ドラゴンエンパイア",
  
    "ノヴァグラップラー": "ブラントゲート",
    "ディメンジョンポリス": "ブラントゲート",
    "リンクジョーカー": "ブラントゲート",
  
    "スパイクブラザーズ": "ダークステイツ",
    "ダークイレギュラーズ": "ダークステイツ",
    "ペイルムーン": "ダークステイツ",
    "ギアクロニクル": "ダークステイツ",
  
    "グランブルー": "ストイケイア",
    "アクアフォース": "ストイケイア",
    "メガコロニー": "ストイケイア",
    "グレートネイチャー": "ストイケイア",
    "ネオネクタール": "ストイケイア",
  
    "バミューダ△": "リリカルモナステリオ",
  };
  const regulation = deck => deck.regulation || "Dスタンダード";
  const isD = deck => regulation(deck) === "Dスタンダード";
  const config = {
    // メインデッキに表示できるカード種類。補助カードは「その他」でも混ぜない。
    mainCardTypes: ["ノーマルユニット", "トリガーユニット", "ノーマルオーダー", "ブリッツオーダー", "セットオーダー"],
    copyLimits: {
    //ドラゴンエンパイア
      "咆え猛る防衛本能": 0,
      "トリクムーン": 1,
      "ヴェルロード": 1,
      'ヴァージルア “リライトフォーム・アルフナイツ”': 2,
      "忍竜 フウライ": 2,
    //ダークステイツ
      "召鴉の魔道士 コルヴォール": 2,
    //ブラントゲート
      "極光戦姫 デリィ・バイオレット": 0,
      "大賑わいの観客席": 0,
      "雷熱怪獣 モエフラシ": 1,
    //ケテルサンクチュアリ
      "切去の騎士 ディアリン": 0,
      "廻風の魔法 パリリス": 0,
      "聖堂満たす慈愛の聖歌": 0,
      "彩火の魔法 レレリム": 1,
    //ストイケイア
      "袖引く麗人": 0,
      "悪食拵え": 0,
      "花薫る街のお菓子屋さん": 0,
    },
    forbiddenPairs: [
    //ドラゴンエンパイア
      [ '魔忍竜 シラヌイ "朧"', "再起の竜神王 ドラグヴェーダ"], 
      [ "調停の封焔 バヴサーガラ・アークシャイア", "再起の竜神王 ドラグヴェーダ"], 
      [ "リライトザスター・ヴァージルア", "ドラグリッター ニルミーン"], 
    //ダークステイツ
      [ "お菓子な可笑しな遊園地 ハートルールー", "焼尽の精霊王 ヴァルナート"], 
    //ブラントゲート
      [ "お助け怪獣 テクタン", "従機怪獣 サヴォワード"], 
    //ケテルサンクチュアリ
      [ "覚醒を待つ竜 ルアード", "せるがおん"], 
      [ "奇跡の運命者 レザエル", "せるがおん"], 
    //ストイケイア
      [ "ハーヴェスト・エルフ", "腐滅の簒竜"], 
    ],
    rideExtensions: {},
  };
  const baseSlots = [3, 2, 1, 0].map(n => ({ key: String(n), label: `グレード${n}`, grade: String(n) }))
    .concat({ key: "crest", label: "ライドデッキクレスト", crest: true });
  const starterOrderSubtypes = new Map([["グリフォシィド", "災厄"], ["ゼフィロシィド", "福音"]]);
  const total = entries => Object.values(entries || {}).reduce((n, q) => n + q, 0);
  const nations = card => Array.isArray(card.nation) ? card.nation : [card.nation];
  const supportsD = card => Array.isArray(card.regulations) ? card.regulations.includes("D")
    : /^D(?:Z)?(?:[-/]|$)/i.test(String(card.cardNumber || card.cardId || "").trim());
  function allowedNation(card, nation) {
    const list = nations(card).filter(Boolean);
    // クレイエレメンタルは検索用国家の付与設定にかかわらず、全国家で使用可能。
    const cardClans = Array.isArray(card.clan) ? card.clan : [card.clan];
    if (cardClans.includes("クレイエレメンタル")) return true;
    // カードリストと同じ判定。「なし」はクランカード等の国家未指定であり、
    // 全国家で使える「無国家」とは区別する。検索用国家は登録時の設定のみ参照。
    return list.includes("無国家") || list.includes(nation)
      || (Array.isArray(card.searchNation) && card.searchNation.includes(nation))
      || String(card.effect||'').includes('《'+nation+'》にも属する');
  }
  function rideOrderSubtype(starter) {
    if (starter?.cardType === "ノーマルユニット" && String(starter.grade) === "0") {
      return starterOrderSubtypes.get(normalizeRideName(starter.name));
    }
  }
  function rideLineSlots(starter, nation) {
    const orderSubtype = rideOrderSubtype(starter);
    const rideSlots = baseSlots.map(slot => orderSubtype && ["1", "2", "3"].includes(slot.key)
      ? { ...slot, orderSubtype } : slot);
    if (orderSubtype === "災厄") {
      rideSlots.splice(4, 0, { key: "overTrigger", label: "追加枠（オーバートリガー）", overTrigger: true, nation });
    }
    return rideSlots;
  }
  function slots(deck, byId) {
    if (!isD(deck)) return [];
    const extra = baseSlots.flatMap(slot => config.rideExtensions[byId.get(deck.ride[slot.key])?.name] || []);
    const nation = supportedNations.includes(deck.nation) ? deck.nation : "";
    const rideSlots = rideLineSlots(byId.get(deck.ride["0"]), nation);
    return rideSlots.concat(extra.filter((s, i) => !rideSlots.some(b => b.key === s.key) && extra.findIndex(x => x.key === s.key) === i));
  }
  // カード番号ではなく名前で判定。再録・空白・引用符の違いにも対応。
  const normalizeRideName = value => String(value || "").normalize("NFKC").replace(/\s+/g, "").replace(/[“”]/g, '"');
  function hasZeerisRideLine(deck, byId) {
    return ["未来の魔法師ゼーリス", "見習い魔法師ゼーリス", "稀代の魔法師ゼーリス", '赫月の大魔法師ゼーリス"幻創"'].every((name, grade) => {
      const card = byId.get(deck.ride[String(grade)]);
      return card && String(card.grade) === String(grade)
        && ["ノーマルユニット", "トリガーユニット"].includes(card.cardType)
        && normalizeRideName(card.name) === normalizeRideName(name);
    });
  }
      const legacyNationClans = {
        "ユナイテッドサンクチュアリ": ["ロイヤルパラディン", "オラクルシンクタンク", "エンジェルフェザー", "シャドウパラディン", "ゴールドパラディン", "ジェネシス"],
        "ドラゴンエンパイア（Pスタンダード）": ["かげろう", "ぬばたま", "たちかぜ", "むらくも", "なるかみ"],
        "ダークゾーン": ["スパイクブラザーズ", "ダークイレギュラーズ", "ペイルムーン", "ギアクロニクル"],
        "ズー": ["メガコロニー", "グレートネイチャー", "ネオネクタール"],
        "メガラニカ": ["グランブルー", "バミューダ△", "アクアフォース"],
        "スターゲート": ["ノヴァグラップラー", "ディメンジョンポリス", "リンクジョーカー"],
      };

  function nationsForClan(clan) {
    const legacy = Object.keys(legacyNationClans).find(key => legacyNationClans[key].includes(clan));
    return [...new Set([clanNationMap[clan], legacy].filter(Boolean))];
  }
  function isEnergyGenerator(card) {
    return card?.cardType === "ライドデッキクレスト" && normalizeRideName(card.name) === "エネルギージェネレーター";
  }
  function isUnaffiliatedDOrder(card) {
    const hasAffiliation = values => [values].flat().some(name => name && name !== "なし");
    // 「なし」で登録されたD対応の無国家オーダーを、トライアル登録と作成の両方で扱う。
    return supportsD(card) && config.mainCardTypes.includes(card.cardType)
      && card.cardType.endsWith("オーダー") && !hasAffiliation(card.nation) && !hasAffiliation(card.clan);
  }
  function allowedInDeck(card, deck, byId, matchesProduct) {
    if (!isD(deck)) {
      const cardClans = Array.isArray(card.clan) ? card.clan : [card.clan];
      // ロイヤルパラディンの例外。同名の再録にも適用（カード番号は参照しない）。
      // P：ブラスター・ダークを許可。
      // V：V対応カードで、効果に「ロイヤルパラディンにも属する」等の記載がある版のみ。
      const blasterDark = deck.clan === "ロイヤルパラディン"
        && normalizeRideName(card.name) === "ブラスター・ダーク";
      const effect = String(card.effect || "").normalize("NFKC")
        .replace(/[\s《》〈〉「」『』]/g, "");
      const belongsToRoyal = /ロイヤルパラディンにも?属する/.test(effect);
      if (regulation(deck) === "Vスタンダード") {
        return (Array.isArray(card.regulations) ? card.regulations.includes("V") : card.vStandard === true)
          && (cardClans.includes(deck.clan) || (blasterDark && belongsToRoyal));
      }

      // P専用の旧国家対応。現行国家も引き続き使用可能。
      const correspondingNations = nationsForClan(deck.clan);
      // 検索用国家だけを付与した別クランのカードは混ぜない。
      // クレイエレメンタルの全国家対応は、そのカードを各デッキに入れられるという意味。
      const hasClan = cardClans.some(clan => clan && clan !== "なし");
      return cardClans.includes(deck.clan)
        || (regulation(deck) === "Pスタンダード" && (
          blasterDark || cardClans.includes("クレイエレメンタル")
          || (nations(card).includes("無国家") && (!hasClan || supportsD(card))) || isUnaffiliatedDOrder(card)
          || correspondingNations.some(value => nations(card).includes(value))
        ));
    }
    if (Array.isArray(card.regulations) && !card.regulations.includes("D")) return false;
    // 国家が「なし」で登録された版も、全国家でクレストとして使用可能。
    // 名前で判定するため、カード番号・イラスト違いにも同じ扱いを適用。
    return matchesProduct?.(card)
      || isEnergyGenerator(card)
      || isUnaffiliatedDOrder(card)
      || allowedNation(card, deck.nation)
      || (hasZeerisRideLine(deck, byId)
        && ["ノーマルユニット", "トリガーユニット", "Gユニット"].includes(card.cardType)
        && normalizeRideName(card.name).includes("幻影"));
  }
  function excludedFromDeck(card) {
    if (["トークン", "マーカー", "トークンセットオーダー", "エネルギー", "イマジナリーギフト"].includes(card.cardType) || /^イマジナリーギフト/.test(card.cardType || "")) return true;
    // クレストは専用のライド枠で使う。補足にデッキ外と書かれていても候補に残す。
    if (card.cardType === "ライドデッキクレスト") return false;
    const effect = String(card.effect || "").normalize("NFKC").replace(/\s+/g, "");
    return /デッキには?(?:入れられない|入れることができない|入れない)/.test(effect);
  }
  function availableInZone(card, zone, slot) {
    if (excludedFromDeck(card)) return false;
    if (zone === "ride") return !!slot && fitsSlot(card, slot);
    if (zone === "g") return card.cardType === "Gユニット";
    return zone === "main" && config.mainCardTypes.includes(card.cardType);
  }
  const isOverTrigger = card => card?.cardType === "トリガーユニット" && card.triggerType === "オーバー";
  function compareRideCards(a, b) {
    const rank = card => {
      if (card?.cardType === "ライドデッキクレスト") return -3;
      if (isOverTrigger(card)) return -1;
      return card?.grade != null && String(card.grade).trim() && Number.isFinite(Number(card.grade))
        ? Number(card.grade) : -2;
    };
    return rank(b) - rank(a);
  }
  function orderedRideEntries(entries, byId) {
    const priority = entry => {
      const card = byId.get(entry.cardNumber);
      if (isOverTrigger(card)) return 2;
      return String(card?.grade) === '0' ? 0 : 1;
    };
    return [...entries].sort((a,b)=>priority(a)-priority(b));
  }
  function fitsSlot(card, slot) {
    if (slot.overTrigger) {
      return isOverTrigger(card)
        && (!slot.nation || nations(card).some(nation => nation === slot.nation || nation === "無国家"));
    }
    if (slot.orderSubtype) {
      return /オーダー/.test(card.cardType) && !excludedFromDeck(card) && String(card.grade) === slot.grade
        && [card.orderSubtype, card.orderType, card.race, card.cardType].flat()
          .some(value => String(value || "").includes(slot.orderSubtype));
    }
    if (slot.crest) return card.cardType === "ライドデッキクレスト";
    return !isOverTrigger(card) && ["ノーマルユニット", "トリガーユニット"].includes(card.cardType)
      && (slot.grade === undefined || String(card.grade) === String(slot.grade))
      && (!slot.names || slot.names.includes(card.name));
  }
  function entries(deck) {
    return [...Object.values(deck.ride).filter(Boolean).map(id => [id, 1]), ...Object.entries(deck.main), ...Object.entries(deck.g)];
  }
  function historicRecipe(title) {
    return /(?:overDress|will\s*\+\s*Dress).*#\s*\d/i.test(String(title || "").normalize("NFKC"));
  }
  function mainTarget(deck, historic) {
    return historic ? 50 - Object.values(deck.ride).filter(Boolean).length : 50;
  }
  const compactName = value => String(value || "").normalize("NFKC").replace(/\s+/g, "");
  function printedCopyLimit(card) {
    const effect = compactName(card.effect);
    const clauses = effect.matchAll(/(このカード|「([^」]+)」)(?:は|を)(?:デッキに(?:は)?)?(?:合計)?(\d+)枚(?:まで|だけ)(?:デッキに)?入れ(?:られる|ることができる)/g);
    for (const [, subject, name, limit] of clauses) {
      if (subject === "このカード" || name === compactName(card.name)) return Number(limit);
    }
  }
  function usageErrors(deck, cardEntries, lookup, animeRecipe = false) {
    const errors = [], counts = new Map();
    let crimsonMoonCount = 0, sentinelCount = 0, regalisCount = 0;
    for (const [id, q] of cardEntries) {
      const card = lookup(id);
      if (!card) continue;
      const key = compactName(card.name);
      const group = counts.get(key) || {name:card.name, count:0, limit:undefined};
      group.count += q;
      group.limit ??= printedCopyLimit(card);
      counts.set(key, group);
      if ([card.race, card.cardType].some(value => String(value || "").includes("赫月"))) crimsonMoonCount += q;
      if (/(?:^|\n)[ \t]*【永】[ \t]*[:：]?[ \t]*守護者(?:[（(。\s]|$)/u.test(card.effect || '')) sentinelCount += q;
      if(/^\s*【レガリスピース】/u.test(card.effect||''))regalisCount+=q;
    }
    const restricted = !animeRecipe && isD(deck);
    const restrictions = new Map((restricted ? Object.entries(config.copyLimits) : []).map(([name, limit]) => [compactName(name), limit]));
    for (const [key, group] of counts) {
      const limit = Math.min(group.limit ?? 4, restrictions.get(key) ?? Infinity);
      if (group.count > limit) errors.push(`${group.name}は合計${limit}枚までです。`);
    }
    if (restricted && crimsonMoonCount > 4) errors.push(`「赫月」のカードはデッキ全体で合計4枚までです（現在${crimsonMoonCount}枚）。`);
    if(sentinelCount>4)errors.push(`守護者を持つカードはデッキ全体で合計4枚までです（現在${sentinelCount}枚）。`);
    if(regalisCount>1)errors.push(`レガリスピースはデッキ全体で合計1枚までです（現在${regalisCount}枚）。`);
    if (restricted) for (const [a, b] of config.forbiddenPairs) {
      if (counts.has(compactName(a)) && counts.has(compactName(b))) errors.push(`${a}と${b}は同時に入れられません。`);
    }
    return errors;
  }
  function rideErrors(deck, byId) {
    const errors = [];
    const available = slots(deck, byId);
    for (const [key, id] of Object.entries(deck.ride)) {
      if (!id) continue;
      const slot = available.find(s => s.key === key), card = byId.get(id);
      if (!slot || !card || !fitsSlot(card, slot)) errors.push(`ライドラインの「${slot?.label || key}」に置けないカードです。`);
    }
    return errors;
  }
  function triggerCounts(deck, byId, historic = false) {
    const triggerEntries = historic || isD(deck) ? entries({ ...deck, g: {} }) : Object.entries(deck.main);
    const counts = {};
    for (const [id, q] of triggerEntries) {
      const card = byId.get(id);
      if (card?.cardType === "トリガーユニット") {
        const type = card.triggerType || "未登録";
        counts[type] = (counts[type] || 0) + q;
      }
    }
    return counts;
  }
  function validate(deck, byId, complete = true, animeRecipe = false, historic = false, matchesProduct) {
    const errors = rideErrors(deck, byId);
    const available = slots(deck, byId);
    if (complete) for (const slot of available) if (!slot.optional && !(historic && slot.crest) && !deck.ride[slot.key]) errors.push(`${slot.label}を1枚選んでください。`);
    for (const [id, q] of entries(deck)) {
      const card = byId.get(id);
      if (!Number.isInteger(q) || q < 1) { errors.push("枚数は1以上の整数で指定してください。"); continue; }
      if (!card) { errors.push(`カード情報が見つかりません：${id}`); continue; }
      if (!allowedInDeck(card, deck, byId, matchesProduct)) errors.push(`${card.name}は選択した国家に含まれません（名前に「幻影」を含む他国家のユニットには指定のゼーリスのライドライン4枚が必要です）。`);
      if (excludedFromDeck(card)) errors.push(`${card.name}はデッキに入れられません。`);

    }
    errors.push(...usageErrors(deck, entries(deck), id => byId.get(id), animeRecipe));
    for (const id of Object.keys(deck.g)) if (byId.get(id)?.cardType !== "Gユニット") errors.push("GデッキにはGユニットのみ入れられます。");
    for (const id of Object.keys(deck.main)) {
      const card = byId.get(id);
      if (card && !availableInZone(card, "main")) errors.push(`${card.name}はメインデッキに入れられません。`);
    }
    const mainCount = total(deck.main);
    const target = mainTarget(deck, historic);
    if (mainCount > target || (complete && mainCount !== target)) errors.push(`メインデッキは${target}枚必要です（現在${mainCount}枚）。`);
    if (regulation(deck) === "Vスタンダード" && total(deck.g)) errors.push("VスタンダードではGデッキを使用できません。");
    if (total(deck.g) > 16) errors.push("Gゾーンは16枚までです。");
    const triggers = triggerCounts(deck, byId, historic);
    const triggerCount = total(triggers);
    const triggerTypes = ["クリティカル", "ドロー", "フロント", "ヒール", "オーバー", ...(!isD(deck) ? ["スタンド"] : [])];
    if (Object.keys(triggers).some(type => !triggerTypes.includes(type))) errors.push("種類が未登録のトリガーユニットがあります。");
    if (triggerCount > 16 || (complete && triggerCount !== 16)) errors.push(`${historic || isD(deck) ? "デッキ全体" : "メインデッキ"}のトリガーは16枚必要です（現在${triggerCount}枚）。`);
    for (const [type, max] of Object.entries(isD(deck) ? {クリティカル: 8, ヒール: 4, オーバー: 1} : {ヒール: 4, オーバー: regulation(deck) === "Vスタンダード" ? 0 : 1})) if ((triggers[type] || 0) > max) errors.push(`${type}トリガーは${max}枚までです。`);
    return [...new Set(errors)];
  }
  function completionWarnings(deck, byId = new Map(), historic = false) {
    const warnings = [];
    const missingSlots = slots(deck, byId).filter(slot => !slot.optional && !(historic && slot.crest) && !deck.ride[slot.key]);
    if (missingSlots.length) warnings.push(`ライドライン未完成：${missingSlots.map(slot => slot.label).join("・")}`);
    const target = mainTarget(deck, historic);
    const missingMain = target - total(deck.main);
    if (missingMain > 0) warnings.push(`メインデッキが${missingMain}枚不足（${total(deck.main)}/${target}枚）`);
    const triggerCount = total(triggerCounts(deck, byId, historic));
    if (byId.size && triggerCount < 16) warnings.push(`トリガーが${16 - triggerCount}枚不足（${triggerCount}/16枚）`);
    return warnings;
  }
  // 左から表示するトリガーの順番。変更する場合はこの配列を並べ替える。
  const triggerDisplayOrder = ['オーバー', 'クリティカル', 'フロント', 'ドロー', 'ヒール', 'スタンド'];
  function compareDisplayCards(a, b, compareBase, byGrade = false) {
    const group = c => String(c.cardType || '').includes('オーダー') ? 2 : c.cardType === 'トリガーユニット' ? 1 : 0;
    const rank = c => { const i = triggerDisplayOrder.indexOf(c.triggerType); return i < 0 ? triggerDisplayOrder.length : i; };
    const grade = c => c.grade == null || String(c.grade).trim() === '' || !Number.isFinite(Number(c.grade)) ? -1 : Number(c.grade);
    return group(a) - group(b)
      || (group(a) === 1 ? rank(a) - rank(b) : 0)
      || (byGrade ? grade(b) - grade(a) : 0)
      || compareBase(a, b);
  }
  return { historicRecipe, mainTarget, usageErrors, triggerDisplayOrder, compareDisplayCards, compareRideCards, nationsForClan, regulations, supportedNations, clans, regulation, isD, config, baseSlots, slots, rideLineSlots, rideOrderSubtype, isOverTrigger, orderedRideEntries, fitsSlot, allowedNation, allowedInDeck, isEnergyGenerator, hasZeerisRideLine, excludedFromDeck, availableInZone, entries, total, rideErrors, triggerCounts, validate, completionWarnings };
})();
if (typeof module !== "undefined") module.exports = VGDeckRules;
