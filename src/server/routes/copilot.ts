import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/connection.ts';
import { asyncHandler, hasPermission, requireAuth, writeAuditLog, type AuthenticatedUser, type VeloraRequest } from '../security/auth.ts';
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

copilotRouter.get(
  '/conversations',
  asyncHandler(async (req: VeloraRequest, res) => {
    const rowsRes = await query(
      `SELECT id, title, active_route, company_id, mill_id, created_at, updated_at
       FROM copilot_conversations
       WHERE user_id = $1
       ORDER BY updated_at DESC, created_at DESC LIMIT 30`,
      [req.user!.id]
    );
    res.json({ conversations: rowsRes.rows });
  })
);

copilotRouter.post(
  '/conversations',
  asyncHandler(async (req: VeloraRequest, res) => {
    const schema = z.object({
      title: z.string().max(120).optional(),
      activeRoute: z.string().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation request.' });
      return;
    }

    const id = `conv-${crypto.randomUUID()}`;
    const validRoute = validateActiveRouteContext(parsed.data.activeRoute, req.user!);
    const companyId = req.user!.default_company_id || req.user!.allowedCompanyIds[0] || null;
    const millId = req.user!.default_mill_id || req.user!.allowedMillIds[0] || null;

    const insRes = await query(
      `INSERT INTO copilot_conversations (id, user_id, company_id, mill_id, title, active_route, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING *`,
      [id, req.user!.id, companyId, millId, parsed.data.title || 'New Conversation', validRoute.route]
    );

    res.status(201).json({ conversation: insRes.rows[0] });
  })
);

copilotRouter.get(
  '/conversations/:id',
  asyncHandler(async (req: VeloraRequest, res) => {
    const convRes = await query(
      `SELECT * FROM copilot_conversations WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user!.id]
    );
    const conv = convRes.rows[0];
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const [messagesRes, proposalsRes] = await Promise.all([
      query(
        `SELECT id, role, content, structured_json, client_request_id, status, created_at
         FROM copilot_messages
         WHERE conversation_id = $1
         ORDER BY seq ASC, created_at ASC`,
        [req.params.id]
      ),
      query(
        `SELECT id, action_type, module_code, title, summary, status, expires_at, preview_json, executed_result_json
         FROM copilot_action_proposals
         WHERE conversation_id = $1 AND user_id = $2
         ORDER BY created_at DESC LIMIT 20`,
        [req.params.id, req.user!.id]
      ),
    ]);

    res.json({ conversation: conv, messages: messagesRes.rows, proposals: proposalsRes.rows });
  })
);

copilotRouter.delete(
  '/conversations/:id',
  asyncHandler(async (req: VeloraRequest, res) => {
    const info = await query(`DELETE FROM copilot_conversations WHERE id = $1 AND user_id = $2`, [
      req.params.id,
      req.user!.id,
    ]);
    if (!info.rowCount) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

copilotRouter.post(
  '/chat/stream',
  asyncHandler(async (req: VeloraRequest, res) => {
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

    const user = req.user!;
    const { prompt, activeRoute, selectedRecordId, clientRequestId } = parsed.data;
    let conversationId = parsed.data.conversationId;

    if (conversationId) {
      const existingRes = await query<{ id: string }>(
        `SELECT id FROM copilot_conversations WHERE id = $1 AND user_id = $2`,
        [conversationId, user.id]
      );
      if (!existingRes.rows[0]) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
    } else {
      conversationId = `conv-${crypto.randomUUID()}`;
      const validRoute = validateActiveRouteContext(activeRoute, user);
      const title = prompt.trim().slice(0, 64) || 'New Conversation';
      await query(
        `INSERT INTO copilot_conversations (id, user_id, company_id, mill_id, title, active_route, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [
          conversationId,
          user.id,
          user.default_company_id || user.allowedCompanyIds[0] || null,
          user.default_mill_id || user.allowedMillIds[0] || null,
          title,
          validRoute.route,
        ]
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

    if (clientRequestId) {
      const alreadyDoneRes = await query<{ id: string; content: string; structured_json: string | null }>(
        `SELECT id, content, structured_json FROM copilot_messages
         WHERE conversation_id = $1 AND role = 'assistant' AND client_request_id = $2 AND status = 'done'
         ORDER BY seq DESC LIMIT 1`,
        [conversationId, clientRequestId]
      );
      const alreadyDone = alreadyDoneRes.rows[0];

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

    const seqRes = await query<{ max_seq: number }>(
      `SELECT COALESCE(MAX(seq), 0)::int AS max_seq FROM copilot_messages WHERE conversation_id = $1`,
      [conversationId]
    );
    let nextSeq = Number(seqRes.rows[0]?.max_seq || 0) + 1;

    const existingUserMsg = clientRequestId
      ? (
          await query<{ id: string }>(
            `SELECT id FROM copilot_messages WHERE conversation_id = $1 AND role = 'user' AND client_request_id = $2 LIMIT 1`,
            [conversationId, clientRequestId]
          )
        ).rows[0]
      : undefined;

    if (!existingUserMsg) {
      await query(
        `INSERT INTO copilot_messages (id, conversation_id, seq, role, content, client_request_id, status, created_at)
         VALUES ($1, $2, $3, 'user', $4, $5, 'done', CURRENT_TIMESTAMP)`,
        [`msg-${crypto.randomUUID()}`, conversationId, nextSeq, prompt.trim(), clientRequestId || null]
      );
      nextSeq += 1;
    }

    await query(
      `UPDATE copilot_conversations
       SET title = CASE WHEN title = 'New Conversation' THEN $1 ELSE title END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [prompt.trim().slice(0, 64), conversationId]
    );

    const historyRes = await query<{ role: string; content: string; structured_json: string | null }>(
      `SELECT role, content, structured_json FROM copilot_messages
       WHERE conversation_id = $1 AND status = 'done'
       ORDER BY seq ASC`,
      [conversationId]
    );

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const result = await runCopilotTurn({
        prompt: prompt.trim(),
        history: historyRes.rows.slice(0, -1),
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

      await query(
        `INSERT INTO copilot_messages (id, conversation_id, seq, role, content, structured_json, client_request_id, status, created_at)
         VALUES ($1, $2, $3, 'assistant', $4, $5, $6, 'done', CURRENT_TIMESTAMP)`,
        [assistantMsgId, conversationId, nextSeq, result.text, JSON.stringify(structured), clientRequestId || null]
      );

      await query(`UPDATE copilot_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [conversationId]);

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
  })
);

copilotRouter.post(
  '/actions/:proposalId/confirm',
  asyncHandler(async (req: VeloraRequest, res) => {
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
  })
);

copilotRouter.post(
  '/actions/:proposalId/cancel',
  asyncHandler(async (req: VeloraRequest, res) => {
    const outcome = await cancelActionProposal(req.params.proposalId, req.user!);
    res.status(outcome.statusCode).json(outcome.body);
  })
);

/** Retry generating a PDF for an already-created invoice without recreating the invoice */
copilotRouter.post(
  '/invoices/:id/pdf',
  asyncHandler(async (req: VeloraRequest, res) => {
    const user = req.user!;
    if (!canDownloadModuleFile(user, 'VELORA_TAX_INVOICE', 'tax_invoice_pdf')) {
      res.status(403).json({ error: 'You do not have permission to generate or export invoice PDFs.' });
      return;
    }

    try {
      const file = await saveInvoicePdfForUser(req.params.id, user);
      const proposalId = req.body?.proposalId ? String(req.body.proposalId) : undefined;
      if (proposalId) {
        const propRes = await query<Record<string, unknown>>(
          `SELECT * FROM copilot_action_proposals WHERE id = $1 AND user_id = $2`,
          [proposalId, user.id]
        );
        const prop = propRes.rows[0];
        if (prop && prop.executed_result_json) {
          const parsed = JSON.parse(String(prop.executed_result_json)) as Record<string, unknown>;
          parsed.file = file;
          delete parsed.pdfError;
          delete parsed.retryPdfInvoiceId;
          await query(
            `UPDATE copilot_action_proposals SET executed_result_json = $1, error_message = NULL WHERE id = $2`,
            [JSON.stringify(parsed), proposalId]
          );
        }
      }
      res.json({ ok: true, file });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate invoice PDF.';
      res.status(msg.includes('Access denied') ? 403 : msg.includes('not found') ? 404 : 500).json({ error: msg });
    }
  })
);

/** Authenticated private file download (checks ownership, company scope, permission, and path containment) */
copilotRouter.get(
  '/files/:fileId/download',
  asyncHandler(async (req: VeloraRequest, res) => {
    const user = req.user!;
    const rowRes = await query<Record<string, unknown>>(`SELECT * FROM copilot_generated_files WHERE id = $1`, [
      req.params.fileId,
    ]);
    const row = rowRes.rows[0];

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
      await writeAuditLog({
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
  })
);
