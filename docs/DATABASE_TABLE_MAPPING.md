# Velora ERP — Complete PostgreSQL (`sale`) Table-to-Frontend Mapping & Cleanup Proposal

**Primary Database:** `sale` (`public` schema, user `velora_app`)  
**Schema Source Audited:** `database/schema/velora_postgres.sql` + `database/migrations/*.sql`  
**Total Application-Owned Base Tables in Schema:** `95`  
**Database Views / Materialized Views / Stored Functions / Triggers / DB-Level FKs in Schema Dump:** `0` (All relational integrity and workflows are enforced cleanly in Node.js/TypeScript services & transactions; see `scripts/backup.sh` for logical `pg_dump` backups.)

---

## Classification Summary

| Classification | Count | Meaning |
| --- | ---: | --- |
| **SYSTEM** | 17 | Internal authentication, RBAC, session, audit, backup, notifications, configuration |
| **SHARED** | 14 | Shared core company, mill, financial year, master & reference tables |
| **ACTIVE** | 57 | Core business module and transaction tables actively wired to UI + API |
| **REVIEW REQUIRED** | 2 | Dual-synced / overlapping masters (`packaging_types`, `units_of_measure`) awaiting live `sale` row audit |
| **UNUSED / LEGACY (Proposed Deletion)** | 5 | Confirmed obsolete/unreferenced (`vehicles`, `warehouses`, `stock_transfers`, `intercompany_transactions`, `contract_mill_allocations`) |
| **Total** | **95** | Complete inventory of `database/schema/velora_postgres.sql` |

---

## 1. SYSTEM Tables (17)

| # | Schema.Table | Cols | Primary Key | Backend Services & Routes | Frontend Consumer / Workflow | Classification |
| --- | --- | ---: | --- | --- | --- | --- |
| 1 | `public.users` | 23 | `id` | `auth.ts`, `admin.ts`, `authMiddleware` | Login, User Mgmt, RBAC | **SYSTEM** |
| 2 | `public.roles` | 9 | `id` | `auth.ts`, `admin.ts` | Admin Roles & Permissions Matrix | **SYSTEM** |
| 3 | `public.role_permissions` | 6 | `(role_id, module_code)` / `id` | `auth.ts`, `admin.ts` | Role Permission Matrix | **SYSTEM** |
| 4 | `public.user_permissions` | 7 | `id` | `auth.ts`, `admin.ts` | Per-User Permission Overrides | **SYSTEM** |
| 5 | `public.user_company_access` | 2 | `(user_id, company_id)` | `auth.ts`, `admin.ts` | Authorized Company Scope (`comp-bjcl`) | **SYSTEM** |
| 6 | `public.user_mill_access` | 2 | `(user_id, mill_id)` | `auth.ts`, `admin.ts` | Authorized Mill Scope (`mill-bally`) | **SYSTEM** |
| 7 | `public.user_sessions` | 10 | `id` | `auth.ts` | HttpOnly Cookie / Bearer Session Store | **SYSTEM** |
| 8 | `public.user_preferences` | 6 | `user_id` | `auth.ts` (`/preferences`) | Theme Mode, Indian Number Notation | **SYSTEM** |
| 9 | `public.login_attempts` | 7 | `id` | `auth.ts`, `admin.ts` | Brute-Force Lockout & Security Feed | **SYSTEM** |
| 10 | `public.password_reset_tokens` | 6 | `id` | `auth.ts` (`/forgot-password`) | Password Recovery Tokens | **SYSTEM** |
| 11 | `public.permission_change_logs` | 7 | `id` | `admin.ts` | RBAC Change History | **SYSTEM** |
| 12 | `public.audit_logs` | 16 | `id` | `auth.ts` (`writeAuditLog`), `admin.ts` | Immutable CRUD & Security Audit Trail | **SYSTEM** |
| 13 | `public.backup_history` | 9 | `id` | `admin.ts` (`/backups/run`) | Admin DB Backup Metadata Log | **SYSTEM** |
| 14 | `public.application_settings` | 6 | `setting_key` | `auth.ts`, `admin.ts` | Company Branding, GSTIN, Version Config | **SYSTEM** |
| 15 | `public.modules` | 7 | `code` | `auth.ts`, `admin.ts` | Module Catalog Sync | **SYSTEM** |
| 16 | `public.notifications` | 10 | `id` | `erp.ts` | Top-Bar Alert Bell & Mark-Read Flow | **SYSTEM** |
| 17 | `public.saved_reports` | 9 | `id` | `erp.ts` (`/reports/saved`) | Saved MIS Report Views & Schedules | **SYSTEM** |

---

## 2. SHARED Tables (14)

| # | Schema.Table | Cols | Purpose | Backend Services & Routes | Frontend Modules | Classification |
| --- | --- | ---: | --- | --- | --- | --- |
| 18 | `public.companies` | 16 | Legal entity (`comp-bjcl`, Bally Jute Co. Ltd.) | `auth.ts`, `admin.ts`, `erp.ts`, `reports.ts` | Global Header, Tax Invoice, Lookups | **SHARED** |
| 19 | `public.mills` | 13 | Manufacturing unit (`mill-bally`) | `auth.ts`, `admin.ts`, `erp.ts`, `reports.ts` | Executive Dashboard, Dispatches, Reports | **SHARED** |
| 20 | `public.financial_years` | 9 | Accounting FY periods (FY 2026-2027) | `auth.ts`, `erp.ts` (`/lookups`) | Header FY Switcher | **SHARED** |
| 21 | `public.departments` | 7 | Commercial / Production departments | `auth.ts`, `admin.ts` | Admin User Directory | **SHARED** |
| 22 | `public.currencies` | 6 | INR, USD, EUR, GBP exchange master | `erp.ts` (`/lookups`) | Export Contracts & Invoices | **SHARED** |
| 23 | `public.customers` | 24 | Buyer/Party master, GSTIN, rate basis, credit | `erp.ts`, `velora.ts`, `analytics.ts`, `reports.ts` | Customer Master, F11 Pickers, All Sales | **SHARED** |
| 24 | `public.brokers` | 15 | Broker master & commission percentages | `erp.ts`, `velora.ts`, `analytics.ts`, `reports.ts` | Broker Master, Allocations, Contracts | **SHARED** |
| 25 | `public.products` | 15 | Product, HSN & Grade fallback master | `qualityMaster.ts`, `erp.ts`, `analytics.ts`, `reports.ts` | Product & HSN Master (`/master/products`) | **SHARED** |
| 26 | `public.qulity_master` | 2 | Authoritative Jute Quality master (`BUYERQUALITYID`, `BUYERQUALITYNAME`) | `qualityMaster.ts`, `velora.ts`, `erp.ts`, `reports.ts` | Contract, Proforma, PCSO & Invoice F11 Pickers | **SHARED** |
| 27 | `public.Packing_Master` | 8 | Authoritative Packing Master (`uom`, `packing`, `qty`, `status`) | `packingMaster.ts`, `velora.ts` (`/packing-master`), `erp.ts` (`/entities/packaging_types`) | Packing Master (`/master/packaging`) & Sales F11 | **SHARED** |
| 28 | `public.unit_master` | 10 | Unit Master (`MASTER_UNIT`) | `erp.ts`, `velora.ts` (`/lookups`) | Unit Master (`/master/units`) & UOM Calc | **SHARED** |
| 29 | `public.godowns` | 12 | Finished goods & bale godowns | `erp.ts` (`/entities/godowns`, `/lookups`) | Godowns (`/inventory/godowns`), Bale Register | **SHARED** |
| 30 | `public.territories` | 10 | Sales zones & domestic/export territories | `erp.ts` (`/entities/territories`, `/lookups`) | Territory Master (`/master/territories`) | **SHARED** |
| 31 | `public.transporters` | 12 | Road/rail transporters & GSTIN | `erp.ts`, `velora.ts` (`/lookups`) | Transporters (`/logistics/fleet`), Invoices | **SHARED** |

---

## 3. ACTIVE Business Tables (57)

| # | Schema.Table | Cols | Backend Route / Service | Frontend Route / Module | Classification |
| --- | --- | ---: | --- | --- | --- |
| 32 | `public.approval_requests` | 21 | `erp.ts` (`/approvals`), `analytics.ts` | `/workflow/approvals` (`WorkflowApprovals.tsx`) | **ACTIVE** |
| 33 | `public.bales` | 27 | `erp.ts` (`/entities/bales`, `/lookups`) | `/inventory/bales` (`BaleManagementPage.tsx`) | **ACTIVE** |
| 34 | `public.broker_commission_accruals` | 18 | `erp.ts`, `analytics.ts`, `reports.ts` | `/finance/brokerage` (`GenericModulePage.tsx`) | **ACTIVE** |
| 35 | `public.brokerage_rules` | 12 | `erp.ts` (`/entities/brokerage_rules`) | `/pricing/brokerage` (`GenericModulePage.tsx`) | **ACTIVE** |
| 36 | `public.commercial_terms` | 8 | `erp.ts` (`/entities/commercial_terms`, `/lookups`) | `/master/commercial-terms` | **ACTIVE** |
| 37 | `public.contract_amendments` | 17 | `erp.ts` (`/entities/contract_amendments`, `/document-flow`) | `/contracts/amendments` | **ACTIVE** |
| 38 | `public.contract_cost_sheets` | 18 | `erp.ts` (`/entities/contract_cost_sheets`) | `/finance/cost-sheets` | **ACTIVE** |
| 39 | `public.contract_rate_adjustments` | 12 | `erp.ts` (`/entities/contract_rate_adjustments`) | `/contracts/rate-adjustments` | **ACTIVE** |
| 40 | `public.credit_debit_notes` | 15 | `erp.ts`, `velora.ts`, `analytics.ts`, `reports.ts` | `/finance/credit-debit-notes`, Process CDN IRN | **ACTIVE** |
| 41 | `public.customer_communications` | 11 | `erp.ts` (`/entities/customer_communications`) | `/crm/communications` | **ACTIVE** |
| 42 | `public.customer_complaints` | 14 | `erp.ts` (`/entities/customer_complaints`) | `/returns/exceptions` | **ACTIVE** |
| 43 | `public.customer_receipts` | 19 | `erp.ts`, `analytics.ts`, `reports.ts` | `/finance/receipts` | **ACTIVE** |
| 44 | `public.delivery_orders` | 22 | `erp.ts` (`/entities/delivery_orders`, `/lookups`) | `/logistics/delivery-orders` | **ACTIVE** |
| 45 | `public.delivery_schedules` | 15 | `erp.ts` (`/entities/delivery_schedules`) | `/logistics/schedules` | **ACTIVE** |
| 46 | `public.discount_rules` | 11 | `erp.ts` (`/entities/discount_rules`, `/pricing/calculate`) | `/pricing/discounts`, Dynamic Pricing | **ACTIVE** |
| 47 | `public.dispatches` | 34 | `erp.ts`, `analytics.ts`, `reports.ts` | `/logistics/dispatches` | **ACTIVE** |
| 48 | `public.documents` | 14 | `erp.ts` (`/entities/documents`) | `/analytics/documents` | **ACTIVE** |
| 49 | `public.enquiries` | 15 | `erp.ts`, `analytics.ts`, `reports.ts` | `/crm/enquiries` | **ACTIVE** |
| 50 | `public.export_arn_entries` | 7 | `velora.ts` (`/export-arns`, `/lookups`) | `/velora/export-arn` (`VeloraOperationsPages.tsx`) | **ACTIVE** |
| 51 | `public.export_orders` | 27 | `erp.ts` (`/entities/export_orders`), `reports.ts` | `/trade/export` | **ACTIVE** |
| 52 | `public.freight_entries` | 13 | `velora.ts` (`/freight-entries`) | `/velora/freight-entry` (`VeloraOperationsPages.tsx`) | **ACTIVE** |
| 53 | `public.gate_passes` | 25 | `erp.ts` (`/entities/gate_passes`) | `/logistics/gate-passes` | **ACTIVE** |
| 54 | `public.government_orders` | 32 | `erp.ts` (`/jute-smart/summary`, `/entities/government_orders`), `velora.ts` | `/trade/jute-smart`, `/velora/pcso-order` | **ACTIVE** |
| 55 | `public.inventory_batches` | 19 | `erp.ts` (`/entities/inventory_batches`, `/jute/workbench`, `/lookups`) | `/inventory/batches`, Jute Product Desk | **ACTIVE** |
| 56 | `public.iw_entries` | 18 | `velora.ts` (`/iw-entries`, `/lookups`) | `/velora/iw-entry`, `/velora/container-rent` | **ACTIVE** |
| 57 | `public.jc_tds_entries` | 15 | `velora.ts` (`/jc-tds`) | `/velora/jc-tds` (`VeloraOperationsPages.tsx`) | **ACTIVE** |
| 58 | `public.laboratory_tests` | 18 | `erp.ts` (`/entities/laboratory_tests`) | `/quality/lab-tests` | **ACTIVE** |
| 59 | `public.leads` | 15 | `erp.ts` (`/entities/leads`) | `/crm/leads` | **ACTIVE** |
| 60 | `public.market_intelligence` | 12 | `erp.ts` (`/entities/market_intelligence`) | `/executive/intelligence` | **ACTIVE** |
| 61 | `public.market_rates` | 11 | `erp.ts` (`/entities/market_rates`, `/pricing/calculate`) | `/pricing/market-rates`, Dynamic Pricing | **ACTIVE** |
| 62 | `public.material_requirements` | 15 | `erp.ts` (`/entities/material_requirements`) | `/production/mrp` | **ACTIVE** |
| 63 | `public.opportunities` | 15 | `erp.ts`, `analytics.ts`, `reports.ts` | `/crm/opportunities` | **ACTIVE** |
| 64 | `public.pack_stock_entries` | 16 | `velora.ts` (`/pack-stock`) | `/velora/pack-stock` (`VeloraOperationsPages.tsx`) | **ACTIVE** |
| 65 | `public.payment_terms` | 8 | `erp.ts` (`/entities/payment_terms`, `/lookups`) | `/master/payment-terms` | **ACTIVE** |
| 66 | `public.pdlsc_certificates` | 21 | `erp.ts` (`/jute-smart/summary`, `/entities/pdlsc_certificates`) | `/trade/jute-smart` (`GovernmentJuteSmartPage.tsx`) | **ACTIVE** |
| 67 | `public.price_conditions` | 7 | `erp.ts` (`/entities/price_conditions`) | `/master/price-conditions` | **ACTIVE** |
| 68 | `public.price_negotiations` | 13 | `erp.ts` (`/entities/price_negotiations`) | `/pricing/negotiations` | **ACTIVE** |
| 69 | `public.product_grades` | 8 | `erp.ts` (`/entities/product_grades`, `/lookups`) | `/master/grades` | **ACTIVE** |
| 70 | `public.product_samples` | 13 | `erp.ts` (`/entities/product_samples`) | `/crm/samples` | **ACTIVE** |
| 71 | `public.product_specifications` | 13 | `erp.ts` (`/entities/product_specifications`, `/lookups`) | `/master/specifications` | **ACTIVE** |
| 72 | `public.production_capacity` | 11 | `erp.ts` (`/entities/production_capacity`), `analytics.ts` | `/production/capacity` | **ACTIVE** |
| 73 | `public.production_plans` | 16 | `erp.ts` (`/entities/production_plans`), `reports.ts` | `/production/plans` | **ACTIVE** |
| 74 | `public.proforma_invoices` | 64 | `velora.ts` (`/proformas`, `/lookups`) | `/velora/proforma-invoice`, `/velora/proforma-print` | **ACTIVE** |
| 75 | `public.quality_claims` | 16 | `erp.ts`, `analytics.ts`, `reports.ts` | `/quality/claims` | **ACTIVE** |
| 76 | `public.quality_inspections` | 19 | `erp.ts`, `analytics.ts`, `reports.ts` | `/quality/inspections` | **ACTIVE** |
| 77 | `public.quotations` | 21 | `erp.ts` (`/entities/quotations`, `/quotations/:id/convert`), `analytics.ts` | `/crm/quotations` | **ACTIVE** |
| 78 | `public.rfqs` | 12 | `erp.ts` (`/entities/rfqs`) | `/crm/rfqs` | **ACTIVE** |
| 79 | `public.sales_allocations` | 39 | `velora.ts` (`/allocations`, `/lookups`) | `/velora/sales-allocation` | **ACTIVE** |
| 80 | `public.sales_budgets` | 13 | `erp.ts` (`/entities/sales_budgets`) | `/executive/budgets` | **ACTIVE** |
| 81 | `public.sales_contracts` | 45 | `erp.ts`, `velora.ts`, `analytics.ts`, `reports.ts` | `/velora/sales-contract`, `/contracts/*` | **ACTIVE** |
| 82 | `public.sales_invoices` | 57 | `erp.ts`, `velora.ts`, `analytics.ts`, `reports.ts` | `/velora/tax-invoice`, `/velora/process-irn`, `/finance/invoices` | **ACTIVE** |
| 83 | `public.sales_orders` | 29 | `erp.ts` (`/entities/sales_orders`, `/document-flow`), `analytics.ts` | `/contracts/sales-orders` | **ACTIVE** |
| 84 | `public.sales_returns` | 17 | `erp.ts`, `analytics.ts`, `reports.ts` | `/returns/replacements` | **ACTIVE** |
| 85 | `public.sales_targets` | 14 | `erp.ts`, `analytics.ts`, `reports.ts` | `/executive/targets` | **ACTIVE** |
| 86 | `public.stock_reservations` | 14 | `erp.ts` (`/entities/stock_reservations`) | `/inventory/reservations` | **ACTIVE** |
| 87 | `public.tenders` | 14 | `erp.ts` (`/entities/tenders`), `reports.ts` | `/crm/tenders` | **ACTIVE** |
| 88 | `public.weighbridge_records` | 20 | `erp.ts` (`/weighbridge`, `/entities/weighbridge_records`) | `/logistics/weighbridge` (`WeighbridgeDesk.tsx`) | **ACTIVE** |

---

## 4. REVIEW REQUIRED Tables (2) — Retained Pending Live Data Audit

| # | Schema.Table | Cols | Reason for Review | Action |
| --- | --- | ---: | --- | --- |
| 89 | `public.packaging_types` | 8 | Overlaps structurally with `Packing_Master`. Currently dual-synced safely via `src/server/services/packingMaster.ts`. | Keep dual-read until row-level inspection in live `sale` confirms zero unique/historical records in `packaging_types`. |
| 90 | `public.units_of_measure` | 11 | Parallel structure with `unit_master` (`MASTER_UOM` `/master/uom` vs `MASTER_UNIT` `/master/units`). | Keep both routes & tables until live `sale` row comparison confirms safe consolidation. |

---

## 5. Proposed Deletion List — UNUSED / LEGACY Tables (5) [AWAITING APPROVAL]

> **Safety Notice:** None of these 5 tables have been dropped yet. Per deletion protocol, explicit user approval is required before executing `database/migrations/2026_cleanup_unused_tables_proposal.sql`.

| # | Schema.Table | Cols | Status | Evidence & Dependency Check |
| --- | --- | ---: | --- | --- |
| 91 | `public.vehicles` | 11 | **UNUSED** | Zero backend SQL queries in `server.ts` / `src/server/*`, zero `ENTITY_CONFIGS` entry, zero UI route. Fleet & carrier details are stored in `transporters` (`LOG_FLEET`). Zero FKs, views, triggers, or cron jobs depend on it. |
| 92 | `public.warehouses` | 7 | **UNUSED** | Zero backend SQL queries in `server.ts` / `src/server/*`, zero `ENTITY_CONFIGS` entry, zero UI route. Physical mill storage is stored in `godowns` (`INV_GODOWNS`). Zero FKs, views, triggers, or cron jobs depend on it. |
| 93 | `public.stock_transfers` | 14 | **LEGACY** | Explicitly deprecated when Velora moved to the Single-Mill Bally Jute architecture (`src/shared/modules.ts`: *"Inter-Mill Transfers removed"*). Zero active routes in `App.tsx` or `modules.ts`; zero SQL queries in backend routes/analytics/reports. |
| 94 | `public.intercompany_transactions` | 12 | **LEGACY** | Explicitly deprecated under Single-Company Bally Jute architecture (`src/shared/modules.ts`: *"Intercompany Sales removed"*). No route in `modules.ts` or `App.tsx`; only a dead branch remains in `erp.ts` and legacy metadata in `entities.ts`. |
| 95 | `public.contract_mill_allocations` | 10 | **LEGACY** | Multi-mill contract distribution deprecated under Single-Mill Bally Jute architecture. Zero routes in `modules.ts` or `App.tsx`, zero SQL queries in `src/server/*` (`traceability.ts` retains static text reference only). |

*(Total distinct tables in schema dump: **95** — 17 SYSTEM + 14 SHARED + 57 ACTIVE + 2 REVIEW REQUIRED + 5 UNUSED/LEGACY = 95.)*
