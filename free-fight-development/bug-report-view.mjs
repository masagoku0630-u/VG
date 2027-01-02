const list = document.querySelector('#bug-list');
const refresh = document.querySelector('#bug-refresh');
const more = document.querySelector('#bug-more');
const status = document.querySelector('#bug-status');
const repairCheck = document.querySelector('#bug-repair-check');
const dates = new Intl.DateTimeFormat('ja-JP', {dateStyle:'medium', timeStyle:'short'});
const modes = {online:'オンラインファイト', npc:'NPCファイト', mission:'ミッションファイト'};
const repairLabels = {investigating:'AI調査中', fixed:'修正・検証済み（公開前）', 'needs-review':'開発者の確認が必要'};
const checkLabels = {waiting:'報告の同期待ち', empty:'新たな調査対象なし', investigating:'調査を開始', 'needs-review':'開発者の確認が必要'};
let next = null;

function showRepairCheck({lastCheck, syncedAt} = {}) {
  const runner = lastCheck?.source === 'edge' ? 'Edge内蔵AI' : 'AI';
  const check = lastCheck ? runner + 'の最終巡回 ' + dates.format(lastCheck.checkedAt) + '（' + checkLabels[lastCheck.status] + '）' :
    'AIの巡回記録なし';
  const sync = syncedAt ? '報告の最終同期 ' + dates.format(syncedAt) : '報告の同期記録なし';
  repairCheck.textContent = check + ' ／ ' + sync;
  repairCheck.hidden = false;
}

function repairDetails(report) {
  const repair = report.repair;
  const section = document.createElement('section');
  section.className = 'bug-repair';
  const title = document.createElement('h2');
  title.textContent = 'AIの調査・修正';
  const state = document.createElement('p');
  state.textContent = repairLabels[repair?.status] || 'AI調査待ち';
  section.append(title, state);
  if (!repair) return section;

  const fields = document.createElement('dl');
  const verification = repair.verification &&
    `${repair.verification.name}（${repair.verification.test}）\n修正前に不具合を再現し、修正後にテストが通りました。`;
  for (const [label, value] of [['調査に使用したAI', repair.source === 'edge' ? 'Edge内蔵AI' : ''], ['原因・調査結果', repair.cause], ['修正内容・確認事項', repair.summary],
    ['検証', verification], ['変更ファイル', repair.files?.join('\n')]]) {
    if (!value) continue;
    const name = document.createElement('dt');
    const content = document.createElement('dd');
    name.textContent = label;
    content.textContent = value;
    fields.append(name, content);
  }
  section.append(fields);
  if (repair.status === 'fixed') {
    const patch = document.createElement('a');
    patch.href = new URL('bug-reports/repair/' + encodeURIComponent(report.id) + '/patch', location.href);
    patch.textContent = '修正差分をダウンロード';
    section.append(patch);
  }
  return section;
}

async function saveReportResponse(path, payload) {
  const url = new URL('bug-reports/' + path, location.href);
  const result = await fetch(url, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload), signal:AbortSignal.timeout(10000)
  });
  const state = await result.json();
  if (!result.ok) throw new Error(state.message);
  return state;
}

function showReportStatus(report, badge, state) {
  report.status = state.status;
  report.revision = state.revision;
  report.response = state.response;
  badge.dataset.status = state.status;
  badge.textContent = state.status === 'resolved' ? '対応済み' : '未対応';
}

function repairApprovalForm(report, badge) {
  const form = document.createElement('form');
  form.className = 'bug-response-form';
  form.innerHTML = `<h2>AIの対応案</h2>
    <p>対応状況案 <strong>対応済み</strong></p>
    <p class="bug-approval-text"></p>
    <p class="bug-response-note"></p>
    <button type="submit"></button>
    <p role="status"></p>`;
  const button = form.querySelector('button');
  const message = form.querySelector('[role="status"]');
  form.querySelector('.bug-approval-text').textContent = report.approvalDraft.response;
  form.querySelector('.bug-response-note').textContent = report.trackable ?
    '承認すると対応済みに変更し、この返信を報告者に通知します。修正差分の公開は別途行います。' :
    '承認すると対応済みに変更し、対応内容を受信箱に保存します。';
  button.textContent = report.trackable ? '承認して報告者に通知' : '承認して対応済みにする';
  badge.dataset.status = 'pending';
  badge.textContent = '承認待ち';
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    message.textContent = '承認を保存しています…';
    try {
      const state = await saveReportResponse('repair/approve/' + encodeURIComponent(report.id), {revision:report.revision});
      showReportStatus(report, badge, state);
      button.textContent = '承認済み';
      message.textContent = report.trackable ? '承認し、報告者に通知しました。' : '承認し、対応内容を保存しました。';
    } catch (error) {
      message.textContent = error.message || '承認を保存できませんでした。';
      button.disabled = false;
    }
  });
  return form;
}

function responseForm(report, badge) {
  const form = document.createElement('form');
  form.className = 'bug-response-form';
  form.innerHTML = `<label>対応状況
    <select name="status"><option value="open">未対応</option><option value="resolved">対応済み</option></select>
    </label>
    <label>${report.trackable ? '報告者への返信' : '対応内容'}<textarea name="response" rows="3" maxlength="1000"></textarea></label>
    <p class="bug-response-note"></p>
    <button type="submit">対応を保存</button>
    <p role="status"></p>`;
  const select = form.elements.status;
  const response = form.elements.response;
  const note = form.querySelector('.bug-response-note');
  const message = form.querySelector('[role="status"]');
  note.textContent = report.trackable ? '状況や返信を保存すると、報告者のサイト内通知に表示されます。対応済みにする場合は返信が必要です。' :
    'この報告は通知機能の追加前に届きました。対応状況と記録を受信箱に保存できます。';

  function showStatus(state) {
    showReportStatus(report, badge, state);
    select.value = state.status;
    response.value = state.response;
    response.required = state.status === 'resolved';
  }
  showStatus({status:report.status ?? 'open', response:report.response ?? '', revision:report.revision ?? 0});
  select.addEventListener('change', () => { response.required = select.value === 'resolved'; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const payload = {status:select.value, response:response.value, revision:report.revision};
    for (const field of form.elements) field.disabled = true;
    message.textContent = '保存中…';
    try {
      showStatus(await saveReportResponse('status/' + encodeURIComponent(report.id), payload));
      message.textContent = '保存しました。';
    } catch (error) {
      message.textContent = error.message || '対応状況を保存できませんでした。';
    } finally {
      for (const field of form.elements) field.disabled = false;
    }
  });
  return form;
}

function reportItem(report) {
  const item = document.createElement('li');
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const time = document.createElement('time');
  const title = document.createElement('strong');
  title.textContent = report.title;
  time.dateTime = new Date(report.receivedAt).toISOString();
  time.textContent = dates.format(report.receivedAt);
  const badge = document.createElement('span');
  badge.className = 'bug-handling-status';
  summary.append(title, badge, time);
  if (report.repair) {
    const repair = document.createElement('span');
    repair.className = 'bug-repair-status';
    repair.textContent = repairLabels[report.repair.status];
    summary.append(repair);
  }
  if (report.hasScreenshot) {
    const attached = document.createElement('span');
    attached.className = 'bug-screenshot-indicator';
    attached.textContent = '画像あり';
    summary.append(attached);
  }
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
  if (report.hasScreenshot) {
    const term = document.createElement('dt');
    term.textContent = 'スクリーンショット';
    const field = document.createElement('dd');
    field.className = 'bug-screenshot';
    const image = document.createElement('img');
    image.alt = '報告に添付されたスクリーンショット';
    image.hidden = true;
    const link = document.createElement('a');
    link.href = new URL('bug-reports/screenshot/' + encodeURIComponent(report.id), location.href);
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = '画像を別タブで開く';
    const message = document.createElement('p');
    message.hidden = true;
    message.textContent = '添付画像を表示できませんでした。';
    image.addEventListener('load', () => { image.hidden = false; });
    image.addEventListener('error', () => { message.hidden = false; });
    function loadScreenshot() {
      if (!details.open) return;
      image.src = link.href;
      details.removeEventListener('toggle', loadScreenshot);
    }
    details.addEventListener('toggle', loadScreenshot);
    field.append(image, message, link);
    fields.append(term, field);
  }
  details.append(summary, fields);
  if (report.repair || report.status !== 'resolved') details.append(repairDetails(report));
  details.append(report.approvalDraft && report.status === 'open' ? repairApprovalForm(report, badge) : responseForm(report, badge));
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
    showRepairCheck(data.repairStatus);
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
