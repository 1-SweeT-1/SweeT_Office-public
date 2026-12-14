/**
 * Starwire - Skills discovery and installation for SweeT Office
 * Fetches/caches repo index, inspects repos, and safely installs skills
 */
import { join, basename, dirname } from 'path';
import { readdirSync, mkdirSync, writeFileSync, renameSync, mkdtempSync, statSync } from 'fs';
import { getDataDir, resolveEffectiveWorkspaceDir } from './store';
import { writeSkillManifest, inspectSkillFiles } from './tools/skills';
import { resolveSafePath } from './tools/files';
import { safeFetch } from './tools/net';
import { rmSync } from 'fs';

// Starwire index URL
const STARWIRE_INDEX_URL = 'https://raw.githubusercontent.com/boffti/starwire/main/data/repos.json';

// Local cache file path
const STARWIRE_CACHE_FILE = 'starwire.json';

// Max file size for skill files (5MB)
const MAX_FILE_SIZE = 5 * 1024 * 1024;

// Allowed file extensions for skills
const ALLOWED_EXTENSIONS = new Set(['.js', '.cjs', '.mjs', '.ts', '.py', '.sh', '.md', '.json', '.yaml', '.yml']);

// Regex patterns for validation
const REPO_REGEX = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
const SKILL_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

// Cache for starwire index
let starwireCache: StarwireIndex | null = null;
let cacheTimestamp = 0;

interface StarwireIndex {
  repos: StarwireRepo[];
  categories: Record<string, string[]>;
  lastUpdated?: number;
}

interface StarwireRepo {
  id?: string;
  name?: string;
  full_name?: string;
  repo?: string;
  url?: string;
  description?: string;
  language?: string;
  topics?: string[];
  category?: string;
  stars?: number;
  forks?: number;
  lastCommit?: string;
  skills?: string[];
}

interface RepoSearchOptions {
  query?: string;
  category?: string;
  topics?: string[];
}

interface RepoInfo {
  repo: string;
  name: string;
  description?: string;
  url: string;
  language?: string;
  topics: string[];
  stars: number;
  forks: number;
  skills: string[];
  lastCommit?: string;
}

/**
 * Safely fetch content from a URL with caching for starwire index
 * @param url - The URL to fetch
 * @param maxAge - Maximum cache age in milliseconds (default: 5 minutes)
 * @returns The fetched content as text
 */
export async function starwireFetch(url: string, maxAge = 300000): Promise<string> {
  // Check cache first
  const now = Date.now();
  const cacheFile = join(getDataDir(), STARWIRE_CACHE_FILE);

  if (starwireCache && (now - cacheTimestamp) < maxAge) {
    return JSON.stringify(starwireCache);
  }

  // Try to read from disk cache
  try {
    const cached = JSON.parse(require('fs').readFileSync(cacheFile, 'utf-8')) as StarwireIndex;
    const fileTime = statSync(cacheFile).mtime.getTime();
    if ((now - fileTime) < maxAge) {
      starwireCache = cached;
      cacheTimestamp = fileTime;
      return JSON.stringify(cached);
    }
  } catch {
    // Cache miss or invalid, will fetch fresh
  }

  // Fetch from remote using strict safeFetch
  const response = await safeFetch(url, {
    headers: {
      'User-Agent': 'SweeT-Office/1.0',
      'Accept': 'application/json'
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch starwire index: ${response.status}`);
  }

  const content = await response.text();

  // Parse and validate JSON
  const data = JSON.parse(content) as Partial<StarwireIndex>;

  // Normalize to full StarwireIndex format
  const normalized: StarwireIndex = {
    repos: (data.repos || []).map(r => normalizeRepo(r)),
    categories: data.categories || {},
    lastUpdated: data.lastUpdated
  };

  // Update memory cache
  starwireCache = normalized;
  cacheTimestamp = now;

  // Write to disk cache atomically
  mkdirSync(getDataDir(), { recursive: true });
  const tempPath = join(mkdtempSync(join(require('os').tmpdir(), 'sweet-cache-')), 'starwire.json');
  writeFileSync(tempPath, JSON.stringify(normalized), 'utf-8');
  renameSync(tempPath, cacheFile);

  return JSON.stringify(normalized);
}

/**
 * Normalize a repo entry to standard format
 */
function normalizeRepo(repo: Partial<StarwireRepo>): StarwireRepo {
  const fullName = repo.repo || repo.full_name || repo.id || '';

  return {
    id: repo.id || fullName,
    name: repo.name || basename(fullName),
    full_name: fullName,
    repo: fullName,
    url: repo.url || `https://github.com/${fullName}`,
    description: repo.description || '',
    language: repo.language,
    topics: repo.topics || [],
    category: repo.category,
    stars: repo.stars || 0,
    forks: repo.forks || 0,
    lastCommit: repo.lastCommit,
    skills: repo.skills || []
  };
}

/**
 * Search for repositories in the Starwire index
 * @param query - Search query (optional)
 * @param options - Search options (category, topics)
 * @returns Array of matching repositories
 */
export async function searchRepos(
  queryInput: string | { q?: string; query?: string; category?: string; limit?: number; skillsOnly?: boolean } = '',
  options: RepoSearchOptions & { skillsOnly?: boolean } = {}
): Promise<RepoInfo[]> {
  let parsed: any;

  try {
    const content = await starwireFetch(STARWIRE_INDEX_URL);
    parsed = JSON.parse(content);
  } catch (error) {
    console.error('Failed to fetch starwire index:', error);
    return [];
  }

  const rawQuery =
    typeof queryInput === 'string'
      ? queryInput
      : (queryInput?.q || queryInput?.query || options.query || '');
  const category =
    typeof queryInput === 'object' && queryInput !== null
      ? (queryInput.category || options.category)
      : options.category;
  const topics = options.topics;
  const limit =
    typeof queryInput === 'object' && queryInput !== null && typeof queryInput.limit === 'number'
      ? Math.min(60, Math.max(1, queryInput.limit))
      : 60;

  let repos: StarwireRepo[] = Array.isArray(parsed) ? parsed : (parsed?.repos || []);

  // Filter by category if specified
  if (category) {
    const categoryRepos = (!Array.isArray(parsed) && parsed?.categories?.[category]) || [];
    repos = repos.filter(
      r => (r.category === category) || categoryRepos.includes(r.repo || r.id || '')
    );
  }

  // Filter by topics if specified
  if (topics && topics.length > 0) {
    repos = repos.filter(r => {
      const repoTopics = r.topics || [];
      return topics.some(t => repoTopics.includes(t));
    });
  }

  const skillsOnly =
    typeof queryInput === 'object' && queryInput !== null
      ? Boolean(queryInput.skillsOnly ?? options.skillsOnly)
      : Boolean(options.skillsOnly);
  // Filter by skillsOnly if specified
  if (skillsOnly) {
    repos = repos.filter(
      (r: any) =>
        r.skillLike === true ||
        r.category === 'skills' ||
        (Array.isArray(r.skills) && r.skills.length > 0) ||
        (Array.isArray(r.topics) && r.topics.some((t: string) => /skill/i.test(t)))
    );
  }

  // Filter by query words if specified (matching repo, name, line, description, topics, skills)
  const words = rawQuery.toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0, 8);
  if (words.length > 0) {
    repos = repos.filter(r => {
      const haystack = [
        r.repo || '',
        r.name || '',
        (r as any).line || '',
        r.description || '',
        r.category || '',
        r.language || '',
        (r.topics || []).join(' '),
        (r.skills || []).join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return words.every(w => haystack.includes(w));
    });
  }

  // Map to output format
  return repos.slice(0, limit).map(r => ({
    repo: r.repo || r.id || '',
    name: r.name || r.repo || '',
    description: r.description || (r as any).line,
    line: (r as any).line,
    url: r.url || `https://github.com/${r.repo || r.id || ''}`,
    language: r.language,
    topics: r.topics || [],
    stars: r.stars || 0,
    forks: r.forks || 0,
    lastCommit: r.lastCommit,
    skills: r.skills || []
  })) as RepoInfo[];
}

/**
 * Inspect a repository to list its skill folders
 * @param repo - Repository identifier (format: owner/repo)
 * @returns Repository information with skill folders
 */
export async function inspectRepo(repo: string): Promise<RepoInfo> {
  // Validate repo format
  if (!REPO_REGEX.test(repo)) {
    throw new Error(`Invalid repo format: ${repo}. Expected format: owner/repo`);
  }

  // Construct GitHub API URL
  const apiUrl = `https://api.github.com/repos/${repo}`;

  // Fetch repo info
  const response = await safeFetch(apiUrl, {
    headers: {
      'User-Agent': 'SweeT-Office/1.0',
      'Accept': 'application/vnd.github.v3+json'
    }
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`GitHub API error: ${response.status} ${errText}`);
  }

  const githubRepo = await response.json() as any;

  // Fetch contents to find skill folders
  let skills: string[] = [];
  try {
    const contentsUrl = `https://api.github.com/repos/${repo}/contents`;
    const contentsRes = await safeFetch(contentsUrl, {
      headers: {
        'User-Agent': 'SweeT-Office/1.0',
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (contentsRes.ok) {
      const contents = await contentsRes.json() as any[];
      skills = contents
        .filter((c: any) => c.type === 'dir' && isSkillFolder(c.name))
        .map((c: any) => c.name);
    }
  } catch {
    // Non-critical error, continue without skill detection
  }

  return {
    repo,
    name: githubRepo.name || basename(repo),
    description: githubRepo.description,
    url: githubRepo.html_url || `https://github.com/${repo}`,
    language: githubRepo.language,
    topics: githubRepo.topics || [],
    stars: githubRepo.stargazers_count || 0,
    forks: githubRepo.forks_count || 0,
    lastCommit: githubRepo.pushed_at,
    skills
  };
}

/**
 * Check if a directory name is a skill folder
 */
function isSkillFolder(name: string): boolean {
  const folderPatterns = ['skills', 'tools', 'agents', 'prompts', name.match(/^sk-/)?.[0]];
  return folderPatterns.some(p => name.toLowerCase().startsWith(p?.toLowerCase() || ''));
}

const WINDOWS_RESERVED_NAME_RE = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;

export function isValidSkillIdentifier(id: string): boolean {
  if (!id || !SKILL_ID_REGEX.test(id) || id.includes('..')) return false;
  if (WINDOWS_RESERVED_NAME_RE.test(id)) return false;
  return true;
}

export function resolveSafeInstallPath(baseDir: string, relPath: string): string {
  const raw = String(relPath ?? '').trim();
  if (!raw || raw.startsWith('/') || raw.startsWith('\\') || /^[A-Za-z]:/.test(raw) || raw.includes('\0')) {
    throw new Error(`Invalid relative install path: ${relPath}`);
  }
  const segments = raw.split(/[\\/]+/).filter(Boolean);
  for (const seg of segments) {
    if (seg === '..' || seg === '.' || WINDOWS_RESERVED_NAME_RE.test(seg)) {
      throw new Error(`Unsafe path segment in install path: ${seg}`);
    }
  }
  return resolveSafePath(baseDir, raw, { allowDataSubdir: 'skills' });
}

/**
 * Install a skill from a GitHub repository
 * @param repo - Repository identifier (format: owner/repo)
 * @param skillPath - Optional path to specific skill within the repo
 * @param targetDir - Target installation directory (default: settings.skillsDir)
 * @returns Installation result
 */
export async function installSkill(
  repoOrOpts:
    | string
    | { repo: string; skillPath?: string; targetDir?: string; trustSkill?: boolean; inspectOnly?: boolean },
  skillPathArg?: string,
  targetDirArg?: string
): Promise<{
  ok: boolean;
  path?: string;
  error?: string;
  value?: { files: Array<{ path: string; size: number }>; totalSize: number };
}> {
  const opts =
    typeof repoOrOpts === 'object' && repoOrOpts !== null
      ? repoOrOpts
      : { repo: repoOrOpts, skillPath: skillPathArg, targetDir: targetDirArg };

  const repo = opts.repo;
  const skillPath = opts.skillPath;
  const skillsDir = opts.targetDir || join(getDataDir(), 'skills');

  // Trust / inspect an existing local skill without adding a new IPC channel
  if (opts.inspectOnly || opts.trustSkill) {
    const skillId = basename(repo);
    if (!isValidSkillIdentifier(skillId)) {
      return { ok: false, error: `Invalid skill ID: ${skillId}` };
    }
    const localSkillDir = resolveSafeInstallPath(skillsDir, skillId);
    if (!existsSync(localSkillDir)) {
      return { ok: false, error: `Skill directory not found: ${skillId}` };
    }
    if (opts.inspectOnly) {
      return { ok: true, value: inspectSkillFiles(localSkillDir) };
    }
    writeSkillManifest(localSkillDir, skillId);
    return { ok: true, path: localSkillDir };
  }

  // Validate repo format
  if (!REPO_REGEX.test(repo)) {
    return { ok: false, error: `Invalid repo format: ${repo}. Expected format: owner/repo` };
  }

  // Create target directory if it doesn't exist
  mkdirSync(skillsDir, { recursive: true });

  // Extract owner/repo for URL construction
  const [owner, reponame] = repo.split('/');

  // Determine skill ID
  let skillId: string;
  let skillName: string;

  if (skillPath) {
    skillId = skillPath.replace(/[^A-Za-z0-9._-]/g, '_');
    skillName = basename(skillPath);
  } else {
    skillId = `${owner}-${reponame}`;
    skillName = reponame || 'skill';
  }

  // Validate skill ID and name format
  if (!isValidSkillIdentifier(skillId) || !isValidSkillIdentifier(skillName)) {
    return { ok: false, error: `Invalid skill ID: ${skillId}` };
  }

  // List of files to download (from GitHub contents)
  const filesToDownload = await listRepoSkillFiles(repo, skillPath);

  if (filesToDownload.length === 0) {
    return { ok: false, error: `No skill files found in ${repo}${skillPath ? '/' + skillPath : ''}` };
  }

  // Create temp directory for atomic installation
  const tempDir = mkdtempSync(join(require('os').tmpdir(), 'sweet-skill-'));
  const installPath = join(tempDir, skillName);
  mkdirSync(installPath, { recursive: true });

  try {
    // Download each file safely
    for (const file of filesToDownload) {
      const filePath = resolveSafeInstallPath(installPath, file.relativePath);
      const fileDir = dirname(filePath);

      // Create directory structure
      mkdirSync(fileDir, { recursive: true });

      // Fetch file content
      const fileUrl = file.contentUrl;
      const response = await safeFetch(fileUrl, {
        headers: {
          'User-Agent': 'SweeT-Office/1.0'
        }
      });

      if (!response.ok) {
        throw new Error(`Failed to download ${file.path}: ${response.status}`);
      }

      // Get content
      const content = await response.text();

      // Check file size
      if (content.length > MAX_FILE_SIZE) {
        throw new Error(`File ${file.path} exceeds maximum size`);
      }

      // Check for binary content (simple heuristic)
      if (isBinaryContent(content)) {
        throw new Error(`File ${file.path} appears to be binary`);
      }

      // Write to .partial file first (atomic write pattern)
      const partialPath = filePath + '.partial';
      writeFileSync(partialPath, content, 'utf-8');
      renameSync(partialPath, filePath);
    }

    // Copy to final location
    const finalPath = resolveSafeInstallPath(skillsDir, skillName);
    if (existsSync(finalPath)) {
      // Remove existing
      rmSync(finalPath, { recursive: true, force: true });
    }

    renameSync(installPath, finalPath);
    writeSkillManifest(finalPath, skillName);

    return { ok: true, path: finalPath };

  } catch (error) {
    // Clean up temp directory on error
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Best effort cleanup
    }

    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Check if content appears to be binary
 */
function isBinaryContent(content: string): boolean {
  // Check for null bytes or high ratio of non-printable characters
  const nullCount = (content.match(/\0/g) || []).length;
  if (nullCount > 0) return true;

  // Check for common binary file signatures
  const binaryPatterns = [
    Buffer.from('PK'), // ZIP/JAR
    Buffer.from('\x89PNG'), // PNG
    Buffer.from('GIF8'), // GIF
    Buffer.from('\xff\xd8\xff'), // JPEG
  ];

  const buffer = Buffer.from(content.slice(0, 1024));
  for (const pattern of binaryPatterns) {
    if (buffer.toString().slice(0, pattern.length) === pattern.toString()) {
      return true;
    }
  }

  return false;
}

/**
 * List skill files in a repository
 */
async function listRepoSkillFiles(repo: string, skillPath?: string): Promise<Array<{ path: string; relativePath: string; contentUrl: string }>> {
  const apiUrl = `https://api.github.com/repos/${repo}/git/trees/main?recursive=1`;

  const response = await safeFetch(apiUrl, {
    headers: {
      'User-Agent': 'SweeT-Office/1.0',
      'Accept': 'application/vnd.github.v3+json'
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to list repo contents: ${response.status}`);
  }

  const tree = await response.json() as any;
  const files: Array<{ path: string; relativePath: string; contentUrl: string }> = [];

  const basePath = skillPath || '';
  const prefix = basePath ? basePath + '/' : '';

  if (tree?.tree && Array.isArray(tree.tree)) {
    for (const item of tree.tree) {
      if (item.type === 'blob') {
        const filePath = item.path;

        // Check if file is under the skill path
        if (basePath && !filePath.startsWith(prefix)) continue;

        // Check extension
        const ext = '.' + filePath.split('.').pop();
        if (!ALLOWED_EXTENSIONS.has(ext)) continue;

        // Skip hidden files
        if (filePath.startsWith('.') || filePath.includes('/.')) continue;

        files.push({
          path: filePath,
          relativePath: basePath ? filePath.slice(prefix.length) : filePath,
          contentUrl: `https://raw.githubusercontent.com/${repo}/main/${filePath}`
        });
      }
    }
  }

  return files;
}

/**
 * Remove an installed skill
 * @param skillId - Skill identifier (must match regex pattern)
 * @param targetDir - Target skills directory (default: settings.skillsDir)
 * @returns Success status
 */
export async function removeInstalledSkill(skillId: string, targetDir?: string): Promise<{ ok: boolean; error?: string }> {
  // Validate skill ID format
  if (!isValidSkillIdentifier(skillId)) {
    return { ok: false, error: `Invalid skill ID: ${skillId}. Must match pattern: alphanumeric with ., _, - characters, max 64 chars` };
  }

  const skillsDir = targetDir || join(getDataDir(), 'skills');
  if (!existsSync(skillsDir)) {
    return { ok: false, error: `Skill not found: ${skillId}` };
  }
  const skillPath = resolveSafeInstallPath(skillsDir, skillId);

  // Check if skill exists
  if (!existsSync(skillPath)) {
    return { ok: false, error: `Skill not found: ${skillId}` };
  }

  try {
    // Remove the skill directory
    rmSync(skillPath, { recursive: true, force: true });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * List files in workspace (for deliverables)
 */
export async function listDeliverables(_companyId: string, targetDir?: string): Promise<{ ok: boolean; files?: string[]; error?: string }> {
  // Get workspace directory
  const workspaceDir = targetDir || resolveEffectiveWorkspaceDir();

  try {
    if (!existsSync(workspaceDir)) {
      return { ok: true, files: [] };
    }

    const entries = readdirSync(workspaceDir, { withFileTypes: true });
    const files = entries
      .filter(e => !e.name.startsWith('.'))
      .map(e => e.name);

    return { ok: true, files };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

// Helper function (wrapper around Node's fs.existsSync since it's not imported)
function existsSync(path: string): boolean {
  try {
    const fs = require('fs');
    fs.accessSync(path, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}