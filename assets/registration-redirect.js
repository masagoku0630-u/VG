/* 旧URLの選択情報を引き継いで、登録ページを開く。 */
(() => {
  const link = document.querySelector('[data-registration-target]');
  if (!link) return;
  const destination = new URL(link.href);
  const params = new URLSearchParams(location.search);
  for (const [key, value] of destination.searchParams) params.set(key, value);
  destination.search = params.toString();
  if (location.hash) destination.hash = location.hash;
  location.replace(destination.href);
})();
