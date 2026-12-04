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
