const gameSelectionURL = (() => {
  const selection = new URL('../game-selection.html', document.currentScript.src);
  const combined = new URL('../top.html', selection);
  if (location.protocol === 'file:') return combined.href;

  if (location.pathname === selection.pathname) {
    // 親に5タイトル共通の選択画面があるときは、そちらを開く。
    fetch(combined, {redirect: 'error'}).then(async response => {
      if (!response.ok) return;
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      if (page.querySelector('meta[name="tcg-game-selection"][content="all-titles"]')) {
        location.replace(combined);
      }
    }).catch(() => {
      // 単独公開では、このページから公開済みのタイトルを選べる。
    });
  }
  return selection.href;
})();

(() => {
  const link = document.querySelector('[data-game-selection-return]');
  if (link) link.href = gameSelectionURL;
})();
