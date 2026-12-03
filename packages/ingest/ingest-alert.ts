/** Public-source ingest metadata only. No `kind` means failure. `issueNumber` is the open alert issue a recovery closes (fallback only; n8n looks it up). */
export type IngestAlertPayload = {
  source: string;
  status: 'error' | 'ok';
  kind?: 'failure' | 'recovered';
  error: string;
  ingestRunId: string | null;
  at: string;
  issueNumber?: number;
};

/** Posts failed runs to the n8n alert webhook. Never throws: a broken alert must not mask the ingest error. */
export class IngestAlert {
  static readonly MAX_ERROR = 300;
  /** A hung n8n must not hold the alert past the F-201 15-minute window: abort and use the GitHub fallback. */
  static readonly WEBHOOK_TIMEOUT_MS = 10_000;

  static redact(message: string, env: Record<string, string | undefined>): string {
    let out = message;
    for (const value of Object.values(env)) {
      // Short values (e.g. "1", "true") would shred the message without protecting anything.
      if (typeof value === 'string' && value.length >= 8) {
        out = out.split(value).join('[redacted]');
      }
    }
    return out.slice(0, IngestAlert.MAX_ERROR);
  }

  static runId(error: unknown): string | null {
    const id = (error as { ingestRunId?: unknown } | null)?.ingestRunId;
    return typeof id === 'string' ? id : null;
  }

  static payload(
    source: string,
    error: unknown,
    env: Record<string, string | undefined>,
    ingestRunId: string | null = IngestAlert.runId(error),
    now: Date = new Date(),
  ): IngestAlertPayload {
    const raw = error instanceof Error ? error.message : 'ingest failed';
    return { source, status: 'error', kind: 'failure', error: IngestAlert.redact(raw, env), ingestRunId, at: now.toISOString() };
  }

  /** Ends a failure streak: n8n closes the open `Ingest failed: <source>` issue and emails once (the fallback closes `issueNumber`). */
  static recovered(source: string, issueNumber: number, now: Date = new Date()): IngestAlertPayload {
    return { source, status: 'ok', kind: 'recovered', error: '', ingestRunId: null, at: now.toISOString(), issueNumber };
  }

  /** Shared secret checked by the n8n Webhook node's Header Auth; omitted when unset. */
  static webhookHeaders(env: Record<string, string | undefined>): Record<string, string> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (env.INGEST_ALERT_SECRET) {
      headers['x-fas-alert-secret'] = env.INGEST_ALERT_SECRET;
    }
    return headers;
  }

  static async notify(
    payload: IngestAlertPayload,
    env: Record<string, string | undefined> = process.env,
    httpFetch: typeof fetch = fetch,
  ): Promise<boolean> {
    const url = env.INGEST_ALERT_WEBHOOK_URL;
    if (!url) {
      return false;
    }
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), IngestAlert.WEBHOOK_TIMEOUT_MS);
    try {
      const res = await Promise.race([
        httpFetch(url, {
          method: 'POST',
          headers: IngestAlert.webhookHeaders(env),
          body: JSON.stringify(payload),
          signal: abort.signal,
        }),
        new Promise<never>((_, reject) => abort.signal.addEventListener('abort', () => reject(new Error('timeout')))),
      ]);
      if (res.ok && res.headers.get('cf-mitigated') !== 'challenge') {
        return true;
      }
    } catch {
      // fall through to the GitHub fallback
    } finally {
      clearTimeout(timer);
    }
    return IngestAlert.githubIssue(payload, env, httpFetch);
  }

  /** Fallback when n8n is unreachable: opens (or, on recovery, closes) the same issue the n8n workflow would. */
  static async githubIssue(
    payload: IngestAlertPayload,
    env: Record<string, string | undefined>,
    httpFetch: typeof fetch,
  ): Promise<boolean> {
    const token = env.INGEST_ALERT_GITHUB_TOKEN;
    if (!token) {
      console.warn('ingest alert: n8n webhook failed and INGEST_ALERT_GITHUB_TOKEN is unset');
      return false;
    }
    const repo = env.INGEST_ALERT_GITHUB_REPO || 'modernline-developer/fas-caspilot-data';
    const recovered = payload.kind === 'recovered';
    if (recovered && !payload.issueNumber) return false;
    const headers = { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    // TP-0013: the open `Ingest failed: <source>` issue is the streak; a repeat failure adds nothing.
    const open = recovered ? null : await IngestAlert.openIssue(payload.source, repo, headers, httpFetch);
    if (open) {
      console.info(`ingest-alert: issue #${open} already open for ${payload.source}; not opening another`);
      return true;
    }
    try {
      const res = await httpFetch(`https://api.github.com/repos/${repo}/issues${recovered ? `/${payload.issueNumber}` : ''}`, {
        method: recovered ? 'PATCH' : 'POST',
        headers,
        body: JSON.stringify(recovered ? { state: 'closed' } : {
          title: `Ingest failed: ${payload.source}`,
          body: `Source: ${payload.source}\nAt: ${payload.at}\nIngest run: ${payload.ingestRunId}\nError: ${payload.error}\nDelivered-by: app-fallback`,
          labels: ['ingest-alert'],
        }),
      });
      if (!res.ok) {
        console.warn(`ingest alert: GitHub issue fallback failed with HTTP ${res.status}`);
        return false;
      }
      const issue = (await res.json().catch(() => null)) as { number?: number } | null;
      console.info(`ingest-alert: ${recovered ? 'closed' : 'opened'} issue #${issue?.number} for run ${payload.ingestRunId}`);
      return true;
    } catch {
      console.warn('ingest alert: GitHub issue fallback request failed');
      return false;
    }
  }

  /** Number of the open `Ingest failed: <source>` issue, or null. A failed listing returns null so the alert still goes out (fail open). */
  static async openIssue(source: string, repo: string, headers: Record<string, string>, httpFetch: typeof fetch): Promise<number | null> {
    try {
      const res = await httpFetch(`https://api.github.com/repos/${repo}/issues?labels=ingest-alert&state=open&per_page=100`, { method: 'GET', headers });
      if (!res.ok) return null;
      const issues = (await res.json().catch(() => [])) as Array<{ number?: number; title?: string }>;
      return issues.find((i) => i.title === `Ingest failed: ${source}`)?.number ?? null;
    } catch {
      return null;
    }
  }
}
