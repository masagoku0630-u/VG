const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const test = require('node:test');
const {runInNewContext} = require('node:vm');
const metadata = require('../VGカードリスト/card-metadata.js');
const deckRules = require('../VGデッキ作成/VG-Deck-rules.js');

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

test('カードの読み込みとJSON保存で「なし」と「無国家」を書き換えない', () => {
  for (const cardType of ['ノーマルユニット', 'トリガーユニット', 'ノーマルオーダー', 'マーカー']) {
    for (const nation of ['なし', '無国家', ['ケテルサンクチュアリ', 'ストイケイア']]) {
      const card = {cardId:'D-TEST/001', cardType, nation, regulations:['D', 'P']};
      assert.deepEqual(metadata.normalize(card).nation, nation);
    }
  }
  const legacy = {cardId:'V-TEST/001', cardType:'ノーマルユニット', nation:['なし'], clan:'ロイヤルパラディン'};
  assert.deepEqual(metadata.normalize(legacy).nation, ['なし']);
});

test('既存の国家未指定カードだけを種類別に整理し、クランの使用条件を保つ', () => {
  const oldUnit = {cardId:'G-TEST/001', cardType:'Gユニット', nation:['なし'], clan:'ロイヤルパラディン'};
  const unit = metadata.migrateExistingNation(oldUnit);
  assert.deepEqual(unit, {...oldUnit, nation:['無国家']});
  assert.equal(metadata.migrateExistingNation(unit), unit);
  assert.ok(metadata.matchesListFilters(unit, {format:'legacy', affiliations:['ロイヤルパラディン']}));
  assert.equal(metadata.matchesListFilters(unit, {affiliations:['ダークステイツ']}), false);
  const premium = clan => deckRules.allowedInDeck(unit, {regulation:'Pスタンダード', clan});
  assert.equal(premium('ロイヤルパラディン'), true);
  assert.equal(premium('シャドウパラディン'), false);

  const affiliated = {...oldUnit, nation:['ストイケイア', 'ブラントゲート']};
  assert.equal(metadata.migrateExistingNation(affiliated), affiliated);
  for (const type of ['ノーマルオーダー', 'トークンセットオーダー', 'マーカー', 'クレスト']) {
    assert.deepEqual(metadata.migrateExistingNation({cardType:type, nation:['無国家']}).nation, ['なし']);
  }
  assert.deepEqual(metadata.migrateExistingNation({cardType:'トークン', nation:[]}).nation, ['無国家']);
  assert.deepEqual(metadata.migrateExistingNation({cardType:'その他'}).nation, ['なし']);
});

test('イマジナリーギフトの種類は明示値を優先し、旧ギフトやVユニットも区別する', () => {
  for (const imaginaryGift of ['フォース', 'アクセル', 'プロテクト']) {
    const registered = metadata.normalize({cardType:'イマジナリーギフト', name:'動作確認', imaginaryGift});
    assert.equal(metadata.markerGift(registered), imaginaryGift);
  }
  assert.equal(metadata.markerGift({cardType:'イマジナリーギフト', name:'フォース', imaginaryGift:'プロテクト'}), 'プロテクト');
  assert.equal(metadata.markerGift({cardType:'イマジナリーギフト（アクセル）'}), 'アクセル');
  const unit = {cardType:'ノーマルユニット', name:'動作確認', imaginaryGift:'フォース'};
  assert.equal(metadata.markerGift(unit), '');
  assert.equal(metadata.gift(unit), 'フォース');
});

test('外部カードの候補にはマーカー系とトークン系、デッキに入れられないカードが含まれる', () => {
  for (const cardType of ['マーカー', 'マーカー（龍樹）', 'トークン', 'トークンユニット', 'トークンセットオーダー', 'イマジナリーギフト（フォース）']) {
    assert.ok(metadata.isAbilityExternalCard({cardType}), cardType);
  }
  for (const effect of ['このカードはデッキに入れられない。', '（これは例示用のカードであり、デッキには入れられない）',
    'このカードを デッキに入れることはできません。']) {
    assert.ok(metadata.isAbilityExternalCard({cardType:'その他', effect}), effect);
  }
  for (const effect of ['Gユニットはメインデッキに入れることができない。', 'このカードはデッキに1枚だけ入れられる。',
    '選んだカードはこのターン中、デッキには入れられない。']) {
    assert.equal(metadata.isAbilityExternalCard({cardType:'ノーマルユニット', effect}), false, effect);
  }
});
