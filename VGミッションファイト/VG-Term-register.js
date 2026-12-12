(async () => {
  const termKey = row => row.name;
  const $ = id => document.getElementById(id); let rows = [], editing = '';
 const removedKey = 'tcg.publish.vg.removedTerms';
 function saveTerms(next) {
  const removed = new Set(JSON.parse(localStorage.getItem(removedKey) || '[]'));
  const keys = new Set(next.map(termKey));
  for (const row of rows) {
   if (!keys.has(termKey(row))) removed.add(termKey(row));
  }
  for (const key of keys) removed.delete(key);
  AbilityTerms.save(next);
  localStorage.setItem(removedKey, JSON.stringify([...removed]));
 }
  const message = e => $('status').textContent = e.message || e;
  const labels = { deck: '山札', hand: '手札', soul: 'ソウル', drop: 'ドロップ', bind: 'バインド', damage: 'ダメージ' };
  function select(label, key, values, value, box) { const el = document.createElement('label'); el.textContent = label; const input = document.createElement('select'); input.dataset.key = key; for (const [v, text] of Object.entries(values)) { const o = new Option(text, v); input.add(o); } input.value = value; el.append(input); box.append(el); }
  function add(s = { op: 'move', source: 'soul', destination: 'drop', face: 'any', selection: 'choose' }) { const box = document.createElement('fieldset'); select('処理', 'op', { move: 'カードを移動', flip: 'ダメージの表裏を反転' }, s.op, box); select('移動元', 'source', labels, s.source, box); select('移動先（反転では使用しません）', 'destination', labels, s.destination, box); select('対象の表裏（ダメージのみ）', 'face', { any: '指定なし', up: '表向き', down: '裏向き' }, s.face, box); select('選び方', 'selection', { choose: '対象を選ぶ', top: '上から順に' }, s.selection, box); const b = document.createElement('button'); b.type = 'button'; b.textContent = 'この処理を削除'; b.onclick = () => { box.remove(); describe(); }; box.append(b); $('steps').append(box); }
  function refresh() { $('saved').replaceChildren(new Option('新規登録', '')); for (const t of rows) $('saved').add(new Option(t.name, t.name)); $('saved').value = editing; }
  function edit(t) { editing = t?.name || ''; $('name').value = editing; $('aliases').value = t?.aliases.join('\n') || ''; $('number').value = t?.number || 'suffix'; $('amount').value = t?.amount || 1; $('steps').replaceChildren(); (t?.steps || [undefined]).forEach(add); refresh(); describe(); }

  function draft() { return { name: $('name').value.trim(), aliases: $('aliases').value.split('\n').map(s => s.trim()).filter(Boolean), number: $('number').value, amount: Number($('amount').value), steps: [...$('steps').children].map(el => Object.fromEntries([...el.querySelectorAll('select')].map(i => [i.dataset.key, i.value]))) }; }
  function describe() {
    const t = draft(), amount = t.number === 'suffix' ? '用語の後ろの数字で指定した枚数' : t.amount + '枚';
    $('amount').closest('label').hidden = t.number !== 'fixed'; $('amount').disabled = t.number !== 'fixed';
    $('summary').textContent = (t.name || 'この用語') + '：' + amount + 'について、' + t.steps.map(s => s.op === 'flip'
      ? labels[s.source] + 'の' + (s.face === 'up' ? '表向き→裏向き' : '裏向き→表向き') + 'にする'
      : labels[s.source] + 'から' + (s.selection === 'top' ? '上から順に' : 'カードを選んで') + labels[s.destination] + 'へ移動する').join(' → ');
  }
  const presets = [["カウンターブラスト", "flip", "damage", "damage", "up", "choose"], ["カウンターチャージ", "flip", "damage", "damage", "down", "choose"], ["ソウルブラスト", "move", "soul", "drop", "any", "choose"], ["ソウルチャージ", "move", "deck", "soul", "any", "top"], ["ドロー", "move", "deck", "hand", "any", "top"]];
  for (const [name, op, source, destination, face, selection] of presets) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name;
    b.onclick = () => {
      edit(rows.find(t => t.name === name)); if (!editing) { $('name').value = name; $('steps').replaceChildren(); add({ op, source, destination, face, selection }); }
      $('sample').value = name + '①'; describe(); message('設定を確認して「保存する」を押してください。');
    }; $('presets').append(b);
  }
  $('editor').addEventListener('input', describe); $('editor').addEventListener('change', describe);
  $('saved').onchange = () => edit(rows.find(t => t.name === $('saved').value)); $('new').onclick = () => edit(); $('add').onclick = () => { add(); describe(); };
  $('editor').onsubmit = e => { e.preventDefault(); try { const t = draft(); const next = rows.filter(t => t.name !== editing); next.push(t); saveTerms(next); rows = next; edit(t); message('保存しました'); } catch (e) { message(e); } };
  $('delete').onclick = () => { if (!editing || !confirm('この用語を削除しますか？')) return; try { const next = rows.filter(t => t.name !== editing); saveTerms(next); rows = next; edit(); } catch (e) { message(e); } };
  $('test').onclick = () => { try { const t = draft(), preview = rows.filter(r => r.name !== editing); preview.push(t); AbilityTerms.validate(preview); $('result').textContent = AbilityTerms.parse($('sample').value, preview).map(m => m.term.name + '：' + (m.error || m.amount + '枚／' + m.term.steps.length + '処理')).join('\n') || '一致する用語がありません'; } catch (e) { $('result').textContent = e.message; } };
  $('export').onclick = async () => {
   $('export').disabled = true;
   try {
    const published = await JsonPublisher.publish('VGミッションファイト/ability-terms.json', disk => {
     const removed = new Set(JSON.parse(localStorage.getItem(removedKey) || '[]'));
     const existing = AbilityTerms.validate(disk).filter(row => !removed.has(termKey(row)));
     return AbilityTerms.validate(JsonPublisher.merge(existing, rows, termKey));
    });
    rows = published;
    refresh();
    try {
     AbilityTerms.save(published);
     localStorage.removeItem(removedKey);
     message('用語の公開用JSONを上書きしました。');
    } catch {
     message('公開用JSONを上書きしました。ブラウザ内の控えは更新できませんでした。');
    }
   } catch (error) { message(error); }
   finally { $('export').disabled = false; }
 };
 $('import').onchange = async () => { try { const next = AbilityTerms.validate(JSON.parse(await $('import').files[0].text())); if (!confirm('登録済みの用語一覧を置き換えますか？')) return; saveTerms(next); rows = next; edit(); message('読み込みました'); } catch (e) { message(e); } finally { $('import').value = ''; } };
  try { rows = await AbilityTerms.load(); edit(); } catch (e) { message(e); edit(); }
})();