import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import type { TokenSet } from './types.js';

const STORE_DIR = path.join(os.homedir(), '.bling-mcp');
const STORE_FILE = path.join(STORE_DIR, 'tokens.enc');
const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEY_LENGTH = 32; // AES-256
const PBKDF2_SALT = Buffer.from('bling-mcp-token-store-v1', 'utf8');
const IV_LENGTH = 12; // AES-GCM recommended
const AUTH_TAG_LENGTH = 16;

export class TokenStore {
  private derivedKey: Buffer | null = null;

  constructor(private readonly encryptionKey: string) {}

  async save(tokens: TokenSet): Promise<void> {
    const key = this.getDerivedKey();
    const plaintext = Buffer.from(JSON.stringify(tokens), 'utf8');

    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });

    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();

    // Format: iv (12) + authTag (16) + ciphertext
    const output = Buffer.concat([iv, authTag, encrypted]);

    await fs.mkdir(STORE_DIR, { recursive: true });
    await fs.writeFile(STORE_FILE, output, { mode: 0o600 });
  }

  async load(): Promise<TokenSet | null> {
    try {
      const data = await fs.readFile(STORE_FILE);
      if (data.length < IV_LENGTH + AUTH_TAG_LENGTH + 1) {
        return null;
      }

      const key = this.getDerivedKey();
      const iv = data.subarray(0, IV_LENGTH);
      const authTag = data.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
      const ciphertext = data.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, {
        authTagLength: AUTH_TAG_LENGTH,
      });
      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return JSON.parse(decrypted.toString('utf8')) as TokenSet;
    } catch (err: unknown) {
      if (err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      // Corrupted file or wrong key — treat as no tokens
      return null;
    }
  }

  async clear(): Promise<void> {
    try {
      await fs.unlink(STORE_FILE);
    } catch {
      // File may not exist, that's fine
    }
  }

  async exists(): Promise<boolean> {
    try {
      await fs.access(STORE_FILE);
      return true;
    } catch {
      return false;
    }
  }

  private getDerivedKey(): Buffer {
    if (!this.derivedKey) {
      this.derivedKey = crypto.pbkdf2Sync(
        this.encryptionKey,
        PBKDF2_SALT,
        PBKDF2_ITERATIONS,
        PBKDF2_KEY_LENGTH,
        'sha256',
      );
    }
    return this.derivedKey;
  }
}
