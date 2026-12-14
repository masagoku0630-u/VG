const JsonPublisher = (() => {
  const script = document.currentScript;
  const game = script.dataset.game;
  const root = new URL('../', script.src);
  const storageKey = root.href;
  const database = 'tcg-publish-folders';
  const access = {mode: 'readwrite'};
  const localEndpoint = new URL('/__publish-json', root);
  const isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(root.hostname);
  const localPreview = isLocal && root.pathname === '/' + game + '/'
    ? fetch(localEndpoint, {cache: 'no-store'}).then(response => response.headers.get('X-TCG-JSON-Publish') === '1').catch(() => false)
    : Promise.resolve(false);
  let folder;
  let destination;
  const ready = typeof window.showDirectoryPicker === 'function'
    ? BrowserData.request(database, 'folders', store => store.get(storageKey))
      .then(saved => { folder = saved; }).catch(() => {})
    : Promise.resolve();

  async function pickFolder(selectAgain = false) {
    if (typeof window.showDirectoryPicker !== 'function') {
      throw Error('公開JSONの直接保存にはPCのEdgeまたはChromeを使用してください。');
    }
    await ready;
    if (!selectAgain && folder) {
      if (await folder.queryPermission(access) === 'granted' ||
          await folder.requestPermission(access) === 'granted') return folder;
      throw Error('書き込み権限がありません。「保存先フォルダを選ぶ」から設定してください。');
    }
    return window.showDirectoryPicker({id: 'tcg-publish-' + game.toLowerCase(), ...access});
  }

  async function remember(selected) {
    folder = selected;
    await BrowserData.request(database, 'folders', store => store.put(selected, storageKey), {write: true}).catch(() => {});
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

  async function findFile(selected, directory, name) {
    const missing = error => ['NotFoundError', 'TypeMismatchError'].includes(error.name);
    try {
      let parent = selected;
      if (selected.name !== directory) {
        try { parent = await selected.getDirectoryHandle(directory); }
        catch (error) {
          if (!missing(error)) throw error;
          parent = await (await selected.getDirectoryHandle(game)).getDirectoryHandle(directory);
        }
      }
      return {parent, handle: await parent.getFileHandle(name)};
    } catch (error) {
      if (!missing(error)) throw error;
      throw Error(name + ' が見つかりません。「保存先フォルダを選ぶ」で「' + game + '」または「' + directory + '」を選んでください。');
    }
  }

  async function saveWithFolder(parts, prepare, format) {
    let selected;
    try { selected = await pickFolder(); }
    catch (error) {
      if (error.name === 'AbortError') throw Error('公開JSONの保存をキャンセルしました。');
      throw error;
    }
    const {parent, handle} = await findFile(selected, ...parts);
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
        throw Error('処理中に保存先が更新されました。もう一度保存してください。');
      }
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    await remember(selected);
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
    choose.textContent = '保存先フォルダを選ぶ';
    status.setAttribute('role', 'status');
    choose.onclick = async () => {
      choose.disabled = true;
      try {
        const selected = await pickFolder(true);
        await remember(selected);
        status.textContent = ' 選択中のフォルダ：' + selected.name;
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
      settings.append(choose, status, ' 初回は「' + game + '」のプロジェクトフォルダを選んでください。 ', destination);
    }
    mount.prepend(settings);
  });

  async function useProjectFolder() {
    if (await localPreview) return true;
    if (typeof window.showDirectoryPicker !== 'function') return false;
    await ready;
    return !!folder || isLocal;
  }

  return {publish, merge, useProjectFolder};
})();
