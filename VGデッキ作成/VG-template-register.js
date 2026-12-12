(async () => {
  const $ = id => document.getElementById(id), type = new URLSearchParams(location.search).get('type') === 'trigger' ? 'trigger' : 'trial', trigger = type === 'trigger'; let rows = [], cards = [], byId = new Map(), editing = '', original = null;
  const nations = ['ドラゴンエンパイア', 'ダークステイツ', 'ブラントゲート', 'ケテルサンクチュアリ', 'ストイケイア', 'リリカルモナステリオ'];
  $('heading').textContent = trigger ? 'トリガーセット登録' : 'トライアルデッキ登録'; $('trialFields').hidden = trigger;
  for (const n of ['', ...nations]) $('nation').add(new Option(n || '国家を選択', n)); for (const r of VGDeckRules.regulations) $('regulation').add(new Option(r)); for (const c of ['', ...VGDeckRules.clans]) $('clan').add(new Option(c || 'クランを選択', c));
  $('add').hidden = trigger; const gallery = document.createElement('div'); gallery.id = 'triggerCatalog'; gallery.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px'; const search = document.createElement('input'); search.placeholder = 'カード名で検索'; $('entries').before(search, gallery); search.oninput = renderGallery; function renderGallery() { gallery.replaceChildren(); if (!trigger) return; for (const c of cards.filter(c => c.cardType === 'トリガーユニット' && (!nations.includes($('nation').value) || (Array.isArray(c.nation) ? c.nation : [c.nation]).includes($('nation').value)) && c.name.includes(search.value))) { const b = document.createElement('button'); b.type = 'button'; const img = new Image(); img.src = c.image; img.alt = c.name; img.loading = 'lazy'; img.style.cssText = 'width:100%;height:170px;object-fit:contain'; const t = document.createElement('span'); t.textContent = c.name; b.append(img, t); b.onclick = () => { const row = [...$('entries').children].find(e => e.querySelector('.card-id').value === c.cardId); if (row) { const q = row.querySelector('.quantity'); q.value = Number(q.value) + 1; } else add(c.cardId); }; gallery.append(b); } } $('help').textContent = trigger ? '選択した国家のセットを編集します。他の国家の設定は保持します。カード画像を押して追加し、−／＋で枚数を変更します。国家変更前に保存してください。' : 'ライドはグレード0〜3、クレスト、追加枠を選択します。メイン・Gデッキもそれぞれ指定してください。';
  function choices() { const value = $('existing').value; $('existing').replaceChildren(new Option('新規登録', '')); rows.forEach(r => $('existing').add(new Option((trigger ? r.name : r.name + (r.published ? '' : '（下書き）')), trigger ? r.name : r.id))); $('existing').value = value; }
  const rideKeys = ['0', '1', '2', '3', 'crest', 'overTrigger'];
  const rideOptions = new Map();
  function updateRideOptions() {
    if (trigger) return;
    const selections = [...$('entries').children].map(box => ({
      input: box.querySelector('.card-id'), zone: box.querySelector('.zone')
    }));
    const ride = Object.fromEntries(selections
      .filter(({ input, zone }) => rideKeys.includes(zone.value) && byId.has(input.value.trim()))
      .map(({ input, zone }) => [zone.value, input.value.trim()]));
    const deck = { regulation: $('regulation').value, nation: $('nation').value, ride };
    const slots = VGDeckRules.slots(deck, byId);
    for (const key of rideKeys) {
      const slot = slots.find(slot => slot.key === key);
      const list = rideOptions.get(key);
      const options = slot ? cards.filter(card => VGDeckRules.availableInZone(card, 'ride', slot)
        && (!deck.nation || VGDeckRules.allowedInDeck(card, deck, byId))) : [];
      list.replaceChildren(...options.map(card => new Option(card.name, card.cardId)));
    }
    for (const { input, zone } of selections) {
      zone.querySelector('option[value="overTrigger"]').hidden = !slots.some(slot => slot.overTrigger) && zone.value !== 'overTrigger';
      input.setAttribute('list', rideOptions.get(zone.value)?.id || 'cardOptions');
    }
  }
  if (!trigger) {
    for (const key of rideKeys) {
      const list = document.createElement('datalist');
      list.id = 'rideOptions-' + key;
      $('cardOptions').after(list);
      rideOptions.set(key, list);
    }
    $('entries').addEventListener('change', updateRideOptions);
    $('regulation').addEventListener('change', updateRideOptions);
  }
  function add(id = '', quantity = 1, zone = 'main') {
    const box = document.createElement('div'); box.className = 'entry'; const image = new Image(), input = document.createElement('input'), count = document.createElement('input'), select = document.createElement('select'), remove = document.createElement('button'); input.type = 'text'; input.placeholder = 'カード番号'; input.setAttribute('list', 'cardOptions'); input.value = id; input.className = 'card-id'; input.hidden = trigger; count.type = 'number'; count.min = 1; count.max = 100; count.value = quantity; count.className = 'quantity'; select.className = 'zone';
    for (const [value, label] of [['main', 'メイン'], ['g', 'Gデッキ'], ['0', 'ライド0'], ['1', 'ライド1'], ['2', 'ライド2'], ['3', 'ライド3'], ['crest', 'クレスト'], ['overTrigger', '追加オーバートリガー']]) select.add(new Option(label, value)); select.value = zone; select.hidden = trigger; remove.textContent = '削除'; remove.onclick = () => box.remove(); const preview = () => { const c = byId.get(input.value); image.src = c?.image || ''; image.alt = c?.name || 'カード未選択'; image.hidden = !c; }; input.onchange = preview; preview(); const minus = document.createElement('button'), plus = document.createElement('button'), label = document.createElement('span'); minus.type = plus.type = 'button'; minus.textContent = '−'; plus.textContent = '＋'; minus.onclick = () => { if (Number(count.value) > 1) count.value = Number(count.value) - 1; else box.remove(); }; plus.onclick = () => count.value = Number(count.value) + 1; label.textContent = byId.get(id)?.name || ''; box.append(image, label, input, select, minus, count, plus, remove); $('entries').append(box);
  }
  function edit(id) { editing = id; original = rows.find(r => (trigger ? r.name : r.id) === id) || null; $('name').value = original?.name || (trigger ? 'セット' + (Math.max(0, ...rows.map(r => Number(r.name.match(/^セット(\d+)$/)?.[1]) || 0)) + 1) : ''); $('published').checked = !trigger && !!original && VGTemplateStore.isListedTrial(original); $('regulation').value = original?.regulation || 'Dスタンダード'; $('clan').value = original?.clan || ''; if (!trigger) $('nation').value = original?.nation || ''; fill(); }
  function fill() { renderGallery(); $('entries').replaceChildren(); if (trigger) { for (const e of original?.cardsByNation?.[$('nation').value] || []) add(e.cardNumber, e.quantity); } else { for (const [id, n] of Object.entries(original?.main || {})) add(id, n); for (const [id, n] of Object.entries(original?.g || {})) add(id, n, 'g'); for (const [slot, id] of Object.entries(original?.ride || {})) add(id, 1, slot); updateRideOptions(); } }
  $('existing').onchange = () => edit($('existing').value); $('new').onclick = () => { $('existing').value = ''; edit(''); }; $('nation').onchange = () => { if (trigger) fill(); else updateRideOptions(); }; $('add').onclick = () => { add(); updateRideOptions(); };
  $('entries').addEventListener('click', event => {
    if (!trigger && event.target.matches('button') && !event.target.isConnected) updateRideOptions();
  });
  $('save').onclick = async () => {
    $('save').disabled = true; try {
      const name = $('name').value.trim(), nation = $('nation').value; if (!name) throw Error('名前を入力してください'); if (trigger && !nation) throw Error('国家を選択してください');
      const entries = [...$('entries').children].map(box => ({ id: box.querySelector('.card-id').value.trim(), n: Number(box.querySelector('.quantity').value), zone: box.querySelector('.zone').value }));
      for (const e of entries) { if (!byId.has(e.id)) throw Error('カード番号が見つかりません：' + e.id); if (!Number.isInteger(e.n) || e.n < 1 || e.n > 100) throw Error('枚数は1〜100の整数にしてください'); if (trigger && byId.get(e.id).cardType !== 'トリガーユニット') throw Error('トリガーユニットを選んでください'); }
      let row; if (trigger) { const sums = new Map(); entries.forEach(e => sums.set(e.id, (sums.get(e.id) || 0) + e.n)); row = { name, cardsByNation: { ...(original?.cardsByNation || {}), [nation]: [...sums].map(([cardNumber, quantity]) => ({ cardNumber, quantity })) } }; } else {
        row = { id: editing || 'trial-' + crypto.randomUUID(), name, regulation: $('regulation').value, nation, clan: $('clan').value, ride: {}, main: {}, g: {}, published: $('published').checked, draft: !$('published').checked };
        for (const e of entries) if (['main', 'g'].includes(e.zone)) row[e.zone][e.id] = (row[e.zone][e.id] || 0) + e.n; else { if (row.ride[e.zone] || e.n !== 1) throw Error('同じライド枠には1枚のみ指定してください'); row.ride[e.zone] = e.id; }
        const rideErrors = VGDeckRules.rideErrors(row, byId);
        if (rideErrors.length) throw Error(rideErrors.join('\n'));
        if (row.published) { if (row.regulation === 'Dスタンダード' ? !nations.includes(row.nation) : !VGDeckRules.clans.includes(row.clan)) throw Error('国家またはクランを選択してください'); const errors = VGDeckRules.validate(row, byId, true); if (errors.length) throw Error('公開前に修正してください：\n' + errors.join('\n')); }
      }
      const id = trigger ? row.name : row.id; if (rows.some(r => (trigger ? r.name : r.id) === id && id !== editing)) throw Error('同じ名前の登録があります。登録済みから選んで編集してください'); const next = rows.filter(r => (trigger ? r.name : r.id) !== editing); next.push(row); await VGTemplateStore.save(type, next, trigger && editing !== id ? editing : undefined); rows = next; choices(); $('existing').value = id; edit(id); $('status').textContent = '保存しました。公開用JSONへ反映するには上書き保存を押してください。';
    } catch (e) { $('status').textContent = e.message; } finally { $('save').disabled = false; }
  };
  $('export').onclick = async () => {
    $('export').disabled = true;
    try { await VGTemplateStore.publish(type, rows); $('status').textContent = '公開用JSONを上書きしました。'; }
    catch (e) { $('status').textContent = e.message; }
    finally { $('export').disabled = false; }
  };
  $('import').onchange = async e => { try { if (!e.target.files[0]) return; const incoming = VGTemplateStore.validate(type, JSON.parse(await e.target.files[0].text())); const map = new Map(rows.map(r => [trigger ? r.name : r.id, r])); incoming.forEach(r => map.set(trigger ? r.name : r.id, r)); const next = [...map.values()]; await VGTemplateStore.save(type, next); rows = next; choices(); edit(''); $('status').textContent = '読み込みました。'; } catch (err) { $('status').textContent = err.message; } finally { e.target.value = ''; } };
  try { const response = await CardCatalog.fetch('../VGカードリスト/cards_data.json', { cache: 'no-store' }); if (!response.ok) throw Error('カードJSONを読み込めません'); cards = await response.json(); byId = new Map(cards.map(c => [c.cardId, c])); for (const c of cards.filter(c => !trigger || c.cardType === 'トリガーユニット')) $('cardOptions').append(new Option(c.name, c.cardId)); rows = await VGTemplateStore.load(type); choices(); edit(''); } catch (e) { $('status').textContent = e.message; $('save').disabled = true; $('export').disabled = true; }
})();
