// Checks that `Yayavar --mcp` answers like the C# server: runs the sessions in tests/mcp one request at
// a time, with fixture themes beside a copy of each program.
// node tools/mcp-parity.js <Yayavar program> [--reference=<C# Yayavar.exe>] [--update]
// The replies must match the golden ones in tests/mcp/golden and, with --reference (the C# server is
// Windows only), the C# server's. --update writes the golden replies instead. A session with
// "golden": false reads content that changes, so it has none.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const themes = require('../tests/mcp/themes.js');

const CASES = path.resolve(__dirname, '..', 'tests', 'mcp');
const GOLDEN = path.join(CASES, 'golden');
const SERVER_INFO = 'io.modelcontextprotocol/serverInfo';
const SUBSCRIPTION = 'io.modelcontextprotocol/subscriptionId';
const STATELESS_META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
};
const TIMEOUT_MS = 30000;
const BANDS = ['brahma', 'dawn', 'day', 'dusk', 'night'];
// What a server says about a hold on this platform, on mains and on battery.
const HELD_NOTES = process.platform === 'win32'
  ? [
    'Only the system is held: the screen can still turn off and lock. '
      + 'Closing the lid or pressing the power button still sleeps the laptop.',
    'On battery: Windows drops this request a few minutes after the sleep timeout, '
      + 'so the laptop can still sleep. Closing the lid or pressing the power button also sleeps it.',
  ]
  : [
    'Only the system is held: the screen can still turn off and lock. '
      + 'Closing the lid or pressing the power button still sleeps the computer.',
    'On battery: idle sleep is held off, but closing the lid, pressing the power button '
      + 'or a low battery still sleeps the computer.',
  ];

function start(program) {
  const child = spawn(program, ['--mcp'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = [];
  let partial = '';
  let ended = false;
  let log = '';
  let wake = () => {};
  child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    const parts = (partial + chunk).split('\n');
    partial = parts.pop();
    lines.push(...parts);
    wake();
  });
  child.stdout.on('end', () => {
    ended = true;
    wake();
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (text) => {
    log = (log + text).slice(-4000);
  });
  const exited = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });

  return {
    send(message) {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    },
    /** The next message, or null at the end of output. */
    async receive() {
      if (!lines.length && !ended) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('no reply in time')), TIMEOUT_MS);
          wake = () => {
            if (!lines.length && !ended) return;
            clearTimeout(timer);
            resolve();
          };
        });
      }
      return lines.length ? JSON.parse(lines.shift()) : null;
    },
    async finish() {
      child.stdin.end();
      const rest = [];
      for (let message = await this.receive(); message; message = await this.receive()) rest.push(message);
      assert.strictEqual(await exited, 0, 'exit code');
      return rest;
    },
    kill: () => child.kill(),
    log: () => log,
  };
}

function request(step, stateless) {
  const method = step.call ? 'tools/call' : step.request;
  let params = step.call ? { name: step.call, arguments: step.args } : step.params;
  const meta = step.meta || (stateless && STATELESS_META);
  if (meta) params = { ...params, _meta: meta };
  return { method, params };
}

function canonical(value, indent) {
  return JSON.stringify(value, (_, v) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
    : v), indent);
}

// The fixture's long texts start with "long:"; only their length and end matter.
function shorten(value) {
  if (typeof value === 'string') {
    return value.startsWith('long:') ? `long: ${value.length} units ending ${value.slice(-2)}` : value;
  }
  if (Array.isArray(value)) return value.map(shorten);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, shorten(v)]));
  }
  return value;
}

// Hides what depends on the machine or the moment.
function normaliseStatus(status) {
  assert.strictEqual(typeof status.onBattery, 'boolean');
  status.onBattery = '<boolean>';
  delete status.batteryPercent;
  if (status.until !== undefined) {
    assert.match(status.until, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
    status.until = '<time>';
  }
  if (status.awake && HELD_NOTES.includes(status.note)) status.note = '<held>';
}

function normalise(message, step) {
  // The wording of protocol errors differs between the SDK and the C# server, and only the SDK adds
  // a parsing detail.
  if (message.error) {
    delete message.error.message;
    if (message.error.data?.detail !== undefined) delete message.error.data;
  }
  const result = message.result;
  if (!result) return message;
  if (result.serverInfo) result.serverInfo.version = '<version>';
  const meta = result._meta;
  if (meta && meta[SERVER_INFO]) {
    // Only the SDK names the server when it ends a subscription.
    if (SUBSCRIPTION in meta) delete meta[SERVER_INFO];
    else meta[SERVER_INFO].version = '<version>';
  }
  if (result.content && !result.isError) {
    const output = JSON.parse(result.content[0].text);
    if (result.structuredContent !== undefined) {
      assert.deepStrictEqual(result.structuredContent, output, 'structuredContent differs from the text');
      result.structuredContent = '<as text>';
    }
    if ('awake' in output) normaliseStatus(output);
    result.content[0].text = step.shape === 'verse'
      ? { fields: Object.keys(output).sort(), timeOfDay: BANDS.includes(output.mood) }
      : shorten(output);
  }
  return message;
}

function label(step) {
  const { method, params } = request(step, false);
  const text = `${method} ${JSON.stringify(params ?? {})}`;
  return text.length > 100 ? `${text.slice(0, 100)}…` : text;
}

async function converse(program, session) {
  const server = start(program);
  const transcript = [];
  let id = 0;
  try {
    for (const step of session.steps) {
      if (step.notify) {
        const params = session.stateless ? { ...step.params, _meta: STATELESS_META } : step.params;
        server.send({ jsonrpc: '2.0', method: step.notify, params });
        continue;
      }
      const times = step.times || 1;
      let replies = [];
      for (let i = 0; i < times; i += 1) {
        if (!step.id) id += 1;
        const message = { jsonrpc: '2.0', id: step.id || id, ...request(step, session.stateless) };
        server.send(message);
        for (let done = false; !done;) {
          const reply = await server.receive();
          assert(reply, `the server stopped at ${label(step)}`);
          done = step.awaits === 'notification' ? 'method' in reply : reply.id === message.id;
          if (times > 1) reply.id = '*';
          replies.push(normalise(reply, step));
        }
      }
      // Repeated requests show each distinct reply once, in a stable order.
      if (times > 1) {
        const distinct = new Map(replies.map((reply) => [canonical(reply), reply]));
        replies = [...distinct.keys()].sort().map((key) => distinct.get(key));
      }
      transcript.push({ sent: label(step), replies });
    }
    const rest = await server.finish();
    transcript.push({ sent: 'end of input', replies: rest.map((reply) => normalise(reply, {})) });
    return transcript;
  } catch (error) {
    server.kill();
    error.message += `\n--- server log ---\n${server.log()}`;
    throw error;
  }
}

function matches(name, source, expected, actual) {
  for (let i = 0; i < Math.max(expected.length, actual.length); i += 1) {
    try {
      assert.deepStrictEqual(actual[i], expected[i]);
    } catch (error) {
      console.error(`FAIL ${name} (${source}): ${(actual[i] || expected[i]).sent}\n${error.message}`);
      return false;
    }
  }
  console.log(`same ${name} (${source})`);
  return true;
}

function matchesGolden(name, actual) {
  const file = path.join(GOLDEN, `${name}.json`);
  if (!fs.existsSync(file)) {
    console.error(`FAIL ${name}: no golden replies; this program's are:\n${canonical(actual, 1)}`);
    return false;
  }
  return matches(name, 'golden', JSON.parse(fs.readFileSync(file, 'utf8')), JSON.parse(canonical(actual)));
}

// The program reads web/themes beside itself, so a copy gets the fixture.
function withTheme(folder, program, theme) {
  const target = path.join(folder, path.basename(program));
  fs.mkdirSync(folder, { recursive: true });
  fs.copyFileSync(program, target);
  for (const [file, content] of Object.entries(themes[theme])) {
    const destination = path.join(folder, 'web', 'themes', file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, typeof content === 'string' ? content : JSON.stringify(content));
  }
  return target;
}

async function main() {
  const args = process.argv.slice(2);
  const program = args.find((arg) => !arg.startsWith('--'));
  const reference = args.find((arg) => arg.startsWith('--reference='))?.slice('--reference='.length);
  const update = args.includes('--update');
  if (!program) {
    console.error('usage: node tools/mcp-parity.js <Yayavar program> [--reference=<C# Yayavar.exe>] [--update]');
    process.exit(2);
  }

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yayavar-parity-'));
  let failed = false;
  try {
    for (const file of fs.readdirSync(CASES).filter((name) => name.endsWith('.json')).sort()) {
      const name = path.basename(file, '.json');
      const session = JSON.parse(fs.readFileSync(path.join(CASES, file), 'utf8'));
      if (session.platforms && !session.platforms.includes(process.platform)) {
        console.log(`skip ${name} (not on ${process.platform})`);
        continue;
      }
      // "live" sessions read the real content each program ships with.
      const theme = session.theme || 'hills';
      const run = (binary, side) => converse(theme === 'live'
        ? path.resolve(binary)
        : withTheme(path.join(temp, side, theme), binary, theme), session);
      const actual = await run(program, 'server');
      if (session.golden === false) {
        console.log(`ran  ${name}`);
      } else if (update) {
        fs.mkdirSync(GOLDEN, { recursive: true });
        fs.writeFileSync(path.join(GOLDEN, file), `${canonical(actual, 1)}\n`);
        console.log(`wrote ${name}`);
      } else if (!matchesGolden(name, actual)) {
        failed = true;
      }
      if (reference && !matches(name, 'C# server', await run(reference, 'reference'), actual)) failed = true;
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  }
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
