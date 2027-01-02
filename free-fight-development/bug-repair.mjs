import {execFile, spawn} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {copyFile, cp, mkdir, unlink, writeFile} from 'node:fs/promises';
import {join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {repairDirectory, repairWorkspace, readRepairQueue, readRepairJson, readRepairState, recordRepairCheck, writeRepairJson} from './bug-repair-store.mjs';

const exec = promisify(execFile);
const snapshotFile = /\.(?:js|mjs|cjs|html|css|json|md|sql|svg)$/i;
const testPath = /^tests\/[a-z0-9][a-z0-9.-]*\.test\.cjs$/i;
const gamePath = /^(?:(?:VGミッションファイト|VGカードリスト|VGデッキ作成)\/[^/\\]+|(?:VG-playmat|VG-rule|VG-top|game-selection|index)|assets\/card-catalog|free-fight-abilities)\.(?:js|mjs|html|css|json)$/u;

async function prepareSnapshot(base, directory, before) {
  const {stdout} = await exec('git', ['ls-tree', '-r', '-z', '--name-only', base], {cwd:repairWorkspace, maxBuffer:4_000_000});
  const names = stdout.split('\0').filter(file => snapshotFile.test(file));
  const index = join(directory, 'snapshot.index');
  const options = {cwd:repairWorkspace, env:{...process.env, GIT_INDEX_FILE:index}};
  try {
    await exec('git', ['read-tree', base], options);
    const prefix = before.replaceAll('\\', '/') + '/';
    await new Promise((resolve, reject) => {
      const checkout = spawn('git', ['-c', 'core.autocrlf=false', 'checkout-index', '--prefix=' + prefix, '-z', '--stdin'], {
        ...options, stdio:['pipe', 'ignore', 'ignore']
      });
      checkout.once('error', reject);
      checkout.once('close', code => code === 0 ? resolve() : reject(Error('スナップショットの取り出しに失敗しました。')));
      checkout.stdin.on('error', reject);
      checkout.stdin.end(names.join('\0') + '\0');
    });
  } finally {
    await unlink(index).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

async function nextCase(source, matches) {
  const queue = await readRepairQueue();
  if (!queue || Date.now() - queue.syncedAt > 20 * 60_000) return {status:'waiting', message:'開発用サーバーの報告同期を待っています。'};
  for (const report of queue.reports) {
    if (!matches(report)) continue;
    const directory = repairDirectory(report.id);
    try { await mkdir(directory); }
    catch (error) { if (error.code === 'EEXIST') continue; throw error; }
    const state = {id:report.id, status:'investigating', startedAt:Date.now(), source};
    const statePath = join(directory, 'state.json');
    await writeRepairJson(statePath, state);
    try {
      const {stdout} = await exec('git', ['rev-parse', 'HEAD'], {cwd:repairWorkspace});
      state.base = stdout.trim();
      await writeRepairJson(statePath, state);
      const before = join(directory, 'before');
      const after = join(directory, 'after');
      await mkdir(before);
      await prepareSnapshot(state.base, directory, before);
      await cp(before, after, {recursive:true, errorOnExist:true});
      return {status:state.status, report, base:state.base, before, after, result:join(directory, 'result.json')};
    } catch {
      await writeRepairJson(statePath, {...state, status:'needs-review', finishedAt:Date.now(), cause:'検証用のソースを作成できませんでした。'});
      return {status:'needs-review', id:report.id};
    }
  }
  return {status:'empty'};
}

async function caseDiff(directory, ...options) {
  try {
    const {stdout} = await exec('git', ['-c', 'core.quotePath=false', '-c', 'core.autocrlf=false', 'diff', '--no-index', '--no-ext-diff',
      '--no-textconv', '--no-renames', '--no-prefix', ...options, '--', 'before', 'after'], {cwd:directory, maxBuffer:512_000});
    return stdout;
  } catch (error) {
    if (error.code === 1) return error.stdout;
    throw Error('修正差分を作成できませんでした。');
  }
}

async function verifiedScope(directory) {
  const changed = (await caseDiff(directory, '--name-only', '-z')).split('\0').filter(Boolean)
    .map(file => file.replace(/^(?:before|after)\//, ''));
  if (!changed.every(file => testPath.test(file) || gamePath.test(file)) || !changed.some(file => gamePath.test(file))) {
    throw Error('ゲームのコード・データとテストの修正だけを検証できます。');
  }
  const patch = await caseDiff(directory);
  if (/^(?:Binary files |(?:new file|old|new|deleted file) mode 120000)/m.test(patch)) {
    throw Error('画像やシンボリックリンクの変更は確認が必要です。');
  }
  return {changed, patch, hash:createHash('sha256').update(patch).digest('hex')};
}

export async function runRegression(directory, file, testName) {
  const escaped = testName.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&');
  const args = ['--permission', '--allow-fs-read=' + join(directory, '*'), '--test', '--test-isolation=none',
    '--test-reporter=tap', '--test-name-pattern=^' + escaped + '$', relative(directory, file).replaceAll('\\', '/')];
  const env = Object.fromEntries(['PATH', 'SystemRoot', 'WINDIR', 'ELECTRON_RUN_AS_NODE']
    .filter(key => process.env[key]).map(key => [key, process.env[key]]));
  try {
    const {stdout} = await exec(process.execPath, args, {cwd:directory, env, timeout:45_000, maxBuffer:256_000});
    return /^# pass 1\s*$/m.test(stdout) && /^# fail 0\s*$/m.test(stdout) ? 'pass' : 'invalid';
  } catch (error) {
    const output = error.stdout || '';
    return error.code === 1 && /^# fail 1\s*$/m.test(output) && /^# pass 0\s*$/m.test(output) &&
      /^\s+code: ['"]?ERR_ASSERTION['"]?\s*$/m.test(output) ? 'assertion' : 'invalid';
  }
}

export async function verifyCase(id, file, testName) {
  const directory = repairDirectory(id);
  if ((await readRepairState(id))?.status !== 'investigating') throw Error('この報告は調査中ではありません。');
  if (!testPath.test(file || '') || !testName || testName.length > 200 || /[\x00-\x1f]/.test(testName)) {
    throw Error('テストのファイルと完全なテスト名を指定してください。');
  }
  const {hash} = await verifiedScope(directory);
  const before = join(directory, 'before');
  const after = join(directory, 'after');
  const originalTest = join(before, 'tests', 'vg-regression-' + randomUUID() + '.test.cjs');
  await mkdir(join(before, 'tests'), {recursive:true});
  await copyFile(join(after, file), originalTest);
  let reproduction;
  try { reproduction = await runRegression(before, originalTest, testName); }
  finally { await unlink(originalTest); }
  const corrected = await runRegression(after, join(after, file), testName);
  if (reproduction !== 'assertion' || corrected !== 'pass') {
    return {status:'unverified', before:reproduction, after:corrected};
  }
  const verification = {test:file, name:testName, verifiedAt:Date.now()};
  await writeRepairJson(join(directory, 'verification.json'), {...verification, hash});
  return {status:'verified', verification};
}

function resultText(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000) throw Error('調査結果を2,000文字以内で記録してください。');
  return value.trim();
}

export async function finishCase(id) {
  const directory = repairDirectory(id);
  const state = await readRepairState(id);
  if (state?.status !== 'investigating') throw Error('この報告は調査中ではありません。');
  const result = await readRepairJson(join(directory, 'result.json'));
  if (!result || !['fixed', 'needs-review'].includes(result.status)) throw Error('調査結果を指定してください。');
  const recorded = {...state, status:result.status, cause:resultText(result.cause), summary:resultText(result.summary), finishedAt:Date.now()};
  if (result.status === 'fixed') {
    const evidence = await readRepairJson(join(directory, 'verification.json'));
    const {changed, patch, hash} = await verifiedScope(directory);
    if (!evidence || evidence.hash !== hash) throw Error('今の差分をテストしてから保存してください。');
    const {test, name, verifiedAt} = evidence;
    recorded.verification = {test, name, verifiedAt};
    recorded.files = changed;
    if (typeof result.replyDraft === 'string') recorded.replyDraft = result.replyDraft.slice(0, 820);
    await writeFile(join(directory, 'changes.patch'), patch);
  }
  await writeRepairJson(join(directory, 'state.json'), recorded);
  return {id, status:recorded.status};
}

export async function takeRepairCase(source, matches = () => true) {
  const checkedAt = Date.now();
  const result = await nextCase(source, matches);
  await recordRepairCheck(checkedAt, result.status, source);
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, id, file, testName] = process.argv.slice(2);
  try {
    let result;
    if (command === 'next') result = await takeRepairCase();
    else if (command === 'verify') result = await verifyCase(id, file, testName);
    else if (command === 'finish') result = await finishCase(id);
    else throw Error('使用方法: bug-repair.mjs next | verify 報告ID テストファイル テスト名 | finish 報告ID');
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
