// npm run prices:setup    keeps the secret key on this computer and has Windows update the prices every day
// npm run prices:stop     removes the tasks
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { CHAINS } from './chains.ts';
import { LISTS_TASK } from './lists.ts';
import { savedBranches, SUPABASE_URL } from './save.ts';

const TASK = 'Prismart prices';
const root = join(import.meta.dirname, '..', '..', '..');
const envFile = join(root, '.env.local');

/** Inside single quotes PowerShell changes nothing but a quote. */
const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

function powershell(script: string): void {
  const run = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `$ErrorActionPreference = 'Stop'; ${script}`], { stdio: 'inherit' });
  if (run.status !== 0) throw new Error('Windows did not accept the change. Nothing is scheduled.');
}

/** Reads a line without showing it. */
function ask(question: string): Promise<string> {
  process.stdout.write(question);
  const silent = new Writable({ write: (_, __, done) => done() });
  const lines = createInterface({ input: process.stdin, output: silent, terminal: true });
  return new Promise((resolve) => lines.question('', (line) => { lines.close(); console.log(); resolve(line.trim()); }));
}

async function main(): Promise<void> {
  if (process.platform !== 'win32') throw new Error('The daily task is made for Windows.');
  if (process.argv.includes('--stop')) {
    powershell(`Get-ScheduledTask | Where-Object TaskName -in ${quoted(TASK)}, ${quoted(LISTS_TASK)} | Unregister-ScheduledTask -Confirm:$false`);
    console.log('The daily update is off. The key is still in .env.local.');
    return;
  }

  const env = existsSync(envFile) ? await readFile(envFile, 'utf8') : '';
  let key = /^SUPABASE_SECRET_KEY=(.+)$/m.exec(env)?.[1]?.trim() ?? '';
  if (!key) {
    key = await ask('Supabase secret key (starts with sb_secret_, it will not be shown): ');
    if (!key.startsWith('sb_secret_')) throw new Error('That is not a secret key. Look under Project Settings, API Keys, Secret keys.');
  }
  await savedBranches(SUPABASE_URL, key, CHAINS[0]!); // fails here rather than tomorrow morning
  if (!env.includes('SUPABASE_SECRET_KEY=')) {
    await writeFile(envFile, `${env}${env && !env.endsWith('\n') ? '\n' : ''}SUPABASE_SECRET_KEY=${key}\n`, { mode: 0o600 });
    await chmod(envFile, 0o600);
  }

  const action = (command: string) => {
    const encoded = Buffer.from(`& ${quoted(process.execPath)} ${command}`, 'utf16le').toString('base64');
    return `New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -WindowStyle Hidden -EncodedCommand ${encoded}' -WorkingDirectory ${quoted(root)}`;
  };
  powershell([
    `$action = ${action('--env-file=.env.local packages/prices/src/cli.ts --save')}`,
    `$times = @((New-ScheduledTaskTrigger -Daily -At '08:30'), (New-ScheduledTaskTrigger -Daily -At '20:30'))`,
    `$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)`,
    `Register-ScheduledTask -TaskName ${quoted(TASK)} -Action $action -Trigger $times -Settings $settings -Description 'Reads the supermarket price files and saves them for Prismart' -Force | Out-Null`,
    `$look = ${action('packages/prices/src/lists.ts --scheduled')}`,
    `$hourly = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(7) -RepetitionInterval (New-TimeSpan -Hours 1)`,
    `Register-ScheduledTask -TaskName ${quoted(LISTS_TASK)} -Action $look -Trigger $hourly -Settings $settings -Description 'Looks for the branch lists of Rami Levy and Osher Ad for Prismart, until both are found' -Force | Out-Null`,
    `Start-ScheduledTask -TaskName ${quoted(TASK)}`,
  ].join('; '));
  console.log('Done. The prices are updated every day at 08:30 and 20:30, and a first run has started.');
  console.log('Every hour it also looks for the branch lists of Rami Levy and Osher Ad, until both are found.');
  console.log('In about five minutes data/report.txt says what it found.');
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
