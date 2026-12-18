import assert from 'node:assert/strict';
import { test } from 'node:test';
import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { sandboxTest, specimen } from '../src/server/irpSandbox.ts';
import { buildInvoice } from '../src/server/irpInvoice.ts';

const config = {
  user: 'test', password: 'fixture', clientId: 'fixture', secret: 'fixture',
  seller: '19AAAAA0000A1Z0', buyer: '19BBBBB0000B1Z0', sellerPin: '700001', buyerPin: '700002',
  publicKey: crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }).toString(),
};

test('B2B validation blocks inconsistent and unsupported invoices', () => {
  const base = {
    seller_name: 'Test Seller', seller_gstin: config.seller, seller_address: 'Test Road', seller_city: 'Test City',
    party_name: 'Test Buyer', party_gstin: config.buyer, party_address: 'Test Lane', party_city: 'Test City',
    party_state_code: '19', status: 'Posted', sale_channel: 'Domestic', document_number: 'GH/26-27/0001',
    invoice_date: '2026-01-01', billed_qty_mt: 1, taxable_value_inr: 10000, quality_name: 'Jute bags',
    hsn_code: '63051040', cgst_pct: 2.5, sgst_pct: 2.5, igst_pct: 0,
    cgst_inr: 250, sgst_inr: 250, igst_inr: 0, total_invoice_inr: 10500,
  };
  const pins = { seller: config.sellerPin, buyer: config.buyerPin };
  assert.equal(buildInvoice(base, pins).invoice?.DocDtls.Dt, '01/01/2026');
  for (const patch of [{ status:'Cancelled' }, { irn_no:'x' }, { sale_channel:'Export' }, { tcs_amount:2 },
    { invoice_date:'2026-02-30' }, { cgst_inr:252 }, { total_invoice_inr:10501 }, { party_gstin:'' },
    { shipping_address:'Other address' }, { billed_qty_mt:0 }, { hsn_code:'ABC' }, { party_state_code:'18' }]) {
    assert.equal(buildInvoice({ ...base, ...patch }, pins).invoice, null);
  }
  assert.equal(buildInvoice(base, { ...pins, buyer:'' }).invoice, null);
  const interstate = specimen({ ...config, buyer: '27BBBBB0000B1Z0', buyerPin: '400001' }, 'TEST2');
  assert.equal(interstate.ValDtls.IgstVal, 500);
  assert.equal(interstate.ValDtls.CgstVal, 0);
});

test('sandbox auth rejection never proceeds to generation or echoes secrets', async () => {
  let calls = 0;
  await assert.rejects(sandboxTest(config, 'TEST3', async () => {
    calls++;
    return Response.json({ Status: 0, ErrorDetails: [{ ErrorCode: '1010', ErrorMessage: 'fixture' }] });
  }), /code 1010\)$/);
  assert.equal(calls, 1);
});

test('sandbox-only wire round trip with simulated IRP', async context => {
  const key = crypto.randomBytes(32), sek = crypto.randomBytes(32);
  const stub = context.mock.method(crypto, 'randomBytes', () => key);
  syncBuiltinESMExports();
  const encode = (bytes: Buffer, k: Buffer) => {
    const c = crypto.createCipheriv('aes-256-ecb', k, null);
    return Buffer.concat([c.update(bytes), c.final()]).toString('base64');
  };
  let count = 0;
  try {
    const result = await sandboxTest(config, 'TEST4', async (url, options) => {
      const data = Buffer.from(JSON.parse(String(options?.body)).Data, 'base64');
      assert.equal(options?.redirect, 'error');
      if (++count === 1) {
        assert.equal(url, 'https://api.sandbox.core.irisirp.com/eivital/v1.04/auth');
        assert.equal(data.length, 256);
        return Response.json({ Status: 1, Data: { AuthToken:'demo', Sek:encode(sek,key) } });
      }
      assert.equal(url, 'https://api.sandbox.core.irisirp.com/eicore/v1.03/Invoice');
      assert.equal(new Headers(options?.headers).get('AuthToken'), 'demo');
      const d = crypto.createDecipheriv('aes-256-ecb', sek, null);
      assert.deepEqual(JSON.parse(Buffer.concat([d.update(data),d.final()]).toString()), specimen(config, 'TEST4'));
      const response = { Irn:'a'.repeat(64), AckNo:123, AckDt:'test', SignedInvoice:'stub', SignedQRCode:'stub' };
      return Response.json({ Status:1, Data: encode(Buffer.from(JSON.stringify(response)), sek) });
    });
    assert.equal(result.environment,'SANDBOX ONLY');
    assert.equal(count,2);
  } finally {
    stub.mock.restore();
    syncBuiltinESMExports();
  }
});
