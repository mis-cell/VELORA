import assert from 'node:assert/strict';
import {
  computeDefaultPShtMt,
  computeNetWeightFromQualityBales,
  computeQualityWeightPerBaleMt,
  computeRollsBalesPricing,
  computeTaxInvoiceBrandingPrice,
  computeTaxInvoiceFobValue,
  computeTaxInvoiceGstSplit,
  computeTaxInvoiceHandlingCharge,
  computeTaxInvoiceMaterialValuation,
  computeTaxInvoiceTaxableAmount,
  convertUomQuantity,
  convertWeightFromMt,
  convertWeightToMt,
  extractQualityGmsPerMtr,
  isBaleUnit,
  isKgQuantityUnit,
  isRollsUnit,
  normalizeBuyerStateCode,
  normalizeRateBasis,
  parsePackingMeters,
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

test('Government Sale Type auto-calculates Branding Price = Quantity (MYP) × 0.50 and resets to 0 for Local/Export', () => {
  assert.equal(computeTaxInvoiceBrandingPrice('Government', 10000), 5000);
  assert.equal(computeTaxInvoiceBrandingPrice('government', 500), 250);
  assert.equal(computeTaxInvoiceBrandingPrice('Government', 123.45), 61.73);
  assert.equal(computeTaxInvoiceBrandingPrice('Government', 0), 0);
  assert.equal(computeTaxInvoiceBrandingPrice('Government', -10), 0);
  assert.equal(computeTaxInvoiceBrandingPrice('Local', 10000), 0);
  assert.equal(computeTaxInvoiceBrandingPrice('Domestic', 10000), 0);
  assert.equal(computeTaxInvoiceBrandingPrice('Export', 10000), 0);
});

test('Taxable Amount includes applicable Government Branding Price once without double-counting', () => {
  const materialValue = 345000;
  const brandingCharge = computeTaxInvoiceBrandingPrice('Government', 10000); // 5000
  assert.equal(brandingCharge, 5000);

  const taxableGov = computeTaxInvoiceTaxableAmount({
    materialValue,
    handlingCharge: 20.16,
    brandingCharge,
    otherChargesSigned: 1000,
    discountAmount: 500,
  });
  assert.equal(taxableGov, 350520.16);

  const taxableLocal = computeTaxInvoiceTaxableAmount({
    materialValue,
    handlingCharge: 20.16,
    brandingCharge: computeTaxInvoiceBrandingPrice('Local', 10000),
    otherChargesSigned: 1000,
    discountAmount: 500,
  });
  assert.equal(taxableLocal, 345520.16);

  // Before entering Rate (Material Value = 0), auto-calculated Branding Price (e.g. 24480 * 0.50 = 12240)
  // must NOT make Taxable Amount jump to 12240
  assert.equal(
    computeTaxInvoiceTaxableAmount({
      materialValue: 0,
      handlingCharge: 0,
      brandingCharge: computeTaxInvoiceBrandingPrice('Government', 24480),
      otherChargesSigned: 0,
      discountAmount: 0,
    }),
    0
  );

  // Once Material Value > 0, Branding Price IS included once without double-counting
  assert.equal(
    computeTaxInvoiceTaxableAmount({
      materialValue: 100000,
      handlingCharge: 0,
      brandingCharge: computeTaxInvoiceBrandingPrice('Government', 24480),
      otherChargesSigned: 0,
      discountAmount: 0,
    }),
    112240
  );
});

test('Buyer State Code normalization handles string, numeric, and rejects invalid/blank codes', () => {
  assert.equal(normalizeBuyerStateCode('19'), '19');
  assert.equal(normalizeBuyerStateCode(19), '19');
  assert.equal(normalizeBuyerStateCode(' 19 '), '19');
  assert.equal(normalizeBuyerStateCode('27'), '27');
  assert.equal(normalizeBuyerStateCode(7), '07');
  assert.equal(normalizeBuyerStateCode(''), '');
  assert.equal(normalizeBuyerStateCode(null), '');
  assert.equal(normalizeBuyerStateCode(undefined), '');
  assert.equal(normalizeBuyerStateCode('99'), '');
  assert.equal(normalizeBuyerStateCode('WB'), '');
});

test('Buyer State Code 19 (West Bengal) splits GST equally into CGST & SGST and zeros IGST', () => {
  for (const wbCode of ['19', 19, ' 19 ']) {
    const res = computeTaxInvoiceGstSplit({
      saleChannel: 'Local',
      buyerStateCode: wbCode,
      gstPercent: 5,
      taxableAmount: 100000,
      tcsAmount: 0,
    });
    assert.equal(res.isWestBengal, true);
    assert.equal(res.cgstPct, 2.5);
    assert.equal(res.sgstPct, 2.5);
    assert.equal(res.igstPct, 0);
    assert.equal(res.cgstAmt, 2500);
    assert.equal(res.sgstAmt, 2500);
    assert.equal(res.igstAmt, 0);
    assert.equal(res.totalGstAmt, 5000);
    assert.equal(res.totalInvoiceAmt, 105000);
  }
});

test('Other valid Buyer State Codes apply full GST to IGST and zero CGST & SGST', () => {
  for (const otherCode of ['27', 27, '07', 8]) {
    const res = computeTaxInvoiceGstSplit({
      saleChannel: 'Government',
      buyerStateCode: otherCode,
      gstPercent: 12,
      taxableAmount: 100000,
      tcsAmount: 150,
    });
    assert.equal(res.isWestBengal, false);
    assert.equal(res.hasValidBuyerState, true);
    assert.equal(res.cgstPct, 0);
    assert.equal(res.sgstPct, 0);
    assert.equal(res.igstPct, 12);
    assert.equal(res.cgstAmt, 0);
    assert.equal(res.sgstAmt, 0);
    assert.equal(res.igstAmt, 12000);
    assert.equal(res.totalGstAmt, 12000);
    assert.equal(res.totalInvoiceAmt, 112150);
  }
});

test('Blank/invalid Buyer State Code and Export sale channel never auto-apply IGST or CGST/SGST', () => {
  for (const blankCode of ['', null, undefined, '99', 'XX']) {
    const res = computeTaxInvoiceGstSplit({
      saleChannel: 'Local',
      buyerStateCode: blankCode,
      gstPercent: 5,
      taxableAmount: 100000,
      tcsAmount: 0,
    });
    assert.equal(res.hasValidBuyerState, false);
    assert.equal(res.cgstPct, 0);
    assert.equal(res.sgstPct, 0);
    assert.equal(res.igstPct, 0);
    assert.equal(res.cgstAmt, 0);
    assert.equal(res.sgstAmt, 0);
    assert.equal(res.igstAmt, 0);
    assert.equal(res.totalGstAmt, 0);
    assert.equal(res.totalInvoiceAmt, 100000);
  }

  const exportRes = computeTaxInvoiceGstSplit({
    saleChannel: 'Export',
    buyerStateCode: '19',
    gstPercent: 18,
    taxableAmount: 100000,
    tcsAmount: 0,
  });
  assert.equal(exportRes.isExport, true);
  assert.equal(exportRes.gstPercent, 0);
  assert.equal(exportRes.cgstPct, 0);
  assert.equal(exportRes.sgstPct, 0);
  assert.equal(exportRes.igstPct, 0);
  assert.equal(exportRes.totalGstAmt, 0);
  assert.equal(exportRes.totalInvoiceAmt, 100000);
});

test('Handling Charge calculates (Handling Cost × Quantity (MYP)) / 100 and adds to Material Value in Taxable Amount', () => {
  // By Rail = 20.16 per 100 Quantity (MYP)
  assert.equal(computeTaxInvoiceHandlingCharge('By Rail', 10000), 2016);
  // By Container = 21.54 per 100 Quantity (MYP)
  assert.equal(computeTaxInvoiceHandlingCharge('By Container', 10000), 2154);
  // By Road = 0 Free
  assert.equal(computeTaxInvoiceHandlingCharge('By Road', 10000), 0);
  // Blank mode or zero qty = 0
  assert.equal(computeTaxInvoiceHandlingCharge('', 10000), 0);
  assert.equal(computeTaxInvoiceHandlingCharge('By Rail', 0), 0);
  // Fractional Quantity (MYP)
  assert.equal(computeTaxInvoiceHandlingCharge('By Rail', 1250), 252);
  assert.equal(computeTaxInvoiceHandlingCharge('By Container', 1255), 270.33);

  // Added with Material Value and reflected on Taxable Amount
  const matVal = 345000;
  const handling = computeTaxInvoiceHandlingCharge('By Rail', 10000); // 2016
  const taxable = computeTaxInvoiceTaxableAmount({
    materialValue: matVal,
    handlingCharge: handling,
    brandingCharge: 0,
    otherChargesSigned: 0,
    discountAmount: 0,
  });
  assert.equal(taxable, 347016);
});

test('FOB Value calculates Total Dollar × Conversion Rate with 2-decimal rounding and safe zero handling', () => {
  assert.equal(computeTaxInvoiceFobValue(2000, 85), 170000);
  assert.equal(computeTaxInvoiceFobValue(1234.56, 84.375), 104166);
  assert.equal(computeTaxInvoiceFobValue(100.33, 83.45), 8372.54);
  assert.equal(computeTaxInvoiceFobValue(0, 85), 0);
  assert.equal(computeTaxInvoiceFobValue(2000, 0), 0);
  assert.equal(computeTaxInvoiceFobValue(-10, 85), 0);
  assert.equal(computeTaxInvoiceFobValue(2000, -1), 0);
  assert.equal(computeTaxInvoiceFobValue('', 85), 0);
  assert.equal(computeTaxInvoiceFobValue(undefined, undefined), 0);
});

test('extractQualityGmsPerMtr parses quality names and falls back to gsm*width/100', () => {
  assert.equal(extractQualityGmsPerMtr('HESSIAN CLOTH 375.67gms/mtr'), 375.67);
  assert.equal(extractQualityGmsPerMtr('Dwo-96.52 CMS - 94 X 51 - 427.487gms/mtr - 442.9GSM'), 427.487);
  assert.equal(extractQualityGmsPerMtr('SAMPLE 336.8 gm / mtr'), 336.8);
  assert.equal(extractQualityGmsPerMtr('NO WEIGHT LABEL', { gsm: 442.9, width: 96.52 }), 427.4871);
  assert.equal(extractQualityGmsPerMtr('NO WEIGHT LABEL', { gms_per_mtr: 337.49 }), 337.49);
  assert.equal(extractQualityGmsPerMtr('UNKNOWN'), 0);

  assert.equal(isRollsUnit('Rolls'), true);
  assert.equal(isRollsUnit('roll'), true);
  assert.equal(isRollsUnit('Bales'), false);

  assert.equal(parsePackingMeters('Actual', 'Rolls'), 500);
  assert.equal(parsePackingMeters('', 'Rolls'), 500);
  assert.equal(parsePackingMeters('1000Mtr', 'Bales'), 1000);
  assert.equal(parsePackingMeters('', 'Bales'), 1000);
  assert.equal(parsePackingMeters('1200 Mtr', 'Bales'), 1200);
});

test('Rolls & Bales pricing formulas match Maveric reference screenshots SS2, SS4, SS5, SS6, SS7', () => {
  // SS2: Sales Allocation, Rolls, 375.67gms/mtr, Qty 60, Actual Price 9700
  const ss2 = computeRollsBalesPricing({
    quantity: 60,
    uom: 'Rolls',
    gmsPerMtr: 375.67,
    packingName: 'Actual',
    actualPrice: 9700,
  });
  assert.ok(ss2);
  assert.equal(ss2.convertedMeters, 30000);
  assert.equal(ss2.weightMt, 11.27);
  assert.equal(ss2.totalValue, 2910000);
  assert.equal(ss2.ratePerMt, 258205);
  assert.equal(ss2.basicPrice, 258205);

  // SS7: Sales Allocation, Rolls, 336.8gms/mtr, Qty 100, Actual Price 9200
  const ss7 = computeRollsBalesPricing({
    quantity: 100,
    uom: 'Rolls',
    gmsPerMtr: 336.8,
    packingName: 'Actual',
    actualPrice: 9200,
  });
  assert.ok(ss7);
  assert.equal(ss7.convertedMeters, 50000);
  assert.equal(ss7.weightMt, 16.84);
  assert.equal(ss7.totalValue, 4600000);
  assert.equal(ss7.ratePerMt, 273159);
  assert.equal(ss7.basicPrice, 273159);

  // SS4: Sales Contract, Bales, 427.487gms/mtr, Packing 1000Mtr, Qty 21, Rate/MT 247000
  const ss4 = computeRollsBalesPricing({
    quantity: 21,
    uom: 'Bales',
    gmsPerMtr: 427.487,
    packingName: '1000Mtr',
    ratePerMt: 247000,
    actualPriceDecimals: 2,
  });
  assert.ok(ss4);
  assert.equal(ss4.convertedMeters, 21000);
  assert.equal(ss4.weightMt, 8.977);
  assert.equal(ss4.actualPrice, 10558.66);
  assert.equal(ss4.basicPrice, 247000);

  // SS6: Proforma Invoice, Bales, 337.49gms/mtr, Packing 1000 Mtr, Qty 27, Rate/MT 214000
  const ss6 = computeRollsBalesPricing({
    quantity: 27,
    uom: 'Bales',
    gmsPerMtr: 337.49,
    packingMeters: 1000,
    ratePerMt: 214000,
    actualPriceDecimals: 3,
  });
  assert.ok(ss6);
  assert.equal(ss6.convertedMeters, 27000);
  assert.equal(ss6.weightMt, 9.112);
  assert.equal(ss6.actualPrice, 7222.104);
  assert.equal(ss6.totalValue, 1949968);
  assert.equal(ss6.basicPrice, 214000);

  // SS5: Proforma Invoice, Rolls, 336.8gms/mtr, Qty 25, Rate 9150 / 100m
  const ss5 = computeRollsBalesPricing({
    quantity: 25,
    uom: 'Rolls',
    gmsPerMtr: 336.8,
    packingName: 'Actual',
    actualPrice: 9150,
    actualPriceDecimals: 3,
  });
  assert.ok(ss5);
  assert.equal(ss5.convertedMeters, 12500);
  assert.equal(ss5.weightMt, 4.21);
  assert.equal(ss5.totalValue, 1143750);
  assert.equal(ss5.ratePerMt, 271675);
  assert.equal(ss5.basicPrice, 271675);

  // Non-Rolls/Bales returns null
  assert.equal(computeRollsBalesPricing({ quantity: 10, uom: 'Bags', gmsPerMtr: 300 }), null);
});

console.log(`\nAll ${passed} Tax Invoice & UOM tests passed!`);
