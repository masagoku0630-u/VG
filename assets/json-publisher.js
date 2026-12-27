const JsonPublisher = (() => {
  const script = document.currentScript;
  const game = script.dataset.game;
  const root = new URL('../', script.src);
  const storageKey = root.href;
  const workspaceKey = 'shared-workspace';
  const database = 'tcg-publish-folders';
  const access = {mode: 'readwrite'};
  const localEndpoint = new URL('/__publish-json', root);
  const isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(root.hostname);
  const localPreview = isLocal && root.pathname === '/' + game + '/'
    ? fetch(localEndpoint, {cache: 'no-store'}).then(response => response.headers.get('X-TCG-JSON-Publish') === '1').catch(() => false)
    : Promise.resolve(false);
  let selection;
  let showFolder;
  let destination;
  const isMissing = error => ['NotFoundError', 'TypeMismatchError'].includes(error.name);

  async function rememberedFolder() {
    if (typeof window.showDirectoryPicker !== 'function') return;
    const [workspace, saved] = await Promise.all([workspaceKey, storageKey].map(key =>
      BrowserData.request(database, 'folders', store => store.get(key)).catch(() => undefined)));
    // 以前のタイトル別設定はフォルダハンドルだけを保存していた。
    const project = saved && (saved.handle ? saved : {handle: saved, selectedAt: 0});
    return [workspace, project, selection].reduce((latest, entry) =>
      entry && (!latest || entry.selectedAt > latest.selectedAt) ? entry : latest, undefined);
  }

  async function isWorkspace(handle) {
    try {
      const project = await handle.getDirectoryHandle(game);
      await project.getDirectoryHandle(game + 'カードリスト');
      return true;
    } catch (error) {
      if (!isMissing(error)) throw error;
      return false;
    }
  }

  async function pickFolder(selectAgain = false) {
    if (typeof window.showDirectoryPicker !== 'function') {
      throw Error('公開JSONの直接保存にはPCのEdgeまたはChromeを使用してください。');
    }
    const saved = selectAgain ? undefined : await rememberedFolder();
    if (saved) {
      if (await saved.handle.queryPermission(access) === 'granted' ||
          await saved.handle.requestPermission(access) === 'granted') return saved;
      throw Error('書き込み権限がありません。「保存先を変更」から設定してください。');
    }
    const handle = await window.showDirectoryPicker({id: 'tcg-publish-workspace', ...access});
    return {handle, shared: await isWorkspace(handle), selectedAt: Date.now(), newSelection: true};
  }

  async function remember({handle, shared, selectedAt}) {
    const entry = {handle, shared, selectedAt};
    selection = entry;
    await BrowserData.request(database, 'folders', store =>
      store.put(entry, shared ? workspaceKey : storageKey), {write: true}).catch(() => {});
    showFolder?.(selection);
  }

  async function readJSON(file, name = file.name) {
    return parseJSON(await file.text(), name);
  }

  function parseJSON(text, name) {
    try {
      return JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw Error('「' + name + '」のJSONが空か、内容が壊れています。', {cause: error});
    }
  }

  // 更新日時のあるデータは、保存先に入っている新しい版を優先する。
  function merge(current, updates, key) {
    const rows = new Map(current.map(row => [key(row), row]));
    for (const row of updates) {
      const previous = rows.get(key(row));
      if (!previous || (row.updatedAt || '') >= (previous.updatedAt || '')) rows.set(key(row), row);
    }
    return [...rows.values()];
  }

  async function preparePublication(raw, readPart, prepare, format) {
    const current = raw?.format === 'card-catalog-parts-v1' ? await CardCatalog.expandParts(raw, readPart) : raw;
    const data = await prepare(current);
    const json = format(data);
    if (!json) throw Error('保存するJSONがありません。');
    return {data, json: json + '\n'};
  }

  async function prepareFilePublication(file, filename, readPart, prepare, format, verifyWrite) {
    const text = await file.text();
    const publication = await preparePublication(parseJSON(text, filename), readPart, prepare, format);
    if (verifyWrite) {
      if (new Blob([publication.json]).size > 100 * 1024 * 1024) {
        throw Error('カードJSONがGitHubの1ファイルあたりの上限（100 MiB）を超えます。カード画像を商品別フォルダのWebPに変更すると容量を減らせます。');
      }
      publication.changed = publication.json !== text.replace(/\r\n/g, '\n');
    }
    return publication;
  }

  async function requireResponse(response) {
    if (response.ok) return response;
    const {message} = await response.json().catch(() => ({}));
    throw Error(message || 'ローカルのJSONを保存できませんでした。');
  }

  async function saveWithPreview(target, filename, prepare, format, verifyWrite) {
    const endpoint = localEndpoint.href + target.pathname;
    const response = await requireResponse(await fetch(endpoint, {cache: 'no-store'}));
    const revision = response.headers.get('ETag');
    if (!revision) throw Error('保存先の更新状態を読み込めませんでした。');
    const publication = await prepareFilePublication(response, filename, async (directory, name) => {
      const part = await requireResponse(await fetch(new URL(directory + '/' + encodeURIComponent(name), target), {cache: 'no-store'}));
      return readJSON(part, name);
    }, prepare, format, verifyWrite);
    if (publication.changed !== false) {
      await requireResponse(await fetch(endpoint, {
        method: 'PUT', headers: {'Content-Type': 'application/json', 'If-Match': revision}, body: publication.json
      }));
      if (verifyWrite) {
        const saved = await requireResponse(await fetch(endpoint, {cache: 'no-store'}));
        await verifyContents(saved, publication.json);
      }
    }
    return publication;
  }

  async function downloadFromSite(target, filename, prepare, format) {
    const response = await requireResponse(await fetch(target, {cache: 'no-store'}));
    const raw = await readJSON(response, filename);
    const {data, json} = await preparePublication(raw, async (directory, name) => {
      const part = await requireResponse(await fetch(new URL(directory + '/' + encodeURIComponent(name), target), {cache: 'no-store'}));
      return readJSON(part, name);
    }, prepare, format);
    downloadJSON(game + '-' + filename, json);
    return {data};
  }

  async function findFile({handle: selected, shared}, directory, name) {
    try {
      const workspace = shared ?? await isWorkspace(selected);
      const project = workspace ? await selected.getDirectoryHandle(game) : selected;
      const parent = project.name === directory ? project : await project.getDirectoryHandle(directory);
      return {parent, handle: await parent.getFileHandle(name), shared: workspace};
    } catch (error) {
      if (!isMissing(error)) throw error;
      throw Error(game + '/' + directory + '/' + name + ' が見つかりません。VG・DMなどが入っている共通フォルダを選んでください。');
    }
  }

  async function saveWithFolder(parts, prepare, format, {downloadOnFailure, verifyWrite}) {
    let selected;
    try { selected = await pickFolder(); }
    catch (error) {
      if (error.name === 'AbortError') throw Error('公開JSONの保存をキャンセルしました。');
      throw error;
    }
    const {parent, handle, shared} = await findFile(selected, ...parts);
    let publication;
    for (let attempt = 0; ; attempt++) {
      try {
        const file = await handle.getFile();
        if (!publication || !sameVersion(publication.file, file)) {
          publication = undefined;
          publication = {...await prepareFilePublication(file, parts[1], async (directory, name) => {
            const chunkFolder = await parent.getDirectoryHandle(directory);
            return readJSON(await (await chunkFolder.getFileHandle(name)).getFile());
          }, prepare, format, verifyWrite), file};
        }
        if (publication.changed !== false) await writeWithFolder(handle, publication);
        break;
      } catch (error) {
        if (!['InvalidStateError', 'NotReadableError', 'NoModificationAllowedError'].includes(error.name)) throw error;
        if (attempt === 2) {
          if (downloadOnFailure && publication) {
            downloadJSON(game + '-' + parts[1], publication.json);
            throw Error('保存先のファイルが使用中のため、更新済みJSONのダウンロードを開始しました。ダウンロードしたファイルで公開用JSONを更新できます。', {cause: error});
          }
          throw Error('保存先のファイルが更新中か、別のアプリで使用されています。元のJSONを保護したまま保存を中止しました。', {cause: error});
        }
        await new Promise(resolve => setTimeout(resolve, 150 * (attempt + 1)));
      }
    }
    if (verifyWrite) await verifyContents(await handle.getFile(), publication.json);
    if (selected.newSelection || (shared && !selected.shared)) {
      await remember({...selected, shared, selectedAt: selected.selectedAt || Date.now()});
    }
    else showFolder?.(selected);
    return publication;
  }

  async function verifyContents(file, expected) {
    if ((await file.text()).replace(/\r\n/g, '\n') !== expected) {
      throw Error('保存先のカードJSONを読み戻しましたが、書き出した内容と一致しません。保存先を確認してからもう一度保存してください。');
    }
  }

  function sameVersion(left, right) {
    return left.lastModified === right.lastModified && left.size === right.size;
  }

  function downloadJSON(filename, json) {
    const url = URL.createObjectURL(new Blob([json], {type: 'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function writeWithFolder(handle, {file, json}) {
    // 一時ファイルへの書き込みが成功したときだけ、ブラウザが元ファイルを置き換える。
    const writer = await handle.createWritable({mode: 'exclusive'});
    try {
      await writer.write(json);
      const latest = await handle.getFile();
      if (!sameVersion(file, latest)) {
        throw new DOMException('処理中に保存先が更新されました。', 'InvalidStateError');
      }
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
  }

  async function publish(path, prepare, format = data => JSON.stringify(data, null, 2), {downloadOnFailure = false, downloadOnly = false, verifyWrite = false} = {}) {
    const target = new URL(path, root);
    const parts = path.split('/');
    if (parts.length !== 2 || !target.href.startsWith(root.href) || !parts[1].endsWith('.json')) {
      throw Error('公開JSONの保存先が正しくありません。');
    }
    if (destination) destination.textContent = '上書き先　' + game + '/' + path;
    const save = async () => {
      if (downloadOnly) {
        const publication = await downloadFromSite(target, parts[1], prepare, format);
        return verifyWrite ? publication : publication.data;
      }
      const preview = await localPreview;
      const publication = preview ? await saveWithPreview(target, parts[1], prepare, format, verifyWrite) :
        await saveWithFolder(parts, prepare, format, {downloadOnFailure, verifyWrite});
      if (verifyWrite && isLocal && !preview) {
        const served = await fetch(target, {cache: 'no-store'}).catch(() => null);
        if (!served?.ok || (await served.text()).replace(/\r\n/g, '\n') !== publication.json) {
          throw Error('選択したファイルには保存しましたが、開いているローカルサイトのJSONと一致しません。GitHub Desktopで開いているVGの保存先を選び直してください。');
        }
      }
      if (typeof caches !== 'undefined') {
        await caches.open('tcg-public-data-v1').then(cache => cache.delete(target.href)).catch(() => {});
      }
      return verifyWrite ? {data: publication.data, changed: publication.changed} : publication.data;
    };
    return navigator.locks ? navigator.locks.request('tcg-publish:' + target.href, save) : save();
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const mount = document.querySelector('main') || document.body;
    const settings = document.createElement('p');
    const choose = document.createElement('button');
    const status = document.createElement('span');
    choose.type = 'button';
    status.setAttribute('role', 'status');
    showFolder = selected => {
      choose.textContent = selected ? '保存先を変更' : '保存先フォルダを選ぶ';
      status.textContent = selected
        ? ' ' + selected.handle.name + (selected.shared ? ' を共通の保存先に設定済み。 ' : ' を ' + game + ' で使用中。 ')
        : ' 初回に VG・DM などが入っている共通フォルダ（GitHub）を選んでください。 ';
    };
    choose.onclick = async () => {
      choose.disabled = true;
      try {
        await remember(await pickFolder(true));
      } catch (error) {
        if (error.name !== 'AbortError') status.textContent = ' ' + error.message;
      } finally {
        choose.disabled = false;
      }
    };
    destination = document.createElement('span');
    destination.setAttribute('role', 'status');
    if (await localPreview) {
      destination.textContent ||= '公開JSONの上書き先　' + game + ' プロジェクト内の公開用ファイル';
      settings.append(destination);
    } else {
      showFolder(await rememberedFolder());
      settings.append(choose, status, destination);
    }
    mount.prepend(settings);
  });

  async function useProjectFolder() {
    if (await localPreview) return true;
    return !!(await rememberedFolder()) || (isLocal && typeof window.showDirectoryPicker === 'function');
  }

  async function canAutoSave() {
    if (!isLocal) return false;
    if (await localPreview) return true;
    const saved = await rememberedFolder();
    return !!saved && await saved.handle.queryPermission(access).catch(() => 'denied') === 'granted';
  }

  return {publish, merge, useProjectFolder, canAutoSave};
})();
