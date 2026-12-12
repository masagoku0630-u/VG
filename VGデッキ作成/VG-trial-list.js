(() => {
  const productFolder = new URL('../VG商品別フォルダ/', document.baseURI);
  const productSegment = '/' + encodeURIComponent('VG商品別フォルダ') + '/';
  const normalizeCode = value => String(value || '').normalize('NFKC').trim().replace(/^VG-/i, '').toUpperCase();
  const productCode = deck => normalizeCode(deck.productCode || deck.id.split(':')[0]);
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
    title.textContent = heading?.[2] || deck.name;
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
      const products = await VGProducts.load({fresh: false}).catch(() => []);
      const dates = new Map(products.filter(product => product.category === 'deck' && product.date)
        .map(product => [normalizeCode(product.productCode), product.date]));
      trials.sort((a, b) => {
        const left = productCode(a), right = productCode(b);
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
