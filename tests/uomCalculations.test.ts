import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  computeProformaMaterialValuation,
  computeTaxInvoiceMaterialValuation,
  convertUomQuantity,
  convertWeightFromMt,
  convertWeightToMt,
  normalizeRateBasis,
  tryConvertUomQuantity,
} from '../src/shared/uomCalculations.ts';
import { closeDb, getDb } from '../src/server/db/connection.ts';
import { formatGeminiFallbackReason } from '../src/server/services/copilotErrorFormatter.ts';
import { initializeSchema } from '../src/server/db/schema.ts';
import { seedEnterpriseDatabase } from '../src/server/db/seed.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running UOM & Rate Basis Calculation Verification...\n');

test('Bale-wise Rate computes Material Value = Number of Units × Rate regardless of packing qty', () => {
  const res = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Bale',
    packingQty: 500,
    packingUnit: 'Pieces',
    noOfUnit: 20,
    unitName: 'Bales',
    quantityMyp: 10000,
    netWeightMt: 5.8,
    pShtMt: 0.25,
    rateValue: 34365,
    rateTypePct: 100,
  });
  assert.equal(res.rateBasis, 'Bale');
  assert.equal(res.billableQty, 20);
  assert.equal(res.materialValue, 687300);
  assert.equal(res.pShtValue, 0);
});

test('Weight-wise Rate computes Material Value = Net Weight × Rate in Metric Ton', () => {
  const res = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Weight',
    rateUom: 'Metric Ton',
    packingQty: 500,
    packingUnit: 'Pieces',
    noOfUnit: 20,
    unitName: 'Bales',
    quantityMyp: 10000,
    netWeightMt: 5.8,
    pShtMt: 0.1,
    rateValue: 118500,
    rateTypePct: 100,
  });
  assert.equal(res.rateBasis, 'Weight');
  assert.equal(res.effectiveRateUom, 'Metric Ton');
  assert.equal(res.billableQty, 5.8);
  assert.equal(res.materialValue, 687300);
  assert.equal(res.pShtValue, 11850);
});

test('Dynamic UOM Calculation converts Net Weight when Weight UOM changes (Metric Ton <-> Quintal <-> Kg)', () => {
  const kgRes = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Weight',
    rateUom: 'Kg',
    packingQty: 500,
    packingUnit: 'Pieces',
    noOfUnit: 20,
    unitName: 'Bales',
    quantityMyp: 10000,
    netWeightMt: 5.8,
    pShtMt: 0.1,
    rateValue: 118.5,
  });
  assert.equal(kgRes.effectiveRateUom, 'Kg');
  assert.equal(kgRes.billableQty, 5800);
  assert.equal(kgRes.materialValue, 687300);
  assert.equal(kgRes.pShtValue, 11850);

  const qtlRes = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Weight',
    packingQty: 0,
    packingUnit: 'Quintal',
    noOfUnit: 20,
    unitName: 'Bales',
    quantityMyp: 0,
    netWeightMt: 5.8,
    pShtMt: 0.1,
    rateValue: 11850,
  });
  assert.equal(qtlRes.effectiveRateUom, 'Quintal');
  assert.equal(qtlRes.billableQty, 58);
  assert.equal(qtlRes.materialValue, 687300);
  assert.equal(qtlRes.pShtValue, 11850);
});

test('Dynamic UOM conversion converts Length (Meter <-> Yards) and Weight (Kg <-> Quintal <-> Metric Ton) quantities', () => {
  assert.equal(convertUomQuantity(1000, 'Yards', 'Meter'), 914.4);
  assert.equal(convertUomQuantity(914.4, 'Meter', 'Yards'), 1000);
  assert.equal(convertUomQuantity(290, 'Kg', 'Quintal'), 2.9);
  assert.equal(convertUomQuantity(290, 'Kg', 'Metric Ton'), 0.29);
  assert.equal(convertWeightFromMt(2.9, 'Kg'), 2900);
  assert.equal(convertWeightToMt(2900, 'Kg'), 2.9);

  const cross = tryConvertUomQuantity(500, 'Pieces', 'Meter');
  assert.equal(cross.converted, false);
  assert.equal(cross.value, 500);
});

test('Auto mode preserves existing Packing and Actual mode calculations', () => {
  const actual = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Auto',
    packingQty: 0,
    packingUnit: 'Meter',
    noOfUnit: 15,
    unitName: 'Bales',
    quantityMyp: 12,
    netWeightMt: 12,
    pShtMt: 0.25,
    rateValue: 100000,
  });
  assert.equal(actual.materialValue, 1200000);
  assert.equal(actual.pShtValue, 25000);

  const piece = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Auto',
    packingQty: 500,
    packingUnit: 'Meter',
    noOfUnit: 10,
    unitName: 'Bales',
    quantityMyp: 5000,
    netWeightMt: 2.9,
    pShtMt: 0.2,
    rateValue: 45,
  });
  assert.equal(piece.materialValue, 225000);
  assert.equal(piece.pShtValue, 9);
});

test('Proforma valuation supports Bale-wise, Weight-wise, and Dynamic Length/Weight UOMs', () => {
  const bale = computeProformaMaterialValuation({
    rateBasis: 'Bale',
    netWeightMt: 5.8,
    quantity: 20,
    qtyUom: 'Bales',
    rate: 35000,
    ratePerUom: 'Bales',
  });
  assert.equal(bale.materialValue, 700000);

  const weightKg = computeProformaMaterialValuation({
    rateBasis: 'Weight',
    netWeightMt: 5.8,
    quantity: 20,
    qtyUom: 'Bales',
    rate: 120,
    ratePerUom: 'Kg',
  });
  assert.equal(weightKg.billableQty, 5800);
  assert.equal(weightKg.materialValue, 696000);

  const lengthYds = computeProformaMaterialValuation({
    rateBasis: 'Auto',
    netWeightMt: 5.2,
    quantity: 10000,
    qtyUom: 'Meter',
    rate: 45,
    ratePerUom: 'Yards',
  });
  assert.equal(lengthYds.billableQty, 10936.133);
  assert.equal(lengthYds.materialValue, 492125.99);
});

test('Rate basis normalization handles case and variant inputs', () => {
  assert.equal(normalizeRateBasis('bale'), 'Bale');
  assert.equal(normalizeRateBasis('Bale-wise'), 'Bale');
  assert.equal(normalizeRateBasis('Weight'), 'Weight');
  assert.equal(normalizeRateBasis('weight-wise'), 'Weight');
  assert.equal(normalizeRateBasis(''), 'Auto');
  assert.equal(normalizeRateBasis(undefined), 'Auto');
});

test('SQLite schema migrations provision rate_basis and rate_uom columns cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'velora-uom-test-'));
  process.env.VELORA_SQLITE_PATH = path.join(tmpDir, 'uom_test.db');
  process.env.VELORA_SEED_DEMO_DATA = 'true';
  try {
    initializeSchema();
    seedEnterpriseDatabase();
    const db = getDb();
    const custCols = (db.prepare(`PRAGMA table_info(customers)`).all() as Array<{ name: string }>).map((c) => c.name);
    const invCols = (db.prepare(`PRAGMA table_info(sales_invoices)`).all() as Array<{ name: string }>).map((c) => c.name);
    const profCols = (db.prepare(`PRAGMA table_info(proforma_invoices)`).all() as Array<{ name: string }>).map((c) => c.name);

    assert.ok(custCols.includes('rate_basis'));
    assert.ok(invCols.includes('rate_basis'));
    assert.ok(invCols.includes('rate_uom'));
    assert.ok(profCols.includes('rate_basis'));
  } finally {
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Copilot fallback formatter turns nested Google RPC SERVICE_DISABLED JSON into concise text', () => {
  const nestedErr = new Error(
    JSON.stringify({
      error: {
        message: JSON.stringify({
          error: {
            code: 403,
            message: 'Agent Platform API has not been used in project 723990091547 before or it is disabled.',
            status: 'PERMISSION_DENIED',
            details: [
              {
                '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
                reason: 'SERVICE_DISABLED',
                metadata: { consumer: 'projects/723990091547', service: 'aiplatform.googleapis.com' },
              },
            ],
          },
        }),
      },
    })
  );
  const msg = formatGeminiFallbackReason(nestedErr);
  assert.equal(
    msg,
    'Vertex AI / Agent Platform API is disabled on GCP project 723990091547; enable it in Google Cloud or set an AI Studio GEMINI_API_KEY in .env'
  );
  assert.equal(msg.includes('{'), false);
  assert.equal(formatGeminiFallbackReason(new Error('TIMEOUT')), 'live AI request timed out');
});

console.log(`\nAll ${passed} UOM & Rate Basis tests passed!`);
