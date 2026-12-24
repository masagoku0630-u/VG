// 表示用のカード番号と、同じ番号の絵柄を区別する保存用IDを分ける。
const VGCardMetadata = (() => {
  const giftTypes = Object.freeze(['フォース', 'アクセル', 'プロテクト']);
  const orderCardTypes = ['ノーマルオーダー', 'ブリッツオーダー', 'セットオーダー', 'トークンセットオーダー'];
  const orderSubtypes = Object.freeze([
    '福音', '災厄', 'プロダクト', '装備', '赫月', '月天儀', '魔法', '極大魔法',
    '基地', '監獄', '楽装', '作戦', 'クイーンズオーダー', '雑誌', '世界', '必殺技',
    '奏声', '狐術', '赫月/極大魔法', '庭園'
  ]);
  const isOrderCardType = type => orderCardTypes.includes(type);
  const readOrderSubtype = value => {
    const text = (Array.isArray(value) ? value.join('/') : String(value ?? '')).trim().replace(/\s*[／/]\s*/g, '/');
    return orderSubtypes.includes(text) ? text : '';
  };
  function normalizeOrderSubtype(card) {
    // ブラウザ内の旧登録データにもカード種別の訂正を適用する。
    if (card.name === 'ゴースト・チェイス' && (card.cardNumber || card.cardId) === 'D-BT01/119' &&
      card.cardType === 'ノーマルオーダー') card = { ...card, cardType: 'ブリッツオーダー' };
    const type = String(card.cardType ?? '');
    const baseType = orderCardTypes.find(value => type.startsWith(value));
    if (!baseType) return card;
    const typeSubtype = readOrderSubtype(type.slice(baseType.length).replace(/^[\s/／:：()（）]+|[\s()（）]+$/g, ''));
    if (type !== baseType && !typeSubtype) return card;
    const raceSubtype = readOrderSubtype(card.race);
    const explicit = String(card.orderSubtype ?? '').trim();
    const orderSubtype = readOrderSubtype(explicit) || explicit || readOrderSubtype(card.orderType) || raceSubtype || typeSubtype;
    if (!orderSubtype) return card;
    const race = raceSubtype === orderSubtype ? '' : card.race;
    if (card.cardType === baseType && card.orderSubtype === orderSubtype && card.race === race) return card;
    return { ...card, cardType: baseType, race, orderSubtype };
  }
  function isMagicOrder(card) {
    const order = card && normalizeOrderSubtype(card);
    return order?.cardType === 'セットオーダー' && order.orderSubtype === '魔法';
  }
  function isKakugetsuOrder(card) {
    const order = card && normalizeOrderSubtype(card);
    return isOrderCardType(order?.cardType) && Boolean(order.orderSubtype?.split('/').includes('赫月'));
  }
  function fillOrderSubtypes(cards) {
    const normalized = cards.map(normalizeOrderSubtype);
    const known = new Map();
    const key = ({name, cardType, grade}) => JSON.stringify([name, cardType, String(grade ?? '')]);
    for (const card of normalized) {
      if (!isOrderCardType(card.cardType) || !card.name || !card.orderSubtype) continue;
      const id = key(card);
      if (!known.has(id)) known.set(id, card.orderSubtype);
      else if (known.get(id) !== card.orderSubtype) known.set(id, '');
    }
    return normalized.map(card => {
      if (!isOrderCardType(card.cardType) || card.orderSubtype) return card;
      const orderSubtype = known.get(key(card));
      return orderSubtype ? { ...card, orderSubtype } : card;
    });
  }
  const number = card => card.cardNumber || card.cardId || '';
  const isDNumber = value => /^D(?:Z)?(?:[-/]|$)/i.test(String(value).trim());
  const isVNumber = value => /^V/i.test(String(value).trim());
  const markerGift = card => {
    for (const value of [card.cardType, card.name]) {
      const match = /イマジナリーギフト[\s:：・(（【]*(フォース|アクセル|プロテクト)/.exec(String(value || ''));
      if (match) return match[1];
    }
    if (['イマジナリーギフト', 'マーカー'].includes(card.cardType)) {
      return /^(フォース|アクセル|プロテクト)/.exec(String(card.name || '').trim())?.[1] || '';
    }
    return '';
  };
  function regulations(card) {
    if (Array.isArray(card.regulations)) return ['D', 'V', 'P'].filter(key => key === 'P' || card.regulations.includes(key));
    const v = card.vStandard === true || (isVNumber(number(card)) && card.cardType !== 'Gユニット');
    return [...(isDNumber(number(card)) ? ['D'] : []), ...(v ? ['V'] : []), 'P'];
  }
  const allowsPersonaIcon = card => card.cardType === 'ノーマルユニット' && [3, 10].includes(Number(card.grade));
  const defaultPersonaIcon = card => allowsPersonaIcon(card) && isDNumber(number(card));
  const personaIcon = card => allowsPersonaIcon(card) && (card.personaRideIcon ?? defaultPersonaIcon(card));
  const gift = card => giftTypes.includes(card.imaginaryGift) ? card.imaginaryGift : '';
  function normalizeNation(card, supported = regulations(card)) {
    if (!supported.includes('D')) return card;
    const type = String(card.cardType || '');
    const target = /オーダー/.test(type) ? 'なし' : /ユニット$/.test(type) ? '無国家' : '';
    if (!target) return card;
    const replace = value => value === 'なし' || value === '無国家' ? target : value;
    const previous = card.nation;
    if (Array.isArray(previous)) {
      if (!previous.some(value => replace(value) !== value)) return card;
      return { ...card, nation: [...new Set(previous.map(replace))] };
    }
    const nation = replace(previous);
    return nation === previous ? card : { ...card, nation };
  }
  function normalize(card) {
    const supported = regulations(card);
    return {
      ...normalizeNation(card, supported), regulations: supported, vStandard: supported.includes('V'),
      personaRideIcon: personaIcon(card), imaginaryGift: gift(card)
    };
  }
  const hidesTrigger = (format, type) => ((format === 'D' || format === 'V') && type === 'スタンド')
    || (format === 'V' && type === 'オーバー');
  const listNations = ['ケテルサンクチュアリ', 'ドラゴンエンパイア', 'ダークステイツ', 'ブラントゲート', 'ストイケイア', 'リリカルモナステリオ'];
  const listClans = ['ロイヤルパラディン', 'オラクルシンクタンク', 'エンジェルフェザー', 'シャドウパラディン',
    'ゴールドパラディン', 'ジェネシス', 'かげろう', 'ぬばたま', 'たちかぜ', 'むらくも', 'なるかみ', 'ノヴァグラップラー',
    'ディメンジョンポリス', 'リンクジョーカー', 'スパイクブラザーズ', 'ダークイレギュラーズ', 'ペイルムーン',
    'ギアクロニクル', 'グランブルー', 'バミューダ△', 'アクアフォース', 'メガコロニー', 'グレートネイチャー', 'ネオネクタール', 'クレイエレメンタル'];
  const legacyNations = ['ユナイテッドサンクチュアリ', 'ドラゴンエンパイア（Pスタンダード）', 'ダークゾーン', 'ズー', 'メガラニカ', 'スターゲート'];
  const array = value => Array.isArray(value) ? value : [value];
  const usesClan = format => format === 'V' || format === 'legacy';
  const searchText = value => String(value ?? '').normalize('NFKC').toLowerCase();
  function matchesListRegulation(card, format) {
    if (!format) return true;
    const formats = regulations(card);
    if (format === 'D' || format === 'V') return formats.includes(format);
    if (format !== 'legacy') return true;
    const nations = array(card.nation);
    const registered = value => array(value).some(item => item && !['', 'なし'].includes(String(item).trim()));
    return !formats.includes('D') && !formats.includes('V') &&
      !nations.some(nation => listNations.includes(nation) || nation === '無国家') &&
      (nations.some(nation => legacyNations.includes(nation)) || (registered(card.clan) && !registered(card.nation)));
  }
  function gradeAllowsFilter(grades, kind, value) {
    const selected = Array.from(grades,String);
    if (!selected.length) return true;
    if (kind === 'cardType') {
      if (['ライドデッキクレスト','マーカー','エネルギー'].includes(value)) return false;
      if (value === 'トリガーユニット') return selected.includes('0') || selected.includes('3');
      if (value === 'Gユニット') return selected.includes('4');
    }
    if (kind === 'triggerType') return selected.includes('0') || (selected.includes('3') && value === 'ヒール');
    return true;
  }
  function matchesListFilters(card, {keyword='', nameOnly=false, format='', grades=[], affiliations=[], cardTypes=[], triggers=[]}) {
    if (!matchesListRegulation(card, format)) return false;
    if (grades.length && !grades.includes(String(card.grade).trim())) return false;
    if (cardTypes.length && !cardTypes.includes(card.cardType)) return false;
    if (triggers.length && !triggers.includes(card.triggerType)) return false;
    if (affiliations.length) {
      const clans = usesClan(format);
      const nations = array(card.nation);
      const searchNations = Array.isArray(card.searchNation) ? card.searchNation : [];
      const values = clans ? array(card.clan) : [...nations,...searchNations];
      const nationless = !clans && nations.includes('無国家');
      if (!nationless && !values.some(value=>affiliations.includes(value))) return false;
    }
    if (!keyword) return true;
    const fields = [card.name,card.furigana];
    if (!nameOnly) fields.push(number(card),card.cardId,card.effect,card.grade,card.power,card.shield,card.nation,
      card.clan,card.race,normalizeOrderSubtype(card).orderSubtype,card.rarity,card.cardType,card.triggerType);
    return searchText(fields.flat().join(' ')).includes(keyword);
  }
  return { number, isDNumber, isVNumber, markerGift, regulations, allowsPersonaIcon, defaultPersonaIcon, personaIcon, gift, normalizeNation, normalize, hidesTrigger, isOrderCardType, orderSubtypes, normalizeOrderSubtype, isMagicOrder, isKakugetsuOrder, fillOrderSubtypes,
    listNations, listClans, usesClan, searchText, gradeAllowsFilter, matchesListFilters };
})();
if (typeof module !== 'undefined') module.exports = VGCardMetadata;
