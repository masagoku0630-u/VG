import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, readFile, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {readRepairJson, repairRoot, repairWorkspace, writeRepairJson} from './bug-repair-store.mjs';

const folder = 'VGミッションファイト/';
const catalog = 'VGカードリスト/cards_data.json';
const output = join(repairRoot, 'ability-audit.json');
const inputs = [catalog, 'VGカードリスト/card-metadata.js', 'free-fight-abilities.mjs',
  'VGデッキ作成/VG-registered-recipes.json', 'VGデッキ作成/VG-trial-decks.json', 'VGデッキ作成/VG-Deck-rules.js',
  ...['ability-blocks.json', 'ability-blocks.js', 'ability-vocabulary.js', 'ability-vocabulary-data.js',
    'ability-terms.js', 'ability-terms.json', 'mission-battle.js', 'mission-skill-engine.js',
    'mission-text-compiler.js', 'mission-text-runtime.js', 'mission-events.js', 'mission-ai.js'].map(name => folder + name),
  'tests/card-abilities.test.cjs', 'tests/recipe-fights.test.cjs'];
const read = file => readFile(join(repairWorkspace, file));
const exec = promisify(execFile);
let pending;
let failedAt = 0;

async function fingerprint() {
  const hash = createHash('sha256');
  for (const file of inputs) hash.update(file).update(await read(file));
  return hash.digest('hex');
}

export async function readAbilityAudit() {
  const audit = await readRepairJson(output);
  const status = {running:!!pending, failedAt};
  if (!audit) return {status:'missing', verified:[], ...status};
  if (audit.fingerprint !== await fingerprint()) return {status:'stale', checkedAt:audit.checkedAt, verified:[], ...status};
  const {fingerprint:_, ...result} = audit;
  return {status:'ready', ...result, ...status};
}

export function startAbilityAudit() {
  if (pending) return;
  failedAt = 0;
  pending = exec(process.execPath, [fileURLToPath(import.meta.url)], {cwd:repairWorkspace, timeout:15 * 60_000, windowsHide:true})
    .catch(error => {
      failedAt = Date.now();
      console.error('カード能力の動作検証に失敗しました。', error.stderr || error.message);
    }).finally(() => { pending = undefined; });
}

async function runSuite(file, env, pattern) {
  const args = ['--test', '--test-reporter=tap'];
  if (pattern) args.push('--test-name-pattern=' + pattern);
  try {
    const {stdout} = await exec(process.execPath, [...args, file], {env, cwd:repairWorkspace, timeout:240_000, maxBuffer:2_000_000});
    return {passed:true, stdout};
  } catch (error) { return {passed:false, stdout:error.stdout || ''}; }
}

const escape = text => text.replace(/[.*+?^{}$()|[\]\\]/g, '\\$&');
const testNames = (result, pattern) => [...result.stdout.matchAll(pattern)].map(match => match[1].trim());
const passCount = result => Number(/^# pass (\d+)/m.exec(result.stdout)?.[1]) || 0;

async function buildAudit() {
  await mkdir(repairRoot, {recursive:true});
  const temporary = await mkdtemp(join(repairRoot, 'audit-'));
  try {
    const version = await fingerprint();
    const focusedPath = join(temporary, 'focused.json');
    const recipePath = join(temporary, 'recipes.json');
    const trialPath = join(temporary, 'trials.json');
    const focusedEnv = {...process.env, RECIPE_TEST_COVERAGE_FOCUSED:focusedPath};
    const allFocused = await runSuite('tests/card-abilities.test.cjs', focusedEnv);
    const failed = testNames(allFocused, /^not ok \d+ - (.+)$/gm);
    const passed = testNames(allFocused, /^ok \d+ - (.+)$/gm);
    const focused = !allFocused.passed && passed.length ? await runSuite('tests/card-abilities.test.cjs', focusedEnv,
      '^(?:' + passed.map(escape).join('|') + ')$') : allFocused;
    const recipes = await runSuite('tests/recipe-fights.test.cjs', {...process.env, RECIPE_TEST_COVERAGE:recipePath,
      RECIPE_TEST_SEEDS:'1'}, '^登録済みの全再現デッキでライド');
    const trials = await runSuite('tests/recipe-fights.test.cjs', {...process.env, TRIAL_TEST_COVERAGE:trialPath,
      TRIAL_TEST_SEEDS:'1'}, '^登録済みの構築済みデッキでライド');
    const covered = new Set([
      ...(focused.passed ? await readRepairJson(focusedPath) || [] : []),
      ...(recipes.passed ? (await readRepairJson(recipePath))?.resolved || [] : []),
      ...(trials.passed ? (await readRepairJson(trialPath))?.resolved || [] : [])
    ]);
    if (version !== await fingerprint()) throw Error('テスト中にカードやエンジンが更新されました。再検査してください。');
    const require = createRequire(import.meta.url);
    const compiler = require('../' + folder + 'mission-text-compiler.js');
    const cards = JSON.parse(await read(catalog));
    const registrations = new Map(JSON.parse(await read(folder + 'ability-blocks.json')).map(row => [row.text, row]));
    const verified = [];
    const seen = new Set();
    const cardIds = new Set([...covered].map(key => key.split('|', 1)[0]));
    for (const card of cards) {
      if (!cardIds.has(card.cardId)) continue;
      const groups = Map.groupBy(compiler.compile(card.effect, registrations), program => program.text);
      for (const [text, programs] of groups) {
        if (programs.every(program => program.ok && covered.has([card.cardId, program.event, text].join('|')))) {
          verified.push([card.cardId, text, JSON.stringify(programs)]);
          seen.add(card.cardId);
        }
      }
    }
    const result = {fingerprint:version, checkedAt:Date.now(), verified, cards:seen.size,
      tests:{focused:focused.passed ? passCount(focused) : 0, failed, recipes:recipes.passed, trials:trials.passed}};
    await writeRepairJson(output, result);
    console.log(JSON.stringify({abilities:verified.length, cards:result.cards, ...result.tests}));
  } finally { await rm(temporary, {recursive:true, force:true}); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildAudit();
