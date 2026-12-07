import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  computeTaxInvoiceMaterialValuation,
  convertUomQuantity,
  convertWeightFromMt,
  convertWeightToMt,
  isBaleUnit,
  normalizeRateBasis,
  resolveTaxInvoiceRateBasis,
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

test('Bale-wise Rate computes Material Value = Number of Units × Rate regardless of Net Weight', () => {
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
  assert.equal(res.pShtValue, 8591.25);

  const differentWeight = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Bale',
    packingQty: 500,
    packingUnit: 'Pieces',
    noOfUnit: 20,
    unitName: 'Bales',
    quantityMyp: 10000,
    netWeightMt: 99.5,
    pShtMt: 0,
    rateValue: 34365,
    rateTypePct: 100,
  });
  assert.equal(differentWeight.materialValue, 687300);
});

test('Weight-wise Rate computes Material Value = Net Weight × Rate for any unit other than Bale', () => {
  for (const unitName of ['Piece', 'Pieces', 'Truss', 'Rolls']) {
    const res = computeTaxInvoiceMaterialValuation({
      rateBasis: 'Auto',
      packingQty: 500,
      packingUnit: 'Pieces',
      noOfUnit: 20,
      unitName,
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
  }
});

test('Party configuration (customers.rate_basis) automatically drives Bale vs Weight calculation', () => {
  const weightPartyOnBales = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Auto',
    customerRateBasis: 'Weight',
    packingQty: 500,
    packingUnit: 'Meter',
    noOfUnit: 20,
    unitName: 'Bales',
    quantityMyp: 10000,
    netWeightMt: 5.8,
    pShtMt: 0.1,
    rateValue: 118500,
  });
  assert.equal(weightPartyOnBales.rateBasis, 'Weight');
  assert.equal(weightPartyOnBales.materialValue, 687300);

  const balePartyOnPieces = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Auto',
    customerRateBasis: 'Bale',
    packingQty: 500,
    packingUnit: 'Meter',
    noOfUnit: 20,
    unitName: 'Piece',
    quantityMyp: 10000,
    netWeightMt: 5.8,
    pShtMt: 0,
    rateValue: 34365,
  });
  assert.equal(balePartyOnPieces.rateBasis, 'Bale');
  assert.equal(balePartyOnPieces.materialValue, 687300);
});

test('Dynamic unit check & rate basis resolution handles Auto, explicit, and party config cleanly', () => {
  assert.equal(isBaleUnit('Bale'), true);
  assert.equal(isBaleUnit('Bales'), true);
  assert.equal(isBaleUnit('Piece'), false);
  assert.equal(isBaleUnit('Truss'), false);
  assert.equal(isBaleUnit('Rolls'), false);

  assert.equal(resolveTaxInvoiceRateBasis('Auto', 'Bales', 'Auto'), 'Bale');
  assert.equal(resolveTaxInvoiceRateBasis('Auto', 'Rolls', 'Auto'), 'Weight');
  assert.equal(resolveTaxInvoiceRateBasis('Auto', 'Bales', 'Weight'), 'Weight');
  assert.equal(resolveTaxInvoiceRateBasis('Bale', 'Rolls', 'Weight'), 'Bale');
  assert.equal(resolveTaxInvoiceRateBasis('Weight', 'Bales', 'Bale'), 'Weight');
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

test('Export FX invoice continues using Total $ × Conversion Rate and rate_type_pct scales Domestic rate', () => {
  const scaled = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Bale',
    packingQty: 500,
    packingUnit: 'Meter',
    noOfUnit: 10,
    unitName: 'Bales',
    quantityMyp: 5000,
    netWeightMt: 2.9,
    pShtMt: 0,
    rateValue: 1000,
    rateTypePct: 50,
  });
  assert.equal(scaled.materialValue, 5000);

  const fx = computeTaxInvoiceMaterialValuation({
    rateBasis: 'Bale',
    packingQty: 500,
    packingUnit: 'Meter',
    noOfUnit: 10,
    unitName: 'Bales',
    quantityMyp: 5000,
    netWeightMt: 2.9,
    pShtMt: 0,
    rateValue: 45,
    saleChannel: 'Export',
    totalDollar: 2000,
    conversionRate: 85,
  });
  assert.equal(fx.materialValue, 170000);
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
