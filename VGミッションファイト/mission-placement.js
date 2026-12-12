(() => {
  const $ = id => document.getElementById(id), id = new URLSearchParams(location.search).get('mission'); let data, mission, cards; const groups = { player: [], opponent: [] };
  const slots = { vanguard: 'ヴァンガード', frontLeft: '前列左', frontRight: '前列右', backLeft: '後列左', backCenter: '後列中央', backRight: '後列右' };
  const zones = { deck: '山札', ride: 'ライドデッキ', g: 'Gゾーン', ...slots, hand: '手札', damage: 'ダメージゾーン', soul: 'ソウル', drop: 'ドロップ', order: 'オーダー' };
  const home = source => source === 'main' ? 'deck' : source;
  $('back').href = '../登録・開発/mission-editor.html?mission=' + encodeURIComponent(id || '');
  function updateDeckLabels(side) {
    const rows = groups[side].flatMap(group => group.rows);
    const total = rows.reduce((n, r) => n + (r.zone.value === 'deck' ? Number(r.count.value) : 0), 0);
    for (const r of rows) {
      r.positionLabel.hidden = r.zone.value !== 'deck' || !Number(r.count.value);
      r.positionText.textContent = '山札' + total + '枚中、上から何枚目？ ';
    }
  }
  function refresh(group) { updateDeckLabels(group.side); for (const r of group.rows) { const other = group.rows.filter(v => v !== r).reduce((n, v) => n + (Number(v.count.value) || 0), 0); const max = Math.max(0, Math.min(group.total - other, r.zone.value in slots ? 1 : group.total)); r.count.max = max; r.minus.disabled = Number(r.count.value) <= 0; r.plus.disabled = Number(r.count.value) >= max; } group.summary.textContent = '登録 ' + group.total + '枚 / 配置 ' + group.rows.reduce((n, r) => n + (Number(r.count.value) || 0), 0) + '枚'; }
  function row(group, entry) {
    const el = document.createElement('div'); el.className = 'assignment'; const zone = document.createElement('select'); zone.setAttribute('aria-label', '置き場所'); Object.entries(zones).forEach(([k, v]) => zone.add(new Option(v, k))); if (group.generator) {
      zone.replaceChildren(new Option('エネルギージェネレーター専用枠', 'generator'));
      zone.disabled = true;
    } else zone.value = entry.zone === 'damageDown' ? 'damage' : entry.zone;
    const condition = document.createElement('select');
    condition.setAttribute('aria-label', 'カードの状態');
    function setOptions(initial) {
      const place = zone.value;
      let options = [];
      if (place === 'damage') options = [['up', '表向き'], ['down', '裏向き']];
      if (place === 'order' || place in slots) options = [['stand', 'スタンド（縦）'], ['rest', 'レスト（横）']];
      if (place in slots && place !== 'vanguard') options.push(['locked', '裏向き（呪縛）']);
      condition.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
      condition.hidden = !options.length;
      if (options.some(([value]) => value === initial)) condition.value = initial;
    }
    setOptions(entry.zone === 'damageDown' || entry.faceDown ? 'down' : entry.condition);
    const number = document.createElement('input'); number.type = 'number'; number.min = 0;// 再編集で登録枚数が減っていても、初期表示から残り枚数を上限にする。
    const available = group.total - group.rows.reduce((sum, item) => sum + Number(item.count.value), 0);
    number.value = Math.max(0, Math.min(entry.count, available, entry.zone in slots ? 1 : group.total));
    number.setAttribute('aria-label', '配置枚数'); const minus = document.createElement('button'), plus = document.createElement('button'); minus.type = plus.type = 'button'; minus.textContent = '−'; plus.textContent = '＋'; minus.setAttribute('aria-label', '1枚減らす'); plus.setAttribute('aria-label', '1枚増やす'); const stepper = document.createElement('div'); stepper.className = 'quantity-stepper'; stepper.append(minus, number, plus); const positionLabel = document.createElement('label'), positionText = document.createElement('span');
    const positions = document.createElement('input');
    positions.type = 'text'; positions.placeholder = '例：1, 5（空欄はランダム）';
    positions.value = (entry.positions || []).join(', ');
    positionLabel.append(positionText, positions);
    const r = { zone, condition, count: number, minus, plus, positionLabel, positionText, positions }; group.rows.push(r); const change = () => { number.value = Math.min(Number(number.max), Math.max(0, Math.trunc(Number(number.value) || 0))); refresh(group); }; minus.onclick = () => { number.value = Number(number.value) - 1; change(); }; plus.onclick = () => { number.value = Number(number.value) + 1; change(); }; number.oninput = change; let previousZone = zone.value, previousCondition = condition.value;
    condition.onchange = () => { previousCondition = condition.value; };
    zone.onchange = () => {
      const remaining = zone.value in slots ? Math.max(0, Number(number.value) - 1) : 0;
      setOptions();
      if (remaining) {
        number.value = 1;
        row(group, { zone: previousZone, condition: previousCondition, count: remaining });
      }
      previousZone = zone.value; previousCondition = condition.value;
      refresh(group); change();
    }; el.append(zone, condition, stepper, positionLabel); group.container.append(el); refresh(group);
  }
  function legacy(state) { if (state.assignments) return state.assignments; const result = []; for (const zone of Object.keys(slots)) if (state.field?.[zone]) result.push({ source: 'main', cardId: state.field[zone], count: 1, zone, condition: state.fieldConditions?.[zone] }); for (const zone of ['hand', 'damage', 'soul', 'drop', 'order']) for (const c of state[zone] || []) result.push({ ...c, source: 'main', zone: zone === 'damage' && c.faceDown ? 'damageDown' : zone }); return result; }
  function save() {
    try {
      const next = structuredClone(mission); for (const side of ['player', 'opponent']) {
        const state = next[side];
        const usedPositions = new Set();
        const deckSize = groups[side].flatMap(g => g.rows).reduce((sum, r) => sum + (r.zone.value === 'deck' ? Number(r.count.value) : 0), 0);
        state.field = {}; state.fieldConditions = {}; state.generator = []; for (const z of ['hand', 'damage', 'soul', 'drop', 'order']) state[z] = []; state.assignments = []; state.remainingMain = []; state.remainingRide = []; state.remainingG = [];
        for (const group of groups[side]) {
          let total = 0; for (const r of group.rows) {
            const count = Number(r.count.value), zone = r.zone.value; if (!Number.isInteger(count) || count < 0) throw Error('枚数を確認してください'); total += count; if (!count) continue; if (!cards.has(group.cardId)) throw Error('カードJSONに見つかりません: ' + group.cardId); const entry = { cardId: group.cardId, count };
            if (zone === 'deck' && r.positions.value.trim()) {
              const numbers = r.positions.value.normalize('NFKC').trim().split(/[,、\s]+/);
              const context = (side === 'player' ? '自分' : '相手') + 'の「' + group.name + '」：';
              if (numbers.length > count) throw Error(context + '固定できる位置は配置枚数の' + count + '個までです。');
              entry.positions = numbers.map(value => {
                const pos = Number(value);
                if (!/^\d+$/.test(value) || pos < 1 || pos > deckSize) throw Error(context + '山札の位置は1〜' + deckSize + 'で指定してください。');
                if (usedPositions.has(pos)) throw Error(context + '上から' + pos + '枚目が重複しています。');
                usedPositions.add(pos); return pos;
              });
            }
            if (zone in slots) { if (count !== 1 || state.field[zone]) throw Error((side === 'player' ? '自分' : '相手') + 'の「' + slots[zone] + '」には1枚だけ配置できます。「' + group.name + '」の置き場所を確認してください。'); state.field[zone] = group.cardId; state.fieldConditions[zone] = r.condition.value; } else if (['deck', 'ride', 'g'].includes(zone)) { state[zone === 'deck' ? 'remainingMain' : zone === 'ride' ? 'remainingRide' : 'remainingG'].push(entry); } else if (zone === 'generator') state.generator.push(entry); else if (zone === 'damage') state.damage.push({ ...entry, faceDown: r.condition.value === 'down' }); else if (zone === 'order') state.order.push({ ...entry, condition: r.condition.value }); else state[zone].push(entry); state.assignments.push({ ...entry, source: group.source, zone, ...(r.condition.hidden ? {} : { condition: r.condition.value }) });
          } if (total !== group.total) throw Error((side === 'player' ? '自分' : '相手') + 'の「' + group.name + '」を登録枚数の' + group.total + '枚すべて配置してください（現在' + total + '枚）');
        } state.remainingDeck = state.remainingMain;
      }
      next.placementNeedsReview = false; const updated = { ...data, missions: data.missions.map(m => m.id === id ? next : m) }; MissionData.save(updated); data = updated; mission = next; $('actionStatus').textContent = '開始配置を保存しました。'; return true;
    } catch (e) { $('actionStatus').textContent = '保存できませんでした：' + e.message; return false; }
  }
  $('save').onclick = async () => {
    if (!save()) return;
    $('save').disabled = true;
    try { await MissionData.publish(data); $('actionStatus').textContent = '開始配置を公開用JSONに上書きしました。'; }
    catch (e) { $('actionStatus').textContent = e.message; }
    finally { $('save').disabled = false; }
  };
  $('preview').onclick = () => { if (save()) location.href = 'VG-mission.html?mission=' + encodeURIComponent(id); };
  (async () => {
    try {
      data = await MissionData.load(); mission = data.missions.find(m => m.id === id); if (!mission) throw Error('ミッションを選択してください'); cards = new Map((await MissionData.cards()).map(c => [c.cardId, c])); for (const side of ['player', 'opponent']) {
        const box = document.createElement('fieldset'), legend = document.createElement('legend'); legend.textContent = side === 'player' ? '自分' : '相手'; box.append(legend); $('sides').append(box); const state = mission[side], entries = legacy(state); for (const source of ['main', 'ride', 'g']) { const combined = new Map(); for (const c of state[source] || []) combined.set(c.cardId, (combined.get(c.cardId) || 0) + c.count); for (const [cardId, total] of combined) { const card = cards.get(cardId), section = document.createElement('section'); section.className = 'placement-card'; const heading = document.createElement('div'); heading.className = 'placement-heading'; const img = document.createElement('img'); img.alt = card?.name || cardId; if (card?.image) img.src = card.image; else img.hidden = true; const title = document.createElement('strong'); title.textContent = (source === 'main' ? 'メイン' : source === 'ride' ? 'ライド' : 'G') + ' / ' + (card?.name || cardId); heading.append(img, title); section.append(heading); const summary = document.createElement('p'), container = document.createElement('div'); section.append(summary, container); const group = { side, generator: source === "ride" && card?.name === "エネルギージェネレーター", source, cardId, total, name: card?.name || cardId, rows: [], container, summary }; groups[side].push(group); box.append(section); const assigned = entries.filter(e => e.source === source && e.cardId === cardId); assigned.forEach(e => row(group, e)); const used = group.rows.reduce((sum, item) => sum + Number(item.count.value), 0); if (used < total || !assigned.length) row(group, { zone: home(source), count: Math.max(0, total - used) }); const split = document.createElement('button'); split.type = 'button'; split.textContent = '別の場所にも配置する'; split.onclick = () => { const donor = group.rows.find(r => Number(r.count.value) > 0); if (donor) donor.count.value = Number(donor.count.value) - 1; row(group, { zone: 'hand', count: donor ? 1 : 0 }); refresh(group); }; section.append(split); } }
        if (!groups[side].length) { const p = document.createElement('p'); p.textContent = 'デッキが未登録です。デッキ設定から登録してください。'; box.append(p); }
      }
      $('save').disabled = $('preview').disabled = false;
      if (mission.placementNeedsReview) $('status').textContent = 'デッキを変更したため、配置枚数を確認してください。';
    } catch (e) { $('status').textContent = $('actionStatus').textContent = e.message; $('save').disabled = $('preview').disabled = true; }
  })();
})();
