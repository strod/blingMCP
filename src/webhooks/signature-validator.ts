import { createHmac, timingSafeEqual } from 'node:crypto';

const SIGNATURE_HEADER = 'x-bling-signature-256';
const SIGNATURE_PREFIX = 'sha256=';

/**
 * Validates the HMAC-SHA256 signature on a Bling webhook request.
 *
 * Bling signs the raw JSON body with the OAuth client_secret using HMAC-SHA256,
 * then sends the signature in the `X-Bling-Signature-256` header as `sha256={hex}`.
 */
export function validateSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!signatureHeader) return false;

  // Strip the "sha256=" prefix
  if (!signatureHeader.startsWith(SIGNATURE_PREFIX)) return false;
  const receivedSignature = signatureHeader.slice(SIGNATURE_PREFIX.length);

  // Compute expected HMAC
  const hmac = createHmac('sha256', secret);
  hmac.update(typeof rawBody === 'string' ? rawBody : rawBody);
  const expectedSignature = hmac.digest('hex');

  // Constant-time comparison to prevent timing attacks
  if (receivedSignature.length !== expectedSignature.length) return false;

  return timingSafeEqual(
    Buffer.from(receivedSignature, 'utf-8'),
    Buffer.from(expectedSignature, 'utf-8'),
  );
}

export { SIGNATURE_HEADER };
