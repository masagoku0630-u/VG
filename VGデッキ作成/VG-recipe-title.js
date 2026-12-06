// 作品名は一行を優先し、各話タイトルは話数の前で折り返す。
function formatVGRecipeTitle(title) {
  const fragment = document.createDocumentFragment();
  const [series, ...episodes] = String(title).split(/(?=#[0-9０-９]+)/u);
  function group(text) {
    const span = document.createElement('span');
    span.className = 'recipe-title-group';
    span.textContent = text;
    fragment.append(span);
  }
  if (series.trim()) {
    const row = document.createElement('span');
    const name = document.createElement('span');
    row.className = 'recipe-series-row';
    name.textContent = series.trim();
    // 和文は全角幅、欧文は太字分も含めて見積もる。
    const units = Array.from(name.textContent).reduce((sum, ch) =>
      sum + (/^[ -~]$/.test(ch) ? 0.73 : 1), 1);
    row.style.setProperty('--series-width', units);
    row.append(name);
    fragment.append(row);
  }
  episodes.forEach((episode,index) => {
    if (!index && series.trim()) fragment.append(document.createElement('br'));
    if (index) fragment.append(document.createElement('wbr'));
    group(episode.trim());
  });
  return fragment;
}
