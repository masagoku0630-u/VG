const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const test = require('node:test');
const {runInNewContext} = require('node:vm');

const source = readFileSync(resolve(__dirname, '../assets/card-catalog.js'), 'utf8');
const image = new File([Buffer.from('RIFF-test-image')], 'card.webp', {type:'image/webp'});
const embedded = 'data:image/webp;base64,' + Buffer.from('RIFF-test-image').toString('base64');

function catalog(fetch) {
  class FileReader {
    async readAsDataURL(file) {
      this.result = 'data:' + file.type + ';base64,' + Buffer.from(await file.arrayBuffer()).toString('base64');
      this.onload();
    }
  }
  const document = {currentScript:{src:'http://127.0.0.1:3000/VG/assets/card-catalog.js',
    dataset:{cardFolder:'../VGカードリスト/'}}};
  return runInNewContext(source + '\nCardCatalog', {document, URL, fetch, FileReader});
}

test('カード登録では選択した画像と一致する商品別フォルダの参照を保存する', async () => {
  const api = catalog(url => url.pathname.endsWith('/VG-card-images.json') ?
    Response.json({'card.webp':['別の商品/card.webp', '商品/card.webp']}) :
    new Response(url.pathname.includes(encodeURIComponent('別の商品')) ? 'different bytes' : image));
  assert.equal(await api.readCardImage(image), '../VG商品別フォルダ/' + encodeURIComponent('商品') + '/card.webp');
});

test('カード登録では未掲載の画像や参照を特定できない画像も保存できる', async () => {
  const unindexed = catalog(() => Response.json({}));
  const unavailable = catalog(() => { throw Error('画像一覧を取得できない'); });
  const duplicates = catalog(url => url.pathname.endsWith('/VG-card-images.json') ?
    Response.json({'card.webp':['商品A/card.webp', '商品B/card.webp']}) : new Response(image));
  for (const api of [unindexed, unavailable, duplicates]) assert.equal(await api.readCardImage(image), embedded);
});
