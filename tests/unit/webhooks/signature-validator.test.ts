import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { validateSignature } from '../../../src/webhooks/signature-validator.js';

const TEST_SECRET = 'test-webhook-secret-key';
const TEST_BODY = '{"eventId":"abc-123","event":"order.created","data":{}}';

function computeSignature(body: string, secret: string): string {
  const hmac = createHmac('sha256', secret);
  hmac.update(body);
  return `sha256=${hmac.digest('hex')}`;
}

describe('validateSignature', () => {
  it('should return true for a valid signature', () => {
    const signature = computeSignature(TEST_BODY, TEST_SECRET);
    expect(validateSignature(TEST_BODY, signature, TEST_SECRET)).toBe(true);
  });

  it('should return false for an invalid signature', () => {
    expect(
      validateSignature(TEST_BODY, 'sha256=invalid_hex_string', TEST_SECRET),
    ).toBe(false);
  });

  it('should return false when signature header is undefined', () => {
    expect(validateSignature(TEST_BODY, undefined, TEST_SECRET)).toBe(false);
  });

  it('should return false when signature header has no sha256= prefix', () => {
    const hmac = createHmac('sha256', TEST_SECRET);
    hmac.update(TEST_BODY);
    const rawHex = hmac.digest('hex');

    expect(validateSignature(TEST_BODY, rawHex, TEST_SECRET)).toBe(false);
  });

  it('should return false when body has been tampered with', () => {
    const signature = computeSignature(TEST_BODY, TEST_SECRET);
    const tamperedBody = TEST_BODY.replace('abc-123', 'xyz-789');
    expect(validateSignature(tamperedBody, signature, TEST_SECRET)).toBe(false);
  });

  it('should return false when wrong secret is used', () => {
    const signature = computeSignature(TEST_BODY, 'wrong-secret');
    expect(validateSignature(TEST_BODY, signature, TEST_SECRET)).toBe(false);
  });

  it('should work with Buffer body', () => {
    const bodyBuffer = Buffer.from(TEST_BODY, 'utf-8');
    const signature = computeSignature(TEST_BODY, TEST_SECRET);
    expect(validateSignature(bodyBuffer, signature, TEST_SECRET)).toBe(true);
  });

  it('should return false for signature with mismatched length', () => {
    expect(
      validateSignature(TEST_BODY, 'sha256=abc', TEST_SECRET),
    ).toBe(false);
  });
});
