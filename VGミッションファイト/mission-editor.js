(() => {
  const $ = id => document.getElementById(id), sides = ['player', 'opponent'], slots = { frontLeft: '前列左', vanguard: 'ヴァンガード', frontRight: '前列右', backLeft: '後列左', backCenter: '後列中央', backRight: '後列右' }, zones = { main: 'メインデッキ全構成', ride: 'ライドデッキ', g: 'Gゾーン', hand: '開始時の手札', damage: '開始時のダメージ', soul: '開始時のソウル', drop: '開始時のドロップ', order: '開始時のオーダー' };
  let data = { version: 1, missions: [] }, cards = [], editing = '';
  function message(s) { $('status').textContent = s; }
  for (const side of sides) {
    const fieldset = document.createElement('fieldset'), legend = document.createElement('legend'); legend.textContent = side === 'player' ? '自分' : '相手'; fieldset.append(legend);
    for (const [key, title] of Object.entries(zones)) { const label = document.createElement('label'); label.textContent = title; const input = document.createElement('textarea'); input.id = side + '-' + key; input.placeholder = 'カード番号,枚数'; label.append(input); fieldset.append(label); }
    const grid = document.createElement('div'); grid.className = 'slots'; for (const [key, title] of Object.entries(slots)) { const label = document.createElement('label'); label.textContent = title; const input = document.createElement('input'); input.id = side + '-' + key; input.setAttribute('list', 'card-options'); label.append(input); grid.append(label); } fieldset.append(grid); $('sides').append(fieldset);
  }
  function options() { const selected = $('select').value; $('select').replaceChildren(new Option('新規作成', '')); for (const m of data.missions) $('select').add(new Option(m.title, m.id)); $('select').value = selected; }
  function setCards(value) { if (!Array.isArray(value) || value.some(c => !c.cardId || !c.name)) throw Error('カードJSONの形式が違います'); cards = value; $('card-options').replaceChildren(); for (const c of cards) { const o = document.createElement('option'); o.value = c.cardId; o.label = c.name; $('card-options').append(o); } }
  function list(text) { const result = []; for (const raw of text.split(/\r?\n/)) { const line = raw.trim(); if (!line) continue; const parts = line.split(/[,，\s]+/); const count = parts.length === 1 ? 1 : Number(parts[1]); if (parts.length > 2 || !Number.isInteger(count) || count < 1 || count > 200) throw Error('枚数は1〜200の整数で入力してください: ' + line); result.push({ cardId: parts[0], count }); } return result; }
  function validate(m) {
    if (!m || !m.id || !/^[A-Za-z0-9_-]+$/.test(m.id) || typeof m.title !== 'string' || !m.title.trim()) throw Error('IDとミッション名が必要です'); if (!cards.length) throw Error('先にカードJSONを読み込んでください'); const known = new Set(cards.map(c => c.cardId));
    for (const side of sides) {
      const state = m[side]; if (!state || !state.field) throw Error('自分・相手のデッキ設定がありません'); for (const zone of Object.keys(zones)) { if (!Array.isArray(state[zone])) throw Error('設定形式が違います: ' + zone); for (const e of state[zone]) { if (!known.has(e.cardId)) throw Error('未登録のカード番号: ' + e.cardId); if (!Number.isInteger(e.count) || e.count < 1 || e.count > 200) throw Error('枚数が不正です'); } }
      const remaining = new Map(); state.main.forEach(e => remaining.set(e.cardId, (remaining.get(e.cardId) || 0) + e.count));
      const consume = (id, n) => { if (!id) return; if (!known.has(id)) throw Error('未登録のカード番号: ' + id); remaining.set(id, (remaining.get(id) || 0) - n); if (remaining.get(id) < 0) throw Error((side === 'player' ? '自分' : '相手') + 'の開始配置がメインデッキの枚数を超えています: ' + id); };
      for (const zone of ['hand', 'damage', 'soul', 'drop', 'order']) state[zone].forEach(e => consume(e.cardId, e.count)); for (const key of Object.keys(slots)) consume(state.field[key], 1);
      state.remainingDeck = [...remaining].filter(([, n]) => n > 0).map(([cardId, count]) => ({ cardId, count }));
    }
  }
  function read() { const m = { id: $('id').value.trim(), title: $('title').value.trim(), objective: $('objective').value.trim() }; for (const side of sides) { m[side] = { field: {} }; for (const zone of Object.keys(zones)) m[side][zone] = list($(side + '-' + zone).value); for (const slot of Object.keys(slots)) m[side].field[slot] = $(side + '-' + slot).value.trim(); } validate(m); return m; }
  function save() { if (!$('editor').reportValidity()) return; const m = read(); if (data.missions.some(e => e.id === m.id && e.id !== editing)) throw Error('同じIDがあります。ミッション選択から編集してください'); const next = { version: 1, missions: data.missions.filter(e => e.id !== editing).concat(m) }; MissionData.save(next); data = next; editing = m.id; options(); $('select').value = m.id; message('保存しました。'); return m; }
  function fill(m) { editing = m?.id || ''; $('id').value = m?.id || ''; $('title').value = m?.title || ''; $('objective').value = m?.objective || ''; for (const side of sides) { for (const zone of Object.keys(zones)) $(side + '-' + zone).value = (m?.[side]?.[zone] || []).map(e => e.cardId + ',' + e.count).join('\n'); for (const slot of Object.keys(slots)) $(side + '-' + slot).value = m?.[side]?.field?.[slot] || ''; } }
  $('select').onchange = () => fill(data.missions.find(m => m.id === $('select').value)); $('new').onclick = () => { $('select').value = ''; fill(); message('新規ミッションを入力してください。'); };
  $('editor').onsubmit = async e => { e.preventDefault(); try { if (save()) { await MissionData.publish(data); message('ミッションの公開用JSONを上書きしました。'); } } catch (e) { message(e.message); } };
  $('preview').onclick = () => { try { const m = save(); if (m) location.href = 'VG-mission.html?mission=' + encodeURIComponent(m.id); } catch (e) { message(e.message); } };
  $('cards').onchange = async e => { try { setCards(JSON.parse(await e.target.files[0].text())); message(cards.length + '枚のカード情報を読み込みました。'); } catch (e) { message(e.message); } };
  $('import').onchange = async e => { try { const imported = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(imported.missions)) throw Error('missions.jsonを選んでください'); const ids = new Set(); for (const m of imported.missions) { validate(m); if (ids.has(m.id)) throw Error('重複ID: ' + m.id); ids.add(m.id); } MissionData.save(imported); data = imported; options(); fill(); message('設定を読み込みました。ミッションを選択してください。'); } catch (e) { message(e.message); } };
  (async () => { try { setCards(await MissionData.cards()); data = await MissionData.load(); options(); message('カード情報とミッション設定を読み込みました。'); } catch { message('自動読込できませんでした。上の入力欄からカードのバックアップJSONと必要な missions.json を読み込んでください。'); } })();
})();
