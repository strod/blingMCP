import type { Express, Request, Response } from 'express';
import { validateSignature, SIGNATURE_HEADER } from './signature-validator.js';

/**
 * Bling webhook event payload.
 */
export interface BlingWebhookEvent {
  eventId: string;
  date: string;
  version: string;
  event: string;      // e.g. "order.created", "product.updated"
  companyId: string;
  data: Record<string, unknown>;
}

export type WebhookEventHandler = (event: BlingWebhookEvent) => void | Promise<void>;

/**
 * Registers the Bling webhook receiver endpoint on an Express app.
 *
 * - Route: POST /webhooks/bling
 * - Validates HMAC-SHA256 signature via X-Bling-Signature-256 header
 * - Must respond 2xx within 5 seconds (Bling requirement)
 * - Deduplicates events by eventId within a rolling window
 */
export function registerWebhookRoute(
  app: Express,
  secret: string,
  handler?: WebhookEventHandler,
): void {
  // We need the raw body for signature validation, so use a custom parser
  // on this specific route rather than the global express.json()
  app.post(
    '/webhooks/bling',
    rawBodyParser,
    (req: Request, res: Response) => {
      const rawBody = (req as RawBodyRequest).rawBody;
      const signature = req.headers[SIGNATURE_HEADER] as string | undefined;

      // Validate signature
      if (!validateSignature(rawBody, signature, secret)) {
        console.error('[bling-mcp] Webhook signature validation failed');
        res.status(401).json({ error: 'Invalid signature' });
        return;
      }

      // Parse the body
      let event: BlingWebhookEvent;
      try {
        event = JSON.parse(rawBody.toString('utf-8')) as BlingWebhookEvent;
      } catch {
        res.status(400).json({ error: 'Invalid JSON payload' });
        return;
      }

      // Deduplicate by eventId
      if (isEventSeen(event.eventId)) {
        // Acknowledge duplicate silently
        res.status(200).json({ status: 'duplicate' });
        return;
      }
      markEventSeen(event.eventId);

      // Respond immediately (Bling requires 2xx within 5s)
      res.status(200).json({ status: 'ok' });

      // Process event asynchronously
      if (handler) {
        Promise.resolve(handler(event)).catch((err) => {
          console.error('[bling-mcp] Webhook handler error:', err);
        });
      } else {
        // Default: log the event
        console.error(
          `[bling-mcp] Webhook received: ${event.event} (${event.eventId})`,
        );
      }
    },
  );
}

// ─── Raw body parser middleware ──────────────────────────────────────

interface RawBodyRequest extends Request {
  rawBody: Buffer;
}

function rawBodyParser(req: Request, res: Response, next: () => void): void {
  const chunks: Buffer[] = [];

  req.on('data', (chunk: Buffer) => {
    chunks.push(chunk);
  });

  req.on('end', () => {
    (req as RawBodyRequest).rawBody = Buffer.concat(chunks);
    next();
  });

  req.on('error', (err) => {
    console.error('[bling-mcp] Error reading webhook body:', err);
    res.status(500).json({ error: 'Failed to read request body' });
  });
}

// ─── Event deduplication ─────────────────────────────────────────────
// Simple in-memory dedup with a 10-minute rolling window.

const DEDUP_WINDOW_MS = 10 * 60 * 1000;
const MAX_DEDUP_ENTRIES = 10_000;
const seenEvents = new Map<string, number>();

function isEventSeen(eventId: string): boolean {
  return seenEvents.has(eventId);
}

function markEventSeen(eventId: string): void {
  seenEvents.set(eventId, Date.now());

  // Periodic cleanup
  if (seenEvents.size > MAX_DEDUP_ENTRIES) {
    pruneSeenEvents();
  }
}

function pruneSeenEvents(): void {
  const cutoff = Date.now() - DEDUP_WINDOW_MS;
  for (const [id, timestamp] of seenEvents) {
    if (timestamp < cutoff) {
      seenEvents.delete(id);
    }
  }
}

// Exported for testing
export function _resetSeenEvents(): void {
  seenEvents.clear();
}
