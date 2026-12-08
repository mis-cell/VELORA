import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initializeDatabaseConnection, getDatabaseStatus, isDatabaseConnected, DatabaseUnavailableError, closeDb, query } from './src/server/db/connection.ts';
import { requestIdMiddleware } from './src/server/security/auth.ts';
import { authRouter } from './src/server/routes/auth.ts';
import { adminRouter } from './src/server/routes/admin.ts';
import { erpRouter } from './src/server/routes/erp.ts';
import { veloraRouter } from './src/server/routes/velora.ts';
import { copilotRouter } from './src/server/routes/copilot.ts';

export function createVeloraApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers compatible with iframe preview & production HTTPS
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(requestIdMiddleware);

  // Health & Readiness endpoints
  app.get('/api/v1/health', async (_req, res) => {
    try {
      const pgStatus = getDatabaseStatus();
      let dbOk = false;
      if (pgStatus.connected) {
        try {
          const check = await query('SELECT 1 AS ok');
          dbOk = check.rows[0]?.ok === 1;
        } catch {
          dbOk = false;
        }
      }
      res.json({
        status: dbOk ? 'healthy' : 'degraded',
        app: 'Velora',
        company: 'Bally Jute Company Limited',
        architecture: 'Native PostgreSQL Enterprise Sales ERP',
        version: '2.0.0',
        database: pgStatus.connected
          ? `PostgreSQL (${pgStatus.database} / ${pgStatus.schema})`
          : 'Disconnected (Preview Mode)',
        postgres: pgStatus,
        timestamp: new Date().toISOString(),
        timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
      });
    } catch (err) {
      res.status(503).json({
        status: 'unhealthy',
        error: err instanceof Error ? err.message : String(err),
        postgres: getDatabaseStatus(),
      });
    }
  });

  app.get('/api/v1/ready', (_req, res) => {
    const connected = isDatabaseConnected();
    res.status(connected ? 200 : 503).json({
      ready: connected,
      service: 'Velora Enterprise ERP — Bally Jute Company Limited (Native PostgreSQL)',
      postgres: getDatabaseStatus(),
    });
  });

  // OpenAPI 3.0 Documentation Endpoint
  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'Velora Enterprise Sales & Distribution ERP API',
        version: '2.0.0',
        description: 'Single-Mill Enterprise Sales ERP API exclusively for Bally Jute Company Limited (Domestic, Government JUTE-SMART & Export). Native PostgreSQL.',
      },
      servers: [{ url: '/api/v1' }],
      paths: {
        '/health': { get: { summary: 'Health & DB readiness check' } },
        '/auth/login': { post: { summary: 'Authenticate user and issue Bearer session token' } },
        '/auth/bootstrap-admin': { post: { summary: 'One-time first-run Super Administrator setup' } },
        '/dashboard/executive': { get: { summary: 'Real-time executive sales KPIs and charts' } },
        '/analytics/percentages': { get: { summary: 'All database-computed percentage KPIs' } },
        '/analytics/forecasts': { get: { summary: 'Statistical demand, sales, collection & risk forecasting' } },
        '/reports/catalog': { get: { summary: 'List all 50 MIS reports' } },
        '/reports/run/{code}': { get: { summary: 'Execute MIS report with date filters' } },
        '/entities/{entityKey}': { get: { summary: 'Scoped list records' }, post: { summary: 'Create record with business rules' } },
        '/document-flow/{entityType}/{id}': { get: { summary: 'End-to-end Order-to-Cash document flow trace' } },
        '/admin/app-config': { get: { summary: 'Bally Jute Company Limited protected Application Configuration' }, put: { summary: 'Update Application Configuration' } },
        '/admin/permissions/matrix': { get: { summary: 'Fetch 22-action hierarchical RBAC matrix' }, put: { summary: 'Save role/user permissions live' } },
        '/admin/database/tables': { get: { summary: 'Safe read-only schema & redacted table inspector' } },
      },
    });
  });

  // Disconnected preview mode must fail safely with HTTP 503 for all DB-dependent operations
  app.use('/api/v1', (_req, res, next) => {
    if (!isDatabaseConnected()) {
      res.status(503).json({
        error: 'PostgreSQL database "sale" is unavailable (disconnected preview mode). Database operations cannot be performed.',
        code: 'DB_UNAVAILABLE',
        postgres: getDatabaseStatus(),
      });
      return;
    }
    next();
  });

  // Mount Versioned REST API Routers
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/velora', veloraRouter);
  app.use('/api/v1/copilot', copilotRouter);
  app.use('/api/v1', erpRouter);

  // Unmatched API endpoints always return structured JSON 404 (never fall through to SPA HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralised JSON error handler for API routes
  app.use('/api', (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof DatabaseUnavailableError) {
      res.status(503).json({ error: err.message, code: err.code });
      return;
    }
    console.error('Velora API error:', err);
    res.status(500).json({ error: 'An unexpected server error occurred. Reference your request ID with support.' });
  });

  return app;
}

function resolveServerBinding(): { port: number; host: string } {
  const args = process.argv.slice(2);
  let cliPort: number | undefined;
  let cliHost: string | undefined;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--port' && args[i + 1]) {
      cliPort = Number(args[i + 1]);
      i += 1;
    } else if (arg.startsWith('--port=')) {
      cliPort = Number(arg.slice('--port='.length));
    } else if (arg === '--host' && args[i + 1]) {
      cliHost = args[i + 1];
      i += 1;
    } else if (arg.startsWith('--host=')) {
      cliHost = arg.slice('--host='.length);
    }
  }

  const envPort = Number(process.env.PORT);
  const isProd = process.env.NODE_ENV === 'production';
  const port =
    Number.isFinite(cliPort) && (cliPort as number) > 0
      ? (cliPort as number)
      : !isProd
        ? envPort === 3011
          ? 3011
          : 3000
        : Number.isFinite(envPort) && envPort > 0
          ? envPort
          : 3011;

  return { port, host: cliHost || '0.0.0.0' };
}

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  let pgRetryTimer: ReturnType<typeof setInterval> | null = null;

  console.log('[Velora Startup] Initializing connection to native PostgreSQL database "sale"...');
  try {
    await initializeDatabaseConnection();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Velora PostgreSQL Startup Error]:', msg);
    if (isProd) {
      console.error('[Velora Fatal] PostgreSQL connection required in production. Exiting.');
      process.exit(1);
    } else {
      console.warn('[Velora Warning] PostgreSQL "sale" not reachable in preview environment. Starting HTTP server in disconnected preview mode and retrying every 15s.');
      pgRetryTimer = setInterval(async () => {
        try {
          await initializeDatabaseConnection();
          console.log('[Velora PostgreSQL] Successfully connected to database "sale".');
          if (pgRetryTimer) {
            clearInterval(pgRetryTimer);
            pgRetryTimer = null;
          }
        } catch {
          // retry silently in background
        }
      }, 15000);
      pgRetryTimer.unref();
    }
  }

  const app = createVeloraApp();
  const { port, host } = resolveServerBinding();
  const httpServer = http.createServer(app);

  if (!isProd) {
    let viteMiddlewares: express.RequestHandler | null = null;
    const viteReadyPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            allowedHosts: true,
            hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddlewares = vite.middlewares;
        return vite;
      });

    viteReadyPromise.catch((viteErr) => {
      console.error('[Velora Fatal Vite Error]', viteErr);
      process.exit(1);
    });

    app.use((req, res, next) => {
      if (viteMiddlewares) {
        viteMiddlewares(req, res, next);
        return;
      }
      viteReadyPromise
        .then((vite) => {
          vite.middlewares(req, res, next);
        })
        .catch(next);
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexHtml)) {
      console.warn(`[Velora Warning] Production bundle missing at ${indexHtml}. Run "npm run build" before restarting.`);
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Build output not found. Run npm run build.');
      }
    });
  }

  const server = httpServer.listen(port, host, () => {
    console.log(`Velora Enterprise ERP (Bally Jute Company Limited) listening on http://${host}:${port} (PostgreSQL sale)`);
  });

  server.on('error', (listenErr) => {
    console.error(`[Velora Fatal Listen Error] Could not bind ${host}:${port}:`, listenErr);
    process.exit(1);
  });

  const shutdown = () => {
    if (pgRetryTimer) clearInterval(pgRetryTimer);
    server.close(() => {
      void closeDb().finally(() => process.exit(0));
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

// Only bind port when run directly (not imported by automated tests)
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]).endsWith('server.ts');
if (isDirectRun) {
  process.on('uncaughtException', (err) => {
    console.error('[Velora Uncaught Exception]', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[Velora Unhandled Rejection]', reason);
    process.exit(1);
  });
  startServer().catch((err) => {
    console.error('[Velora Fatal Startup Error]', err);
    process.exit(1);
  });
}
