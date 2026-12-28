const list = document.querySelector('#bug-list');
const refresh = document.querySelector('#bug-refresh');
const more = document.querySelector('#bug-more');
const status = document.querySelector('#bug-status');
const dates = new Intl.DateTimeFormat('ja-JP', {dateStyle:'medium', timeStyle:'short'});
const modes = {online:'オンラインファイト', npc:'NPCファイト', mission:'ミッションファイト'};
let next = null;

function reportItem(report) {
  const item = document.createElement('li');
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const time = document.createElement('time');
  const title = document.createElement('strong');
  title.textContent = report.title;
  time.dateTime = new Date(report.receivedAt).toISOString();
  time.textContent = dates.format(report.receivedAt);
  summary.append(title, time);
  const fields = document.createElement('dl');
  let page = report.origin + report.page;
  try { page = decodeURI(page); }
  catch { /* ページ名のエスケープをそのまま表示する。 */ }
  for (const [label, value] of [['発生ページ', page], ['対戦', modes[report.mode]], ['フェイズ', report.phase],
    ['不具合の内容', report.description], ['期待した動き', report.expected]]) {
    if (!value) continue;
    const term = document.createElement('dt');
    term.textContent = label;
    const field = document.createElement('dd');
    field.textContent = value;
    fields.append(term, field);
  }
  details.append(summary, fields);
  item.append(details);
  return item;
}

async function loadReports(reset = false) {
  refresh.disabled = more.disabled = true;
  status.textContent = '報告を読み込み中…';
  const url = new URL('bug-reports/public', location.href);
  if (!reset && next) {
    url.searchParams.set('beforeTime', next.time);
    url.searchParams.set('beforeId', next.id);
  }
  try {
    const response = await fetch(url, {cache:'no-store', signal:AbortSignal.timeout(10000)});
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.reports)) throw new Error(data.message || '報告を読み込めませんでした。');
    const items = data.reports.map(reportItem);
    if (reset) list.replaceChildren(...items);
    else list.append(...items);
    next = data.next;
    more.hidden = !next;
    status.textContent = list.childElementCount ? list.childElementCount + '件の報告を表示中' : '届いている報告はありません。';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    refresh.disabled = more.disabled = false;
  }
}

refresh.addEventListener('click', () => loadReports(true));
more.addEventListener('click', () => loadReports());
void loadReports(true);
