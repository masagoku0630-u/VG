/* 商品一覧・カード一覧などのスマホ用ナビゲーション。 */
(() => {
  const button = document.querySelector('.menu-button');
  const nav = document.querySelector('.global-nav');
  if (!button || !nav) return;
  const gameSelectionLink = document.createElement('a');
  gameSelectionLink.className = 'game-selection-link';
  gameSelectionLink.href = new URL('../top.html', document.currentScript.src).href;
  gameSelectionLink.textContent = 'ゲーム選択に戻る';
  const deckLink = nav.querySelector('a[href$="-Deck-top.html"]');
  if (deckLink) deckLink.after(gameSelectionLink);
  else nav.append(gameSelectionLink);
  nav.id ||= 'global-nav';
  button.setAttribute('aria-controls', nav.id);
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', () => {
    button.setAttribute('aria-expanded', String(nav.classList.toggle('is-open')));
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('is-open')) {
      nav.classList.remove('is-open');
      button.setAttribute('aria-expanded', 'false');
      button.focus();
    }
  });
})();
