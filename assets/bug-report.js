(() => {
  const service = 'https://vg-free-fight-server.classicaloes64.chatgpt.site';
  const github = location.origin === 'https://masagoku0630-u.github.io' && location.pathname.startsWith('/VG/');
  if (location.origin !== service && !github) return;

  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('bug-report.css?v=1', document.currentScript.src);
  document.head.append(stylesheet);

  const existing = [...document.querySelectorAll('[data-bug-report]')];
  if (!existing.length) {
    const placement = document.querySelector('[data-bug-report-placement]') || document.createElement('footer');
    if (!placement.isConnected) {
      placement.className = 'bug-report-entry';
      document.body.append(placement);
    }
    const button = document.createElement('button');
    button.className = 'bug-report-trigger';
    button.type = 'button';
    button.textContent = '不具合を報告';
    placement.append(button);
    existing.push(button);
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'bug-report-dialog';
  dialog.setAttribute('aria-labelledby', 'bug-report-title');
  dialog.innerHTML = `<header><h2 id="bug-report-title">不具合を報告</h2>
    <button type="button" class="bug-report-close">閉じる</button></header>
    <form class="bug-report-form">
      <p>報告は開発者に届きます。発生したページと、対戦中はフェイズも添えて送信します。</p>
      <label>件名<input name="title" required maxlength="100" autofocus></label>
      <label>不具合の内容<textarea name="description" required maxlength="1500" rows="4"
        placeholder="どの操作をして、何が起きましたか？"></textarea></label>
      <label>期待した動き（任意）<textarea name="expected" maxlength="600" rows="2"></textarea></label>
      <p class="bug-report-note">パスコードや個人情報は入力しないでください。</p>
      <button type="submit">報告を送信</button>
    </form>
    <p class="bug-report-status" role="status" aria-atomic="true"></p>`;
  document.body.append(dialog);

  const form = dialog.querySelector('form');
  const close = dialog.querySelector('.bug-report-close');
  const submit = form.querySelector('[type="submit"]');
  const status = dialog.querySelector('[role="status"]');
  let id, context, pending = false;

  function reportContext() {
    const page = location.pathname;
    const params = new URLSearchParams(location.search);
    if (page.endsWith('/VG-mission.html')) {
      const mode = params.get('free');
      return {page, mode:['online', 'npc'].includes(mode) ? mode : 'mission',
        phase:document.querySelector('.arena:not([hidden]) .phase h1')?.textContent.trim().slice(0, 80) || ''};
    }
    if (page.endsWith('/free-fight.html')) {
      const mode = document.querySelector('[aria-current="page"]#mode-online') || location.origin === service ? 'online' : 'npc';
      return {page, mode};
    }
    return {page};
  }

  for (const button of existing) {
    button.hidden = false;
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => {
      if (form.hidden) {
        form.hidden = false;
        status.textContent = '';
      }
      context = reportContext();
      dialog.showModal();
    });
  }
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  form.addEventListener('input', () => { id = undefined; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending) return;
    const fields = Object.fromEntries(new FormData(form));
    if (!fields.title.trim() || !fields.description.trim()) {
      status.textContent = '件名と不具合の内容を入力してください。';
      return;
    }
    id ||= crypto.randomUUID();
    pending = submit.disabled = close.disabled = true;
    for (const field of form.elements) if (field !== submit) field.disabled = true;
    status.textContent = '送信中…';
    try {
      const response = await fetch(service + '/free-fight-api/bug-reports', {
        method:'POST', headers:{'Content-Type':'application/json'}, credentials:'omit',
        body:JSON.stringify({...fields, ...context, id}), signal:AbortSignal.timeout(12000)
      });
      const result = await response.json();
      if (!response.ok || result?.received !== true) {
        status.textContent = result?.message || '報告を送信できませんでした。もう一度お試しください。';
        return;
      }
      form.reset();
      id = undefined;
      form.hidden = true;
      status.textContent = '報告を受け付けました。';
    } catch {
      status.textContent = '報告を送信できませんでした。通信を確認して、もう一度お試しください。';
    } finally {
      pending = close.disabled = false;
      for (const field of form.elements) field.disabled = false;
      if (form.hidden) close.focus();
    }
  });
})();
