import assert from 'node:assert/strict';
import {
  computeDefaultPShtMt,
  computeNetWeightFromQualityBales,
  computeQualityWeightPerBaleMt,
  computeTaxInvoiceMaterialValuation,
  computeTaxInvoiceTaxableAmount,
  convertUomQuantity,
  convertWeightFromMt,
  convertWeightToMt,
  isBaleUnit,
  isKgQuantityUnit,
  normalizeRateBasis,
  resolveTaxInvoiceQualityType,
  resolveTaxInvoiceRateBasis,
  tryConvertUomQuantity,
} from '../src/shared/uomCalculations.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running Tax Invoice & UOM Calculation Verification...\n');

test('Quality Type is Other when selected from Packing Master and Actual otherwise', () => {
  assert.equal(resolveTaxInvoiceQualityType(undefined, '', ''), 'Actual');
  assert.equal(resolveTaxInvoiceQualityType(undefined, undefined, undefined), 'Actual');
  assert.equal(resolveTaxInvoiceQualityType(undefined, 'PK-01', '500 Mtr Bale'), 'Other');
  assert.equal(resolveTaxInvoiceQualityType(undefined, '', 'Custom Packing'), 'Other');
  assert.equal(resolveTaxInvoiceQualityType('Actual', 'PK-01', '500 Mtr Bale'), 'Actual');
  assert.equal(resolveTaxInvoiceQualityType('Other', '', ''), 'Other');

  const actualRes = computeTaxInvoiceMaterialValuation({
    packingQty: 500,
    packingUnit: 'Meter',
    noOfUnit: 20,
    unitName: 'Bales',
    quantityMyp: 10000,
    quantityUnit: 'Meter',
    netWeightMt: 5.8,
    pShtMt: 0.0435,
    rateValue: 5000,
  });
  assert.equal(actualRes.qualityType, 'Actual');

  const otherRes = computeTaxInvoiceMaterialValuation({
    packingCode: 'PK-12',
    packingName: '1000 Pieces Bale',
    packingQty: 1000,
    packingUnit: 'Pieces',
    noOfUnit: 10,
    unitName: 'Bales',
    quantityMyp: 10000,
    quantityUnit: 'Pieces',
    netWeightMt: 5.8,
    pShtMt: 0.0435,
    rateValue: 5000,
  });
  assert.equal(otherRes.qualityType, 'Other');
});

test('Non-KG Quantity Unit calculates Material Value = (Rate / 100) × Quantity', () => {
  for (const quantityUnit of ['Pieces', 'Meter', 'Yards']) {
    const res = computeTaxInvoiceMaterialValuation({
      packingQty: 500,
      packingUnit: quantityUnit,
      noOfUnit: 20,
      unitName: 'Bales',
      quantityMyp: 10000,
      quantityUnit,
      netWeightMt: 5.8,
      pShtMt: 0.0435,
      rateValue: 3450,
      rateTypePct: 100,
    });
    assert.equal(res.isYarn, false);
    assert.equal(res.materialValue, 345000);
    assert.equal(res.effectiveRateUom, `Per 100 ${quantityUnit}`);
  }
});

test('KG Quantity Unit is treated as Yarn and calculates Material Value = (Quantity / 1,000) × Rate', () => {
  for (const quantityUnit of ['Kg', 'KG', 'Kgs']) {
    assert.equal(isKgQuantityUnit(quantityUnit), true);
    const res = computeTaxInvoiceMaterialValuation({
      packingQty: 50,
      packingUnit: quantityUnit,
      noOfUnit: 100,
      unitName: 'Bales',
      quantityMyp: 5000,
      quantityUnit,
      netWeightMt: 5,
      pShtMt: 0.0375,
      rateValue: 118500,
      rateTypePct: 100,
    });
    assert.equal(res.isYarn, true);
    assert.equal(res.materialValue, 592500);
    assert.equal(res.effectiveRateUom, 'MT (1,000 Kg)');
  }
});

test('Taxable Amount equals Material Value initially, includes additional charges/discounts, and excludes P/Sht Value', () => {
  const matVal = 345000;
  const pShtValue = 5000; // Must NOT be added to Taxable Amount

  // No additional charges -> Taxable Amount equals Material Value even when pShtValue > 0
  assert.equal(
    computeTaxInvoiceTaxableAmount({
      materialValue: matVal,
      handlingCharge: 0,
      otherChargesSigned: 0,
      discountAmount: 0,
    }),
    matVal
  );

  // With Handling Charge, Other Charges, and Discount (still excludes pShtValue)
  const taxableWithCharges = computeTaxInvoiceTaxableAmount({
    materialValue: matVal,
    handlingCharge: 300,
    otherChargesSigned: 1200,
    discountAmount: 500,
  });
  assert.equal(taxableWithCharges, 346000);
  assert.notEqual(taxableWithCharges, 346000 + pShtValue);
});

test('P/Sht in M.T. defaults to 0.75% × Net Weight (M.T.)', () => {
  assert.equal(computeDefaultPShtMt(10), 0.075);
  assert.equal(computeDefaultPShtMt(5.8), 0.0435);
  assert.equal(computeDefaultPShtMt(0), 0);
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
    packingQty: 500,
    packingUnit: 'Meter',
    noOfUnit: 10,
    unitName: 'Bales',
    quantityMyp: 5000,
    quantityUnit: 'Meter',
    netWeightMt: 2.9,
    pShtMt: 0.0218,
    rateValue: 1000,
    rateTypePct: 50,
  });
  assert.equal(scaled.materialValue, 25000);

  const fx = computeTaxInvoiceMaterialValuation({
    packingQty: 500,
    packingUnit: 'Meter',
    noOfUnit: 10,
    unitName: 'Bales',
    quantityMyp: 5000,
    quantityUnit: 'Meter',
    netWeightMt: 2.9,
    pShtMt: 0.0218,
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

test('Quality Master ROUNDUP Weight(Ton)/Bales formula and Net Weight = Weight(Ton)/Bales × No. of Unit', () => {
  // Piece: ROUNDUP(UnitPerBale * GSM / 1,000,000, 3)
  assert.equal(computeQualityWeightPerBaleMt({ unit: 'Piece', unitPerBale: 500, gsm: 580, width: 0 }), 0.29);
  assert.equal(computeQualityWeightPerBaleMt({ unit: 'Piece', unitPerBale: 400, gsm: 1134, width: 111.76 }), 0.454);
  assert.equal(computeQualityWeightPerBaleMt({ unit: 'Piece', unitPerBale: 500, gsm: 530, width: 0 }), 0.265);

  // Meter: ROUNDUP(UnitPerBale * GSM * Width / 100,000,000, 3)
  assert.equal(computeQualityWeightPerBaleMt({ unit: 'Meter', unitPerBale: 1000, gsm: 442.9, width: 96.52 }), 0.428);
  assert.equal(computeQualityWeightPerBaleMt({ unit: 'Meter', unitPerBale: 1000, gsm: 442.9, width: 76.2 }), 0.338);
  assert.equal(computeQualityWeightPerBaleMt({ unit: 'Meter', unitPerBale: 1000, gsm: 442.9, width: 86.36 }), 0.383);
  assert.equal(computeQualityWeightPerBaleMt({ unit: 'Meter', unitPerBale: 1000, gsm: 259, width: 101.6 }), 0.264);

  // Actual: 0
  assert.equal(computeQualityWeightPerBaleMt({ unit: 'Actual', unitPerBale: 0, gsm: 0, width: 0 }), 0);

  // Net Weight (M.T.) = Weight(Ton)/Bales × No. of Unit
  assert.equal(computeNetWeightFromQualityBales(0.29, 20), 5.8);
  assert.equal(computeNetWeightFromQualityBales(0.428, 15), 6.42);
  assert.equal(computeNetWeightFromQualityBales(0.454, 10), 4.54);
  assert.equal(computeNetWeightFromQualityBales(0, 20), 0);
});

console.log(`\nAll ${passed} Tax Invoice & UOM tests passed!`);
