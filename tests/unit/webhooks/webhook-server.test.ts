import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import { createHmac } from 'node:crypto';
import {
  registerWebhookRoute,
  _resetSeenEvents,
  type BlingWebhookEvent,
  type WebhookEventHandler,
} from '../../../src/webhooks/webhook-server.js';

const TEST_SECRET = 'test-webhook-secret';
let portCounter = 19800;

function createTestApp(handler?: WebhookEventHandler) {
  const app = express();
  registerWebhookRoute(app, TEST_SECRET, handler);
  return app;
}

function signPayload(body: string): string {
  const hmac = createHmac('sha256', TEST_SECRET);
  hmac.update(body);
  return `sha256=${hmac.digest('hex')}`;
}

function makeEvent(overrides?: Partial<BlingWebhookEvent>): BlingWebhookEvent {
  return {
    eventId: `evt-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    date: new Date().toISOString(),
    version: 'v1',
    event: 'order.created',
    companyId: 'company-hash-123',
    data: { id: 42 },
    ...overrides,
  };
}

describe('webhook-server', () => {
  let server: ReturnType<typeof express.application.listen>;
  let baseUrl: string;

  beforeEach(() => {
    _resetSeenEvents();
  });

  afterEach(() => {
    if (server) {
      server.close();
    }
  });

  function startApp(handler?: WebhookEventHandler): Promise<void> {
    const app = createTestApp(handler);
    const port = portCounter++;
    baseUrl = `http://localhost:${port}`;
    return new Promise((resolve) => {
      server = app.listen(port, resolve);
    });
  }

  it('should accept valid webhook with correct signature', async () => {
    await startApp();

    const event = makeEvent();
    const body = JSON.stringify(event);
    const signature = signPayload(body);

    const response = await fetch(`${baseUrl}/webhooks/bling`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bling-signature-256': signature,
      },
      body,
    });

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.status).toBe('ok');
  });

  it('should reject webhook with invalid signature', async () => {
    await startApp();

    const body = JSON.stringify(makeEvent());

    const response = await fetch(`${baseUrl}/webhooks/bling`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bling-signature-256': 'sha256=invalid',
      },
      body,
    });

    expect(response.status).toBe(401);
  });

  it('should reject webhook with missing signature', async () => {
    await startApp();

    const response = await fetch(`${baseUrl}/webhooks/bling`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeEvent()),
    });

    expect(response.status).toBe(401);
  });

  it('should call the handler with parsed event', async () => {
    const handler = vi.fn();
    await startApp(handler);

    const event = makeEvent({ event: 'product.updated' });
    const body = JSON.stringify(event);
    const signature = signPayload(body);

    await fetch(`${baseUrl}/webhooks/bling`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bling-signature-256': signature,
      },
      body,
    });

    // Handler is called asynchronously, wait a tick
    await new Promise((r) => setTimeout(r, 50));

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: event.eventId,
        event: 'product.updated',
      }),
    );
  });

  it('should deduplicate events by eventId', async () => {
    const handler = vi.fn();
    await startApp(handler);

    const event = makeEvent({ eventId: 'dedup-test-id' });
    const body = JSON.stringify(event);
    const signature = signPayload(body);

    // Send the same event twice
    const res1 = await fetch(`${baseUrl}/webhooks/bling`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bling-signature-256': signature,
      },
      body,
    });

    const res2 = await fetch(`${baseUrl}/webhooks/bling`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bling-signature-256': signature,
      },
      body,
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(res1.status).toBe(200);
    expect((await res1.json()).status).toBe('ok');
    expect(res2.status).toBe(200);
    expect((await res2.json()).status).toBe('duplicate');

    // Handler should only be called once
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('should reject invalid JSON body', async () => {
    await startApp();

    const invalidBody = 'not json';
    const signature = signPayload(invalidBody);

    const response = await fetch(`${baseUrl}/webhooks/bling`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bling-signature-256': signature,
      },
      body: invalidBody,
    });

    expect(response.status).toBe(400);
  });

  it('should respond 200 even if handler throws', async () => {
    const handler = vi.fn().mockRejectedValue(new Error('handler error'));
    await startApp(handler);

    const event = makeEvent();
    const body = JSON.stringify(event);
    const signature = signPayload(body);

    const response = await fetch(`${baseUrl}/webhooks/bling`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bling-signature-256': signature,
      },
      body,
    });

    // Response should still be 200 (handler runs async after response)
    expect(response.status).toBe(200);
  });
});
