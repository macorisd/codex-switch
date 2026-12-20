'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { createQuery } = require('../windows-process');

function fixture(t, results = [{ status: 0, stdout: '134000000000000001\n' }]) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'codex native identity '));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const systemRoot = path.join(root, 'Windows'), directory = path.join(root, 'cache');
  const compiler = path.join(systemRoot, 'Microsoft.NET/Framework/v4.0.30319/csc.exe');
  fs.mkdirSync(path.dirname(compiler), { recursive: true }); fs.writeFileSync(compiler, 'fixture');
  const calls = [];
  let now = 1, buildFailure, winningFile;
  const query = createQuery({ directory, systemRoot, now: () => now, run(command, args, options) {
    calls.push({ command, args, options });
    if (command === compiler) {
      if (buildFailure) return buildFailure;
      const output = args.find(arg => arg.startsWith('/out:')).slice(5);
      fs.writeFileSync(output, 'compiled');
      if (winningFile) fs.writeFileSync(path.join(path.dirname(output), 'process-identity.exe'), winningFile);
      return { status: 0 };
    }
    assert(!/powershell|python/i.test(command));
    return results.shift() || { status: 0, stdout: '134000000000000001\n' };
  } });
  return { root, compiler, query, calls, setTime: value => { now = value; },
    failBuild: value => { buildFailure = value; }, winner: value => { winningFile = value; } };
}

test('native query retries transient startup timeouts without losing FILETIME precision, then reuses the helper', t => {
  const f = fixture(t, [{ status: null, error: { code: 'ETIMEDOUT' } }, { status: 75 },
    { status: 0, stdout: '134000000000000001\r\n' }]);
  assert.equal(f.query(42), '134000000000000001');
  assert.equal(f.calls.length, 4); assert.equal(f.calls[0].command, f.compiler);
  for (const call of f.calls.slice(1)) {
    assert.deepEqual(call.args, ['42']); assert.equal(call.options.timeout, 3000); assert(call.options.windowsHide);
  }
  assert.equal(f.query(42), '134000000000000001');
  assert.equal(f.calls.filter(c => c.command === f.compiler).length, 1);
});

test('exhausted transient retries, invalid output and permanent access/exit errors never confirm identity', t => {
  const f = fixture(t, Array(3).fill({ status: null, error: { code: 'ETIMEDOUT' } }));
  assert.equal(f.query(42), null); assert.equal(f.calls.length, 4, 'bounded to three query attempts');
  const denied = fixture(t, [{ status: 2 }]); assert.equal(denied.query(42), null); assert.equal(denied.calls.length, 2);
  for (const value of ['', '0', '-1', '134000000000000001\nPRIVATE', '18446744073709551616', '1e10']) {
    const invalid = fixture(t, [{ status: 0, stdout: value }]); assert.equal(invalid.query(42), null);
  }
  const invalidPid = fixture(t);
  for (const pid of [0, -1, NaN, 1.5, '42', 0x100000000]) assert.equal(invalidPid.query(pid), null);
  assert.equal(invalidPid.calls.length, 0);
});

test('compiler failure has a bounded cooldown and a missing cache regenerates automatically', t => {
  const f = fixture(t);
  f.failBuild({ status: null, error: { code: 'ETIMEDOUT' } });
  assert.equal(f.query(42), null); assert.equal(f.query(42), null); assert.equal(f.calls.length, 1);
  f.setTime(60002); f.failBuild(null);
  assert(f.query(42));
  const exe = f.calls.at(-1).command; fs.unlinkSync(exe);
  assert(f.query(42)); assert.equal(f.calls.filter(c => c.command === f.compiler).length, 3);
});

test('simultaneous cold-cache builders preserve the first complete helper', t => {
  const f = fixture(t); f.winner('another complete helper');
  assert(f.query(42)); assert.equal(fs.readFileSync(f.calls.at(-1).command, 'utf8'), 'another complete helper');
  assert.deepEqual(fs.readdirSync(path.dirname(f.calls.at(-1).command)), ['process-identity.exe']);
});

test('cold native helper matches Python OS identity and survives missing cache and removed extension without Python',
  { skip: process.platform !== 'win32' }, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'codex native deployed '));
    t.after(() => fs.rmSync(root, { force: true, recursive: true }));
    const extension = path.join(root, 'extension'), retained = path.join(root, 'retained');
    for (const directory of [extension, retained]) {
      fs.mkdirSync(directory);
      for (const name of ['windows-process.js', 'recovery.js']) fs.copyFileSync(path.join(__dirname, '..', name), path.join(directory, name));
    }
    fs.rmSync(extension, { recursive: true });
    const commands = [];
    const query = require(path.join(retained, 'windows-process')).createQuery({ directory: path.join(root, 'cache'),
      run: (command, args, options) => { commands.push(command); return spawnSync(command, args, options); } });
    const started = query(process.pid); assert.match(started || '', /^[1-9][0-9]+$/);
    assert.equal(require(path.join(retained, 'recovery')).identity(process.pid), started);
    const native = spawnSync('python', ['-S', '-c',
      'import sys;sys.path.insert(0,sys.argv[1]);from window_launcher import process_identity;print(process_identity(int(sys.argv[2])))',
      path.join(__dirname, '../backend'), String(process.pid)], { encoding: 'utf8', windowsHide: true });
    assert.equal(native.status, 0); assert.equal(native.stdout.trim(), started, 'same PID creation identity across Node and Python');
    const helper = commands.at(-1); fs.unlinkSync(helper);
    assert.equal(query(process.pid), started, 'cold-cache regeneration after extension removal');
    assert(commands.every(command => !/powershell|python/i.test(command)));
    const child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { windowsHide: true });
    t.after(() => child.kill()); await once(child, 'spawn');
    assert(query(child.pid)); const closed = once(child, 'close'); child.kill(); await closed;
    assert.equal(query(child.pid), null, 'exited PID cannot confirm a client');
  });
