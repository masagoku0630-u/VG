/* 国家別の設定はVG-trigger-sets.json。登録・開発トップから編集できます。 */
const VGDeckTriggerSets = (() => {
  const config = [];
  async function load(){const rows=await VGTemplateStore.load('trigger');config.splice(0,config.length,...rows);return config;}
  function apply(deck, preset, byId, rules) {
    const entries = preset?.cardsByNation?.[deck.nation];
    if (!Array.isArray(entries) || !entries.length) return { errors: ["この国家のセットは未設定です。登録・開発トップのトリガーセット登録で設定してください。"] };
    const errors = [];
    for (const entry of entries) {
      const card = byId.get(entry?.cardNumber);
      if (!card) errors.push(`セットのカード番号が見つかりません：${entry?.cardNumber || "未入力"}`);
      else if (card.cardType !== "トリガーユニット") errors.push(`${card.name}はトリガーユニットではありません。`);
      if (!Number.isInteger(entry?.quantity) || entry.quantity < 1) errors.push("セットの枚数は1以上の整数で指定してください。");
    }
    if (errors.length) return { errors };
    const next = structuredClone(deck);
    for (const id of Object.keys(next.main)) if (byId.get(id)?.cardType === "トリガーユニット") delete next.main[id];
    for (const { cardNumber, quantity } of entries) next.main[cardNumber] = (next.main[cardNumber] || 0) + quantity;
    const validation = rules.validate(next, byId, false);
    return validation.length ? { errors: validation } : { deck: next, errors: [] };
  }
  return { config, load, apply };
})();
if (typeof module !== "undefined") module.exports = VGDeckTriggerSets;
