/* 商品のカードに加え、エネルギージェネレーターの全絵柄を選べるようにする。 */
(() => {
  const $ = id => document.getElementById(id), params = new URLSearchParams(location.search), area = $('recipeRegistration'); let rows = [], products = [], selectedId = params.get('deck') || '', catalog = []; const productCode = () => rows.find(r => r.id === selectedId)?.productCode || selectedId; const normalize = s => String(s).replace(/[\s　]/g, '');
  const cardSet = card => getCardSet(VGCardMetadata.number(card));
  const matchesProduct = card => cardSet(card) === productCode();
  function matchesNation(card, deck) {
    if (!VGDeckRules.isD(deck) || !deck.nation) return true;
    const nations = [card.nation].flat().filter(nation => nation && nation !== '無国家' && nation !== 'なし');
    return !nations.length || nations.includes(deck.nation);
  }
  const filterCard = (card, slot, deck) => matchesNation(card, deck) && (
    matchesProduct(card) || VGDeckRules.isEnergyGenerator(card)
    || (slot?.overTrigger && VGDeckRules.availableInZone(card, 'ride', slot))
  );
  let catalogPromise;
  function loadCatalog() {
    catalogPromise ??= CardCatalog.fetch('../VGカードリスト/cards_data.json').then(async response => {
      if (!response.ok) throw Error('カードJSONを読み込めません');
      const data = await response.json();
      if (!Array.isArray(data)) throw Error('カードデータの形式が不正です。');
      return catalog = await CardCatalog.withLocal(data, 'VanguardCardDB');
    }).catch(error => { catalogPromise = undefined; throw error; });
    return catalogPromise;
  }
  area.innerHTML = '<h2>構築済みデッキの商品選択</h2><div id="trialCovers" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px"></div><label hidden>商品名 <select id="trialProduct"><option value="">選択してください</option></select></label><p>表紙を選ぶと、収録カードや商品情報から国家・クランを自動で選択します。</p><label>国家 <select id="trialNation"></select></label><label>クラン <select id="trialClan"></select></label><button id="trialOpen" type="button" disabled>この商品のカードで登録する</button><button type="button" id="trialExport">公開JSONに上書き保存</button><label>以前のJSONを取り込む<input id="trialImport" type="file" accept=".json"></label><p id="trialStatus" role="status"></p>';
  const nations = VGDeckRules.supportedNations;
  const clans = VGDeckRules.clans;
  $('trialNation').add(new Option('国家を選択', ''));
  for (const name of nations) $('trialNation').add(new Option(name));
  $('trialClan').add(new Option('クランを選択', ''));
  for (const name of clans) $('trialClan').add(new Option(name));
  const productInfo = new Map();
  let choiceVersion = 0;
  if (!selectedId) for (const el of area.parentElement.children) if (el !== area && el.tagName !== 'H1') el.hidden = true;
  async function choose() {
    const version = ++choiceVersion;
    const r = rows.find(row => row.id === $('trialProduct').value);
    $('trialOpen').disabled = true;
    if (!r) return;
    const isD = VGDeckRules.isD(r);
    const field = isD ? 'nation' : 'clan';
    const label = isD ? '国家' : 'クラン';
    const options = isD ? nations : clans;
    const select = $(isD ? 'trialNation' : 'trialClan');
    $('trialNation').parentElement.hidden = !isD;
    $('trialClan').parentElement.hidden = isD;
    $('trialNation').value = '';
    $('trialClan').value = '';
    select.disabled = true;
    $('trialStatus').textContent = '収録カードを確認しています。';
    const code = r.productCode || r.id;
    const info = productInfo.get(code);
    const included = new Set((isD ? info?.includedNations : info?.includedClans)?.split(/\r?\n/).map(name => name.trim()).filter(name => options.includes(name)));
    const declared = included.size === 1 ? [...included][0] : '';
    const requested = r.id === selectedId ? params.get(field) : '';
    const saved = options.includes(r[field]) ? r[field] : '';
    const explicit = options.includes(requested) ? requested : '';
    try {
      const data = await loadCatalog();
      if (version !== choiceVersion) return;
      const numbersByAffiliation = new Map();
      const names = r.cardNames && new Set(r.cardNames.map(normalize));
      for (const card of data) {
        if (cardSet(card) !== code || (names && !names.has(normalize(card.name)))) continue;
        for (const affiliation of [card[field]].flat()) {
          if (!options.includes(affiliation)) continue;
          if (!numbersByAffiliation.has(affiliation)) numbersByAffiliation.set(affiliation, new Set());
          numbersByAffiliation.get(affiliation).add(VGCardMetadata.number(card));
        }
      }
      const ranked = [...numbersByAffiliation].sort((a, b) => b[1].size - a[1].size);
      const majority = ranked.length && ranked[0][1].size > (ranked[1]?.[1].size || 0) ? ranked[0][0] : '';
      select.value = explicit || majority || saved || declared;
      const summary = ranked.length
        ? '収録カード：' + ranked.map(([name, numbers]) => name + ' ' + numbers.size + '枚').join(' / ')
        : select.value ? label + '：' + select.value : '';
      $('trialStatus').textContent = [summary, !select.value && label + 'を選択してください。'].filter(Boolean).join('。');
    } catch (error) {
      if (version === choiceVersion) {
        select.value = explicit || saved || declared;
        $('trialStatus').textContent = error.message;
      }
    } finally {
      if (version === choiceVersion) {
        select.disabled = false;
        $('trialOpen').disabled = false;
      }
    }
  }
  $('trialProduct').onchange = choose;
  $('trialOpen').onclick = () => {
    const id = $('trialProduct').value;
    const row = rows.find(deck => deck.id === id);
    if (!row) return;
    const isD = VGDeckRules.isD(row);
    const select = $(isD ? 'trialNation' : 'trialClan');
    if (!select.value) {
      $('trialStatus').textContent = (isD ? '国家' : 'クラン') + 'を選択してください。';
      select.focus();
      return;
    }
    location.href = '../登録・開発/VG-Trial-register.html?' + new URLSearchParams({ deck: id, [isD ? 'nation' : 'clan']: select.value });
  };
  $('trialExport').onclick = async () => {
    $('trialExport').disabled = true;
    try { await VGTemplateStore.publish('trial', rows); $('trialStatus').textContent = '公開用JSONを上書きしました。'; }
    catch (error) { $('trialStatus').textContent = error.message; }
    finally { $('trialExport').disabled = false; }
  };
  $('trialImport').onchange = async e => { try { const file = e.target.files[0]; if (!file) return; const incoming = VGTemplateStore.validate('trial', JSON.parse(await file.text())); const m = new Map(rows.map(r => [r.id, r])); incoming.forEach(r => m.set(r.id, r)); const next = [...m.values()]; await VGTemplateStore.save('trial', next); location.href = '../登録・開発/VG-Trial-register.html'; } catch (error) { $('trialStatus').textContent = error.message; } };
  window.VGRecipeRegistration = {
    requiresExisting: true, cardCatalog: () => catalog, catalogIncludesLocal: true, matchesProduct, filterCard, afterSaved: saved => { location.href = '../登録・開発/VG-Trial-register.html'; }, store: {
      async load() {
        const [all, groups, saved] = await Promise.all([
          VGProducts.load(),
          fetch('VG-trial-characters.json').then(response => {
            if (!response.ok) throw Error('キャラ一覧を読み込めません');
            return response.json();
          }),
          VGTemplateStore.load('trial'),
          selectedId ? loadCatalog() : undefined,
        ]);
        for (const product of all) productInfo.set(product.productCode.replace(/^VG-/, ''), product);
        products = all.filter(p => p.category === 'deck').map(p => {
          const id = p.productCode.replace(/^VG-/, '');
          const image = VGProducts.url(p.image);
          const cover = CardCatalog.productImageReference(image) || image;
          return {id, name: p.title.replace(/\s+/g, ' ').trim(), cover, regulation: p.regulation === 'D' ? 'Dスタンダード' : p.regulation === 'V' ? 'Vスタンダード' : 'Pスタンダード', nation: '', clan: '', ride: {}, main: {}, g: {}, published: false};
        });
        products = products.flatMap(p => groups[p.id] ? groups[p.id].map(c => ({ ...p, ...c, productCode: p.id, id: p.id + ':' + c.character, name: p.name + ' ' + c.character })) : p);
        const map = new Map(saved.map(r => [r.id, r])); rows = [...new Map([...products.map(p => ({ ...p, ...map.get(p.id), name: p.name })), ...saved.filter(r => !products.some(p => p.id === r.id))].map(r => [r.id, r])).values()]; for (const p of products) $('trialProduct').add(new Option(p.name, p.id)); const titles = new Map(all.map(p => [p.productCode.replace(/^VG-/, ''), p.title]));
        for (const p of selectedId ? [] : products) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'trial-product-cover';
          const img = new Image();
          img.loading = 'lazy';
          img.decoding = 'async';
          img.src = VGProducts.url(p.cover);
          img.alt = '';
          const label = document.createElement('span');
          label.className = 'trial-product-label';
          const title = titles.get(p.productCode || p.id) || p.name;
          const number = /^【[^】]+】/.exec(title)?.[0];
          if (number) {
            const code = document.createElement('span');
            code.className = 'trial-product-code';
            code.style.setProperty('--product-code-width', 2 + (number.length - 2) * .7);
            code.textContent = number;
            label.append(code);
          }
          const name = document.createElement('span');
          name.className = 'trial-product-title';
          const lines = title.slice(number?.length || 0).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
          if (p.character) lines.push(p.character);
          for (const line of lines) {
            const row = document.createElement('span');
            row.textContent = line;
            const units = Array.from(line).reduce((width, char) => width + (/[\x20-\x7e]/.test(char) ? .72 : 1), .2);
            if (units <= 12) {
              row.className = 'trial-product-short-line';
              row.style.setProperty('--trial-line-width', units);
            }
            name.append(row);
          }
          label.append(name);
          button.append(img, label);
          button.onclick = () => {
            $('trialProduct').value = p.id;
            choose();
            for (const cover of $('trialCovers').children) cover.setAttribute('aria-pressed', String(cover === button));
          };
          $('trialCovers').append(button);
        } $('trialCovers').hidden = !!selectedId; $('trialProduct').value = selectedId; await choose();
      }, read() {
        return rows.filter(row => row.id === selectedId).map(row => VGDeckRules.isD(row)
          ? { ...row, nation: $('trialNation').value }
          : { ...row, clan: $('trialClan').value });
      },
      async save(deck, byId, { draft = false } = {}) {
        if ($('trialProduct').value !== selectedId) throw Error('編集中の商品と選択が異なります。商品を開き直してください');
        if (!draft && !VGTemplateStore.hasTrialMain(deck)) throw Error('一覧に表示するには、メインデッキにカードを追加してください。');
        const rideSlots = VGDeckRules.slots(deck, byId);
        const selections = [...Object.entries(deck.ride), ...[...Object.keys(deck.main), ...Object.keys(deck.g)].map(id => [null, id])];
        for (const [key, id] of selections) {
          const card = byId.get(id);
          if (card && !matchesNation(card, deck)) throw Error('選択した国家に含まれないカードです：' + card.name + '（' + VGCardMetadata.number(card) + '）');
          if (!card || !filterCard(card, rideSlots.find(slot => slot.key === key), deck)) throw Error('別商品のカードが含まれています：' + id);
        }
        const row = { ...rows.find(r => r.id === selectedId), ...deck, id: selectedId, draft, published: !draft };
        const next = rows.filter(r => r.id !== selectedId).concat(row);
        VGTemplateStore.validate('trial', { decks: next });
        let browserSaved = true;
        try { await VGTemplateStore.save('trial', next); } catch { browserSaved = false; }
        rows = next;
        if (!draft) await VGTemplateStore.publish('trial', rows);
        else if (!browserSaved) throw Error('下書きをブラウザに保存できませんでした。');
        const message = browserSaved
          ? (draft ? 'トライアルデッキの下書きを保存しました。' : 'トライアルデッキの公開用JSONを上書きしました。')
          : '公開用JSONを上書きしました。ブラウザ内の控えは更新できませんでした。';
        return { deck: row, message, browserSaved };
      }
    }
  };
})();
