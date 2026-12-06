// 表示用のカード番号と、同じ番号の絵柄を区別する保存用IDを分ける。
const VGCardMetadata = (() => {
  const giftTypes = Object.freeze(['フォース', 'アクセル', 'プロテクト']);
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
  function normalize(card) {
    const supported = regulations(card);
    return { ...card, regulations: supported, vStandard: supported.includes('V'),
      personaRideIcon: personaIcon(card), imaginaryGift: gift(card) };
  }
  const hidesTrigger = (format, type) => ((format === 'D' || format === 'V') && type === 'スタンド')
    || (format === 'V' && type === 'オーバー');
  return { number, isDNumber, isVNumber, markerGift, regulations, allowsPersonaIcon, defaultPersonaIcon, personaIcon, gift, normalize, hidesTrigger };
})();
if (typeof module !== 'undefined') module.exports = VGCardMetadata;
