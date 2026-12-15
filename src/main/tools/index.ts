/**
 * Tool registry and exports for SweeT Office
 */
import { ToolDefinition } from './types';

// Import tool definitions and implementations
import { fileTools, resolveSafePath, listFiles, readFile, writeFile, viewImage } from './files';
import { netTools, isPrivateOrBlockedIp, assertSafeUrl, safeFetch, httpGet, dnsLookup } from './net';
import { webTools, webSearch, readUrl, youtubeTranscript, getDatetimeTool } from './web';
import { reposTools, githubSearch, githubRead, findRepos } from './repos';
import { mediaTools, stockFootage, kieGenerate, kieUpload } from './media';
import { skillsTools, readSkill, copySkillFile, runSkillScript } from './skills';
import { runCommandTool, runCommand, classifyRunCommandRisk, capCommandOutput } from './terminal';

// Register all tool definitions
const TOOL_REGISTRY: Record<string, ToolDefinition> = {};

// Register regular tools
fileTools.forEach(tool => {
  TOOL_REGISTRY[tool.id] = tool;
});

netTools.forEach(tool => {
  TOOL_REGISTRY[tool.id] = tool;
});

webTools.forEach(tool => {
  TOOL_REGISTRY[tool.id] = tool;
});

reposTools.forEach(tool => {
  TOOL_REGISTRY[tool.id] = tool;
});

mediaTools.forEach(tool => {
  TOOL_REGISTRY[tool.id] = tool;
});

skillsTools.forEach(tool => {
  TOOL_REGISTRY[tool.id] = tool;
});

TOOL_REGISTRY[runCommandTool.id] = runCommandTool;

// Export types
export type { ToolDefinition, ToolResult } from './types';

// Export utility functions
export { resolveSafePath, isPrivateOrBlockedIp, assertSafeUrl, safeFetch };

// Export tool implementations
export {
  listFiles,
  readFile,
  writeFile,
  viewImage,
  httpGet,
  dnsLookup,
  webSearch,
  readUrl,
  youtubeTranscript,
  githubSearch,
  githubRead,
  findRepos,
  stockFootage,
  kieGenerate,
  kieUpload,
  getDatetimeTool,
  readSkill,
  copySkillFile,
  runSkillScript,
  runCommandTool,
  runCommand,
  classifyRunCommandRisk,
  capCommandOutput
};

// Export tool definitions arrays for easy importing
export { fileTools, netTools, webTools, reposTools, mediaTools };

// Export skills tools separately (they may need approval)
export { skillsTools };