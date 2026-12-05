import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useGlobalFormNavigation } from './lib/useGlobalFormNavigation';
import { LoginScreen } from './components/LoginScreen';
import { AppShell } from './components/AppShell';
import { VeloraLogo } from './components/VeloraLogo';
import { ALL_SUBMODULES, getSubmoduleByRoute } from './shared/modules';
import { ExecutiveDashboard } from './pages/ExecutiveDashboard';
import { CommandCentre } from './pages/CommandCentre';
import { PercentageAnalytics } from './pages/PercentageAnalytics';
import { MisReportsStudio } from './pages/MisReportsStudio';
import { ForecastingStudio } from './pages/ForecastingStudio';
import { DynamicPricingEngine } from './pages/DynamicPricingEngine';
import { JuteProductDesk } from './pages/JuteProductDesk';
import { WeighbridgeDesk } from './pages/WeighbridgeDesk';
import { WorkflowApprovals } from './pages/WorkflowApprovals';
import { BaleManagementPage } from './pages/BaleManagementPage';
import { GovernmentJuteSmartPage } from './pages/GovernmentJuteSmartPage';
import { GenericModulePage } from './pages/GenericModulePage';
import { AdminPanel, type AdminTab } from './pages/AdminPanel';
import {
  SalesAllocationPage,
  SalesContractPage,
  ProformaInvoicePage,
  TaxInvoiceEntryPage,
} from './pages/maveric/MavericCoreEntries';
import {
  WayBillPage,
  ContractUploadPage,
  PcsoOrderEntryPage,
  IwEntryPage,
  FreightEntryPage,
  JcTdsPage,
  ExportArnPage,
  PackStockEntryPage,
} from './pages/maveric/MavericOperationsPages';
import {
  ProformaPrintPage,
  TaxInvoicePrintTxtPage,
  TaxInvoiceDeletePage,
  ProcessIrnPage,
  ApplyTdsTcsPage,
  TaxInvoicePrintWinPage,
} from './pages/maveric/MavericCompliancePrintPages';

const ROUTE_STORAGE_KEY = 'velora_active_route_v1';

function readInitialRoute(): string {
  if (typeof window === 'undefined') return '/executive/dashboard';
  const hashRoute = window.location.hash.replace(/^#/, '').trim();
  if (hashRoute.startsWith('/') && getSubmoduleByRoute(hashRoute)) {
    return hashRoute;
  }
  const pathRoute = window.location.pathname;
  if (pathRoute && pathRoute !== '/' && getSubmoduleByRoute(pathRoute)) {
    return pathRoute;
  }
  try {
    const saved = sessionStorage.getItem(ROUTE_STORAGE_KEY);
    if (saved && getSubmoduleByRoute(saved)) {
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return '/executive/dashboard';
}

function VeloraWorkspace() {
  useGlobalFormNavigation();
  const { authStatus, initError, retryAuth, user, can, markUserActivity } = useAuth();
  const [route, setRouteState] = useState<string>(() => readInitialRoute());

  const setRoute = useCallback(
    (nextRoute: string) => {
      setRouteState(nextRoute);
      markUserActivity();
      if (typeof window !== 'undefined') {
        const targetHash = `#${nextRoute}`;
        if (window.location.hash !== targetHash) {
          window.history.pushState(null, '', targetHash);
        }
        try {
          sessionStorage.setItem(ROUTE_STORAGE_KEY, nextRoute);
        } catch {
          // ignore
        }
      }
    },
    [markUserActivity]
  );

  useEffect(() => {
    const onHashChange = () => {
      const next = window.location.hash.replace(/^#/, '').trim();
      if (next.startsWith('/') && getSubmoduleByRoute(next)) {
        setRouteState(next);
        try {
          sessionStorage.setItem(ROUTE_STORAGE_KEY, next);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (authStatus === 'authenticated' && typeof window !== 'undefined') {
      const targetHash = `#${route}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
      try {
        sessionStorage.setItem(ROUTE_STORAGE_KEY, route);
      } catch {
        // ignore
      }
    }
  }, [authStatus, route]);

  const firstAllowedRoute = useMemo(() => {
    if (!user) return '/executive/dashboard';
    const hit = ALL_SUBMODULES.find((s) => {
      if (s.isAdminOnly && !user.is_admin && user.role_code !== 'SUPER_ADMIN') return false;
      return can(s.code, 'access') || can(s.code, 'view');
    });
    return hit?.route || '/executive/dashboard';
  }, [user, can]);

  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen feather-canvas flex items-center justify-center">
        <div className="text-center flex flex-col items-center">
          <VeloraLogo size="lg" surface="light" showWordmark={false} />
          <div className="mt-4 text-sm font-bold text-[#1F1926] dark:text-white tracking-tight">
            Initialising Velora Enterprise ERP
          </div>
          <div className="mt-1 text-xs text-[#6E5F73] dark:text-[#A99BB0]">Bally Jute Company Limited</div>
        </div>
      </div>
    );
  }

  if (authStatus === 'unauthenticated' && initError) {
    return (
      <div className="min-h-screen feather-canvas flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white/95 dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-2xl p-6 shadow-xl text-center">
          <VeloraLogo size="md" surface="light" showWordmark={false} />
          <h2 className="mt-4 text-base font-bold text-[#1F1926] dark:text-white">Server Connection Interrupted</h2>
          <p className="mt-1.5 text-xs text-[#6E5F73] dark:text-[#A99BB0]">{initError}</p>
          <button
            type="button"
            onClick={() => void retryAuth()}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Connection</span>
          </button>
        </div>
      </div>
    );
  }

  if (authStatus === 'unauthenticated' || !user) {
    return <LoginScreen />;
  }

  const activeRoute = route || firstAllowedRoute;
  const sub = getSubmoduleByRoute(activeRoute);

  // Strict route-level RBAC check (deny-by-default)
  const isAuthorised = (() => {
    if (!sub) return false;
    if (sub.isAdminOnly && !user.is_admin && user.role_code !== 'SUPER_ADMIN') return false;
    return can(sub.code, 'access') || can(sub.code, 'view');
  })();

  const renderPage = () => {
    if (!isAuthorised) {
      return (
        <div className="max-w-lg mx-auto my-16 p-8 rounded-xl bg-white/95 dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] text-center">
          <ShieldAlert className="w-10 h-10 text-[#E6324B] mx-auto" />
          <h2 className="mt-3 text-lg font-bold text-[#1F1926] dark:text-white">Access Restricted</h2>
          <p className="mt-1.5 text-xs text-[#6E5F73] dark:text-[#A99BB0]">
            Your assigned role ({user.role_name}) does not hold view permission for{' '}
            <span className="font-mono font-semibold">{sub?.name || activeRoute}</span>. Contact your Velora Administrator to request access.
          </p>
          <button
            type="button"
            onClick={() => setRoute(firstAllowedRoute)}
            className="mt-5 px-4 py-2 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold"
          >
            Return to Authorised Workspace
          </button>
        </div>
      );
    }

    switch (activeRoute) {
      case '/executive/dashboard':
        return <ExecutiveDashboard onNavigate={setRoute} />;
      case '/executive/command-centre':
        return <CommandCentre onNavigate={setRoute} />;
      case '/executive/forecasting':
        return <ForecastingStudio />;
      case '/velora/sales-allocation':
      case '/maveric/sales-allocation':
        return <SalesAllocationPage onNavigate={setRoute} />;
      case '/velora/sales-contract':
      case '/maveric/sales-contract':
        return <SalesContractPage onNavigate={setRoute} />;
      case '/velora/proforma-invoice':
      case '/maveric/proforma-invoice':
        return <ProformaInvoicePage onNavigate={setRoute} />;
      case '/velora/proforma-print':
      case '/maveric/proforma-print':
        return <ProformaPrintPage />;
      case '/velora/tax-invoice':
      case '/maveric/tax-invoice':
        return <TaxInvoiceEntryPage onNavigate={setRoute} />;
      case '/velora/waybill':
      case '/maveric/waybill':
        return <WayBillPage />;
      case '/velora/contract-upload':
      case '/maveric/contract-upload':
        return <ContractUploadPage />;
      case '/velora/pcso-order':
      case '/maveric/pcso-order':
        return <PcsoOrderEntryPage />;
      case '/velora/iw-entry':
      case '/maveric/iw-entry':
        return <IwEntryPage mode="iw" />;
      case '/velora/container-rent':
      case '/maveric/container-rent':
        return <IwEntryPage mode="container" />;
      case '/velora/freight-entry':
      case '/maveric/freight-entry':
        return <FreightEntryPage />;
      case '/velora/jc-tds':
      case '/maveric/jc-tds':
        return <JcTdsPage />;
      case '/velora/export-arn':
      case '/maveric/export-arn':
        return <ExportArnPage />;
      case '/velora/invoice-print-txt':
      case '/maveric/invoice-print-txt':
        return <TaxInvoicePrintTxtPage />;
      case '/velora/invoice-delete':
      case '/maveric/invoice-delete':
        return <TaxInvoiceDeletePage />;
      case '/velora/pack-stock':
      case '/maveric/pack-stock':
        return <PackStockEntryPage />;
      case '/velora/process-irn':
      case '/maveric/process-irn':
        return <ProcessIrnPage mode="invoice" />;
      case '/velora/process-misc-irn':
      case '/maveric/process-misc-irn':
        return <ProcessIrnPage mode="misc" />;
      case '/velora/process-cdn-irn':
      case '/maveric/process-cdn-irn':
        return <ProcessIrnPage mode="cdn" />;
      case '/velora/apply-tds-tcs':
      case '/maveric/apply-tds-tcs':
        return <ApplyTdsTcsPage />;
      case '/velora/invoice-print-win':
      case '/maveric/invoice-print-win':
        return <TaxInvoicePrintWinPage />;
      case '/pricing/engine':
        return <DynamicPricingEngine />;
      case '/jute/workbench':
        return <JuteProductDesk />;
      case '/inventory/bales':
        return <BaleManagementPage />;
      case '/trade/jute-smart':
        return <GovernmentJuteSmartPage />;
      case '/logistics/weighbridge':
        return <WeighbridgeDesk />;
      case '/analytics/percentages':
        return <PercentageAnalytics />;
      case '/analytics/mis-reports':
        return <MisReportsStudio />;
      case '/workflow/approvals':
        return <WorkflowApprovals />;
      case '/admin/overview':
      case '/admin/users':
      case '/admin/permissions':
      case '/admin/database':
      case '/admin/audit': {
        const tabMap: Record<string, AdminTab> = {
          '/admin/overview': 'overview',
          '/admin/users': 'users',
          '/admin/permissions': 'permissions',
          '/admin/database': 'database',
          '/admin/audit': 'audit',
        };
        return <AdminPanel initialTab={tabMap[activeRoute]} onNavigate={setRoute} />;
      }
      default:
        if (sub?.entityKey) {
          return <GenericModulePage entityKey={sub.entityKey} onNavigate={setRoute} />;
        }
        return <ExecutiveDashboard onNavigate={setRoute} />;
    }
  };

  return (
    <AppShell currentRoute={activeRoute} onNavigate={setRoute}>
      {renderPage()}
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <VeloraWorkspace />
    </AuthProvider>
  );
}
