function unwrapErrorPayload(raw: string): {
  code?: number;
  status?: string;
  reason?: string;
  message?: string;
  project?: string;
} {
  let current: unknown = raw;
  for (let depth = 0; depth < 3; depth++) {
    if (typeof current === 'string') {
      const trimmed = current.trim();
      if (trimmed.startsWith('{')) {
        try {
          current = JSON.parse(trimmed);
          continue;
        } catch {
          break;
        }
      }
      break;
    }
    if (current && typeof current === 'object') {
      const obj = current as Record<string, unknown>;
      const inner = obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>) : obj;
      if (typeof inner.message === 'string' && inner.message.trim().startsWith('{')) {
        try {
          current = JSON.parse(inner.message);
          continue;
        } catch {
          // keep inner as-is
        }
      }
      const details = Array.isArray(inner.details) ? (inner.details as Array<Record<string, unknown>>) : [];
      const infoDetail = details.find((d) => typeof d?.reason === 'string') || details[0];
      const metadata =
        infoDetail?.metadata && typeof infoDetail.metadata === 'object'
          ? (infoDetail.metadata as Record<string, unknown>)
          : undefined;
      const consumer = typeof metadata?.consumer === 'string' ? metadata.consumer : '';
      const projectMatch = consumer.match(/projects\/(\d+)/) || String(inner.message || '').match(/project\s+(\d+)/i);
      return {
        code: typeof inner.code === 'number' ? inner.code : undefined,
        status: typeof inner.status === 'string' ? inner.status : undefined,
        reason: typeof infoDetail?.reason === 'string' ? infoDetail.reason : undefined,
        message: typeof inner.message === 'string' ? inner.message : undefined,
        project: projectMatch?.[1] || (typeof metadata?.containerInfo === 'string' ? metadata.containerInfo : undefined),
      };
    }
    break;
  }
  return { message: raw };
}

export function formatGeminiFallbackReason(err: unknown): string {
  const rawMsg = err instanceof Error ? err.message : String(err || 'Temporary AI provider failure');
  if (rawMsg === 'TIMEOUT') return 'live AI request timed out';
  const info = unwrapErrorPayload(rawMsg);
  const combined = `${info.reason || ''} ${info.status || ''} ${info.message || rawMsg}`.toLowerCase();

  if (
    combined.includes('service_disabled') ||
    combined.includes('aiplatform.googleapis.com') ||
    combined.includes('has not been used in project')
  ) {
    const proj = info.project ? ` on GCP project ${info.project}` : '';
    return `Vertex AI / Agent Platform API is disabled${proj}; enable it in Google Cloud or set an AI Studio GEMINI_API_KEY in .env`;
  }
  if (combined.includes('api_key_invalid') || combined.includes('api key not valid')) {
    return 'configured GEMINI_API_KEY is invalid';
  }
  if (
    info.code === 401 ||
    info.code === 403 ||
    combined.includes('permission_denied') ||
    combined.includes('unauthenticated')
  ) {
    return 'Gemini API key lacks permission; check GEMINI_API_KEY and GEMINI_VERTEX_AI in .env';
  }
  if (info.code === 429 || combined.includes('resource_exhausted') || combined.includes('quota')) {
    return 'Gemini API quota or rate limit reached temporarily';
  }
  if (
    combined.includes('fetch failed') ||
    combined.includes('enotfound') ||
    combined.includes('econnrefused') ||
    combined.includes('network')
  ) {
    return 'live Gemini AI service is unreachable from the server';
  }

  const clean = (info.message || rawMsg)
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || clean.startsWith('{')) {
    return 'live Gemini AI is temporarily unavailable';
  }
  return clean.length > 140 ? `${clean.slice(0, 137)}...` : clean;
}
