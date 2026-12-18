import { constants, createCipheriv, createDecipheriv, publicEncrypt, randomBytes } from 'node:crypto';
import { buildInvoice } from './irpInvoice.ts';

const sandbox = 'https://api.sandbox.core.irisirp.com';
export interface SandboxConfig {
  clientId: string; secret: string; user: string; password: string; publicKey: string;
  seller: string; buyer: string; sellerPin: string; buyerPin: string;
}

// IRIS core API wire format. These primitives are only for the IRP protocol.
function decrypt(key: Buffer, encoded: string) {
  const cipher = createDecipheriv('aes-256-ecb', key, null);
  return Buffer.concat([cipher.update(Buffer.from(encoded, 'base64')), cipher.final()]);
}

export function specimen(config: SandboxConfig, no: string) {
  const state = config.buyer.slice(0,2);
  const local = state === config.seller.slice(0,2);
  const result = buildInvoice({
    seller_name: 'Sandbox Test Mill', seller_address: 'Test Mill Road', seller_city: 'Test City',
    seller_gstin: config.seller, party_gstin: config.buyer, party_state_code: state,
    party_name: 'Sandbox Test Buyer', party_address: 'Test Market Road', party_city: 'Test City',
    sale_channel: 'Domestic', status: 'Posted', document_number: no,
    invoice_date: new Date(Date.now()+19800000).toISOString().slice(0,10),
    quality_name: 'Test jute bags', hsn_code: '63051040', billed_qty_mt: 1,
    taxable_value_inr: 10000, cgst_inr: local ? 250 : 0, sgst_inr: local ? 250 : 0,
    igst_inr: local ? 0 : 500, cgst_pct: local ? 2.5 : 0, sgst_pct: local ? 2.5 : 0,
    igst_pct: local ? 0 : 5, total_invoice_inr: 10500,
  }, { seller: config.sellerPin, buyer: config.buyerPin });
  if (!result.invoice) throw new Error(result.issues.join(' '));
  return result.invoice;
}

// No URL override, database connection or live document input in this harness.
export async function sandboxTest(config: SandboxConfig, no: string, send = fetch) {
  const invoice = specimen(config, no);
  const headers = { 'Content-Type': 'application/json', client_id: config.clientId,
    client_secret: config.secret, gstin: config.seller };
  async function post(path: string, data: string, token?: string) {
    const response = await send(sandbox + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: token ? { ...headers, user_name: config.user, AuthToken: token } : headers,
      body: JSON.stringify({ Data: data }),
    });
    if (!response.ok) throw new Error('IRIS sandbox HTTP ' + response.status);
    const body = await response.json();
    if (Number(body.Status) !== 1 || !body.Data) {
      const code = String(body.ErrorDetails?.[0]?.ErrorCode ?? '');
      throw new Error('IRIS sandbox rejected ' + path + ' (code ' + (/^\d+$/.test(code) ? code : 'unknown') + ')');
    }
    return body.Data;
  }
  const key = randomBytes(32);
  const auth = { UserName: config.user, Password: config.password,
    AppKey: key.toString('base64'), ForceRefreshAccessToken: false };
  const encrypted = publicEncrypt({ key: config.publicKey, padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(Buffer.from(JSON.stringify(auth)).toString('base64')));
  const session = await post('/eivital/v1.04/auth', encrypted.toString('base64'));
  if (!session.AuthToken || !session.Sek) throw new Error('Incomplete sandbox authentication');
  const sek = decrypt(key, session.Sek);
  const cipher = createCipheriv('aes-256-ecb', sek, null);
  const request = Buffer.concat([cipher.update(JSON.stringify(invoice)), cipher.final()]);
  const response = await post('/eicore/v1.03/Invoice', request.toString('base64'), session.AuthToken);
  const data = JSON.parse(decrypt(sek, response).toString('utf8'));
  if (!/^[0-9a-f]{64}$/i.test(data.Irn) || !data.AckNo || !data.AckDt || !data.SignedInvoice || !data.SignedQRCode)
    throw new Error('Incomplete IRIS sandbox registration response');
  return { environment: 'SANDBOX ONLY', document: invoice.DocDtls, irn: data.Irn,
    ackNo: String(data.AckNo), ackDate: data.AckDt, signedInvoice: data.SignedInvoice, signedQR: data.SignedQRCode };
}
