import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, closeSync, mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const evidence = join(root, 'evidence', 'm8');
const status = join(evidence, 'local-sustained-status.log');
const origin = 'http://127.0.0.1:3201';
const trials = [
  { name: 'local-25x4-30m', rooms: 25, players: 4, minutes: 30 },
  { name: 'local-50x2-30m', rooms: 50, players: 2, minutes: 30 },
  { name: 'local-50x2-4h-churn', rooms: 50, players: 2, minutes: 240, churn: true },
];
const options = process.argv.slice(2);
const allowBattery = options.includes('--allow-battery');
const requested = options.filter(option => option !== '--allow-battery');
if (requested.some(name => !trials.some(trial => trial.name === name))) {
  throw new Error('Specify only names from the local load matrix');
}
mkdirSync(evidence, { recursive: true });

function record(message) {
  const line = `${new Date().toISOString()} ${message}\n`;
  appendFileSync(status, line);
  process.stdout.write(line);
}

async function waitForAcPower() {
  if (process.platform !== 'win32' || allowBattery) return;
  let waiting = false;
  while (!stopped) {
    const power = execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus'],
    { encoding: 'utf8', timeout: 10_000, windowsHide: true }).trim();
    if (power === 'Online') {
      if (waiting) record('AC power detected');
      return;
    }
    if (!waiting) record('Waiting for AC power before the four-hour soak');
    waiting = true;
    await sleep(15_000);
  }
}

function launch(args, env, stdout, stderr) {
  const out = openSync(join(evidence, stdout), 'wx');
  try {
    const err = openSync(join(evidence, stderr), 'wx');
    try {
      const child = spawn(process.execPath, args, {
        cwd: root, env, stdio: ['ignore', out, err], windowsHide: true,
      });
      const done = new Promise(resolve => {
        child.once('error', () => resolve(1));
        child.once('close', code => resolve(code ?? 1));
      });
      return { child, done };
    } finally {
      closeSync(err);
    }
  } finally {
    closeSync(out);
  }
}

let stopped = false;
let target;
let generator;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopped = true;
    generator?.child.kill();
    target?.child.kill();
  });
}

const runId = new Date().toISOString().replaceAll(/[:.]/g, '-');
for (const trial of trials.filter(trial => !requested.length || requested.includes(trial.name))) {
  if (stopped) break;
  const prefix = `${trial.name}-${runId}`;
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: '3201',
    KABBO_BIND: '127.0.0.1',
    KABBO_ALLOWED_ORIGINS: origin,
    KABBO_LOAD_URL: origin,
    KABBO_OPERATOR_TOKEN: randomBytes(32).toString('hex'),
  };
  try {
    if (trial.churn) await waitForAcPower();
    if (stopped) break;
    record(`Starting ${prefix}`);
    target = launch(['--import', 'tsx', 'server/src/cli.ts', '--isolated-load'],
      env, `${prefix}.server.log`, `${prefix}.server-error.log`);
    const ready = await Promise.race([
      target.done.then(() => false),
      (async () => {
        for (let attempt = 0; attempt < 40 && !stopped; attempt++) {
          try {
            const response = await fetch(origin + '/ops/metrics', {
              signal: AbortSignal.timeout(500),
              headers: { Authorization: 'Bearer ' + env.KABBO_OPERATOR_TOKEN },
            });
            if (response.ok && (await response.json()).loadMode === true) return true;
          } catch {
            // The isolated target is still starting.
          }
          await sleep(250);
        }
        return false;
      })(),
    ]);
    if (!ready || stopped) throw new Error('Isolated target did not become ready');
    const { rooms, players, minutes, churn } = trial;
    generator = launch(['--import', 'tsx', 'tests/load/run.ts', `--rooms=${rooms}`,
      `--players=${players}`, `--minutes=${minutes}`, ...(churn ? ['--churn'] : [])],
    env, `${prefix}.json`, `${prefix}.progress.log`);
    const code = await generator.done;
    record(`Finished ${prefix} with exit code ${code}`);
    if (code !== 0) process.exitCode = 1;
  } catch (error) {
    record(`Failed ${prefix}: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (target) {
      if (target.child.exitCode === null) target.child.kill();
      await target.done;
    }
    target = undefined;
    generator = undefined;
  }
}
if (stopped) process.exitCode = 1;
