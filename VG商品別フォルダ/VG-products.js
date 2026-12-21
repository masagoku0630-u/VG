/* 商品一覧HTMLが公開データの原本。登録フォームの下書きは公開ページへ自動反映しません。 */
const VGProducts = (() => {
  const base = new URL('.', document.currentScript.src), key = 'vanguard.productHtmlDrafts.v1'; let source = '';
  let publishedPackLinks = new Map();
  const url = p => new URL(p, base).href;
  function lines(node) {
    if (!node) return [];
    const copy = node.cloneNode(true);
    copy.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
    return copy.textContent.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  }
  function parse(html) { const blocks = html.match(/<article\b[^>]*class="[^"]*product-card[^"]*"[\s\S]*?<\/article>/g) || []; const ids = new Set(); return blocks.map((markup, i) => { const doc = new DOMParser().parseFromString(markup, 'text/html'), el = doc.querySelector('article'); const text = sel => el.querySelector(sel)?.textContent.trim() || ''; const title = lines(el.querySelector('h3')).join('\n'); const productCode = el.dataset.productCode || text('h3').match(/【(.*?)】/)?.[1] || 'product-' + (i + 1); let id = productCode; if (ids.has(id)) id += '-' + (i + 1); ids.add(id); const releaseText = text('.release-date'), m = releaseText.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/); return { includedNations: [...el.querySelectorAll('.product-nations .product-affiliation-name')].map(n => n.textContent).join('\n'), includedClans: [...el.querySelectorAll('.product-clans .product-affiliation-name')].map(n => n.textContent).join('\n'), id, productCode, title, name: el.querySelector('img')?.alt.trim() || '', image: el.querySelector('img')?.getAttribute('src') || '', link: el.querySelector('a')?.getAttribute('href') || '', category: el.querySelector('.product-type').classList.contains('booster') ? 'booster' : 'deck', date: m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : '', releaseText, price: lines(el.querySelector('.price strong')).join('\n'), regulation: el.classList.contains('v-standard') ? 'V' : el.classList.contains('g-era') ? 'P' : 'D', markup }; }); }
  async function load({ fresh = true } = {}) {
    const sourceURL = url('VG-goods-top.html');
    const response = fresh ? await fetch(sourceURL, { cache: 'no-store' }) : await BrowserData.cachedFetch(sourceURL);
    if (!response.ok) throw Error('商品一覧HTMLを読み込めません');
    source = await response.text();
    const products = parse(source);
    publishedPackLinks = new Map(products.filter(product => product.link.startsWith('./パック/'))
      .map(product => [packLinkKey(product), product.link]));
    return products;
  }
  function packLinkKey(product) {
    return JSON.stringify([product.category, product.productCode, product.name]);
  }
  // 古い下書きにリンクがなければ、同じ商品の公開済み詳細ページを引き継ぐ。
  function restorePackLink(product) {
    if (product.link) return product;
    const link = publishedPackLinks.get(packLinkKey(product));
    if (!link) return product;
    const article = element(product);
    const anchor = article?.querySelector('.product-link');
    if (!anchor || anchor.getAttribute('href')) return product;
    anchor.setAttribute('href', link);
    return { ...product, link, markup: article.outerHTML };
  }
  // 画像を含む商品下書きはlocalStorageではなくIndexedDBに保存する。
  function database() { return new Promise((resolve, reject) => { const request = indexedDB.open('vanguard.productHtmlDrafts', 1); request.onupgradeneeded = () => request.result.createObjectStore('drafts'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); request.onblocked = () => reject(Error('別のタブの商品登録画面を閉じて再度お試しください。')); }); }
  async function stored(mode, value) { const db = await database(); try { return await new Promise((resolve, reject) => { const tx = db.transaction('drafts', mode), store = tx.objectStore('drafts'); const request = mode === 'readonly' ? store.get('products') : store.put(value, 'products'); tx.oncomplete = () => resolve(request.result); tx.onabort = () => reject(tx.error || request.error || Error('商品下書きの保存を完了できませんでした。')); tx.onerror = () => reject(tx.error || request.error); }); } finally { db.close(); } }
  async function drafts(rows) { const saved = await stored('readonly'); if (saved) return validate(saved).map(restorePackLink); const legacy = JSON.parse(localStorage.getItem(key) || 'null'); if (!legacy) return rows; const migrated = validate(legacy).map(restorePackLink); await save(migrated); return migrated; }

  function validate(data) { if (!Array.isArray(data.products) || !data.products.length) throw Error('商品がありません'); const ids = new Set(); for (const p of data.products) { if (!p.id || ids.has(p.id) || typeof p.markup !== 'string') throw Error('商品ID・表示データを確認してください'); ids.add(p.id); } return data.products; }
  async function save(rows) {
    validate({ products: rows }); try { await stored('readwrite', { products: rows }); } catch (error) { if (error?.name === 'QuotaExceededError') throw Error('ブラウザの保存容量が不足しています。画像を小さくして再度保存してください。入力内容は画面に残っています。'); throw error; } // 移行先への書き込み完了後だけ旧データを削除する。
    try { localStorage.removeItem(key); } catch { }
  }

  function element(p) { const t = document.createElement('template'); t.innerHTML = p.markup; return t.content.querySelector('article'); }
  function formatPrice(text) {
    return String(text).replace(/[0-9０-９][0-9０-９,，]*(?=\s*円)/g, amount =>
      amount.normalize('NFKC').replace(/,/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, ','))
      .replace(/円\s*[+＋]\s*税(?![込抜別])/g, '円(税抜)');
  }
  function build(rows) { validate({ products: rows }); if (!source.includes('<!-- VG-PRODUCTS-START -->')) throw Error('商品HTMLの書き出し位置が見つかりません'); return source.replace(/<!-- VG-PRODUCTS-START -->[\s\S]*?<!-- VG-PRODUCTS-END -->/, () => '<!-- VG-PRODUCTS-START -->\n' + rows.map(restorePackLink).map(p => p.markup.replace(/<p class="price">[\s\S]*?<\/p>/g, formatPrice)).join('\n\n') + '\n<!-- VG-PRODUCTS-END -->'); }
  function download(rows) { const u = URL.createObjectURL(new Blob([build(rows)], { type: 'text/html;charset=utf-8' })); const a = document.createElement('a'); a.href = u; a.download = 'VG-goods-top.html'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
  return { load, parse, drafts, save, element, download, validate, url, build, lines, formatPrice };
})();
