import { lstatSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

export function containsLinks(path: string): boolean {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) return true;
  if (!stat.isDirectory()) return false;
  return readdirSync(path).some(name => containsLinks(resolve(path, name)));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function evaluateSafety(input: unknown, env: Record<string, string | undefined> = process.env): string | null {
  if (!isPlainObject(input)) return 'Invalid hook payload: expected a JSON object.';
  if (input.tool_input !== undefined && !isPlainObject(input.tool_input)) {
    return 'Invalid hook payload: tool_input must be a JSON object.';
  }
  const tool = typeof input.tool_name === 'string' ? input.tool_name : '';
  const data = (input.tool_input as Record<string, unknown> | undefined) ?? {};
  const command = typeof data.command === 'string' ? data.command : '';

  const customPrefix = env.EGO_ONLINE_MCP_PREFIX?.trim();
  const onlineMcp = customPrefix
    ? tool.toLowerCase().startsWith(customPrefix.toLowerCase())
    : /^mcp__claude_ai_/i.test(tool);
  if (onlineMcp && env.EGO_ALLOW_ONLINE_MCP !== '1' && env.EGOLESS_ALLOW_ONLINE_MCP !== '1') {
    return 'Online MCP requires explicit approval.';
  }

  if (/\bgit\s+checkout\b[^\r\n;&|]*\s--theirs\b/i.test(command)) {
    return 'git checkout --theirs can overwrite shared files.';
  }

  if (
    /\bgit\s+push\b[^\r\n;&|]*/i.test(command) &&
    /(?:^|\s)(?:--force-with-lease|--force|-f)(?=\s|$)/i.test(command) &&
    /(?:^|[\s/:])(?:main|master|develop|release[^\s:]*)(?=$|[\s;&|])/i.test(command)
  ) {
    return 'Force push to a protected branch is blocked.';
  }

  const isWriteTool = /write|edit|create|patch|delete|notebook/i.test(tool);
  const isMutatingCommand = /(?:\b(?:mkdir|touch|tee|rm|mv|cp|dd|sed|python|python3|node|bun|ruby|perl|pwsh|powershell|sh|bash)\b|(?:^|[^<])>{1,2})/i.test(command);
  if ((isWriteTool || isMutatingCommand) && /(?:^|[\\/\s"'])\.audit(?:[\\/\s"']|$)/i.test(JSON.stringify(data))) {
    return 'Writes to .audit are blocked.';
  }

  const worktree = command.match(/\bgit\s+worktree\s+remove\s+([^;&|]+)/i);
  if (worktree && /(?:^|\s)(?:--force|-f)(?:\s|$)/.test(worktree[1])) {
    const args = worktree[1].match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
    const target = args.find(arg => !arg.startsWith('-'))?.replace(/^["']|["']$/g, '');
    if (!target) return 'Cannot verify worktree target.';
    const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
    try {
      if (containsLinks(resolve(cwd, target))) return 'Worktree contains a symlink or junction.';
    } catch {
      return 'Cannot safely inspect worktree target.';
    }
  }
  return null;
}

if (import.meta.main) {
  try {
    const reason = evaluateSafety(JSON.parse(await Bun.stdin.text()));
    if (reason) {
      console.error(reason);
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(`Invalid hook input: ${error}`);
    process.exitCode = 2;
  }
}
