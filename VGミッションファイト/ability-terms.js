/* 用語辞書。能力全体の発動条件は解釈せず、確認された用語処理のみを実行する。 */
const AbilityTerms = (() => {
  const key = 'vanguard.abilityTerms.v1';
  const zones = ['deck', 'hand', 'soul', 'drop', 'bind', 'damage'];
  const norm = s => String(s).normalize('NFKC');
  function validate(rows) {
    if (!Array.isArray(rows) || rows.length > 1000) throw Error('用語一覧の形式を確認してください');
    const names = new Set();
    for (const t of rows) {
      if (!t || typeof t.name !== 'string' || !t.name.trim() || !Array.isArray(t.aliases) || !['suffix', 'fixed'].includes(t.number) || !Number.isInteger(t.amount) || t.amount < 1 || t.amount > 100 || !Array.isArray(t.steps) || !t.steps.length) throw Error('用語・枚数・処理を確認してください');
      for (const name of [t.name, ...t.aliases]) { if (typeof name !== 'string' || !name.trim() || names.has(norm(name))) throw Error('用語名・別表記が重複しています'); names.add(norm(name)); }
      for (const s of t.steps) if (!['move', 'flip'].includes(s.op) || !zones.includes(s.source) || !zones.includes(s.destination) || !['any', 'up', 'down'].includes(s.face) || !['choose', 'top'].includes(s.selection) || (s.op === 'flip' && (s.source !== 'damage' || s.face === 'any')) || (s.op === 'move' && s.source === s.destination)) throw Error('処理の移動元・移動先・表裏条件を確認してください');
    } return rows;
  }
  async function load() { const raw = localStorage.getItem(key); if (raw !== null) return validate(JSON.parse(raw)); const res = await fetch('ability-terms.json', { cache: 'no-store' }); if (!res.ok) throw Error('用語JSONを読み込めません'); return validate(await res.json()); }
  function save(rows) { localStorage.setItem(key, JSON.stringify(validate(rows))); if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("ability-terms-saved", { detail: rows })); }
  function parse(text, rows) {
    const input = norm(text), out = [], matches = [];
    for (const term of rows) for (const alias of [term.name, ...term.aliases]) { const word = norm(alias); let pos = 0; while ((pos = input.indexOf(word, pos)) >= 0) { matches.push({ term, pos, end: pos + word.length }); pos += word.length; } }
    matches.sort((a, b) => a.pos - b.pos || b.end - a.end); let end = -1;
    for (const m of matches) {
      if (m.pos < end) continue; end = m.end; const digit = input.slice(m.end).match(/^\s*[】\]]?\s*[（(【\[]?\s*(\d+)(?!\d)/); const amount = m.term.number === 'suffix' ? (digit ? Number(digit[1]) : null) : m.term.amount;
      out.push({ ...m, amount, error: !Number.isInteger(amount) || amount < 1 || amount > 100 ? '後ろの枚数を読み取れません（1〜100）' : '' });
    }
    return out;
  }
  async function execute(who, match, choose, onMoves) {
    if (match.error) throw Error(match.error);
    // 全工程が成功するまで元の盤面は変更しない。途中キャンセルでも消費しない。
    const draft = structuredClone(who), motions = [];
    for (const step of match.term.steps) {
      const list = draft[step.source]; if (!Array.isArray(list)) throw Error('対象ゾーンがありません');
      const eligible = list.map((id, index) => ({ id, index })).filter(x => step.source !== 'damage' || step.face === 'any' || draft.damageDown.has(x.index) === (step.face === 'down'));
      if (eligible.length < match.amount) throw Error('対象カードが足りません');
      let selected = step.selection === 'top' ? eligible.slice(0, match.amount).map(x => x.index) : await choose(eligible, match.amount, step);
      if (selected === null) return false;
      if (!Array.isArray(selected) || selected.length !== match.amount || new Set(selected).size !== selected.length || selected.some(i => !eligible.some(x => x.index === i))) throw Error('選択枚数を確認してください');
      if (step.op === 'flip') { for (const i of selected) step.face === 'up' ? draft.damageDown.add(i) : draft.damageDown.delete(i); }
      else {
        const moved = selected.map(i => list[i]); selected.forEach(i => motions.push({ id: list[i], from: step.source, index: i, to: step.destination })); for (const i of [...selected].sort((a, b) => b - a)) list.splice(i, 1);
        if (step.source === 'damage') draft.damageDown = new Set([...draft.damageDown].filter(i => !selected.includes(i)).map(i => i - selected.filter(j => j < i).length));
        draft[step.destination].push(...moved);
      }
    }
    for (const zone of zones) who[zone] = draft[zone]; who.damageDown = draft.damageDown; if (onMoves) await onMoves(motions); return true;
  }
  return { load, save, validate, parse, execute };
})();
if (typeof module !== 'undefined') module.exports = AbilityTerms;
