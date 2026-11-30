/**
 * VELORA 250-Requirement Traceability Matrix
 * Maps all 250 enterprise requirements across Sections 01–18 to routes, endpoints, tables, and RBAC codes.
 */

export interface RequirementTrace {
  id: number;
  section: string;
  name: string;
  route: string;
  api: string;
  tables: string;
  permission: string;
  status: 'Implemented' | 'Configuration Required';
  note?: string;
}

const SECTION_1_TO_15: RequirementTrace[] = [
  { id: 1, section: '01 Executive', name: 'Executive Dashboard', route: '/executive/dashboard', api: 'GET /api/v1/dashboard/executive', tables: 'sales_contracts, sales_invoices, customer_receipts, sales_targets', permission: 'EXEC_DASHBOARD', status: 'Implemented' },
  { id: 2, section: '01 Executive', name: 'Sales Command Centre', route: '/executive/command-centre', api: 'GET /api/v1/dashboard/command-centre', tables: 'opportunities, sales_contracts, approval_requests, dispatches', permission: 'EXEC_COMMAND', status: 'Implemented' },
  { id: 3, section: '01 Executive', name: 'Sales Budget Management', route: '/executive/budgets', api: '/api/v1/entities/sales_budgets', tables: 'sales_budgets', permission: 'EXEC_BUDGETS', status: 'Implemented' },
  { id: 4, section: '01 Executive', name: 'Sales Target Management', route: '/executive/targets', api: '/api/v1/entities/sales_targets', tables: 'sales_targets', permission: 'EXEC_TARGETS', status: 'Implemented' },
  { id: 5, section: '01 Executive', name: 'Sales Forecasting (Statistical)', route: '/executive/forecasting', api: 'GET /api/v1/analytics/forecasts', tables: 'sales_invoices, sales_contracts', permission: 'EXEC_FORECAST', status: 'Implemented' },
  { id: 6, section: '01 Executive', name: 'Demand Planning', route: '/executive/forecasting', api: 'GET /api/v1/analytics/forecasts', tables: 'sales_contracts, production_plans, inventory_batches', permission: 'EXEC_FORECAST', status: 'Implemented' },
  { id: 7, section: '01 Executive', name: 'Market Intelligence & Competitor Pricing', route: '/executive/market-intelligence', api: '/api/v1/entities/market_intelligence', tables: 'market_intelligence', permission: 'EXEC_MARKET_INTEL', status: 'Implemented' },
  { id: 8, section: '01 Executive', name: 'Multi-Company Management', route: '/executive/companies', api: '/api/v1/entities/companies', tables: 'companies, user_company_access', permission: 'EXEC_COMPANIES', status: 'Implemented' },
  { id: 9, section: '01 Executive', name: 'Multi-Mill Operations', route: '/executive/mills', api: '/api/v1/entities/mills', tables: 'mills, user_mill_access', permission: 'EXEC_MILLS', status: 'Implemented' },
  { id: 10, section: '01 Executive', name: 'Sales Territory Management', route: '/executive/territories', api: '/api/v1/entities/territories', tables: 'territories', permission: 'EXEC_TERRITORIES', status: 'Implemented' },

  { id: 11, section: '02 Master Data', name: 'Customer Master (GSTIN/PAN/KYC/Credit)', route: '/master/customers', api: '/api/v1/entities/customers', tables: 'customers', permission: 'MASTER_CUSTOMERS', status: 'Implemented' },
  { id: 12, section: '02 Master Data', name: 'Broker Master', route: '/master/brokers', api: '/api/v1/entities/brokers', tables: 'brokers', permission: 'MASTER_BROKERS', status: 'Implemented' },
  { id: 13, section: '02 Master Data', name: 'Product Master (Jute Categories)', route: '/master/products', api: '/api/v1/entities/products', tables: 'products', permission: 'MASTER_PRODUCTS', status: 'Implemented' },
  { id: 14, section: '02 Master Data', name: 'Product Specifications (GSM/Count/Ply)', route: '/master/specifications', api: '/api/v1/entities/product_specifications', tables: 'product_specifications', permission: 'MASTER_SPECS', status: 'Implemented' },
  { id: 15, section: '02 Master Data', name: 'Product Grades & BIS Standards', route: '/master/grades', api: '/api/v1/entities/product_grades', tables: 'product_grades', permission: 'MASTER_GRADES', status: 'Implemented' },
  { id: 16, section: '02 Master Data', name: 'Unit of Measurement & Conversions', route: '/master/uom', api: '/api/v1/entities/units_of_measure', tables: 'units_of_measure', permission: 'MASTER_UOM', status: 'Implemented' },
  { id: 17, section: '02 Master Data', name: 'Packaging & Baling Standards', route: '/master/packaging', api: '/api/v1/entities/packaging_types', tables: 'packaging_types', permission: 'MASTER_PACKAGING', status: 'Implemented' },
  { id: 18, section: '02 Master Data', name: 'Price Condition Master', route: '/master/price-conditions', api: '/api/v1/entities/price_conditions', tables: 'price_conditions', permission: 'MASTER_PRICE_COND', status: 'Implemented' },
  { id: 19, section: '02 Master Data', name: 'Payment Terms Master', route: '/master/payment-terms', api: '/api/v1/entities/payment_terms', tables: 'payment_terms', permission: 'MASTER_PAY_TERMS', status: 'Implemented' },
  { id: 20, section: '02 Master Data', name: 'Commercial & Incoterms Master', route: '/master/commercial-terms', api: '/api/v1/entities/commercial_terms', tables: 'commercial_terms', permission: 'MASTER_COMM_TERMS', status: 'Implemented' },

  { id: 21, section: '03 CRM & Pre-Sales', name: 'Lead Management', route: '/crm/leads', api: '/api/v1/entities/leads', tables: 'leads', permission: 'CRM_LEADS', status: 'Implemented' },
  { id: 22, section: '03 CRM & Pre-Sales', name: 'Opportunity Management', route: '/crm/opportunities', api: '/api/v1/entities/opportunities', tables: 'opportunities', permission: 'CRM_OPPORTUNITIES', status: 'Implemented' },
  { id: 23, section: '03 CRM & Pre-Sales', name: 'Customer Enquiries', route: '/crm/enquiries', api: '/api/v1/entities/enquiries', tables: 'enquiries', permission: 'CRM_ENQUIRIES', status: 'Implemented' },
  { id: 24, section: '03 CRM & Pre-Sales', name: 'RFQ Processing', route: '/crm/rfqs', api: '/api/v1/entities/rfqs', tables: 'rfqs', permission: 'CRM_RFQS', status: 'Implemented' },
  { id: 25, section: '03 CRM & Pre-Sales', name: 'Quotation Management & Contract Conversion', route: '/crm/quotations', api: '/api/v1/entities/quotations + POST /convert', tables: 'quotations, sales_contracts', permission: 'CRM_QUOTATIONS', status: 'Implemented' },
  { id: 26, section: '03 CRM & Pre-Sales', name: 'Price Negotiation Log', route: '/crm/negotiations', api: '/api/v1/entities/price_negotiations', tables: 'price_negotiations', permission: 'CRM_NEGOTIATIONS', status: 'Implemented' },
  { id: 27, section: '03 CRM & Pre-Sales', name: 'Product Sample Management', route: '/crm/samples', api: '/api/v1/entities/product_samples', tables: 'product_samples', permission: 'CRM_SAMPLES', status: 'Implemented' },
  { id: 28, section: '03 CRM & Pre-Sales', name: 'Customer Communications', route: '/crm/communications', api: '/api/v1/entities/customer_communications', tables: 'customer_communications', permission: 'CRM_COMMUNICATIONS', status: 'Implemented' },
  { id: 29, section: '03 CRM & Pre-Sales', name: 'Sales Pipeline Analytics', route: '/crm/opportunities', api: '/api/v1/dashboard/command-centre', tables: 'opportunities', permission: 'CRM_OPPORTUNITIES', status: 'Implemented' },
  { id: 30, section: '03 CRM & Pre-Sales', name: 'Tender Management', route: '/crm/tenders', api: '/api/v1/entities/tenders', tables: 'tenders', permission: 'CRM_TENDERS', status: 'Implemented' },

  { id: 31, section: '04 Pricing', name: 'Daily Jute Market Rate Register', route: '/pricing/market-rates', api: '/api/v1/entities/market_rates', tables: 'market_rates', permission: 'PRICING_MARKET', status: 'Implemented' },
  { id: 32, section: '04 Pricing', name: 'Dynamic Pricing Engine', route: '/pricing/engine', api: 'POST /api/v1/pricing/calculate', tables: 'products, market_rates, discount_rules', permission: 'PRICING_ENGINE', status: 'Implemented' },
  { id: 33, section: '04 Pricing', name: 'Commercial Discounts & Rebates', route: '/pricing/discounts', api: '/api/v1/entities/discount_rules', tables: 'discount_rules', permission: 'PRICING_DISCOUNTS', status: 'Implemented' },
  { id: 34, section: '04 Pricing', name: 'Historical Rate Intelligence', route: '/pricing/market-rates', api: '/api/v1/entities/market_rates', tables: 'market_rates', permission: 'PRICING_MARKET', status: 'Implemented' },
  { id: 35, section: '04 Pricing', name: 'Contract Rate Difference Settlement', route: '/pricing/rate-difference', api: '/api/v1/entities/contract_rate_adjustments', tables: 'contract_rate_adjustments', permission: 'PRICING_RATE_DIFF', status: 'Implemented' },

  { id: 36, section: '05 Contracts & Orders', name: 'Sales Contract Management', route: '/contracts/sales-contracts', api: '/api/v1/entities/sales_contracts', tables: 'sales_contracts', permission: 'CONTRACTS_SALES', status: 'Implemented' },
  { id: 37, section: '05 Contracts & Orders', name: 'Contract Amendments (Versioned)', route: '/contracts/amendments', api: '/api/v1/entities/contract_amendments', tables: 'contract_amendments, sales_contracts', permission: 'CONTRACTS_AMENDMENTS', status: 'Implemented' },
  { id: 38, section: '05 Contracts & Orders', name: 'Contract Approval Workflow', route: '/workflow/approvals', api: 'POST /api/v1/approvals/:id/decide', tables: 'approval_requests, sales_contracts', permission: 'BI_WORKFLOWS', status: 'Implemented' },
  { id: 39, section: '05 Contracts & Orders', name: 'Sales Orders & Release Orders', route: '/contracts/sales-orders', api: '/api/v1/entities/sales_orders', tables: 'sales_orders, sales_contracts', permission: 'CONTRACTS_ORDERS', status: 'Implemented' },
  { id: 40, section: '05 Contracts & Orders', name: 'Order Credit Limit & Balance Checks', route: '/contracts/sales-orders', api: 'POST /api/v1/entities/sales_orders', tables: 'sales_orders, customers, sales_contracts', permission: 'CONTRACTS_ORDERS', status: 'Implemented' },
  { id: 41, section: '05 Contracts & Orders', name: 'Contract Fulfilment Tracking', route: '/contracts/sales-contracts', api: '/api/v1/entities/sales_contracts', tables: 'sales_contracts, dispatches', permission: 'CONTRACTS_SALES', status: 'Implemented' },
  { id: 42, section: '05 Contracts & Orders', name: 'Contract Liability & Open Exposure', route: '/contracts/sales-contracts', api: '/api/v1/reports/run/R175', tables: 'sales_contracts', permission: 'CONTRACTS_SALES', status: 'Implemented' },
  { id: 43, section: '05 Contracts & Orders', name: 'Contract Renewal & Closure Controls', route: '/contracts/sales-contracts', api: 'PUT /api/v1/entities/sales_contracts/:id', tables: 'sales_contracts', permission: 'CONTRACTS_SALES', status: 'Implemented' },
  { id: 44, section: '05 Contracts & Orders', name: 'Multi-Mill Order Distribution', route: '/contracts/mill-distribution', api: '/api/v1/entities/contract_mill_allocations', tables: 'contract_mill_allocations', permission: 'CONTRACTS_MILL_DIST', status: 'Implemented' },

  { id: 45, section: '06 Production', name: 'Available-to-Promise (ATP) Integration', route: '/production/plans', api: '/api/v1/entities/production_plans', tables: 'production_plans, inventory_batches', permission: 'PROD_PLANS', status: 'Implemented' },
  { id: 46, section: '06 Production', name: 'Contract Production Allocation', route: '/production/plans', api: '/api/v1/entities/production_plans', tables: 'production_plans', permission: 'PROD_PLANS', status: 'Implemented' },
  { id: 47, section: '06 Production', name: 'Make-to-Order (MTO) Planning', route: '/production/plans', api: '/api/v1/entities/production_plans', tables: 'production_plans', permission: 'PROD_PLANS', status: 'Implemented' },
  { id: 48, section: '06 Production', name: 'Make-to-Stock (MTS) Planning', route: '/production/plans', api: '/api/v1/entities/production_plans', tables: 'production_plans', permission: 'PROD_PLANS', status: 'Implemented' },
  { id: 49, section: '06 Production', name: 'Material Requirements Planning (MRP)', route: '/production/mrp', api: '/api/v1/entities/material_requirements', tables: 'material_requirements', permission: 'PROD_MRP', status: 'Implemented' },
  { id: 50, section: '06 Production', name: 'Loom & Spindle Capacity Planning', route: '/production/capacity', api: '/api/v1/entities/production_capacity', tables: 'production_capacity', permission: 'PROD_CAPACITY', status: 'Implemented' },
  { id: 51, section: '06 Production', name: 'Production Variance Monitoring', route: '/production/plans', api: '/api/v1/analytics/percentages', tables: 'production_plans', permission: 'PROD_PLANS', status: 'Implemented' },
  { id: 52, section: '06 Production', name: 'Raw Jute Procurement Linkage', route: '/production/mrp', api: '/api/v1/entities/material_requirements', tables: 'material_requirements', permission: 'PROD_MRP', status: 'Implemented' },

  { id: 53, section: '07 Inventory', name: 'Mill-Wise Finished Goods Inventory', route: '/inventory/batches', api: '/api/v1/entities/inventory_batches', tables: 'inventory_batches, warehouses', permission: 'INV_STOCK', status: 'Implemented' },
  { id: 54, section: '07 Inventory', name: 'Transactional Stock Reservations', route: '/inventory/reservations', api: '/api/v1/entities/stock_reservations', tables: 'stock_reservations, inventory_batches', permission: 'INV_RESERVATIONS', status: 'Implemented' },
  { id: 55, section: '07 Inventory', name: 'Batch & Lot Traceability', route: '/inventory/batches', api: '/api/v1/entities/inventory_batches', tables: 'inventory_batches', permission: 'INV_STOCK', status: 'Implemented' },
  { id: 56, section: '07 Inventory', name: 'Inter-Mill Stock Transfers', route: '/inventory/transfers', api: '/api/v1/entities/stock_transfers', tables: 'stock_transfers', permission: 'INV_TRANSFERS', status: 'Implemented' },
  { id: 57, section: '07 Inventory', name: 'Multi-Unit Stock Accounting (MT/Bales)', route: '/inventory/batches', api: '/api/v1/entities/inventory_batches', tables: 'inventory_batches, products', permission: 'INV_STOCK', status: 'Implemented' },
  { id: 58, section: '07 Inventory', name: 'Standard vs Actual Weight Tracking', route: '/inventory/batches', api: '/api/v1/entities/inventory_batches', tables: 'inventory_batches, weighbridge_records', permission: 'INV_STOCK', status: 'Implemented' },

  { id: 59, section: '08 Jute Desk', name: 'Jute Yarn Sales Workbench', route: '/jute/workbench', api: 'GET /api/v1/jute/workbench', tables: 'products, inventory_batches, sales_invoices', permission: 'JUTE_PRODUCTS', status: 'Implemented' },
  { id: 60, section: '08 Jute Desk', name: 'Hessian Cloth & Bags Workbench', route: '/jute/workbench', api: 'GET /api/v1/jute/workbench', tables: 'products, inventory_batches, sales_invoices', permission: 'JUTE_PRODUCTS', status: 'Implemented' },
  { id: 61, section: '08 Jute Desk', name: 'Sacking & B-Twill Bags Workbench', route: '/jute/workbench', api: 'GET /api/v1/jute/workbench', tables: 'products, inventory_batches, sales_invoices', permission: 'JUTE_PRODUCTS', status: 'Implemented' },
  { id: 62, section: '08 Jute Desk', name: 'Raw Jute Trading Workbench', route: '/jute/workbench', api: 'GET /api/v1/jute/workbench', tables: 'products, inventory_batches, sales_invoices', permission: 'JUTE_PRODUCTS', status: 'Implemented' },
  { id: 63, section: '08 Jute Desk', name: 'Jute Waste & By-Products Workbench', route: '/jute/workbench', api: '/api/v1/jute/workbench', tables: 'products, inventory_batches, sales_invoices', permission: 'JUTE_PRODUCTS', status: 'Implemented' },

  { id: 64, section: '09 Quality', name: 'Pre-Dispatch Quality Inspections', route: '/quality/inspections', api: '/api/v1/entities/quality_inspections', tables: 'quality_inspections', permission: 'QUAL_INSPECTIONS', status: 'Implemented' },
  { id: 65, section: '09 Quality', name: 'Buyer Specification Tolerance Verification', route: '/quality/inspections', api: '/api/v1/entities/quality_inspections', tables: 'quality_inspections, product_specifications', permission: 'QUAL_INSPECTIONS', status: 'Implemented' },
  { id: 66, section: '09 Quality', name: 'Laboratory Testing (Moisture/Tensile/GSM)', route: '/quality/lab-tests', api: '/api/v1/entities/laboratory_tests', tables: 'laboratory_tests', permission: 'QUAL_LAB', status: 'Implemented' },
  { id: 67, section: '09 Quality', name: 'BIS Certificate of Analysis (COA)', route: '/quality/lab-tests', api: '/api/v1/entities/laboratory_tests', tables: 'laboratory_tests', permission: 'QUAL_LAB', status: 'Implemented' },
  { id: 68, section: '09 Quality', name: 'Quality Deviation Logging', route: '/quality/claims', api: '/api/v1/entities/quality_claims', tables: 'quality_claims', permission: 'QUAL_CLAIMS', status: 'Implemented' },
  { id: 69, section: '09 Quality', name: 'Contractual Moisture Deductions', route: '/quality/claims', api: '/api/v1/entities/quality_claims', tables: 'quality_claims', permission: 'QUAL_CLAIMS', status: 'Implemented' },
  { id: 70, section: '09 Quality', name: 'Customer Quality Claims', route: '/quality/claims', api: '/api/v1/entities/quality_claims', tables: 'quality_claims', permission: 'QUAL_CLAIMS', status: 'Implemented' },
  { id: 71, section: '09 Quality', name: 'Lot Rejections & Rework', route: '/quality/claims', api: '/api/v1/entities/quality_claims', tables: 'quality_claims, quality_inspections', permission: 'QUAL_CLAIMS', status: 'Implemented' },
  { id: 72, section: '09 Quality', name: 'BIS / Statutory Quality Compliance', route: '/quality/lab-tests', api: '/api/v1/entities/laboratory_tests', tables: 'laboratory_tests, product_grades', permission: 'QUAL_LAB', status: 'Implemented' },
  { id: 73, section: '09 Quality', name: 'Inspection Acceptance Ratio Tracking', route: '/quality/inspections', api: '/api/v1/analytics/percentages', tables: 'quality_inspections', permission: 'QUAL_INSPECTIONS', status: 'Implemented' },
  { id: 74, section: '09 Quality', name: 'CAPA (Corrective & Preventive Action)', route: '/quality/claims', api: '/api/v1/entities/quality_claims', tables: 'quality_claims', permission: 'QUAL_CLAIMS', status: 'Implemented' },

  { id: 75, section: '10 Logistics', name: 'Customer Delivery Schedules', route: '/logistics/schedules', api: '/api/v1/entities/delivery_schedules', tables: 'delivery_schedules', permission: 'LOG_SCHEDULES', status: 'Implemented' },
  { id: 76, section: '10 Logistics', name: 'Daily Mill Dispatch Planning', route: '/logistics/schedules', api: '/api/v1/entities/delivery_schedules', tables: 'delivery_schedules', permission: 'LOG_SCHEDULES', status: 'Implemented' },
  { id: 77, section: '10 Logistics', name: 'Transporter Master & Rate Contracts', route: '/logistics/fleet', api: '/api/v1/entities/transporters', tables: 'transporters', permission: 'LOG_FLEET', status: 'Implemented' },
  { id: 78, section: '10 Logistics', name: 'Vehicle & Driver Documentation', route: '/logistics/fleet', api: '/api/v1/entities/transporters', tables: 'vehicles, transporters', permission: 'LOG_FLEET', status: 'Implemented' },
  { id: 79, section: '10 Logistics', name: 'Mill Gate Entry & Exit Control', route: '/logistics/fleet', api: '/api/v1/entities/dispatches', tables: 'gate_entries, dispatches', permission: 'LOG_FLEET', status: 'Implemented' },
  { id: 80, section: '10 Logistics', name: 'Weighbridge Gross/Tare/Net Integration', route: '/logistics/weighbridge', api: 'GET/POST /api/v1/weighbridge', tables: 'weighbridge_records', permission: 'LOG_WEIGHBRIDGE', status: 'Configuration Required', note: 'Manual entry & variance engine active; live serial/TCP scale adapter requires mill hardware configuration.' },
  { id: 81, section: '10 Logistics', name: 'Bale Loading & Packing Lists', route: '/logistics/dispatches', api: '/api/v1/entities/dispatches', tables: 'dispatches', permission: 'LOG_DISPATCHES', status: 'Implemented' },
  { id: 82, section: '10 Logistics', name: 'LR / Consignment Notes', route: '/logistics/dispatches', api: '/api/v1/entities/dispatches', tables: 'dispatches', permission: 'LOG_DISPATCHES', status: 'Implemented' },
  { id: 83, section: '10 Logistics', name: 'Freight Costing & Recovery', route: '/logistics/dispatches', api: '/api/v1/entities/dispatches', tables: 'dispatches', permission: 'LOG_DISPATCHES', status: 'Implemented' },
  { id: 84, section: '10 Logistics', name: 'Transit Tracking & Proof of Delivery (POD)', route: '/logistics/dispatches', api: '/api/v1/entities/dispatches', tables: 'dispatches', permission: 'LOG_DISPATCHES', status: 'Implemented' },
  { id: 85, section: '10 Logistics', name: 'Short-Weight Variance & Settlement', route: '/logistics/weighbridge', api: 'GET/POST /api/v1/weighbridge', tables: 'weighbridge_records', permission: 'LOG_WEIGHBRIDGE', status: 'Implemented' },
  { id: 86, section: '10 Logistics', name: 'Excess Delivery Tolerance Control', route: '/logistics/dispatches', api: '/api/v1/entities/dispatches', tables: 'dispatches, sales_contracts', permission: 'LOG_DISPATCHES', status: 'Implemented' },

  { id: 87, section: '11 Billing & Finance', name: 'GST Sales Invoicing (CGST/SGST/IGST)', route: '/finance/invoices', api: '/api/v1/entities/sales_invoices', tables: 'sales_invoices', permission: 'FIN_INVOICES', status: 'Implemented' },
  { id: 88, section: '11 Billing & Finance', name: 'E-Invoice (IRP/GSP) Readiness', route: '/finance/invoices', api: '/api/v1/entities/sales_invoices', tables: 'sales_invoices', permission: 'FIN_INVOICES', status: 'Configuration Required', note: 'Schema, HSN & payload validation built; live IRN/QR generation requires authorised GST GSP credentials.' },
  { id: 89, section: '11 Billing & Finance', name: 'E-Way Bill Readiness', route: '/finance/invoices', api: '/api/v1/entities/sales_invoices', tables: 'sales_invoices, dispatches', permission: 'FIN_INVOICES', status: 'Configuration Required', note: 'Requires NIC E-Way Bill API credentials via environment variables.' },
  { id: 90, section: '11 Billing & Finance', name: 'Credit Limit & Exposure Control', route: '/finance/receipts', api: '/api/v1/entities/sales_orders', tables: 'customers, sales_orders, sales_invoices', permission: 'FIN_RECEIPTS', status: 'Implemented' },
  { id: 91, section: '11 Billing & Finance', name: 'Customer Receipts & Invoice Allocation', route: '/finance/receipts', api: '/api/v1/entities/customer_receipts', tables: 'customer_receipts, sales_invoices', permission: 'FIN_RECEIPTS', status: 'Implemented' },
  { id: 92, section: '11 Billing & Finance', name: 'Customer Advances Management', route: '/finance/receipts', api: '/api/v1/entities/customer_receipts', tables: 'customer_receipts', permission: 'FIN_RECEIPTS', status: 'Implemented' },
  { id: 93, section: '11 Billing & Finance', name: 'Accounts Receivable & Ageing Analysis', route: '/analytics/mis-reports', api: 'GET /api/v1/reports/run/R197', tables: 'sales_invoices, customers', permission: 'BI_MIS_REPORTS', status: 'Implemented' },
  { id: 94, section: '11 Billing & Finance', name: 'Overdue Payment Follow-ups', route: '/finance/receipts', api: 'GET /api/v1/reports/run/R198', tables: 'sales_invoices, customer_communications', permission: 'FIN_RECEIPTS', status: 'Implemented' },
  { id: 95, section: '11 Billing & Finance', name: 'Credit & Debit Notes', route: '/finance/credit-debit-notes', api: '/api/v1/entities/credit_debit_notes', tables: 'credit_debit_notes', permission: 'FIN_NOTES', status: 'Implemented' },
  { id: 96, section: '11 Billing & Finance', name: 'Contract Cost Sheet (Costing Only — No Profit Margin)', route: '/finance/cost-sheets', api: '/api/v1/entities/contract_cost_sheets', tables: 'contract_cost_sheets', permission: 'FIN_COST_SHEET', status: 'Implemented' },

  { id: 97, section: '12 Brokerage', name: 'Brokerage Rules Configuration', route: '/brokerage/rules', api: '/api/v1/entities/brokerage_rules', tables: 'brokerage_rules', permission: 'BROK_RULES', status: 'Implemented' },
  { id: 98, section: '12 Brokerage', name: 'Brokerage Register & Accruals', route: '/brokerage/settlements', api: '/api/v1/entities/broker_commission_accruals', tables: 'broker_commission_accruals', permission: 'BROK_SETTLEMENTS', status: 'Implemented' },
  { id: 99, section: '12 Brokerage', name: 'Commission Approval & Settlement', route: '/brokerage/settlements', api: '/api/v1/entities/broker_commission_accruals', tables: 'broker_commission_accruals, approval_requests', permission: 'BROK_SETTLEMENTS', status: 'Implemented' },
  { id: 100, section: '12 Brokerage', name: 'Broker Performance Scorecard', route: '/analytics/mis-reports', api: 'GET /api/v1/reports/run/R203', tables: 'brokers, sales_contracts, broker_commission_accruals', permission: 'BI_MIS_REPORTS', status: 'Implemented' },

  { id: 101, section: '13 Trade Channels', name: 'Domestic Sales Management', route: '/contracts/sales-contracts', api: '/api/v1/entities/sales_contracts', tables: 'sales_contracts, sales_invoices', permission: 'CONTRACTS_SALES', status: 'Implemented' },
  { id: 102, section: '13 Trade Channels', name: 'Export Sales Management', route: '/trade/exports', api: '/api/v1/entities/export_orders', tables: 'export_orders', permission: 'TRADE_EXPORTS', status: 'Implemented' },
  { id: 103, section: '13 Trade Channels', name: 'Government JCO / DGS&D Orders', route: '/trade/government', api: '/api/v1/entities/government_orders', tables: 'government_orders', permission: 'TRADE_GOVT', status: 'Implemented' },
  { id: 104, section: '13 Trade Channels', name: 'Jute Packaging Act Compulsory Allocation', route: '/trade/government', api: '/api/v1/entities/government_orders', tables: 'government_orders', permission: 'TRADE_GOVT', status: 'Implemented' },
  { id: 105, section: '13 Trade Channels', name: 'State Agency Multi-Mill Allocation', route: '/trade/government', api: '/api/v1/entities/government_orders', tables: 'government_orders, contract_mill_allocations', permission: 'TRADE_GOVT', status: 'Implemented' },
  { id: 106, section: '13 Trade Channels', name: 'Multi-Currency & FX Rate Management', route: '/trade/exports', api: '/api/v1/lookups', tables: 'currencies, export_orders', permission: 'TRADE_EXPORTS', status: 'Implemented' },
  { id: 107, section: '13 Trade Channels', name: 'Export Letters of Credit (LC) Tracking', route: '/trade/exports', api: '/api/v1/entities/export_orders', tables: 'export_orders', permission: 'TRADE_EXPORTS', status: 'Implemented' },
  { id: 108, section: '13 Trade Channels', name: 'Container Stuffing & Shipping Bills', route: '/trade/exports', api: '/api/v1/entities/export_orders', tables: 'export_orders', permission: 'TRADE_EXPORTS', status: 'Implemented' },
  { id: 109, section: '13 Trade Channels', name: 'Port Dispatch & Bill of Lading', route: '/trade/exports', api: '/api/v1/entities/export_orders', tables: 'export_orders', permission: 'TRADE_EXPORTS', status: 'Implemented' },
  { id: 110, section: '13 Trade Channels', name: 'Intercompany Sales & Settlements', route: '/trade/intercompany', api: '/api/v1/entities/intercompany_transactions', tables: 'intercompany_transactions', permission: 'TRADE_INTERCO', status: 'Implemented' },

  { id: 111, section: '14 Returns & Perf', name: 'Sales Returns & Replacements', route: '/returns/manage', api: '/api/v1/entities/sales_returns', tables: 'sales_returns', permission: 'RET_REPLACEMENTS', status: 'Implemented' },
  { id: 112, section: '14 Returns & Perf', name: 'Customer Scorecards & Complaints', route: '/returns/exceptions', api: '/api/v1/entities/customer_complaints', tables: 'customer_complaints, customers', permission: 'RET_EXCEPTIONS', status: 'Implemented' },
  { id: 113, section: '14 Returns & Perf', name: 'Sales Exception & Escalation Tracking', route: '/analytics/mis-reports', api: 'GET /api/v1/reports/run/R215', tables: 'sales_contracts, sales_invoices, quality_claims', permission: 'BI_MIS_REPORTS', status: 'Implemented' },

  { id: 114, section: '15 BI & Governance', name: 'Commercial Performance Analysis (Non-Profit)', route: '/executive/dashboard', api: 'GET /api/v1/dashboard/executive', tables: 'sales_contracts, sales_invoices, dispatches', permission: 'EXEC_DASHBOARD', status: 'Implemented' },
  { id: 115, section: '15 BI & Governance', name: 'Enterprise BI & MIS Studio', route: '/analytics/mis-reports', api: 'GET /api/v1/reports/catalog', tables: 'All operational tables', permission: 'BI_MIS_REPORTS', status: 'Implemented' },
  { id: 116, section: '15 BI & Governance', name: 'Statistical Predictive & Risk Analytics', route: '/executive/forecasting', api: 'GET /api/v1/analytics/forecasts', tables: 'sales_invoices, sales_contracts, customers', permission: 'EXEC_FORECAST', status: 'Implemented' },
  { id: 117, section: '15 BI & Governance', name: 'Multi-Level Workflow & Maker-Checker Approvals', route: '/workflow/approvals', api: 'GET/POST /api/v1/approvals', tables: 'approval_requests', permission: 'BI_WORKFLOWS', status: 'Implemented' },
  { id: 118, section: '15 BI & Governance', name: 'Centralised Document Vault', route: '/workflow/documents', api: '/api/v1/entities/documents', tables: 'documents', permission: 'BI_DOCUMENTS', status: 'Implemented' },
  { id: 119, section: '15 BI & Governance', name: 'User, Role & 22-Action Permission Security', route: '/admin/permissions', api: '/api/v1/admin/*', tables: 'users, roles, role_permissions, user_permissions, user_sessions', permission: 'ADMIN_ROLES', status: 'Implemented' },
  { id: 120, section: '15 BI & Governance', name: 'Immutable Audit Trail & DB Inspector', route: '/admin/audit', api: '/api/v1/admin/audit-logs + /database/tables', tables: 'audit_logs, permission_change_logs, backup_history', permission: 'ADMIN_AUDIT', status: 'Implemented' },
];

const PERCENTAGE_NAMES_121_TO_170 = [
  'Sales Growth %', 'Sales Target Achievement %', 'Sales Budget Variance %', 'Contract Fulfilment %', 'Contract Pending %',
  'Contract Cancellation %', 'Order Conversion %', 'Quotation Conversion %', 'Enquiry to Order %', 'On-Time Delivery %',
  'Delayed Delivery %', 'Partial Delivery %', 'Excess Delivery %', 'Short Delivery %', 'Customer Retention %',
  'Repeat Order %', 'New Customer Acquisition %', 'Customer Concentration %', 'Top 10 Customers Sales Share %', 'Customer Credit Utilisation %',
  'Broker Sales Contribution %', 'Brokerage Cost %', 'Broker Target Achievement %', 'Domestic Sales Share %', 'Export Sales Share %',
  'Government Sales Share %', 'Intercompany Sales Share %', 'Product Category Sales Share %', 'Mill-Wise Sales Contribution %', 'Sales Return %',
  'Quality Rejection %', 'Moisture Deduction %', 'Short Weight %', 'Weight Variance %', 'Discount %',
  'Rebate %', 'Freight Cost %', 'Collection Efficiency %', 'Payment Overdue %', 'Advance Payment %',
  'Receivable Ageing Bucket %', 'Bad Debt / Provision %', 'Inventory Turnover / Sales-to-Stock %', 'Stock Reservation %', 'Production-to-Sales Alignment %',
  'Capacity Utilisation %', 'Market Price Variance %', 'Rate Realisation %', 'Tender Win %', 'Overall Commercial Performance %',
];

const MIS_REPORT_NAMES_171_TO_220 = [
  'Daily Sales Report', 'Monthly Sales Report', 'Yearly Sales Summary', 'Sales Contract Register', 'Pending Contract Report',
  'Contract Fulfilment Status Report', 'Contract Amendment History', 'Contract Liability Report', 'Sales Order Register', 'Pending Sales Order Report',
  'Customer-Wise Sales Summary', 'Broker-Wise Sales Summary', 'Product-Wise Sales Summary', 'Category-Wise Jute Sales', 'Mill-Wise Sales Performance',
  'Territory-Wise Sales Report', 'Domestic vs Export vs Govt Sales', 'Enquiry & Quotation Register', 'Quotation Conversion Report', 'Sales Pipeline Report',
  'Tender Register & Win/Loss', 'Market Rate Trend Report', 'Rate Realisation & Variance Report', 'Discount & Rebate Register', 'Production vs Contract Allocation',
  'Available-to-Promise (ATP) Report', 'Finished Goods Stock Summary', 'Batch-Wise Inventory Report', 'Reserved Stock Report', 'Inter-Mill Transfer Register',
  'Quality Inspection Summary', 'Lab Test & BIS Certificate Register', 'Quality Claims & Moisture Deduction', 'Daily Dispatch Register', 'Weighbridge Variance & Short Weight',
  'Transporter Freight & Performance', 'Proof of Delivery (POD) Pending', 'GST Sales Invoice Register', 'E-Invoice & E-Way Bill Status', 'Customer Ledger Summary',
  'Receivable Ageing Report', 'Overdue Payment Report', 'Customer Advance Balance Report', 'Credit & Debit Note Register', 'Contract Cost Sheet Report',
  'Broker Commission Accrual Register', 'Broker Settlement & Performance', 'Export Sales, LC & Shipment Register', 'Government JCO Order Status', 'Sales Return, Exception & Consolidated MIS',
];

const PLATFORM_CAPABILITIES_221_TO_250 = [
  'Global Multi-Entity Search (Ctrl+K)', 'Company & Mill Context Switcher', 'Indian Number Format Toggle (Standard vs Lakh/Crore)', 'Dark / Light Enterprise Theme Persistence', 'Server-Side Filtering & Sorting',
  'Dynamic Column Visibility Selector', 'Dynamic Grouping & Subtotal Aggregation', 'Summable Grand Totals Row', 'SAP-Style Order-to-Cash Document Flow Tracer', 'Drawer-Based Data Entry with Draft & Submit',
  'Unsaved Form Change Warning Guard', 'Excel (.xlsx) Branded Multi-Row Export', 'PDF Branded Report Export with Totals & Signatures', 'Formula-Injection-Safe CSV Export', 'Print-Optimised CSS View',
  'Interactive Pivot Table Analysis in MIS Studio', 'Interactive Recharts Data Visualisations', 'Multi-Period Comparative Analytics', 'Saved Report Configurations', 'Report Scheduling & Distribution Metadata',
  'In-App Notification Centre & Alerts', 'Role-Based Sidebar Auto-Hiding', 'Immediate Permission Enforcement (No Restart)', 'Deny-by-Default API RBAC Middleware', 'Per-User Explicit Allow/Deny Permission Overrides',
  'Maker-Checker Approval Control', 'Brute-Force Login Rate Limit & 5-Attempt Lockout', 'Safe Read-Only Database Table Inspector (Redacted)', 'PostgreSQL sales/velora Migration & Isolation Guard', 'Ubuntu Port 3011 Systemd/Nginx/Backup Production Kit',
];

export const REQUIREMENTS_250: RequirementTrace[] = [
  ...SECTION_1_TO_15,
  ...PERCENTAGE_NAMES_121_TO_170.map((name, idx): RequirementTrace => ({
    id: 121 + idx,
    section: '16 Percentage KPIs',
    name,
    route: '/analytics/percentages',
    api: 'GET /api/v1/analytics/percentages',
    tables: 'Real SQL aggregations across operational tables',
    permission: 'BI_PERCENTAGES',
    status: 'Implemented',
  })),
  ...MIS_REPORT_NAMES_171_TO_220.map((name, idx): RequirementTrace => ({
    id: 171 + idx,
    section: '17–18 MIS Reports',
    name,
    route: '/analytics/mis-reports',
    api: `GET /api/v1/reports/run/R${171 + idx}`,
    tables: 'Scoped SQL report views',
    permission: 'BI_MIS_REPORTS',
    status: 'Implemented',
  })),
  ...PLATFORM_CAPABILITIES_221_TO_250.map((name, idx): RequirementTrace => ({
    id: 221 + idx,
    section: '18 Platform & Security',
    name,
    route: idx >= 21 ? '/admin/overview' : '/analytics/mis-reports',
    api: idx >= 21 ? '/api/v1/admin/*' : '/api/v1/*',
    tables: 'System-wide platform & security architecture',
    permission: idx >= 21 ? 'ADMIN_DASHBOARD' : 'BI_MIS_REPORTS',
    status: name.includes('Scheduling') ? 'Configuration Required' : 'Implemented',
    note: name.includes('Scheduling') ? 'Schedule metadata persisted; automated email dispatch requires SMTP configuration.' : undefined,
  })),
];
