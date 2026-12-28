(() => {
  const service = 'https://vg-free-fight-server.classicaloes64.chatgpt.site';
  const github = location.origin === 'https://masagoku0630-u.github.io' && location.pathname.startsWith('/VG/');
  if (location.origin !== service && !github) return;

  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('bug-report.css?v=2', document.currentScript.src);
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
      <label>スクリーンショット（任意）<input type="file" name="screenshot"
        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" aria-describedby="bug-report-image-note"></label>
      <p id="bug-report-image-note" class="bug-report-note">PNG・JPEG・WebPを1枚添付できます。大きな画像は縮小します。</p>
      <div class="bug-report-preview" hidden>
        <img alt="添付するスクリーンショットのプレビュー"><button type="button">添付を外す</button>
      </div>
      <p class="bug-report-note">パスコードや個人情報は、本文や画像に含めないでください。</p>
      <button type="submit">報告を送信</button>
    </form>
    <p class="bug-report-status" role="status" aria-atomic="true"></p>`;
  document.body.append(dialog);

  const form = dialog.querySelector('form');
  const close = dialog.querySelector('.bug-report-close');
  const submit = form.querySelector('[type="submit"]');
  const status = dialog.querySelector('[role="status"]');
  const fileInput = form.elements.screenshot;
  const preview = form.querySelector('.bug-report-preview');
  const previewImage = preview.querySelector('img');
  const screenshotTypes = ['image/png', 'image/jpeg', 'image/webp'];
  const imageLimit = 1_500_000;
  let id, context, previewUrl, pending = false;

  function showPreview(file) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = file ? URL.createObjectURL(file) : undefined;
    preview.hidden = !file;
    if (file) previewImage.src = previewUrl;
    else previewImage.removeAttribute('src');
  }

  async function smallerScreenshot(file) {
    if (file.size <= imageLimit) return file;
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    try {
      const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .88));
      if (blob && blob.size <= imageLimit) return blob;
      return null;
    } finally {
      bitmap.close();
    }
  }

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
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    status.textContent = '';
    if (file && (!screenshotTypes.includes(file.type) || !file.size || file.size > 20_000_000)) {
      fileInput.value = '';
      showPreview();
      status.textContent = '20MB以下のPNG・JPEG・WebPを選択してください。';
      return;
    }
    showPreview(file);
  });
  preview.querySelector('button').addEventListener('click', () => {
    fileInput.value = '';
    id = undefined;
    status.textContent = '';
    showPreview();
    fileInput.focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending) return;
    const {screenshot, ...fields} = Object.fromEntries(new FormData(form));
    if (!fields.title.trim() || !fields.description.trim()) {
      status.textContent = '件名と不具合の内容を入力してください。';
      return;
    }
    id ||= crypto.randomUUID();
    pending = submit.disabled = close.disabled = true;
    for (const field of form.elements) if (field !== submit) field.disabled = true;
    status.textContent = '送信中…';
    try {
      const report = {...fields, ...context, id};
      const options = {method:'POST', credentials:'omit'};
      if (screenshot.size) {
        const attachment = await smallerScreenshot(screenshot).catch(() => null);
        if (!attachment) {
          status.textContent = '添付画像を処理できませんでした。画像を縮小するか、選び直してください。';
          return;
        }
        const data = new FormData();
        for (const [name, value] of Object.entries(report)) data.set(name, value);
        data.set('screenshot', attachment, 'screenshot');
        options.body = data;
      } else {
        options.headers = {'Content-Type':'application/json'};
        options.body = JSON.stringify(report);
      }
      const response = await fetch(service + '/free-fight-api/bug-reports', {
        ...options, signal:AbortSignal.timeout(20000)
      });
      const result = await response.json();
      if (!response.ok || result?.received !== true) {
        status.textContent = result?.message || '報告を送信できませんでした。もう一度お試しください。';
        return;
      }
      form.reset();
      showPreview();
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
