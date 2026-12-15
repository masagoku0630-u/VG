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
  return { number, isDNumber, isVNumber, markerGift, regulations, allowsPersonaIcon, defaultPersonaIcon, personaIcon, gift, normalizeNation, normalize, hidesTrigger, isOrderCardType, orderSubtypes, normalizeOrderSubtype };
})();
if (typeof module !== 'undefined') module.exports = VGCardMetadata;
