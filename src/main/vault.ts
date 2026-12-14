/**
 * Encrypted secret storage using Electron's safeStorage
 */
import { readJson, writeJson } from './store';

// Vault data structure
interface VaultData {
  secrets: Record<string, string>; // keyId -> base64 ciphertext
  tails: Record<string, string>;  // keyId -> last 4 characters
}

const VAULT_FILE = 'vault.json';

// Check if encryption is available via Electron's safeStorage
export function encryptionAvailable(): boolean {
  try {
    const { safeStorage } = require('electron');
    if (typeof safeStorage?.encryptString !== 'function') {
      return false;
    }
    if (typeof safeStorage.isEncryptionAvailable === 'function') {
      return Boolean(safeStorage.isEncryptionAvailable());
    }
    return true;
  } catch {
    return false;
  }
}

// Store a secret (encrypted)
export async function setSecret(keyId: string, secret: string): Promise<void> {
  if (!encryptionAvailable()) {
    throw new Error('Encryption is not available');
  }

  const { safeStorage } = require('electron');
  const vault = readJson<VaultData>(VAULT_FILE, { secrets: {}, tails: {} });

  // Encrypt the secret
  const encrypted = safeStorage.encryptString(secret);
  const base64Ciphertext = Buffer.from(encrypted).toString('base64');

  // Store last 4 characters of the key as tail
  const tail = keyId.slice(-4);

  vault.secrets[keyId] = base64Ciphertext;
  vault.tails[keyId] = tail;

  await writeJson(VAULT_FILE, vault);
}

// Retrieve a secret (decrypt)
export function getSecret(keyId: string): string | null {
  if (!encryptionAvailable()) {
    return null;
  }

  const { safeStorage } = require('electron');
  const vault = readJson<VaultData>(VAULT_FILE, { secrets: {}, tails: {} });

  const base64Ciphertext = vault.secrets[keyId];
  if (!base64Ciphertext) {
    return null;
  }

  try {
    const ciphertext = Buffer.from(base64Ciphertext, 'base64');
    const decrypted = safeStorage.decryptString(ciphertext);
    return decrypted;
  } catch {
    return null;
  }
}

// Check if a secret exists
export function hasSecret(keyId: string): boolean {
  if (!encryptionAvailable()) {
    return false;
  }

  const vault = readJson<VaultData>(VAULT_FILE, { secrets: {}, tails: {} });
  return keyId in vault.secrets;
}

// Get the last-4 tail of a stored secret key (for verification)
export function secretTail(keyId: string): string | null {
  if (!encryptionAvailable()) {
    return null;
  }

  const vault = readJson<VaultData>(VAULT_FILE, { secrets: {}, tails: {} });
  return vault.tails[keyId] || null;
}

// Delete a secret from vault
export function deleteSecret(keyId: string): boolean {
  const vault = readJson<VaultData>(VAULT_FILE, { secrets: {}, tails: {} });

  const hadSecret = keyId in vault.secrets;
  if (hadSecret) {
    delete vault.secrets[keyId];
    delete vault.tails[keyId];
    // Write updated vault
    void writeJson(VAULT_FILE, vault);
  }

  return hadSecret;
}