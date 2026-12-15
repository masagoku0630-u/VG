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
    try {
      return JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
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

  async function requireResponse(response) {
    if (response.ok) return response;
    const {message} = await response.json().catch(() => ({}));
    throw Error(message || 'ローカルのJSONを保存できませんでした。');
  }

  async function saveWithPreview(target, filename, prepare, format) {
    const endpoint = localEndpoint.href + target.pathname;
    const response = await requireResponse(await fetch(endpoint, {cache: 'no-store'}));
    const revision = response.headers.get('ETag');
    if (!revision) throw Error('保存先の更新状態を読み込めませんでした。');
    const raw = await readJSON(response, filename);
    const {data, json} = await preparePublication(raw, async (directory, name) => {
      const part = await requireResponse(await fetch(new URL(directory + '/' + encodeURIComponent(name), target), {cache: 'no-store'}));
      return readJSON(part, name);
    }, prepare, format);
    await requireResponse(await fetch(endpoint, {
      method: 'PUT', headers: {'Content-Type': 'application/json', 'If-Match': revision}, body: json
    }));
    return data;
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

  async function saveWithFolder(parts, prepare, format) {
    let selected;
    try { selected = await pickFolder(); }
    catch (error) {
      if (error.name === 'AbortError') throw Error('公開JSONの保存をキャンセルしました。');
      throw error;
    }
    const {parent, handle, shared} = await findFile(selected, ...parts);
    let data;
    for (let attempt = 0; ; attempt++) {
      try {
        data = await writeWithFolder(parent, handle, prepare, format);
        break;
      } catch (error) {
        if (!['InvalidStateError', 'NotReadableError', 'NoModificationAllowedError'].includes(error.name)) throw error;
        if (attempt === 2) {
          throw Error('保存先のファイルが更新中か、別のアプリで使用されています。元のJSONを保護したまま保存を中止しました。', {cause: error});
        }
        await new Promise(resolve => setTimeout(resolve, 150 * (attempt + 1)));
      }
    }
    if (selected.newSelection || (shared && !selected.shared)) {
      await remember({...selected, shared, selectedAt: selected.selectedAt || Date.now()});
    }
    else showFolder?.(selected);
    return data;
  }

  async function writeWithFolder(parent, handle, prepare, format) {
    const file = await handle.getFile();
    const raw = await readJSON(file);
    const {data, json} = await preparePublication(raw, async (directory, name) => {
      const chunkFolder = await parent.getDirectoryHandle(directory);
      return readJSON(await (await chunkFolder.getFileHandle(name)).getFile());
    }, prepare, format);

    // 一時ファイルへの書き込みが成功したときだけ、ブラウザが元ファイルを置き換える。
    const writer = await handle.createWritable({mode: 'exclusive'});
    try {
      await writer.write(json);
      const latest = await handle.getFile();
      if (file.lastModified !== latest.lastModified || file.size !== latest.size) {
        throw new DOMException('処理中に保存先が更新されました。', 'InvalidStateError');
      }
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    return data;
  }

  async function publish(path, prepare, format = data => JSON.stringify(data, null, 2)) {
    const target = new URL(path, root);
    const parts = path.split('/');
    if (parts.length !== 2 || !target.href.startsWith(root.href) || !parts[1].endsWith('.json')) {
      throw Error('公開JSONの保存先が正しくありません。');
    }
    if (destination) destination.textContent = '上書き先　' + game + '/' + path;
    const save = async () => {
      const data = await localPreview
        ? await saveWithPreview(target, parts[1], prepare, format)
        : await saveWithFolder(parts, prepare, format);
      if (typeof caches !== 'undefined') {
        await caches.open('tcg-public-data-v1').then(cache => cache.delete(target.href)).catch(() => {});
      }
      return data;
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

  return {publish, merge, useProjectFolder};
})();
