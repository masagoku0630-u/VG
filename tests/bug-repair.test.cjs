const assert = require('node:assert/strict');
const {execFile} = require('node:child_process');
const {copyFile, mkdir, mkdtemp, rm, writeFile} = require('node:fs/promises');
const {createServer} = require('node:http');
const {tmpdir} = require('node:os');
const {dirname, join} = require('node:path');
const {pathToFileURL} = require('node:url');
const {promisify} = require('node:util');
const test = require('node:test');

const exec = promisify(execFile);
const root = join(__dirname, '..');
const id = '745a37f1-5045-4b82-84a3-f2ed31ec08a4';
const closedId = '513f1409-5b00-4ffe-8057-8952ca65f606';
const edgeId = '29ee8f0d-d495-4679-9403-88f9e09dbdf8';
const gameFile = 'VGミッションファイト/repair-fixture.js';
const testFile = 'tests/repair-fixture.test.cjs';
const testName = '報告どおりに加算する';
const edgeTestName = '検証用カードのパワーは13000';
const catalogPath = 'VGカードリスト/cards_data.json';

test('報告の同期から回帰テスト、開発用受信箱への差分の配信まで', {timeout:30_000}, async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'vg-repair-test-'));
  t.after(() => rm(workspace, {recursive:true, force:true, maxRetries:3}));
  const sources = [
    'free-fight-development/bug-repair-store.mjs', 'free-fight-development/bug-repair.mjs',
    'free-fight-development/learning-page.mjs', 'free-fight-development/bug-report-view.mjs',
    'free-fight-game.mjs', 'VGミッションファイト/free-fight-janken-rules.js', 'VGミッションファイト/mission-learning.js',
    'free-fight-development/edge-bug-repair.mjs', 'free-fight-development/edge-bug-review.js'
  ];
  for (const file of sources) {
    await mkdir(dirname(join(workspace, file)), {recursive:true});
    await copyFile(join(root, file), join(workspace, file));
  }
  await writeFile(join(workspace, gameFile), 'module.exports = value => value - 1;\n');
  await mkdir(join(workspace, 'VGカードリスト'));
  await mkdir(join(workspace, 'tests'));
  const originalCatalog = JSON.stringify([{cardId:'D-TEST/001', name:'検証用カード', power:'10000'}]);
  await writeFile(join(workspace, catalogPath), originalCatalog);
  await writeFile(join(workspace, 'tests/card-abilities.test.cjs'), [
    "const test = require('node:test');",
    "const assert = require('node:assert/strict');",
    "const catalog = require('../" + catalogPath + "');",
    "test('" + edgeTestName + "', () => assert.equal(catalog.find(card => card.cardId === 'D-TEST/001').power, '13000'));"
  ].join('\n'));
  const git = (...args) => exec('git', args, {cwd:workspace});
  await git('init', '-q');
  await git('add', '--', gameFile, catalogPath, 'tests/card-abilities.test.cjs');
  await git('-c', 'user.name=VG Test', '-c', 'user.email=vg-test@example.test', 'commit', '-qm', 'Fixture');
  const run = async (...args) => JSON.parse((await exec(process.execPath,
    [join(workspace, 'free-fight-development/bug-repair.mjs'), ...args], {cwd:workspace})).stdout);
  const {serveDevelopmentTools, startBugRepairSync} = await import(pathToFileURL(join(workspace, sources[2])));
  const {readRepairQueue, saveRepairQueue} = await import(pathToFileURL(join(workspace, sources[0])));
  const realFetch = globalThis.fetch;
  const savedToken = process.env.VG_LEARNING_HISTORY_TOKEN;
  const report = {id, title:'加算処理の報告', description:'1を足す必要がある', status:'open', receivedAt:1};
  let upstreamReports = [report, {...report, id:closedId, status:'resolved'}];
  let statusUpdates = 0;
  t.after(() => {
    globalThis.fetch = realFetch;
    if (savedToken === undefined) delete process.env.VG_LEARNING_HISTORY_TOKEN;
    else process.env.VG_LEARNING_HISTORY_TOKEN = savedToken;
  });
  process.env.VG_LEARNING_HISTORY_TOKEN = 'a'.repeat(43);
  globalThis.fetch = async (url, options) => {
    const path = new URL(url).pathname;
    if (path === '/free-fight-api/bug-reports') return Response.json({reports:upstreamReports, next:null});
    assert.equal(path, '/free-fight-api/bug-reports/status/' + edgeId);
    const update = JSON.parse(options.body);
    const current = upstreamReports.find(row => row.id === edgeId);
    if (current.status === update.status && current.response === update.response) return Response.json(current);
    if (current.revision !== update.revision) return Response.json({message:'別の画面で更新されました。'}, {status:409});
    Object.assign(current, {status:update.status, response:update.response, revision:current.revision + 1});
    statusUpdates++;
    return Response.json(current);
  };
  t.after(startBugRepairSync());
  await t.waitFor(async () => assert.deepEqual((await readRepairQueue())?.reports.map(row => row.id), [id]));
  const caseInfo = await run('next');
  assert.equal(caseInfo.report.id, id);
  assert.equal(caseInfo.status, 'investigating');
  await mkdir(join(caseInfo.after, 'tests'), {recursive:true});
  await writeFile(join(caseInfo.after, testFile), [
    "const test = require('node:test');",
    "const assert = require('node:assert/strict');",
    "const increment = require('../" + gameFile + "');",
    "test('" + testName + "', () => assert.equal(increment(1), 2));"
  ].join('\n'));
  await writeFile(join(caseInfo.after, gameFile), 'module.exports = value => value + 1;\n');
  assert.equal((await run('verify', id, testFile, testName)).status, 'verified');
  await writeFile(caseInfo.result, JSON.stringify({status:'fixed', cause:'減算していました。', summary:'加算に修正しました。'}));
  assert.deepEqual(await run('finish', id), {id, status:'fixed'});
  assert.equal((await run('next')).status, 'empty');

  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    serveDevelopmentTools(request, response, path, '127.0.0.1').catch(error => {
      response.writeHead(error.status || 500);
      response.end(error.message);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const inbox = 'http://127.0.0.1:' + server.address().port + '/登録・開発/bug-reports';
  const data = await (await realFetch(inbox + '/public')).json();
  assert.equal(data.repairStatus.lastCheck.status, 'empty');
  assert.ok(data.repairStatus.syncedAt >= data.reports[0].receivedAt);
  const repair = data.reports.find(row => row.id === id).repair;
  assert.equal(repair.status, 'fixed');
  assert.equal(repair.cause, '減算していました。');
  assert.equal(repair.verification.name, testName);
  assert.deepEqual(new Set(repair.files), new Set([gameFile, testFile]));
  assert.equal(data.reports.find(row => row.id === id).approvalDraft.status, 'resolved');
  assert.equal(data.reports.find(row => row.id === closedId).approvalDraft, undefined);
  const patchUrl = inbox + '/repair/' + id + '/patch';
  assert.equal((await realFetch(patchUrl, {headers:{'Sec-Fetch-Site':'cross-site'}})).status, 404);
  const patch = await realFetch(patchUrl);
  assert.equal(patch.status, 200);
  const patchFile = join(workspace, 'fixture.patch');
  await writeFile(patchFile, await patch.text());
  await git('apply', '--check', patchFile);

  const edgeReport = {...report, id:edgeId, title:'検証用カード D-TEST/001', description:'パワーが10000になっています。', expected:'13000', revision:0};
  upstreamReports = [...upstreamReports, edgeReport];
  await saveRepairQueue([report, edgeReport]);
  const postEdge = (path, body, headers = {}) => realFetch(inbox + '/repair/edge/' + path, {
    method:'POST', headers:{Origin:new URL(inbox).origin, 'Content-Type':'application/json', ...headers}, body:JSON.stringify(body)
  });
  assert.equal((await postEdge('next', {}, {Origin:'https://other.test'})).status, 404);
  const next = await (await postEdge('next', {})).json();
  assert.equal(next.report.id, edgeId);
  assert.equal(next.before, undefined);
  assert.deepEqual(next.context.tests, [edgeTestName]);
  assert.equal((await (await postEdge('next', {})).json()).status, 'busy');
  const aiReply = 'カードのパワーを13000に修正し、テストで確認しました。';
  const result = await (await postEdge(edgeId, {
    cause:'カードデータの数値が違います。', summary:'パワーを確認しました。',
    replyDraft:aiReply,
    repair:{cardId:'D-TEST/001', field:'power', value:13000, test:edgeTestName}
  })).json();
  assert.deepEqual(result, {id:edgeId, status:'fixed'});
  const edgePatch = await realFetch(inbox + '/repair/' + edgeId + '/patch');
  assert.equal(edgePatch.status, 200);
  assert.match(await edgePatch.text(), /"power":"13000"/);

  const prepared = await (await realFetch(inbox + '/public')).json();
  const draftReport = prepared.reports.find(row => row.id === edgeId);
  assert.equal(draftReport.status, 'open');
  assert.equal(statusUpdates, 0);
  assert.deepEqual(draftReport.approvalDraft, {status:'resolved', response:aiReply + '\n公開サイトへの反映は別途行います。'});
  const approve = (reportId, payload, headers = {}) => realFetch(inbox + '/repair/approve/' + reportId, {
    method:'POST', headers:{Origin:new URL(inbox).origin, 'Content-Type':'application/json', ...headers}, body:JSON.stringify(payload)
  });
  assert.equal((await approve(edgeId, {revision:0}, {Origin:'https://other.test'})).status, 404);
  assert.equal((await approve(closedId, {revision:0})).status, 404);
  assert.equal((await approve(edgeId, {revision:1})).status, 409);
  const approved = await approve(edgeId, {revision:0, response:'クライアントからの別の返信'});
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).response, draftReport.approvalDraft.response);
  assert.equal((await approve(edgeId, {revision:0})).status, 200);
  assert.equal(statusUpdates, 1);
  assert.equal(edgeReport.status, 'resolved');
});
