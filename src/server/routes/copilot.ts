import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/connection.ts';
import { hasPermission, requireAuth, writeAuditLog, type AuthenticatedUser, type VeloraRequest } from '../security/auth.ts';
import { getAuthorizedCapabilitiesForUser, validateActiveRouteContext } from '../services/copilotCapabilities.ts';
import { getGeminiConfig, runCopilotTurn } from '../services/copilotOrchestrator.ts';
import { getPrivateCopilotUploadDir, saveInvoicePdfForUser } from '../services/copilotPdf.ts';
import { cancelActionProposal, confirmActionProposal } from '../services/copilotTools.ts';

export const copilotRouter = Router();
copilotRouter.use(requireAuth);

function canDownloadModuleFile(user: AuthenticatedUser, moduleCode: string, fileKind: string): boolean {
  if (fileKind === 'tax_invoice_pdf' || moduleCode === 'VELORA_TAX_INVOICE' || moduleCode === 'FIN_INVOICES') {
    const canView = hasPermission(user, 'VELORA_TAX_INVOICE', 'view') || hasPermission(user, 'FIN_INVOICES', 'view');
    const canExport =
      hasPermission(user, 'VELORA_TAX_INVOICE', 'export_pdf') ||
      hasPermission(user, 'FIN_INVOICES', 'export_pdf') ||
      hasPermission(user, 'VELORA_TAX_INVOICE', 'print') ||
      hasPermission(user, 'FIN_INVOICES', 'print');
    return canView && canExport;
  }
  if (fileKind === 'mis_report_csv') {
    return hasPermission(user, 'BI_MIS_REPORTS', 'view') && hasPermission(user, 'BI_MIS_REPORTS', 'export_csv');
  }
  if (fileKind === 'mis_report_pdf') {
    return (
      hasPermission(user, 'BI_MIS_REPORTS', 'view') &&
      (hasPermission(user, 'BI_MIS_REPORTS', 'export_pdf') || hasPermission(user, 'BI_MIS_REPORTS', 'print'))
    );
  }
  return hasPermission(user, moduleCode, 'view');
}

copilotRouter.get('/status', (req: VeloraRequest, res) => {
  const cfg = getGeminiConfig();
  const caps = getAuthorizedCapabilitiesForUser(req.user!);
  res.json({
    configured: cfg.configured,
    model: cfg.model,
    timeoutMs: cfg.timeoutMs,
    notice: cfg.configured
      ? null
      : 'GEMINI_API_KEY is not configured on the server. Core deterministic ERP lookups and workflows remain available, or ask your administrator to configure GEMINI_API_KEY for full conversational AI.',
    capabilities: caps,
  });
});

copilotRouter.get('/conversations', (req: VeloraRequest, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, title, active_route, company_id, mill_id, created_at, updated_at
       FROM copilot_conversations
       WHERE user_id = ?
       ORDER BY updated_at DESC, created_at DESC LIMIT 30`
    )
    .all(req.user!.id);
  res.json({ conversations: rows });
});

copilotRouter.post('/conversations', (req: VeloraRequest, res) => {
  const schema = z.object({
    title: z.string().max(120).optional(),
    activeRoute: z.string().max(120).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation request.' });
    return;
  }

  const db = getDb();
  const id = `conv-${crypto.randomUUID()}`;
  const validRoute = validateActiveRouteContext(parsed.data.activeRoute, req.user!);
  const companyId = req.user!.default_company_id || req.user!.allowedCompanyIds[0] || null;
  const millId = req.user!.default_mill_id || req.user!.allowedMillIds[0] || null;

  db.prepare(
    `INSERT INTO copilot_conversations (id, user_id, company_id, mill_id, title, active_route)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, req.user!.id, companyId, millId, parsed.data.title || 'New Conversation', validRoute.route);

  const created = db.prepare(`SELECT * FROM copilot_conversations WHERE id = ?`).get(id);
  res.status(201).json({ conversation: created });
});

copilotRouter.get('/conversations/:id', (req: VeloraRequest, res) => {
  const db = getDb();
  const conv = db
    .prepare(`SELECT * FROM copilot_conversations WHERE id = ? AND user_id = ?`)
    .get(req.params.id, req.user!.id);
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const messages = db
    .prepare(
      `SELECT id, role, content, structured_json, client_request_id, status, created_at
       FROM copilot_messages
       WHERE conversation_id = ?
       ORDER BY seq ASC, created_at ASC`
    )
    .all(req.params.id);

  const proposals = db
    .prepare(
      `SELECT id, action_type, module_code, title, summary, status, expires_at, preview_json, executed_result_json
       FROM copilot_action_proposals
       WHERE conversation_id = ? AND user_id = ?
       ORDER BY created_at DESC LIMIT 20`
    )
    .all(req.params.id, req.user!.id);

  res.json({ conversation: conv, messages, proposals });
});

copilotRouter.delete('/conversations/:id', (req: VeloraRequest, res) => {
  const db = getDb();
  const info = db.prepare(`DELETE FROM copilot_conversations WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ ok: true });
});

copilotRouter.post('/chat/stream', async (req: VeloraRequest, res) => {
  const schema = z.object({
    conversationId: z.string().max(80).optional(),
    prompt: z.string().min(1).max(4000),
    activeRoute: z.string().max(120).optional(),
    selectedRecordId: z.string().max(80).optional(),
    clientRequestId: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Prompt is required and must be under 4000 characters.' });
    return;
  }

  const db = getDb();
  const user = req.user!;
  const { prompt, activeRoute, selectedRecordId, clientRequestId } = parsed.data;
  let conversationId = parsed.data.conversationId;

  if (conversationId) {
    const existing = db
      .prepare(`SELECT id FROM copilot_conversations WHERE id = ? AND user_id = ?`)
      .get(conversationId, user.id) as { id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
  } else {
    conversationId = `conv-${crypto.randomUUID()}`;
    const validRoute = validateActiveRouteContext(activeRoute, user);
    const title = prompt.trim().slice(0, 64) || 'New Conversation';
    db.prepare(
      `INSERT INTO copilot_conversations (id, user_id, company_id, mill_id, title, active_route)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      conversationId,
      user.id,
      user.default_company_id || user.allowedCompanyIds[0] || null,
      user.default_mill_id || user.allowedMillIds[0] || null,
      title,
      validRoute.route
    );
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendSse = (event: string, payload: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  sendSse('meta', { conversationId });

  // Retry safety: if a completed assistant message already exists for this clientRequestId, replay it idempotently
  if (clientRequestId) {
    const alreadyDone = db
      .prepare(
        `SELECT id, content, structured_json FROM copilot_messages
         WHERE conversation_id = ? AND role = 'assistant' AND client_request_id = ? AND status = 'done'
         ORDER BY seq DESC LIMIT 1`
      )
      .get(conversationId, clientRequestId) as { id: string; content: string; structured_json: string | null } | undefined;

    if (alreadyDone) {
      const structured = alreadyDone.structured_json ? JSON.parse(alreadyDone.structured_json) : {};
      for (const c of structured.cards || []) {
        sendSse('card', { card: c });
      }
      sendSse('delta', { text: alreadyDone.content });
      sendSse('done', {
        conversationId,
        messageId: alreadyDone.id,
        text: alreadyDone.content,
        cards: structured.cards || [],
        files: structured.files || [],
        proposals: structured.proposals || [],
        links: structured.links || [],
        replayed: true,
      });
      res.end();
      return;
    }
  }

  // Persist user message (if not already persisted for this clientRequestId)
  const seqRow = db
    .prepare(`SELECT COALESCE(MAX(seq), 0) AS max_seq FROM copilot_messages WHERE conversation_id = ?`)
    .get(conversationId) as { max_seq: number };
  let nextSeq = Number(seqRow.max_seq || 0) + 1;

  const existingUserMsg = clientRequestId
    ? (db
        .prepare(
          `SELECT id FROM copilot_messages WHERE conversation_id = ? AND role = 'user' AND client_request_id = ? LIMIT 1`
        )
        .get(conversationId, clientRequestId) as { id: string } | undefined)
    : undefined;

  if (!existingUserMsg) {
    db.prepare(
      `INSERT INTO copilot_messages (id, conversation_id, seq, role, content, client_request_id, status)
       VALUES (?, ?, ?, 'user', ?, ?, 'done')`
    ).run(`msg-${crypto.randomUUID()}`, conversationId, nextSeq, prompt.trim(), clientRequestId || null);
    nextSeq += 1;
  }

  db.prepare(
    `UPDATE copilot_conversations
     SET title = CASE WHEN title = 'New Conversation' THEN ? ELSE title END,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(prompt.trim().slice(0, 64), conversationId);

  const history = db
    .prepare(
      `SELECT role, content, structured_json FROM copilot_messages
       WHERE conversation_id = ? AND status = 'done'
       ORDER BY seq ASC`
    )
    .all(conversationId) as Array<{ role: string; content: string; structured_json: string | null }>;

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const result = await runCopilotTurn({
      prompt: prompt.trim(),
      history: history.slice(0, -1), // exclude the current user prompt already appended
      activeRoute,
      selectedRecordId,
      ctx: {
        user,
        conversationId,
        ipAddress: req.ip,
        requestId: req.requestId,
      },
      signal: abortController.signal,
      onEvent(ev) {
        if (ev.type === 'status') sendSse('status', { message: ev.message });
        else if (ev.type === 'delta') sendSse('delta', { text: ev.text });
        else if (ev.type === 'card') sendSse('card', { card: ev.card });
      },
    });

    const assistantMsgId = `msg-${crypto.randomUUID()}`;
    const structured = {
      cards: result.cards,
      files: result.files,
      proposals: result.proposals,
      links: result.links,
      usedFallback: result.usedFallback,
    };

    db.prepare(
      `INSERT INTO copilot_messages (id, conversation_id, seq, role, content, structured_json, client_request_id, status)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?, 'done')`
    ).run(assistantMsgId, conversationId, nextSeq, result.text, JSON.stringify(structured), clientRequestId || null);

    db.prepare(`UPDATE copilot_conversations SET updated_at = datetime('now') WHERE id = ?`).run(conversationId);

    sendSse('done', {
      conversationId,
      messageId: assistantMsgId,
      text: result.text,
      cards: result.cards,
      files: result.files,
      proposals: result.proposals,
      links: result.links,
      geminiConfigured: getGeminiConfig().configured,
      usedFallback: result.usedFallback,
    });
    res.end();
  } catch (err) {
    const aborted = abortController.signal.aborted || (err instanceof Error && err.message === 'ABORTED');
    if (!aborted) {
      sendSse('error', {
        error: err instanceof Error ? err.message : 'Unable to complete Copilot request.',
      });
    }
    res.end();
  }
});

copilotRouter.post('/actions/:proposalId/confirm', async (req: VeloraRequest, res) => {
  try {
    const forceFail =
      (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) &&
      req.headers['x-velora-test-fail-pdf'] === '1';

    const outcome = await confirmActionProposal(req.params.proposalId, req.user!, {
      ipAddress: req.ip,
      requestId: req.requestId,
      forcePdfFailureForTest: forceFail,
    });
    res.status(outcome.statusCode).json(outcome.body);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Confirmation failed.' });
  }
});

copilotRouter.post('/actions/:proposalId/cancel', (req: VeloraRequest, res) => {
  const outcome = cancelActionProposal(req.params.proposalId, req.user!);
  res.status(outcome.statusCode).json(outcome.body);
});

/** Retry generating a PDF for an already-created invoice without recreating the invoice */
copilotRouter.post('/invoices/:id/pdf', (req: VeloraRequest, res) => {
  const user = req.user!;
  if (!canDownloadModuleFile(user, 'VELORA_TAX_INVOICE', 'tax_invoice_pdf')) {
    res.status(403).json({ error: 'You do not have permission to generate or export invoice PDFs.' });
    return;
  }

  try {
    const file = saveInvoicePdfForUser(req.params.id, user);
    const proposalId = req.body?.proposalId ? String(req.body.proposalId) : undefined;
    if (proposalId) {
      const db = getDb();
      const prop = db
        .prepare(`SELECT * FROM copilot_action_proposals WHERE id = ? AND user_id = ?`)
        .get(proposalId, user.id) as Record<string, unknown> | undefined;
      if (prop && prop.executed_result_json) {
        const parsed = JSON.parse(String(prop.executed_result_json)) as Record<string, unknown>;
        parsed.file = file;
        delete parsed.pdfError;
        delete parsed.retryPdfInvoiceId;
        db.prepare(`UPDATE copilot_action_proposals SET executed_result_json = ?, error_message = NULL WHERE id = ?`).run(
          JSON.stringify(parsed),
          proposalId
        );
      }
    }
    res.json({ ok: true, file });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to generate invoice PDF.';
    res.status(msg.includes('Access denied') ? 403 : msg.includes('not found') ? 404 : 500).json({ error: msg });
  }
});

/** Authenticated private file download (checks ownership, company scope, permission, and path containment) */
copilotRouter.get('/files/:fileId/download', (req: VeloraRequest, res) => {
  const db = getDb();
  const user = req.user!;
  const row = db.prepare(`SELECT * FROM copilot_generated_files WHERE id = ?`).get(req.params.fileId) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Generated file not found.' });
    return;
  }
  if (String(row.user_id) !== user.id && !user.is_admin) {
    res.status(403).json({ error: 'Access denied to this private generated file.' });
    return;
  }
  if (!user.allowedCompanyIds.includes(String(row.company_id))) {
    res.status(403).json({ error: 'You are not authorized for the company associated with this file.' });
    return;
  }
  if (!canDownloadModuleFile(user, String(row.module_code), String(row.file_kind))) {
    writeAuditLog({
      userId: user.id,
      username: user.username,
      action: 'DENIED_FILE_DOWNLOAD',
      moduleCode: String(row.module_code),
      recordId: row.entity_id ? String(row.entity_id) : undefined,
      result: 'DENIED',
      reason: 'Missing export/view permission for generated file download',
      ipAddress: req.ip,
      requestId: req.requestId,
    });
    res.status(403).json({ error: 'Access denied. Missing export permission for this document.' });
    return;
  }

  const baseDir = path.resolve(getPrivateCopilotUploadDir());
  const targetPath = path.resolve(String(row.storage_path));
  if (!targetPath.startsWith(baseDir + path.sep) && targetPath !== baseDir) {
    res.status(403).json({ error: 'Invalid file storage path.' });
    return;
  }
  if (!fs.existsSync(targetPath)) {
    res.status(404).json({ error: 'File no longer exists on disk. Ask Copilot to regenerate it.' });
    return;
  }

  const filename = String(row.filename || 'document.pdf').replace(/"/g, '');
  res.setHeader('Content-Type', String(row.mime_type || 'application/pdf'));
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(targetPath);
});
