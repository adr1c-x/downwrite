import { existsSync } from 'node:fs';
import { resolve, delimiter } from 'node:path';
import { spawn } from 'node:child_process';

const env = { ...process.env };
const localCargo = resolve('.toolchains/cargo');
if (existsSync(resolve(localCargo, 'bin/cargo'))) {
  env.CARGO_HOME = localCargo;
  env.RUSTUP_HOME = resolve('.toolchains/rustup');
  env.PATH = `${resolve(localCargo, 'bin')}${delimiter}${env.PATH}`;
}
// Run the CLI's JS entry with Node rather than the .bin shim: Windows shims are
// .cmd files, which Node refuses to spawn without a shell.
const cli = resolve('node_modules/@tauri-apps/cli/tauri.js');
const child = spawn(process.execPath, [cli, ...process.argv.slice(2)], { stdio: 'inherit', env });
child.on('exit', code => process.exit(code ?? 1));
