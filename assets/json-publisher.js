const JsonPublisher = (() => {
  const script = document.currentScript;
  const game = script.dataset.game;
  const root = new URL('../', script.src);
  const storageKey = root.href;
  const database = 'tcg-publish-folders';
  const access = {mode: 'readwrite'};
  let folder;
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

  async function readJSON(file) {
    try {
      return JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw Error('「' + file.name + '」のJSONが空か、内容が壊れています。', {cause: error});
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

  async function publish(path, prepare, format = data => JSON.stringify(data, null, 2)) {
    let selected;
    try { selected = await pickFolder(); }
    catch (error) {
      if (error.name === 'AbortError') throw Error('公開JSONの保存をキャンセルしました。');
      throw error;
    }
    const target = new URL(path, root);
    const parts = path.split('/');
    if (parts.length !== 2 || !target.href.startsWith(root.href) || !parts[1].endsWith('.json')) {
      throw Error('公開JSONの保存先が正しくありません。');
    }
    let parent, handle;
    try {
      parent = await selected.getDirectoryHandle(parts[0]);
      handle = await parent.getFileHandle(parts[1]);
    } catch (error) {
      if (!['NotFoundError', 'TypeMismatchError'].includes(error.name)) throw error;
      throw Error(path + ' が見つかりません。「保存先フォルダを選ぶ」から ' + game + ' のプロジェクトフォルダを選んでください。');
    }
    const save = async () => {
      const file = await handle.getFile();
      const raw = await readJSON(file);
      const current = raw?.format === 'card-catalog-parts-v1'
        ? await CardCatalog.expandParts(raw, async (directory, name) => {
          const chunkFolder = await parent.getDirectoryHandle(directory);
          return readJSON(await (await chunkFolder.getFileHandle(name)).getFile());
        })
        : raw;
      const data = await prepare(current);
      const json = format(data);
      if (!json) throw Error('保存するJSONがありません。');

      // 一時ファイルへの書き込みが成功したときだけ、ブラウザが元ファイルを置き換える。
      const writer = await handle.createWritable({mode: 'exclusive'});
      try {
        await writer.write(json + '\n');
        const latest = await handle.getFile();
        if (file.lastModified !== latest.lastModified || file.size !== latest.size) {
          throw Error('処理中に保存先が更新されました。もう一度保存してください。');
        }
        await writer.close();
      } catch (error) {
        await writer.abort().catch(() => {});
        throw error;
      }
      if (typeof caches !== 'undefined') {
        await caches.open('tcg-public-data-v1').then(cache => cache.delete(target.href)).catch(() => {});
      }
      await remember(selected);
      return data;
    };
    return navigator.locks ? navigator.locks.request('tcg-publish:' + target.href, save) : save();
  }

  document.addEventListener('DOMContentLoaded', () => {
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
    settings.append(choose, status, ' 初回は「' + game + '」のプロジェクトフォルダを選んでください。');
    mount.prepend(settings);
  });

  async function useProjectFolder() {
    if (typeof window.showDirectoryPicker !== 'function') return false;
    await ready;
    return !!folder || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  }

  return {publish, merge, useProjectFolder};
})();
