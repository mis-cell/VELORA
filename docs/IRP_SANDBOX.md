# VELORA GST e-invoice onboarding

## Check a saved invoice locally

On the Node.js deployment open Tax Invoices & IRN → Process IRN, filter by invoice date, select a posted document, enter the two billing PIN codes and choose Check invoice. The user needs view and Excel export permission on this register. The same review is available in Process Misc IRN for qualifying goods. Static hosting has no review endpoint.

Review uses the company legal name, GSTIN, city and address and the invoice's saved buyer and tax fields. Confirm these are the registered details. PINs are for this preview only. Confirm a regular, forward-charge, single-line taxable B2B goods supply, billed in MT, with buyer and shipping addresses identical, and place of supply equal to the buyer state. The unit price is the net taxable amount per MT. Compare all fields with the original invoice. Do not use this draft for SEZ, reverse charge, exempt supplies, separate despatch premises, additional charges requiring separate reporting, TCS, exports, credit/debit notes or other special cases.

The JSON is a review copy. It does not verify GSTIN status, statutory deadlines, classification, address ownership or the full IRP rule set. The manual Record IRN action remains separate. Never paste a test IRN into that action.

## Exercise the IRIS sandbox on the Node.js server

1. Register the taxpayer and a separate API user through https://einvoice6.gst.gov.in/content/api-integration/ and complete taxpayer authorisation. Use the IRIS test GSTINs, API user, client credentials and sandbox encryption public key from the sandbox account.
2. Copy only the IRIS_SANDBOX_ settings from .env.example into the protected server environment or its ignored .env file. Keep production credentials out of this test. Supply two distinct regular test GSTINs and matching billing PIN codes. PUBLIC_KEY_FILE must point to the sandbox RSA encryption public key in PEM format. REPORT_DIR must be an access-controlled absolute directory outside the project and all web roots. Do not commit or share credentials or responses.
3. From the project root run npm.cmd run irp:sandbox with the project dependencies installed. This command sends a synthetic test invoice only. Run once with two test GSTINs from the same state and again with GSTINs from different states. Record the console document number. If the connection fails after submission check the sandbox first. A rerun creates another document.
4. Review the response JSON in the private directory. The test checks that the IRN, acknowledgement and signed fields are present. It does not authenticate the returned signatures. The response is not a GST invoice or the official testing report. Complete all additional cases required by the current IRP test template and submit results in its prescribed format.
5. Verify the outbound IPv4 of the actual Node server with the network administrator. Enter the confirmed Indian static egress IP in the IRP application, never in the browser code. The ERP does not need inbound access from the internet for this test.
6. Apply with GST registration PDF, contact details, static IPs and test report at https://einvoice6.gst.gov.in/content/kb/applying-for-production-access/ . Approval is external. Do not switch test URLs or credentials to production.

## Release boundary

No live submission, cancellation, duplicate recovery, signed QR printing or production credential storage is enabled by this change. A production implementation must add identity-bound credentials, authenticated response verification, durable per-document registration state, reconciliation after timeouts, change controls and statutory output before enabling submissions. Never treat a recorded hash as verified.

IRIS protocol reference: https://developer.irisirp.com/irp.yaml
