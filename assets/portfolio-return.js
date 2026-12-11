(() => {
  const script = document.currentScript;
  const assets = new URL('.', script.src);
  const embeddedSection = encodeURI('/掲載物/WEBサイト/カードゲーム紹介サイト/');
  const embeddedStart = assets.pathname.lastIndexOf(embeddedSection);
  const workspaceStart = assets.pathname.lastIndexOf(encodeURI('/プロジェクトマネジメントⅡ/'));
  const isLocal = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let portfolioHome = script.dataset.portfolioHome;
  if (!portfolioHome && embeddedStart !== -1) {
    // ポートフォリオ内へコピーした版では、同じサイトのトップへ戻る。
    portfolioHome = new URL(assets.pathname.slice(0, embeddedStart + 1) + 'index.html', assets).href;
  }
  if (!portfolioHome && isLocal && /\/(?:VG|DM|WS|YGO|PKM|card%20game%20top)\/assets\/$/i.test(assets.pathname)) {
    portfolioHome = new URL('../../PF/index.html', assets).href;
  }
  if (!portfolioHome && location.protocol === 'file:' && workspaceStart !== -1) {
    const sibling = 'まなりん/ポートフォリオサイト/top.html';
    portfolioHome = new URL(assets.pathname.slice(0, workspaceStart + 1) + sibling, assets).href;
  }
  if (!portfolioHome && isLocal && location.port === '4174') portfolioHome = 'http://127.0.0.1:4173/';
  portfolioHome ||= 'https://masagoku0630-u.github.io/PF/';

  const nav = document.querySelector('.site-header .global-nav');
  const homeFooter = document.querySelector('.home-footer');
  const returnLabel = 'ポートフォリオのトップへ戻る';

  function createReturnLink() {
    const link = document.createElement('a');
    link.className = 'portfolio-return';
    link.href = portfolioHome;
    link.textContent = returnLabel;
    return link;
  }

  if (nav && !script.hasAttribute('data-footer-only')) {
    const games = document.createElement('a');
    games.className = 'game-selection-link';
    games.href = typeof gameSelectionURL === 'string' ? gameSelectionURL : new URL('../game-selection.html', assets).href;
    games.textContent = 'ゲーム選択に戻る';
    const decks = nav.querySelector('a[href$="-Deck-top.html"]');
    if (decks) decks.after(games);
    else nav.append(games);
    games.after(createReturnLink());
  }
  if (homeFooter) {
    const games = homeFooter.querySelector('a[href]');
    if (games) {
      const actions = document.createElement('div');
      actions.className = 'home-footer-actions';
      games.replaceWith(actions);
      actions.append(games, createReturnLink());
    } else {
      homeFooter.append(createReturnLink());
    }
  }
  const links = document.querySelectorAll('a.portfolio-return');
  if (!links.length) return;
  const bubbleImage = new Image();
  bubbleImage.src = new URL('portfolio-return-bubble.webp', assets);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  let stage;

  function crumble() {
    const columns = innerWidth < 600 ? 7 : 12;
    const rows = 9;
    const points = Array.from({ length: rows + 1 }, (_, row) =>
      Array.from({ length: columns + 1 }, (_, col) => ({
        x: (col + (col > 0 && col < columns ? Math.random() * .72 - .36 : 0)) * innerWidth / columns,
        y: (row + (row > 0 && row < rows ? Math.random() * .72 - .36 : 0)) * innerHeight / rows
      }))
    );
    const animations = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const corners = [points[row][col], points[row][col + 1],
          points[row + 1][col + 1], points[row + 1][col]];
        const left = Math.min(...corners.map(point => point.x));
        const top = Math.min(...corners.map(point => point.y));
        const shard = document.createElement('span');
        shard.className = 'portfolio-return-shard';
        Object.assign(shard.style, {
          left: left + 'px',
          top: top + 'px',
          width: Math.ceil(Math.max(...corners.map(point => point.x)) - left) + 'px',
          height: Math.ceil(Math.max(...corners.map(point => point.y)) - top) + 'px',
          clipPath: 'polygon(' + corners.map(point => `${point.x - left}px ${point.y - top}px`).join(',') + ')'
        });
        stage.appendChild(shard);
        animations.push(shard.animate([
          { opacity: 0, transform: `translate(${Math.random() * 110 - 55}px, -60px) rotate(${Math.random() * 54 - 27}deg) scale(.3)` },
          { opacity: 1, transform: 'translate(0, 0) rotate(0) scale(1.05)' }
        ], {
          delay: row * 38 + Math.random() * 260,
          duration: 360,
          easing: 'cubic-bezier(.2,.72,.28,1)',
          fill: 'both'
        }).finished);
      }
    }
    return Promise.all(animations);
  }

  function riseBubbles() {
    const animations = [];
    for (let index = 0; index < 30; index++) {
      const bubble = bubbleImage.cloneNode();
      const size = 24 + Math.random() * Math.min(innerWidth * .2, 110);
      const drift = Math.random() * 150 - 75;
      bubble.className = 'portfolio-return-bubble';
      bubble.alt = '';
      bubble.style.width = size + 'px';
      bubble.style.left = (index / 30 * 96 + Math.random() * 4 - 2) + '%';
      stage.appendChild(bubble);
      animations.push(bubble.animate([
        { transform: 'translate(0, 105%) scale(.65)', opacity: 0 },
        { opacity: 1, offset: .18 },
        { transform: `translate(${drift}px, calc(-100vh - 100%)) scale(1.15)`, opacity: .7 }
      ], {
        duration: 820 + Math.random() * 380,
        delay: Math.random() * 320,
        easing: 'ease-out',
        fill: 'both'
      }).finished);
    }
    return Promise.all(animations);
  }

  async function animateReturn(event) {
    const link = event.currentTarget;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
        matchMedia('(prefers-reduced-motion: reduce)').matches || !link.animate) return;
    event.preventDefault();
    if (stage) return;
    stage = document.createElement('div');
    stage.className = 'portfolio-return-stage';
    stage.setAttribute('aria-hidden', 'true');
    document.body.appendChild(stage);
    try {
      await crumble();
      stage.classList.add('is-white');
      stage.replaceChildren();
      await wait(160);
      await riseBubbles();
    } finally {
      location.assign(link.href);
    }
  }

  for (const link of links) {
    link.href = portfolioHome;
    const footer = link.closest('.portfolio-return-footer');
    if (footer) footer.hidden = false;
    link.addEventListener('click', animateReturn);
  }

  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    stage?.remove();
    stage = null;
  });
})();
