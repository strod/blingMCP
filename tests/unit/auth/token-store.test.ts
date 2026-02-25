import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { TokenStore } from '../../../src/auth/token-store.js';
import type { TokenSet } from '../../../src/auth/types.js';

const TEST_KEY = 'test-encryption-key-32-chars-long!';
const STORE_DIR = path.join(os.homedir(), '.bling-mcp');
const STORE_FILE = path.join(STORE_DIR, 'tokens.enc');

const sampleTokens: TokenSet = {
  accessToken: 'eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9.test-access-token',
  refreshToken: 'e4d61baafd951bbbdec0a92cf9700a49b4cbc005',
  expiresAt: Math.floor(Date.now() / 1000) + 21600,
  scope: '98309 318257570 5862218180',
};

describe('TokenStore', () => {
  let store: TokenStore;
  let originalFile: Buffer | null = null;

  beforeEach(async () => {
    store = new TokenStore(TEST_KEY);
    // Backup existing file if present
    try {
      originalFile = await fs.readFile(STORE_FILE);
    } catch {
      originalFile = null;
    }
  });

  afterEach(async () => {
    // Restore original file or clean up
    if (originalFile) {
      await fs.writeFile(STORE_FILE, originalFile, { mode: 0o600 });
    } else {
      try {
        await fs.unlink(STORE_FILE);
      } catch {
        // OK if not exists
      }
    }
  });

  it('should save and load tokens (encrypt/decrypt round-trip)', async () => {
    await store.save(sampleTokens);
    const loaded = await store.load();
    expect(loaded).toEqual(sampleTokens);
  });

  it('should return null when no file exists', async () => {
    await store.clear();
    const loaded = await store.load();
    expect(loaded).toBeNull();
  });

  it('should return null with wrong encryption key', async () => {
    await store.save(sampleTokens);
    const wrongKeyStore = new TokenStore('wrong-key-that-is-32-chars-long!');
    const loaded = await wrongKeyStore.load();
    expect(loaded).toBeNull();
  });

  it('should clear tokens', async () => {
    await store.save(sampleTokens);
    expect(await store.exists()).toBe(true);
    await store.clear();
    expect(await store.exists()).toBe(false);
    const loaded = await store.load();
    expect(loaded).toBeNull();
  });

  it('should create file with restrictive permissions (0600)', async () => {
    await store.save(sampleTokens);
    const stat = await fs.stat(STORE_FILE);
    // Check owner-only read/write (0600 = 33152 in decimal on macOS/Linux)
    const mode = stat.mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it('should handle corrupted file gracefully', async () => {
    await fs.mkdir(STORE_DIR, { recursive: true });
    await fs.writeFile(STORE_FILE, 'corrupted garbage data', { mode: 0o600 });
    const loaded = await store.load();
    expect(loaded).toBeNull();
  });

  it('should overwrite existing tokens', async () => {
    await store.save(sampleTokens);

    const newTokens: TokenSet = {
      ...sampleTokens,
      accessToken: 'new-access-token-value',
      refreshToken: 'new-refresh-token-value',
    };
    await store.save(newTokens);

    const loaded = await store.load();
    expect(loaded).toEqual(newTokens);
  });

  it('should produce different ciphertext each time (random IV)', async () => {
    await store.save(sampleTokens);
    const file1 = await fs.readFile(STORE_FILE);

    await store.save(sampleTokens);
    const file2 = await fs.readFile(STORE_FILE);

    // Same plaintext, different IV → different ciphertext
    expect(file1.equals(file2)).toBe(false);
  });
});
