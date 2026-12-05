export const proformaGoodsFields = [
  { key: 'hsn_code', label: 'HSN Code' },
  { key: 'packing_quantity', label: 'Packing Quantity', type: 'number' },
  { key: 'packing_uom', label: 'Packing UOM' },
  { key: 'unit_count', label: 'No. of Units', type: 'number' },
  { key: 'package_unit', label: 'Package Unit', options: ['Bales', 'Bags', 'Rolls', 'Bundles', 'Cartons', 'Pieces'] },
  { key: 'packing_sheet_mt', label: 'Packing Sheet Weight (MT)', type: 'number' },
  { key: 'packing_sheet_value', label: 'Packing Sheet Value (₹)', type: 'number' },
  { key: 'handling_mode', label: 'Handling Mode', options: ['By Road', 'By Rail', 'By Ship', 'By Air', 'By Container'] },
  { key: 'handling_rate', label: 'Handling Rate', type: 'number' },
  { key: 'handling_amount', label: 'Handling Amount (₹)', type: 'number' },
  { key: 'branding_rate_ps', label: 'Branding Rate (paise per piece)', type: 'number' },
  { key: 'branding_amount', label: 'Branding Amount (₹)', type: 'number' },
  { key: 'other_charge_sign', label: 'Other Charges Adjustment', options: ['Add', 'Subtract'] },
  { key: 'other_charges', label: 'Other Charges (₹)', type: 'number' },
  { key: 'total_usd', label: 'Total USD', type: 'number' },
  { key: 'conversion_rate', label: 'Conversion Rate', type: 'number' },
  { key: 'tcs_amount', label: 'TCS (₹)', type: 'number' },
] as const;

export const invoiceDispatchFields = [
  { key: 'vehicle_no', label: 'Vehicle No.' },
  { key: 'destination', label: 'Destination' },
  { key: 'transport_mode', label: 'Transport Mode', options: ['Ship', 'Air', 'Rail', 'Road', 'Container'] },
  { key: 'consignment_no', label: 'C.N. No. / R.R. No.' },
  { key: 'consignment_date', label: 'C.N. Date', type: 'date' },
  { key: 'ar_no', label: 'AR3/AR4 No.' },
  { key: 'ar_date', label: 'AR3/AR4 Date', type: 'date' },
  { key: 'pla_debit_no', label: 'PLA Debit No.' },
  { key: 'pla_date', label: 'PLA Date', type: 'date' },
  { key: 'transporter_name', label: 'Transporter Name' },
  { key: 'transporter_address', label: 'Transporter Address' },
  { key: 'transporter_gstin', label: 'Transporter GSTIN' },
  { key: 'shipping_bill_no', label: 'Shipping Bill No.' },
  { key: 'shipping_bill_date', label: 'Shipping Bill Date', type: 'date' },
  { key: 'seal_no', label: 'Seal No.' },
  { key: 'shipping_pin', label: 'Shipping PIN' },
  { key: 'distance_km', label: 'Distance (km)', type: 'number' },
  { key: 'shipping_state_code', label: 'Shipping State Code' },
  { key: 'colour_code', label: 'Colour Code' },
  { key: 'removal_at', label: 'Removal Date & Time', type: 'datetime-local' },
] as const;

export const PACKING_UNITS = ['Pieces', 'Yards', 'Kg', 'Meter'] as const;
export const TAX_INVOICE_QUANTITY_UNITS = ['Piece', 'Bales', 'Truss', 'Rolls'] as const;
export const GOVERNMENT_COLOUR_CODES = ['Red', 'Black', 'Blue', 'Blue Red', 'Blue Black', 'Black Red'] as const;
export const HANDLING_TRANSPORT_RATES: Record<'By Rail' | 'By Container' | 'By Road', number> = {
  'By Rail': 20.16,
  'By Container': 21.54,
  'By Road': 0,
};

export const GST_STATE_CODES: ReadonlyArray<{ code: string; name: string }> = [
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '25', name: 'Daman & Diu' },
  { code: '26', name: 'Dadra & Nagar Haveli' },
  { code: '27', name: 'Maharashtra' },
  { code: '28', name: 'Andhra Pradesh (Old)' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman & Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
  { code: '96', name: 'Other Country' },
  { code: '97', name: 'Other Territory' },
];

export const proformaDetailFields = [...proformaGoodsFields, ...invoiceDispatchFields];
export type ProformaDetailField = (typeof proformaDetailFields)[number];
export type ProformaDetails = Partial<Record<ProformaDetailField['key'], string>>;

export type InvoiceDispatchDetails = Partial<Record<(typeof invoiceDispatchFields)[number]['key'], string>>;

export function readProformaDetails(value: unknown): ProformaDetails {
  return readDetailFields(value, proformaDetailFields);
}

export function readInvoiceDispatchDetails(value: unknown): InvoiceDispatchDetails {
  return readDetailFields(value, invoiceDispatchFields);
}

function readDetailFields<Key extends string>(value: unknown, fields: readonly { key: Key }[]): Partial<Record<Key, string>> {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== 'object') return {};

  const source = value as Record<string, unknown>;
  const details: Partial<Record<Key, string>> = {};
  for (const field of fields) {
    const entry = source[field.key];
    if (typeof entry === 'string' && entry.trim()) details[field.key] = entry;
  }
  return details;
}
