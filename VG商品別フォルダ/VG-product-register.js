(async () => {
  const $ = id => document.getElementById(id);
  const fields = ['productCode', 'name', 'image', 'link', 'category', 'regulation', 'date', 'releaseText', 'includedNations', 'includedClans'];
  const categoryLabels = { booster: 'ブースターパック', deck: '構築済みデッキ' };
  // パックの封入枚数、パック価格、ボックスのパック数、ボックス価格、税区分。
  const boosterPricePresets = [
    [2, 100, 32, 3200, '税抜'],
    [3, 300, 10, 3000, '税抜'],
    [3, 330, 10, 3300, '税込'],
    [3, 363, 10, 3630, '税込'],
    [3, 550, 10, 5500, '税込'],
    [3, 550, 12, 6600, '税込'],
    [5, 150, 15, 2250, '税抜'],
    [5, 150, 30, 4500, '税抜'],
    [5, 158, 30, 4740, '税抜'],
    [7, 300, 12, 3600, '税抜'],
    [7, 300, 16, 4800, '税抜'],
    [7, 330, 16, 5280, '税込'],
    [7, 385, 16, 6160, '税込'],
    [7, 396, 16, 6336, '税込'],
    [7, 418, 16, 6688, '税込'],
    [7, 500, 12, 6000, '税抜'],
    ['7枚+1', 363, 16, 5808, '税込']
  ];
  const deckPricePresets = {
    税込: [333, 1320, 1650, 1980, 4290, 5500, 6050],
    税抜: [500, 1000, 1100, 1300, 1500, 3500, 8000]
  };
  const affiliationNames = {
    includedNations: [
      'ケテルサンクチュアリ', 'ドラゴンエンパイア', 'ダークステイツ', 'ブラントゲート',
      'ストイケイア', 'リリカルモナステリオ', '無国家', 'ユナイテッドサンクチュアリ',
      'ドラゴンエンパイア（Pスタンダード）', 'ドラゴンエンパイア(Pスタンダード)',
      'ダークゾーン', 'ズー', 'メガラニカ', 'スターゲート'
    ],
    includedClans: [...VGDeckRules.clans]
  };
  function affiliationLines(text, knownNames) {
    const parts = [];
    let depth = 0, start = 0;
    for (let index = 0; index < text.length; index++) {
      const char = text[index];
      if (char === '(' || char === '（') depth++;
      if ((char === ')' || char === '）') && depth) depth--;
      if (!depth && /[、,，・/／;；\t\r\n]/.test(char)) {
        parts.push(text.slice(start, index).trim());
        start = index + 1;
      }
    }
    parts.push(text.slice(start).trim());
    const names = [...knownNames].sort((a, b) => b.length - a.length);
    return parts.filter(Boolean).flatMap(part => {
      const matched = [];
      let rest = part;
      while (rest) {
        const name = names.find(name => rest.startsWith(name));
        if (!name) return [part];
        matched.push(name);
        rest = rest.slice(name.length).trimStart();
      }
      return matched;
    });
  }
  for (const [id, names] of Object.entries(affiliationNames)) {
    const input = $(id);
    input.addEventListener('paste', event => {
      const text = event.clipboardData?.getData('text/plain');
      if (!text) return;
      event.preventDefault();
      input.setRangeText(affiliationLines(text, names).join('\n'), input.selectionStart, input.selectionEnd, 'end');
    });
  }
  let rows = await VGProducts.drafts(await VGProducts.load()), original = null;
  let busy = false, locked = []; function setBusy(value) { busy = value; if (value) { locked = [...document.querySelectorAll('input,select,textarea,button')].filter(el => !el.disabled); locked.forEach(el => el.disabled = true); $('status').textContent = '保存しています…'; } else { locked.forEach(el => el.disabled = false); locked = []; } }
  function choices() {
    $('existing').replaceChildren(new Option('新規登録', ''));
    const byCode = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
    const code = product => String(product.productCode || '').normalize('NFKC').trim().replace(/^VG-/i, '');
    const ordered = [...rows].sort((a, b) => byCode.compare(code(a), code(b)));
    for (const p of ordered) $('existing').add(new Option(p.title.replace(/\s+/g, ' '), p.id));
    const sets = new Map();
    const deckPrices = new Map();
    const addPricePair = pair => {
      if (!pair.every(Boolean)) return;
      const key = JSON.stringify(pair.map(pricePresetKey));
      if (!sets.has(key)) sets.set(key, pair);
    };
    for (const [cards, packPrice, packs, boxPrice, tax] of boosterPricePresets) {
      addPricePair([
        `1パック${cards}枚入り:${packPrice}円(${tax})`,
        `1ボックス${packs}パック入り:${boxPrice}円(${tax})`
      ].map(VGProducts.formatPrice));
    }
    const addDeckPrice = price => {
      if (!price) return;
      const key = pricePresetKey(price);
      if (!deckPrices.has(key)) deckPrices.set(key, price);
    };
    for (const [tax, amounts] of Object.entries(deckPricePresets)) {
      for (const amount of amounts) addDeckPrice(VGProducts.formatPrice(`${amount}円(${tax})`));
    }
    for (const product of rows) {
      const prices = readPriceRows(VGProducts.element(product));
      if (product.category === 'booster') addPricePair(boosterPrices(prices));
      if (product.category === 'deck') addDeckPrice(prices.join(' ／ '));
    }
    const priceOptions = [...sets.values()]
      .map(pair => ({ pair, cards: packCardCount(pair[0]), price: priceAmount(pair[0]) }))
      .sort((a, b) => a.cards - b.cards || a.price - b.price)
      .map(({ pair }) => new Option(pair.join(' ／ '), JSON.stringify(pair)));
    $('pricePreset').replaceChildren(new Option('価格セットを選択', ''), ...priceOptions);
    const deckPriceOptions = [...deckPrices.values()]
      .sort((a, b) => priceAmount(a) - priceAmount(b))
      .map(price => new Option(price, price));
    $('deckPricePreset').replaceChildren(new Option('価格を選択', ''), ...deckPriceOptions);
  }
  function packCardCount(price) {
    const count = price.normalize('NFKC').match(/パック\s*((?:\d+\s*枚\s*\+\s*)*\d+\s*枚)/)?.[1];
    return count ? count.match(/\d+/g).reduce((total, value) => total + Number(value), 0) : Infinity;
  }
  function priceAmount(price) {
    const amount = price.normalize('NFKC').match(/([\d,]+)\s*円/)?.[1];
    return amount ? Number(amount.replaceAll(',', '')) : Infinity;
  }
  function pricePresetKey(price) {
    return price.normalize('NFKC').replace(/\s+/g, '')
      .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
      .replace(/:(?=\d+円)/g, '')
      .replace(/円(?:\+税|\(税抜\))$/, '円(税抜)');
  }
  $('pricePreset').onchange = () => {
    if (!$('pricePreset').value) return;
    const [pack, box] = JSON.parse($('pricePreset').value);
    $('packPrice').value = pack;
    $('boxPrice').value = box;
  };
  $('deckPricePreset').onchange = () => {
    const price = $('deckPricePreset').value;
    if (price) $('deckPrice').value = price;
  };
  function syncPricePreset() {
    const pair = [$('packPrice').value, $('boxPrice').value].map(pricePresetKey);
    const matching = [...$('pricePreset').options].find(option =>
      option.value && JSON.parse(option.value).every((price, index) => pricePresetKey(price) === pair[index]));
    $('pricePreset').value = matching?.value || '';
    const deckPrice = pricePresetKey($('deckPrice').value);
    const matchingDeckPrice = [...$('deckPricePreset').options].find(option => pricePresetKey(option.value) === deckPrice);
    $('deckPricePreset').value = matchingDeckPrice?.value || '';
  }
  function readPriceRows(article) {
    return VGProducts.lines(article?.querySelector('.price strong')).map(VGProducts.formatPrice);
  }
  function boosterPrices(prices) {
    const boxIndex = prices.findIndex(line => line.includes('ボックス'));
    const pack = boxIndex < 0 ? prices[0] : prices.find((_, index) => index !== boxIndex);
    return [pack || '', prices[boxIndex < 0 ? 1 : boxIndex] || ''];
  }
  function updateCategory() {
    const isDeck = $('category').value === 'deck';
    $('boosterPrices').hidden = isDeck;
    $('deckPrices').hidden = !isDeck;
  }
  function numberTitleRows() {
    [...$('titleRows').children].forEach((row, index, rows) => {
      const label = (index + 1) + '行目';
      row.querySelector('span').textContent = label;
      const remove = row.querySelector('button');
      remove.setAttribute('aria-label', label + 'を削除');
      remove.hidden = index === 0 || rows.length <= 4;
    });
  }
  function addTitleRow(value = '', fixed = false) {
    const row = document.createElement('div');
    row.className = 'title-row';
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.value = value;
    input.readOnly = fixed;
    label.append(document.createElement('span'), input);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '削除';
    remove.onclick = () => {
      const next = row.nextElementSibling?.querySelector('input') || $('addTitleRow');
      row.remove();
      numberTitleRows();
      next.focus();
    };
    row.append(label, remove);
    $('titleRows').append(row);
    numberTitleRows();
    return input;
  }
  $('addTitleRow').onclick = () => addTitleRow().focus();
  function titleNumber() {
    const code = $('productCode').value.trim().replace(/^【(.*)】$/, '$1');
    return code ? '【' + code + '】' : '';
  }
  function regulationForCode(value) {
    const code = value.normalize('NFKC').trim().replace(/^【|】$/g, '').toUpperCase();
    const series = code.replace(/^VG-/, '');
    if (/^DZ?-/.test(series)) return 'D';
    if (/^V-/.test(series)) return 'V';
    if (/^G-/.test(series) || /^VG-.+/.test(code)) return 'P';
    return '';
  }
  let previousCodeRegulation = '';
  $('productCode').addEventListener('input', () => {
    const first = $('titleRows').querySelector('input');
    if (first) first.value = titleNumber();
    const regulation = regulationForCode($('productCode').value);
    if (regulation && regulation !== previousCodeRegulation) $('regulation').value = regulation;
    previousCodeRegulation = regulation;
  });
  function readOriginalLayout(product) {
    const article = product ? VGProducts.element(product) : null;
    const headings = VGProducts.lines(article?.querySelector('h3'));
    $('titleRows').replaceChildren();
    const code = titleNumber();
    if (code && headings[0] === code) headings.shift();
    addTitleRow(code, true);
    while (headings.length < 3) headings.push('');
    headings.forEach(line => addTitleRow(line));
    const prices = readPriceRows(article);
    const [pack, box] = product?.category === 'booster' ? boosterPrices(prices) : ['', ''];
    $('packPrice').value = pack;
    $('boxPrice').value = box;
    $('deckPrice').value = product?.category === 'deck' ? prices.join(' ／ ') : '';
    syncPricePreset();
    updateCategory();
  }
  function edit(id) {
    original = rows.find(p => p.id === id) || null;
    for (const field of fields) $(field).value = original?.[field] || ({ category: 'booster', regulation: 'D' }[field] || '');
    previousCodeRegulation = regulationForCode($('productCode').value);
    $('existing').value = id;
    $('imagePreview').src = original?.image ? VGProducts.url(original.image) : '';
    $('imageFile').value = '';
    $('imageUrl').value = '';
    $('pageLink').value = original?.link || '';
    readOriginalLayout(original);
  }
  $('category').addEventListener('change', updateCategory);
  for (const page of window.VGProductPages || []) $('pageLink').add(new Option(page.label, page.path)); $('pageLink').onchange = () => { $('link').value = $('pageLink').value; }; $('imageUrl').onchange = () => { $('image').value = $('imageUrl').value; $('imagePreview').src = $('image').value; }; $('imageFile').onchange = async e => { const file = e.target.files[0]; if (!file) return; try { const bitmap = await createImageBitmap(file); const canvas = document.createElement('canvas'); const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height)); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale); canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close(); $('image').value = canvas.toDataURL('image/webp', 0.9); $('imagePreview').src = $('image').value; } catch (err) { $('status').textContent = '画像を読み込めません：' + err.message; } };
  $('existing').onchange = () => edit($('existing').value); $('new').onclick = () => edit('');
  $('date').onchange = () => { const d = new Date($('date').value + 'T00:00:00'); if (!isNaN(d)) $('releaseText').value = $('date').value.replaceAll('-', '/') + '(' + '日月火水木金土'[d.getDay()] + ') 発売'; };
  const setLines = (el, text) => { el.replaceChildren(); text.split('\n').forEach((line, i) => { if (i) el.append(document.createElement('br')); el.append(line.trim()); }); };
  const defaultPriceLabels = { packPrice: '1パック', boxPrice: '1ボックス', deckPrice: '' };
  function formatPriceField(value, defaultLabel) {
    const text = value.trim();
    if (!text) return '';
    const normalized = text.normalize('NFKC').replace(/希望小売価格/g, '').trim();
    const match = /^(.*?)\s*(\d[\d,]*)\s*円\s*(\+\s*税|\(\s*(?:税込|税抜|税別)\s*\)|税込|税抜|税別)?\s*$/.exec(normalized);
    if (!match) return VGProducts.formatPrice(text);
    const [, description, amount, tax = ''] = match;
    const label = description.replace(/[\s:]+$/g, '').trim() || defaultLabel;
    const price = VGProducts.formatPrice(amount + '円' + tax.replace(/\s+/g, ''));
    return label ? label + ':' + price : price;
  }
  for (const [id, label] of Object.entries(defaultPriceLabels)) {
    $(id).addEventListener('change', () => { $(id).value = formatPriceField($(id).value, label); syncPricePreset(); });
  }
  function priceLines(category) {
    const ids = category === 'deck' ? ['deckPrice'] : ['packPrice', 'boxPrice'];
    return ids.map(id => formatPriceField($(id).value, defaultPriceLabels[id])).filter(Boolean);
  }
  $('editor').onsubmit = async e => {
    e.preventDefault(); if (busy) return; setBusy(true); try {
      const p = { ...original }; for (const f of fields) p[f] = $(f).value.trim(); p.productCode = p.productCode.replace(/^【(.*)】$/, '$1'); if (!p.productCode || !p.name) throw Error('商品番号と商品名を入力してください。'); if (!p.image) throw Error('表紙画像を選んでください'); p.id = original?.id || crypto.randomUUID(); if (!original) p.markup = '<article class="product-card"><a class="product-link" target="_blank" rel="noopener noreferrer"><div class="product-image"><img></div><div class="product-type"></div><div class="product-info"><h3></h3><div class="release-date"></div><p class="price">希望小売価格<br><strong></strong></p></div></a></article>'; const el = VGProducts.element(p), changed = f => !original || original[f] !== p[f];
      const extraLines = [...$('titleRows').querySelectorAll('input')].slice(1).map(input => input.value.trim()).filter(Boolean);
      p.title = ['【' + p.productCode + '】', ...extraLines].join('\n');
      el.dataset.productCode = p.productCode;
      p.price = priceLines(p.category).join('\n');
      const title = el.querySelector('h3');
      if (VGProducts.lines(title).join('\n') !== p.title) setLines(title, p.title);
      // 国家・クランは両方設定可能。未設定の項目は非表示。
      for (const [field, className, label] of [['includedNations', 'product-nations', '収録国家'], ['includedClans', 'product-clans', '収録クラン']]) {
        if (!changed(field)) continue;
        const names = [...new Set(affiliationLines(p[field], affiliationNames[field]))]; p[field] = names.join('\n');
        el.querySelector('.' + className)?.remove();
        if (names.length) { const block = document.createElement('div'); block.className = 'product-affiliations ' + className; const heading = document.createElement('span'); heading.className = 'product-affiliation-label'; heading.textContent = label; block.append(heading); for (const name of names) { const badge = document.createElement('span'); badge.className = 'product-affiliation-name'; badge.textContent = name; block.append(badge); } const price = el.querySelector('.price'); if (price) price.before(block); else el.querySelector('.product-info').append(block); }
      }
      const price = el.querySelector('.price strong');
      if (VGProducts.lines(price).join('\n') !== p.price) setLines(price, p.price);
      if (changed('releaseText')) el.querySelector('.release-date').textContent = p.releaseText;
      if (changed('category')) { const type = el.querySelector('.product-type'); type.className = 'product-type ' + p.category; type.textContent = categoryLabels[p.category]; }
      if (changed('regulation')) { el.classList.remove('v-standard', 'g-era'); if (p.regulation === 'V') el.classList.add('v-standard'); if (p.regulation === 'P') el.classList.add('g-era'); }
      el.querySelector('img').setAttribute('src', p.image); if (changed('name')) el.querySelector('img').alt = p.name; el.querySelector('a').setAttribute('href', p.link); p.markup = el.outerHTML;
      const next = original ? rows.map(r => r.id === p.id ? p : r) : rows.concat(p); await VGProducts.save(next);
      rows = next;
      choices();
      edit('');
      window.scrollTo(0, 0);
      $('status').textContent = '下書き保存しました。商品一覧HTMLを書き出し、元のHTMLに上書きしてください。';
    } catch (err) { $('status').textContent = err.message; } finally { setBusy(false); }
  };
  $('export').onclick = () => { try { VGProducts.download(rows); $('status').textContent = '保存済みの商品一覧HTMLを書き出しました。未保存の入力は含まれません。'; } catch (e) { $('status').textContent = e.message; } }; $('import').onchange = async e => { if (busy) return; setBusy(true); try { if (!e.target.files[0]) return; const incoming = VGProducts.validate({ products: VGProducts.parse(await e.target.files[0].text()) }); const map = new Map(rows.map(p => [p.id, p])); incoming.forEach(p => map.set(p.id, p)); await VGProducts.save([...map.values()]); rows = [...map.values()]; choices(); edit(''); $('status').textContent = '取り込みました。'; } catch (err) { $('status').textContent = err.message; } finally { e.target.value = ''; setBusy(false); } }; choices(); edit('');
})().catch(e => document.getElementById('status').textContent = '読み込みに失敗しました：' + e.message);
