import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from 'vitest';
import { resolveSafePath } from '../src/main/tools/files';
import { isPrivateOrBlockedIp as netIsPrivateOrBlockedIp, assertSafeUrl } from '../src/main/tools/net';
import * as fs from 'fs';
import * as path from 'path';

const os = require('os');

describe('resolveSafePath', () => {
  let workspaceDir: string;

  beforeAll(() => {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweet-workspace-test-'));
    // Create nested subdirectories
    fs.mkdirSync(path.join(workspaceDir, 'subdir'), { recursive: true });
    fs.mkdirSync(path.join(workspaceDir, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(workspaceDir, 'test.txt'), 'test content');
    fs.writeFileSync(path.join(workspaceDir, 'subdir', 'nested.txt'), 'nested content');
  });

  afterAll(() => {
    // Clean up temp directory
    try {
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    } catch {
      // Best effort cleanup
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should allow valid relative paths inside workspace', () => {
    expect(() => resolveSafePath(workspaceDir, 'subdir/file.txt')).not.toThrow();
    expect(() => resolveSafePath(workspaceDir, 'docs/readme.md')).not.toThrow();
  });

  it('should block path traversal with ../', () => {
    expect(() => resolveSafePath(workspaceDir, '../etc/passwd')).toThrow(/يخرج عن مساحة العمل/);
  });

  it('should block path traversal with ..\\ (Windows style)', () => {
    expect(() => resolveSafePath(workspaceDir, '..\\Windows\\System32')).toThrow(/يخرج عن مساحة العمل/);
  });

  it('should block absolute paths outside workspace', () => {
    expect(() => resolveSafePath(workspaceDir, '/etc/passwd')).toThrow(/يخرج عن مساحة العمل/);
  });

  it('should allow paths with single . component', () => {
    expect(() => resolveSafePath(workspaceDir, './file.txt')).not.toThrow();
    expect(() => resolveSafePath(workspaceDir, '.')).not.toThrow();
  });

  it('should block deep traversal attempts', () => {
    // 4 levels up from a/b/c escapes the workspace
    expect(() => resolveSafePath(workspaceDir, 'a/b/c/../../../../etc/passwd')).toThrow(/يخرج عن مساحة العمل/);
  });

  it('should resolve current directory to workspace', () => {
    const result = resolveSafePath(workspaceDir, '.');
    expect(result).toContain(workspaceDir);
  });
});

describe('isPrivateOrBlockedIp', () => {
  it('should block loopback IPv4', () => {
    expect(netIsPrivateOrBlockedIp('127.0.0.1')).toBe(true);
    expect(netIsPrivateOrBlockedIp('127.0.0.255')).toBe(true);
    expect(netIsPrivateOrBlockedIp('127.255.255.255')).toBe(true);
  });

  it('should block loopback IPv6', () => {
    expect(netIsPrivateOrBlockedIp('::1')).toBe(true);
  });

  it('should block link-local IPv4', () => {
    expect(netIsPrivateOrBlockedIp('169.254.0.1')).toBe(true);
    expect(netIsPrivateOrBlockedIp('169.254.169.254')).toBe(true);
  });

  it('should block link-local IPv6', () => {
    expect(netIsPrivateOrBlockedIp('fe80::1')).toBe(true);
    expect(netIsPrivateOrBlockedIp('fe80::1234')).toBe(true);
  });

  it('should block private IPv4 ranges', () => {
    expect(netIsPrivateOrBlockedIp('10.0.0.1')).toBe(true);
    expect(netIsPrivateOrBlockedIp('10.255.255.255')).toBe(true);
    expect(netIsPrivateOrBlockedIp('172.16.0.1')).toBe(true);
    expect(netIsPrivateOrBlockedIp('172.31.255.255')).toBe(true);
    expect(netIsPrivateOrBlockedIp('192.168.1.1')).toBe(true);
    expect(netIsPrivateOrBlockedIp('192.168.0.255')).toBe(true);
  });

  it('should block ULA IPv6', () => {
    expect(netIsPrivateOrBlockedIp('fc00::1')).toBe(true);
    expect(netIsPrivateOrBlockedIp('fd00::1')).toBe(true);
  });

  it('should block unspecified addresses', () => {
    expect(netIsPrivateOrBlockedIp('0.0.0.0')).toBe(true);
    expect(netIsPrivateOrBlockedIp('::')).toBe(true);
  });

  it('should block multicast addresses', () => {
    expect(netIsPrivateOrBlockedIp('224.0.0.1')).toBe(true);
    expect(netIsPrivateOrBlockedIp('239.255.255.255')).toBe(true);
    expect(netIsPrivateOrBlockedIp('ff00::1')).toBe(true);
    expect(netIsPrivateOrBlockedIp('ff1e::1')).toBe(true);
  });

  it('should allow public IPs', () => {
    expect(netIsPrivateOrBlockedIp('1.1.1.1')).toBe(false);
    expect(netIsPrivateOrBlockedIp('8.8.8.8')).toBe(false);
    expect(netIsPrivateOrBlockedIp('93.184.216.34')).toBe(false); // example.com
    expect(netIsPrivateOrBlockedIp('151.101.1.140')).toBe(false); // reddit.com
  });

  it('should block invalid IPs', () => {
    expect(netIsPrivateOrBlockedIp('invalid')).toBe(true);
    expect(netIsPrivateOrBlockedIp('')).toBe(true);
  });
});

describe('assertSafeUrl', () => {
  it('should allow https URLs to public hosts', async () => {
    try {
      const dns = await import('node:dns/promises');
      await dns.lookup('example.com');
    } catch {
      return; // Skip cleanly when offline / DNS is unavailable
    }
    await expect(assertSafeUrl('https://example.com')).resolves.toBeInstanceOf(URL);
    await expect(assertSafeUrl('https://example.com/path')).resolves.toBeInstanceOf(URL);
  });

  it('should block http://127.0.0.1:8080', async () => {
    await expect(assertSafeUrl('http://127.0.0.1:8080')).rejects.toThrow(/IP غير مسموح/);
  });

  it('should block http://169.254.169.254/latest/meta-data (cloud metadata)', async () => {
    await expect(assertSafeUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow(/IP غير مسموح/);
  });

  it('should block http://192.168.1.1', async () => {
    await expect(assertSafeUrl('http://192.168.1.1')).rejects.toThrow(/IP غير مسموح/);
  });

  it('should block http://[::1] (IPv6 loopback)', async () => {
    await expect(assertSafeUrl('http://[::1]')).rejects.toThrow(/IP غير مسموح/);
  });

  it('should block file:// URLs', async () => {
    await expect(assertSafeUrl('file:///etc/passwd')).rejects.toThrow(/البروتوكول غير مسموح/);
  });

  it('should block ftp:// URLs', async () => {
    await expect(assertSafeUrl('ftp://example.com/file')).rejects.toThrow(/البروتوكول غير مسموح/);
  });

  it('should reject invalid URLs', async () => {
    await expect(assertSafeUrl('not-a-url')).rejects.toThrow(/URL غير صالح/);
  });

  it('should allow URLs with allowLocal=true for localhost', async () => {
    // This test requires DNS resolution to succeed for localhost
    // We'll test with a mock or expect it to potentially fail
    await expect(assertSafeUrl('http://localhost', true)).resolves.toBeInstanceOf(URL);
  });
});

describe('resolveSafePath security', () => {
  // Create a real temp directory for testing
  let tempWorkspace: string;

  beforeAll(() => {
    tempWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'sweet-workspace-test-'));
    // Create nested subdirectories
    fs.mkdirSync(path.join(tempWorkspace, 'subdir'), { recursive: true });
    fs.writeFileSync(path.join(tempWorkspace, 'test.txt'), 'test content');
    fs.writeFileSync(path.join(tempWorkspace, 'subdir', 'nested.txt'), 'nested content');
  });

  afterAll(() => {
    // Clean up temp directory
    try {
      fs.rmSync(tempWorkspace, { recursive: true, force: true });
    } catch {
      // Best effort cleanup
    }
  });

  it('should block ../../etc/passwd traversal', () => {
    expect(() => resolveSafePath(tempWorkspace, '../../etc/passwd')).toThrow(/يخرج عن مساحة العمل/);
  });

  it('should block ..\\Windows\\System32 traversal (Windows style)', () => {
    // On Windows, this should still be blocked
    expect(() => resolveSafePath(tempWorkspace, '..\\Windows\\System32')).toThrow(/يخرج عن مساحة العمل/);
  });

  it('should block absolute paths outside workspace', () => {
    expect(() => resolveSafePath(tempWorkspace, '/etc/passwd')).toThrow(/يخرج عن مساحة العمل/);
    expect(() => resolveSafePath(tempWorkspace, '/Windows/System32')).toThrow(/يخرج عن مساحة العمل/);
  });

  it('should allow valid relative paths inside workspace', () => {
    expect(() => resolveSafePath(tempWorkspace, 'test.txt')).not.toThrow();
    expect(() => resolveSafePath(tempWorkspace, 'subdir/nested.txt')).not.toThrow();
    expect(() => resolveSafePath(tempWorkspace, './test.txt')).not.toThrow();
  });

  it('should resolve correctly within workspace', () => {
    const result = resolveSafePath(tempWorkspace, 'test.txt');
    expect(result.startsWith(tempWorkspace)).toBe(true);
  });
});