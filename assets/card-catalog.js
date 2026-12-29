/* カード・デッキの配信JSONとブラウザ内の保存データを扱う。 */
const BrowserData = {
  request(database, storeName, operation, {write = false, keyPath} = {}) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(database, 1);
      open.onerror = () => reject(open.error);
      open.onupgradeneeded = () => open.result.createObjectStore(storeName, keyPath ? {keyPath} : undefined);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction(storeName, write ? 'readwrite' : 'readonly');
          const request = operation(tx.objectStore(storeName));
          tx.oncomplete = () => { db.close(); resolve(request.result); };
          tx.onabort = () => { db.close(); reject(tx.error || request.error); };
        } catch (error) {
          db.close();
          reject(error);
        }
      };
    });
  },
  async fallback(key) {
    return this.request('card-site-data', 'backups', store => store.get(key)).catch(() => undefined);
  },
  async save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { await this.request('card-site-data', 'backups', store => store.put(value, key), {write: true}); }
  },
  async cachedFetch(input) {
    if (typeof caches === 'undefined') return fetch(input, {cache: 'no-cache'});
    const url = new URL(input, document.baseURI);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== location.origin) {
      return fetch(input, {cache: 'no-cache'});
    }
    url.hash = '';
    const cache = await caches.open('tcg-public-data-v1').catch(() => null);
    const cached = await cache?.match(url.href).catch(() => null);
    const age = Date.now() - Number(cached?.headers.get('X-Tcg-Cached-At'));
    const freshFor = 15 * 60 * 1000;
    const offlineFor = 24 * 60 * 60 * 1000;
    // 公開カードは毎回更新を確認し、通信できないときにキャッシュを使う。
    const revalidate = url.pathname.endsWith('/cards_data.json') ||
      globalThis.performance?.getEntriesByType?.('navigation')[0]?.type === 'reload';
    if (!revalidate && cached && age >= 0 && age < freshFor) return cached;
    const fallback = cached && age >= 0 && age < offlineFor ? cached : null;

    try {
      const response = await fetch(input, {cache: 'no-cache'});
      if (fallback && response.status >= 500) return fallback;
      if (cache && response.status === 200 && response.body && !response.redirected) {
        const headers = new Headers(response.headers);
        headers.set('X-Tcg-Cached-At', String(Date.now()));
        headers.delete('Content-Encoding');
        headers.delete('Content-Length');
        const entry = new Response(response.clone().body, {headers});
        // 初回の表示をキャッシュへの書き込みで待たせない。
        cache.put(url.href, entry).catch(() => {});
      }
      return response;
    } catch (error) {
      if (fallback) return fallback;
      throw error;
    }
  }
};

const cardCatalogScript = typeof document === 'undefined' ? null : document.currentScript;
const cardCatalogImageBase = cardCatalogScript?.dataset.cardFolder
  ? new URL(cardCatalogScript.dataset.cardFolder, cardCatalogScript.src)
  : null;
const cardListObservers = new WeakMap();
const cardCatalogProductFolder = 'VG商品別フォルダ';
const cardCatalogProductPath = '../' + cardCatalogProductFolder + '/';
const cardCatalogProductBase = cardCatalogImageBase && new URL(cardCatalogProductPath, cardCatalogImageBase);
const cardCatalogArchivePath = cardCatalogProductPath + encodeURIComponent('登録カード画像');
const cardCatalogImageHashes = new WeakMap();

const CardCatalog = {
  productImageReference(source) {
    if (!cardCatalogProductBase || typeof source !== 'string' || !source) return;
    try {
      const url = new URL(source, cardCatalogImageBase);
      if (url.search || url.hash || url.username || url.password || !/\.(?:webp|png|jpe?g|avif|gif)$/i.test(url.pathname)) return;
      let relative;
      if (url.origin === cardCatalogProductBase.origin && url.pathname.startsWith(cardCatalogProductBase.pathname)) {
        relative = url.pathname.slice(cardCatalogProductBase.pathname.length);
      } else if (['http:', 'https:'].includes(url.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
        // 以前のプレビューで保存されたURLも、現在のプロジェクトの商品フォルダから読む。
        const segments = url.pathname.split('/').slice(1);
        if (['VG', 'ヴァンガード'].includes(decodeURIComponent(segments[0]))) segments.shift();
        if (decodeURIComponent(segments.shift()) === cardCatalogProductFolder) relative = segments.join('/');
      }
      if (!relative) return;
      const segments = relative.split('/');
      const names = segments.map(decodeURIComponent);
      if (names.some(name => !name || /[\/\\\x00]/.test(name))) return;
      // 改名前の登録データも、同じキャラクターのSP画像を参照する。
      if (names.at(-1) === '四精織り成す清浄の盾(SEC).webp' && names.some(name => name.startsWith('DZ-SS22 '))) {
        segments[segments.length - 1] = encodeURIComponent('四精織り成す清浄の盾(SP).webp');
      }
      return cardCatalogProductPath + segments.join('/');
    } catch { /* 既存の外部URLや埋め込み画像はそのまま使う。 */ }
  },
  imageReference(source) {
    if (typeof source !== 'string' || source.startsWith('data:')) return;
    return this.productImageReference(source) ||
      source.match(/(?:^|\/)((?:DM-)?cards_data\.images\/[a-f0-9]{64}\.webp)$/)?.[1];
  },
  resolveImages(card) {
    if (!cardCatalogImageBase) return card;
    for (const side of [card, card?.sideA, card?.sideB]) {
      const reference = this.imageReference(side?.image);
      if (!reference) continue;
      side.image = new URL(reference, cardCatalogImageBase).href;
    }
    return card;
  },
  async findProductImage(file) {
    if (!cardCatalogProductBase) return;
    const index = new URL('VG-card-images.json', cardCatalogProductBase);
    index.searchParams.set('name', file.name);
    const response = await fetch(index, {cache: 'no-store'});
    if (!response.ok) return;
    const paths = (await response.json())[file.name];
    if (!Array.isArray(paths) || !paths.length) return;
    const selected = new Uint8Array(await file.arrayBuffer());
    const matches = new Set();
    for (const path of paths) {
      const reference = this.productImageReference(cardCatalogProductPath + path);
      if (!reference) continue;
      try {
        const image = await fetch(new URL(reference, cardCatalogImageBase), {cache: 'no-cache'});
        if (!image.ok) continue;
        const candidate = new Uint8Array(await image.arrayBuffer());
        if (candidate.length === selected.length && candidate.every((byte, i) => byte === selected[i])) matches.add(reference);
      } catch { /* 確認できない画像は参照に使わず、他の候補を照合する。 */ }
    }
    if (matches.size === 1) return matches.values().next().value;
  },
  async readCardImage(file) {
    const reference = await this.findProductImage(file).catch(() => undefined);
    if (reference) return reference;
    const source = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    return this.toWebP(source);
  },
  async toWebP(source) {
    if (/^data:image\/webp[;,]/i.test(source)) return source;
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image, 0, 0);
    const webp = canvas.toDataURL('image/webp', 0.94);
    if (!webp.startsWith('data:image/webp;')) {
      throw Error('カード画像をWebPとして保存できませんでした。');
    }
    return webp;
  },
  async convertExportImages(cards) {
    for (const card of cards) {
      for (const side of [card, card.sideA, card.sideB]) {
        const reference = this.imageReference(side?.image);
        if (reference) {
          side.image = reference;
          continue;
        }
        if (!/^data:image\/(?!webp[;,])/i.test(side?.image)) continue;
        try {
          side.image = await this.toWebP(side.image);
        } catch (error) {
          throw Error('カード番号「' + card.cardId + '」の画像をWebPに変換できませんでした。', {cause: error});
        }
      }
    }
  },
  async preferPublishedImages(local, published) {
    const subtle = globalThis.crypto?.subtle;
    const embedded = 'data:image/webp;base64,';
    const byId = new Map(published.map(card => [card.cardId, card]));
    async function checksum(card) {
      if (!subtle || !card.image.startsWith(embedded)) return;
      if (!cardCatalogImageHashes.has(card)) {
        const data = atob(card.image.slice(embedded.length));
        const bytes = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
        cardCatalogImageHashes.set(card, subtle.digest('SHA-256', bytes).then(hash =>
          Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')));
      }
      return cardCatalogImageHashes.get(card);
    }
    for (const card of local) {
      if (typeof card.image !== 'string') continue;
      const previous = byId.get(card.cardId);
      if (!previous?.image) continue;
      const reference = this.imageReference(card.image);
      const path = reference?.match(/^(.+)\/([a-f0-9]{64})\.webp$/);
      const archived = path && [cardCatalogArchivePath, 'cards_data.images'].includes(path[1]) ? path[2] : undefined;
      const publishedReference = previous.imageSourceHash && this.imageReference(previous.image);
      // 移行前と同じ画像をブラウザが保持しているときは、対応する商品画像のパスを引き継ぐ。
      if (publishedReference?.startsWith(cardCatalogProductPath) &&
          (reference === publishedReference || (archived || await checksum(card)) === previous.imageSourceHash)) {
        card.image = previous.image;
        card.imageSourceHash = previous.imageSourceHash;
      } else if (archived && archived === await checksum(previous)) {
        card.image = previous.image;
      }
    }
    return local;
  },
  mergeVanguardOrderSubtype(card, published) {
    const normalized = VGCardMetadata.normalizeOrderSubtype(card);
    if (!normalized.orderSubtype && published?.orderSubtype &&
      published.name === normalized.name && published.cardType === normalized.cardType) {
      return { ...normalized, orderSubtype: published.orderSubtype };
    }
    return normalized;
  },
  async withLocal(published, database) {
    const metadata = database === 'VanguardCardDB' && typeof VGCardMetadata !== 'undefined' ? VGCardMetadata : null;
    let cards = published;
    try {
      const local = await BrowserData.request(database, 'cards', store => store.getAll(), {keyPath: 'cardId'});
      const byId = new Map(published.map(card => [card.cardId, card]));
      for (const card of await this.preferPublishedImages(local, published)) {
        if (card.catalogDeleted === true) byId.delete(card.cardId);
        else {
          let normalized = card;
          if (metadata) {
            normalized = metadata.normalizeNation(this.mergeVanguardOrderSubtype(card, byId.get(card.cardId)));
          }
          byId.set(card.cardId, this.resolveImages(normalized));
        }
      }
      cards = [...byId.values()];
    } catch (error) {
      console.warn('ブラウザ内の登録カードを読み込めませんでした。', error);
    }
    return metadata ? metadata.fillOrderSubtypes(cards) : cards;
  },
  async expandParts(data, readPart) {
    if (!Array.isArray(data.parts) || !data.parts.length || !Number.isSafeInteger(data.count) || data.count < 0 ||
        new Set(data.parts).size !== data.parts.length ||
        data.parts.some(part => typeof part !== 'string' || !/^[\w-]+\.parts\/[^/\\:%?#]+-\d+-[a-f0-9]+\.json$/.test(part)) ||
        (data.field !== undefined && data.field !== 'recipes')) {
      throw Error('分割JSONの一覧が不正です。');
    }
    const batches = new Array(data.parts.length);
    let nextPart = 0;
    let failed = false;
    async function readParts() {
      while (!failed && nextPart < data.parts.length) {
        const i = nextPart++;
        try {
          const part = data.parts[i];
          const batch = await readPart(...part.split('/'));
          if (!Array.isArray(batch)) throw Error('分割JSONの内容が不正です。 ' + part);
          batches[i] = batch;
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }
    const parallel = Math.min(data.parts.length, data.groupBy === 'set' ? 6 : data.groupBy ? 4 : 1);
    await Promise.all(Array.from({length: parallel}, readParts));
    const rows = batches.flat();
    if (rows.length !== data.count) throw Error('分割JSONの件数が一致しません。');
    let ordered = rows;
    if (data.order !== undefined) {
      if (!Array.isArray(data.order) || data.order.length !== rows.length ||
          new Set(data.order).size !== rows.length ||
          data.order.some(i => !Number.isSafeInteger(i) || i < 0 || i >= rows.length)) {
        throw Error('分割JSONの順序が不正です。');
      }
      ordered = data.order.map(i => rows[i]);
    }
    return data.field === 'recipes' ? {...data.metadata, recipes: ordered} : ordered;
  },
  async fetch(input, options) {
    const response = await (options ? fetch(input, options) : BrowserData.cachedFetch(input));
    if (!response.ok) return response;
    let raw;
    const index = () => raw ??= response.json();
    const expand = this.expandParts;
    const resolveImages = rows => rows.map(card => this.resolveImages(card));
    return {
      ok: true,
      index,
      async json() {
        const data = await index();
        if (data?.format !== 'card-catalog-parts-v1') return Array.isArray(data) ? resolveImages(data) : data;
        const base = response.url || new URL(input, document.baseURI);
        const expanded = await expand(data, async (directory, name) => {
          const part = await fetch(new URL(directory + '/' + encodeURIComponent(name), base), options || {cache: 'force-cache'});
          if (!part.ok) throw Error('分割JSONを読み込めませんでした。 ' + name);
          return part.json();
        });
        return Array.isArray(expanded) ? resolveImages(expanded) : expanded;
      }
    };
  },
  renderCardList(container, rows, renderCard, batchSize = 60) {
    cardListObservers.get(container)?.disconnect();
    cardListObservers.delete(container);
    if (typeof IntersectionObserver === 'undefined' || document.body.hasAttribute('data-deck-builder')) {
      batchSize = rows.length;
    }
    let shown = 0;
    function nextBatch() {
      const fragment = document.createDocumentFragment();
      const end = Math.min(shown + batchSize, rows.length);
      for (; shown < end; shown++) fragment.append(renderCard(rows[shown]));
      return fragment;
    }
    container.replaceChildren(nextBatch());
    if (shown === rows.length) return;

    const end = document.createElement('span');
    end.className = 'card-list-end';
    end.setAttribute('aria-hidden', 'true');
    container.append(end);
    const observer = new IntersectionObserver(([entry]) => {
      if (!end.isConnected) {
        observer.disconnect();
        if (cardListObservers.get(container) === observer) cardListObservers.delete(container);
        return;
      }
      if (!entry.isIntersecting) return;
      end.before(nextBatch());
      observer.unobserve(end);
      if (shown < rows.length) observer.observe(end);
      else {
        end.remove();
        cardListObservers.delete(container);
      }
    }, {rootMargin: '0px 0px 240px'});
    cardListObservers.set(container, observer);
    observer.observe(end);
  }
};
