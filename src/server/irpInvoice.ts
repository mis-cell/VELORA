/** Single-line, regular domestic B2B goods. Never submits or allocates an IRN. */
export function buildInvoice(row: Record<string, unknown>, pins: { seller: string; buyer: string }) {
  const issues: string[] = [];
  const read = (key: string) => String(row[key] ?? '').trim();
  const requireField = (key: string, label: string, max: number, min = 1) => {
    const value = read(key);
    if (value.length < min || value.length > max) issues.push(label + ' must be ' + min + '–' + max + ' characters.');
    return value;
  };
  const amount = (key: string) => {
    const value = Number(read(key));
    if (!read(key) || !Number.isFinite(value) || value < 0) issues.push('Invalid or missing ' + key);
    return value;
  };
  const round = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
  const party = (prefix: 'seller' | 'party', pin: string) => {
    const label = prefix === 'seller' ? 'Seller' : 'Buyer';
    const Gstin = read(prefix + '_gstin').toUpperCase();
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(Gstin)) issues.push(label + ' GSTIN must be a regular registration.');
    if (!/^[1-9]\d{5}$/.test(pin)) issues.push(label + ' billing PIN must have six digits.');
    return {
      Gstin, LglNm: requireField(prefix + '_name', label + ' legal name', 100, 3),
      Addr1: requireField(prefix + '_address', label + ' address', 100, 3),
      Loc: requireField(prefix + '_city', label + ' city', 50, 3),
      Pin: Number(pin), Stcd: Gstin.slice(0, 2),
    };
  };
  const SellerDtls = party('seller', pins.seller);
  const buyer = party('party', pins.buyer);
  if (buyer.Gstin === SellerDtls.Gstin) issues.push('Buyer and seller GSTINs must differ.');
  if (buyer.Stcd !== read('party_state_code')) issues.push('Buyer state and GSTIN do not match.');
  if (read('shipping_address') && read('shipping_address') !== buyer.Addr1 ||
      read('shipping_state_code') && read('shipping_state_code') !== buyer.Stcd ||
      read('shipping_pin') && read('shipping_pin') !== pins.buyer) issues.push('Separate shipping details require a bill-to/ship-to workflow.');
  if (!['Domestic','Local','Government'].includes(read('sale_channel'))) issues.push('Only regular domestic B2B supplies are supported.');
  if (read('status') !== 'Posted' || read('irn_no') || read('irn_status') === 'Processed') issues.push('Use a posted, unregistered invoice. Check legacy IRNs on the portal.');
  const No = read('document_number');
  if (!/^[a-zA-Z1-9][a-zA-Z0-9/-]{0,15}$/.test(No)) issues.push('Check invoice number (1–16 characters, no leading zero or punctuation).');
  const date = read('invoice_date');
  const parsed = new Date(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0,10) !== date ||
      date > new Date(Date.now()+19800000).toISOString().slice(0,10)) issues.push('Check invoice date.');
  const HsnCd = read('hsn_code');
  if (!/^\d{4}(\d{2}){0,2}$/.test(HsnCd)) issues.push('HSN must have 4, 6 or 8 digits.');
  const PrdDesc = requireField('quality_name','Quality description',300);
  const Qty = amount('billed_qty_mt');
  const AssAmt = amount('taxable_value_inr');
  const CgstAmt = amount('cgst_inr'), SgstAmt = amount('sgst_inr'), IgstAmt = amount('igst_inr');
  const GstRt = round(amount('cgst_pct') + amount('sgst_pct') + amount('igst_pct'));
  const interstate = SellerDtls.Stcd !== buyer.Stcd;
  const half = interstate ? 0 : round(AssAmt * GstRt / 200);
  if (GstRt <= 0 || CgstAmt !== half || SgstAmt !== half || IgstAmt !== (interstate ? round(AssAmt * GstRt / 100) : 0))
    issues.push('Check the GST rate, tax split and place of supply.');
  const TotItemVal = round(AssAmt + CgstAmt + SgstAmt + IgstAmt);
  const TotInvVal = amount('total_invoice_inr');
  if (Number(row.tcs_amount || 0) !== 0) issues.push('TCS requires a separate accounting review.');
  if (TotInvVal !== TotItemVal) issues.push('Invoice total does not reconcile with taxable value plus GST.');
  if (Qty <= 0 || AssAmt <= 0 || Math.round(Qty*1000)/1000 !== Qty) issues.push('Check positive taxable value and weight in MT (up to three decimals).');
  const UnitPrice = Qty ? Number((AssAmt / Qty).toFixed(3)) : 0;
  if (round(UnitPrice * Qty) !== AssAmt) issues.push('Net unit price does not reconcile to paise precision.');
  if (issues.length) return { issues, invoice: null };
  return { issues, invoice: {
    Version: '1.1', TranDtls: { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N', IgstOnIntra: 'N' },
    DocDtls: { Typ: 'INV', No, Dt: date.split('-').reverse().join('/') },
    SellerDtls, BuyerDtls: { ...buyer, Pos: buyer.Stcd },
    ItemList: [{ SlNo: '1', PrdDesc, IsServc: 'N', HsnCd, Qty, Unit: 'MTS', UnitPrice,
      TotAmt: AssAmt, AssAmt, GstRt, CgstAmt, SgstAmt, IgstAmt, TotItemVal }],
    ValDtls: { AssVal: AssAmt, CgstVal: CgstAmt, SgstVal: SgstAmt, IgstVal: IgstAmt, TotInvVal },
  }};
}
