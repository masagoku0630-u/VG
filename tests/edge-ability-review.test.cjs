const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {runInNewContext} = require('node:vm');
const test = require('node:test');
const compiler = require('../VGミッションファイト/mission-text-compiler.js');
const blocks = require('../VGミッションファイト/ability-blocks.js');

const script = readFileSync(resolve(__dirname, '../free-fight-development/edge-ability-review.js'), 'utf8');

test('未処理能力を重複なく選び、原文の数値やサークルを変えた案を承認待ちにしない', async () => {
  const original = '【起】【(V)】:あなたはカードを1枚引く。';
  const same = '【起】【(V)】:山札から1枚引く。';
  const catalog = [
    {cardId:'TEST/01', name:'既存の処理', effect:same},
    {cardId:'TEST/02', name:'新規の処理', effect:original},
    {cardId:'TEST/03', name:'同じ能力', effect:original}
  ];
  const saved = new Map();
  const examples = readFileSync(resolve(__dirname, '../VGミッションファイト/ability-ai-examples.js'), 'utf8');
  const review = runInNewContext(examples + '\n' + script + '\nEdgeAbilityReview', {
    document:{querySelector:() => ({})}, MissionTextCompiler:compiler,
    AbilityBlocks:{...blocks, load:async () => {}, snapshot:() => new Map()},
    AbilityVocabulary:{all:() => [], aiTerms:() => []},
    BrowserData:{request:async (_db, _store, operation) => operation({
      getAll:() => [...saved.values()], put:row => saved.set(row.text, row)
    })},
    setTimeout, fetch:async url => Response.json(url.endsWith('cards_data.json') ? catalog : [])
  });
  const context = await review.collect(20);
  assert.deepEqual(Array.from(context.candidates, row => row.cardId), ['TEST/02']);
  const [candidate] = context.candidates;
  assert.equal(await review.handle(candidate, context, async () => ({execution:'【起】【(V)】:山札から2枚引く。'})), false);
  assert.equal(await review.handle(candidate, context, async () => ({execution:'【起】【(R)】:山札から1枚引く。'})), false);
  assert.equal(await review.handle(candidate, context, async () => ({execution:same})), true);
  assert.equal(saved.get(original).execution, same);
  assert.equal((await review.collect(20)).candidates.length, 0);

  const programmed = JSON.stringify(compiler.compile(same, new Map()));
  const audited = await review.inventory({verified:[['TEST/01', same, programmed]]});
  assert.deepEqual(Array.from(audited, card => card.abilities[0].status), ['verified', 'pending', 'pending']);
  assert.equal((await review.inventory({verified:[['TEST/01', same, 'previous version']]}))[0].abilities[0].status, 'implemented');
  saved.clear();
  assert.equal((await review.inventory({verified:[]}))[1].abilities[0].status, 'missing');

  const knownAnswers = runInNewContext(examples + '\nAbilityAIExamples');
  const outputs = [0, 1, 6, 12].map(index => knownAnswers[index]);
  const benchmark = await review.benchmark(async () => ({execution:outputs.shift()}));
  assert.deepEqual(Array.from(benchmark, row => row.passed), [true, true, true, true]);
});
