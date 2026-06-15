/**
 * Crypto Helper for SDK
 *
 * Provides encryption/decryption utilities for P2P communication.
 * Uses Web Crypto API for browser compatibility.
 */

/**
 * Generate a random X25519 keypair.
 */
export async function generateKeyPair(): Promise<CryptoKeyPair> {
  return await crypto.subtle.generateKey(
    {
      name: 'X25519',
    },
    true,
    ['deriveBits']
  );
}

/**
 * Export public key to base64.
 */
export async function exportPublicKey(keyPair: CryptoKeyPair): Promise<string> {
  const raw = await crypto.subtle.exportKey('raw', keyPair.publicKey);
  return arrayBufferToBase64(raw);
}

/**
 * Import a public key from base64.
 */
export async function importPublicKey(base64: string): Promise<CryptoKey> {
  const raw = base64ToArrayBuffer(base64);
  return await crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'X25519' },
    true,
    []
  );
}

/**
 * Derive shared secret using X25519.
 */
export async function deriveSharedSecret(
  privateKey: CryptoKey,
  publicKey: CryptoKey
): Promise<Uint8Array> {
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'X25519',
      public: publicKey,
    },
    privateKey,
    256
  );
  return new Uint8Array(bits);
}

/**
 * Derive encryption key from shared secret using HKDF.
 */
export async function deriveEncryptionKey(
  sharedSecret: Uint8Array,
  salt: string = 'gpu-hive-p2p-v1'
): Promise<CryptoKey> {
  // Import shared secret as HKDF key
  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    sharedSecret,
    { name: 'HKDF' },
    false,
    ['deriveBits', 'deriveKey']
  );

  // Derive AES-GCM key (XChaCha20-Poly1305 not available in Web Crypto, use AES-GCM)
  return await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      salt: new TextEncoder().encode(salt),
      info: new TextEncoder().encode('encryption'),
      hash: 'SHA-256',
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Generate a random nonce (12 bytes for AES-GCM).
 */
export function generateNonce(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(12));
}

/**
 * Encrypt data using AES-GCM.
 */
export async function encrypt(
  key: CryptoKey,
  data: Uint8Array,
  nonce: Uint8Array
): Promise<Uint8Array> {
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    data
  );
  return new Uint8Array(ciphertext);
}

/**
 * Decrypt data using AES-GCM.
 */
export async function decrypt(
  key: CryptoKey,
  ciphertext: Uint8Array,
  nonce: Uint8Array
): Promise<Uint8Array> {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    ciphertext
  );
  return new Uint8Array(plaintext);
}

/**
 * Compute SHA-256 hash of data.
 */
export async function sha256(data: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', data);
  return `sha256:${arrayBufferToHex(hash)}`;
}

/**
 * Verify SHA-256 hash.
 */
export async function verifyHash(data: Uint8Array, expectedHash: string): Promise<boolean> {
  const computed = await sha256(data);
  return computed === expectedHash;
}

// === Utility functions ===

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function arrayBufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * CryptoHelper class for managing encryption in the SDK.
 */
export class CryptoHelper {
  private keyPair: CryptoKeyPair | null = null;
  private publicKeyBase64: string | null = null;
  private encryptionKey: CryptoKey | null = null;

  /**
   * Initialize the crypto helper with a new keypair.
   */
  async initialize(): Promise<string> {
    this.keyPair = await generateKeyPair();
    this.publicKeyBase64 = await exportPublicKey(this.keyPair);
    return this.publicKeyBase64;
  }

  /**
   * Get the public key (base64 encoded).
   */
  getPublicKey(): string {
    if (!this.publicKeyBase64) {
      throw new Error('CryptoHelper not initialized');
    }
    return this.publicKeyBase64;
  }

  /**
   * Derive encryption key from worker's public key.
   */
  async deriveKey(workerPubkeyBase64: string): Promise<void> {
    if (!this.keyPair) {
      throw new Error('CryptoHelper not initialized');
    }

    const workerPubkey = await importPublicKey(workerPubkeyBase64);
    const sharedSecret = await deriveSharedSecret(this.keyPair.privateKey, workerPubkey);
    this.encryptionKey = await deriveEncryptionKey(sharedSecret);
  }

  /**
   * Encrypt data.
   */
  async encrypt(data: Uint8Array): Promise<{ ciphertext: Uint8Array; nonce: Uint8Array }> {
    if (!this.encryptionKey) {
      throw new Error('Encryption key not derived');
    }

    const nonce = generateNonce();
    const ciphertext = await encrypt(this.encryptionKey, data, nonce);
    return { ciphertext, nonce };
  }

  /**
   * Decrypt data.
   */
  async decrypt(ciphertext: Uint8Array, nonce: Uint8Array): Promise<Uint8Array> {
    if (!this.encryptionKey) {
      throw new Error('Encryption key not derived');
    }

    return await decrypt(this.encryptionKey, ciphertext, nonce);
  }

  /**
   * Hash data.
   */
  async hash(data: Uint8Array): Promise<string> {
    return await sha256(data);
  }

  /**
   * Verify hash.
   */
  async verify(data: Uint8Array, expectedHash: string): Promise<boolean> {
    return await verifyHash(data, expectedHash);
  }

  /**
   * Clear sensitive data.
   */
  clear(): void {
    this.keyPair = null;
    this.publicKeyBase64 = null;
    this.encryptionKey = null;
  }
}
