(() => {
  const productFolder = new URL('../VG商品別フォルダ/', document.baseURI);
  const productSegment = '/' + encodeURIComponent('VG商品別フォルダ') + '/';
  const normalizeCode = value => String(value || '').normalize('NFKC').trim().replace(/^VG-/i, '').toUpperCase();
  const productCode = deck => normalizeCode(deck.productCode || deck.id.split(':')[0]);
  const randomMasterCode = 'DZ-SS22';
  const character = deck => deck.id.slice(deck.id.indexOf(':') + 1);
  const codeOrder = new Intl.Collator('ja', {numeric: true, sensitivity: 'base'});
  const status = document.getElementById('trialDeckStatus');
  let previewVersion = 0;

  function coverUrl(cover) {
    if (!cover) return '';
    try {
      const url = new URL(cover, document.baseURI);
      const start = url.pathname.indexOf(productSegment);
      if (start !== -1) {
        return new URL('./' + url.pathname.slice(start + productSegment.length), productFolder).href;
      }
      return ['http:', 'https:', 'file:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function deckLink(deck) {
    const link = document.createElement('a');
    link.className = 'trial-deck-card';
    link.href = 'VG-Deck-menu.html?trial=' + encodeURIComponent(deck.id);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', async event => {
      event.preventDefault();
      const version = ++previewVersion;
      status.textContent = 'カードデータを読み込んでいます…';
      try {
        const cardById = await loadDeckPreviewCardIndex();
        if (version !== previewVersion) return;
        openStoredDeckPopup(deck, cardById, {createUrl: link.href});
        status.textContent = '';
      } catch (error) {
        if (version === previewVersion) status.textContent = error.message;
      }
    });
    if (VGDeckRules.isD(deck)) link.dataset.nation = deck.nation;

    const source = coverUrl(deck.cover);
    if (source) {
      const media = document.createElement('div');
      media.className = 'trial-deck-cover';
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.addEventListener('error', () => media.remove(), {once: true});
      image.src = source;
      media.append(image);
      link.append(media);
    }

    const heading = /^【([^】]+)】\s*(.*)$/s.exec(deck.name);
    const content = document.createElement('div');
    content.className = 'trial-deck-info';
    const code = document.createElement('span');
    code.className = 'trial-deck-code';
    code.textContent = heading?.[1] || deck.productCode || deck.id.split(':')[0];
    const title = document.createElement('strong');
    title.className = 'trial-deck-title';
    const name = heading?.[2] || deck.name;
    const characterLabel = deck.id.startsWith(randomMasterCode + ':') ? character(deck) : '';
    if (characterLabel && name.endsWith(' ' + characterLabel)) {
      title.append(name.slice(0, -characterLabel.length).trimEnd(), ' ');
      const characterName = document.createElement('span');
      characterName.className = 'trial-deck-character';
      characterName.textContent = characterLabel;
      title.append(characterName);
    } else {
      title.textContent = name;
    }
    content.append(code, title);

    const affiliation = VGDeckRules.isD(deck) ? deck.nation : deck.clan;
    if (affiliation) {
      const detail = document.createElement('span');
      detail.className = 'trial-deck-affiliation';
      detail.textContent = affiliation;
      content.append(detail);
    }
    const arrow = document.createElement('span');
    arrow.className = 'trial-deck-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    content.append(arrow);
    link.append(content);
    return link;
  }

  VGTemplateStore.load('trial').then(async rows => {
    const trials = rows.filter(VGTemplateStore.isListedTrial);
    if (trials.length > 1) {
      const [products, groups] = await Promise.all([
        VGProducts.load({fresh: false}).catch(() => []),
        trials.some(deck => productCode(deck) === randomMasterCode)
          ? fetch('VG-trial-characters.json', {cache: 'no-cache'})
            .then(response => response.ok ? response.json() : {}).catch(() => ({}))
          : {}
      ]);
      const dates = new Map(products.filter(product => product.category === 'deck' && product.date)
        .map(product => [normalizeCode(product.productCode), product.date]));
      const order = groups?.[randomMasterCode];
      const positions = new Map(Array.isArray(order) ? order.map(({character}, index) => [character, index]) : []);
      const position = deck => positions.get(character(deck)) ?? Number.MAX_SAFE_INTEGER;
      trials.sort((a, b) => {
        const left = productCode(a), right = productCode(b);
        if (left === randomMasterCode && right === randomMasterCode) return position(a) - position(b);
        return (dates.get(right) || '').localeCompare(dates.get(left) || '') || codeOrder.compare(right, left);
      });
    }
    const links = trials.map(deckLink);
    document.getElementById('trialDeckList').replaceChildren(...links);
    status.textContent = links.length ? '' : '現在、登録済みのトライアルデッキはありません。';
  }).catch(error => {
    status.textContent = error.message;
  });
})();
