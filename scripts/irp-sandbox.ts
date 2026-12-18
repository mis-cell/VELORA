import 'dotenv/config';
import { readFileSync, writeFileSync, mkdirSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { sandboxTest } from '../src/server/irpSandbox.ts';

function setting(name: string) {
  const key = 'IRIS_SANDBOX_' + name;
  const value = process.env[key]?.trim();
  if (!value) throw new Error('Set ' + key + ' on the server.');
  return value;
}

async function run() {
  const no = 'TEST' + randomBytes(5).toString('hex').toUpperCase();
  const config = {
    seller: setting('SELLER_GSTIN'), buyer: setting('BUYER_GSTIN'),
    sellerPin: setting('SELLER_PIN'), buyerPin: setting('BUYER_PIN'),
    clientId: setting('CLIENT_ID'), secret: setting('CLIENT_SECRET'),
    user: setting('USERNAME'), password: setting('PASSWORD'),
    publicKey: readFileSync(setting('PUBLIC_KEY_FILE'), 'utf8'),
  };
  const folder = setting('REPORT_DIR');
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const location = relative(realpathSync('.'), realpathSync(folder));
  if (!isAbsolute(location) && location !== '..' && !location.startsWith('..' + sep)) {
    throw new Error('Choose a private report directory outside the VELORA project.');
  }
  const filename = join(folder, no + '.json');
  console.log('IRIS sandbox only. Synthetic document', no);
  const result = await sandboxTest(config, no);
  writeFileSync(filename, JSON.stringify(result, null, 2), { flag: 'wx', mode: 0o600 });
  console.log('Sandbox response saved:', filename, 'Never use this IRN on a live invoice.');
}
run().catch(error => {
  const message = error instanceof Error ? error.message : '';
  // Transport and decoding errors can include credentials or raw response bodies.
  console.error(/^(Set IRIS_SANDBOX_|Choose a private|IRIS sandbox (HTTP|rejected)|Incomplete IRIS)/.test(message)
    ? message : 'Sandbox test failed. Check test GSTINs, PINs, PEM key, connectivity and report permissions. Check IRIS before retrying.');
  process.exitCode = 1;
});
