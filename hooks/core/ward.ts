import { existsSync, lstatSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { activeItemDir, evaluateItemGate } from '../../cli/lib/active-item';
import { defaultWorkspaceRoot, loadPersona } from '../../cli/lib/persona';

export function containsLinks(path: string): boolean {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) return true;
  if (!stat.isDirectory()) return false;
  return readdirSync(path).some(name => containsLinks(resolve(path, name)));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const gitCommand = String.raw`\bgit(?:\.exe)?\s+(?:(?:(?:-C|-c|--(?:git-dir|work-tree|namespace|attr-source|config-env|super-prefix))(?:\s+|=)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s;&|]+)|--[a-z][\w-]*(?:=[^\s;&|]+)?)\s+)*`;
const gitCheckout = new RegExp(gitCommand + String.raw`checkout(?=\s)[^\r\n;&|]*`, 'gi');
const gitPush = new RegExp(gitCommand + String.raw`push(?=\s)([^\r\n;&|]*)`, 'gi');
const forceOption = /^(?:-f|--force|--force-with-lease)(?:=.*)?$/i;
const protectedBranch = /^(?:refs\/heads\/)?(?:main|master|develop|release[^\s:]*)$/i;

export function evaluateSafety(input: unknown): string | null {
  if (!isPlainObject(input)) return 'Invalid hook payload: expected a JSON object.';
  if (input.tool_input !== undefined && !isPlainObject(input.tool_input)) {
    return 'Invalid hook payload: tool_input must be a JSON object.';
  }
  const tool = typeof input.tool_name === 'string' ? input.tool_name : '';
  const data = (input.tool_input as Record<string, unknown> | undefined) ?? {};
  const command = typeof data.command === 'string' ? data.command : '';

  if ((command.match(gitCheckout) ?? []).some(checkout => /\s--theirs(?=\s|$)/i.test(checkout))) {
    return 'git checkout --theirs can overwrite shared files.';
  }

  for (const [, pushArgs] of command.matchAll(gitPush)) {
    const args = (pushArgs.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(arg => arg.replace(/^["']|["']$/g, ''));
    const force = args.some(arg => forceOption.test(arg));
    if (args.some(arg => (force || arg.startsWith('+')) && protectedBranch.test(arg.replace(/^\+/, '').split(':').at(-1) ?? ''))) {
      return 'Force push to a protected branch is blocked.';
    }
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

type WardDecision = { decision: 'allow' } | { decision: 'ask' | 'deny'; reason: string };

function isMcpPrefix(prefix: unknown): prefix is string {
  return typeof prefix === 'string' && /^mcp_[a-z0-9_.-]*$/i.test(prefix);
}

function resolveRealPath(target: string): string {
  let current = resolve(target);
  const tail: string[] = [];
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) return resolve(target);
    tail.unshift(current.slice(parent.length).replace(/^[\\/]+/, ''));
    current = parent;
  }
  const realBase = realpathSync(current);
  return tail.length ? join(realBase, ...tail) : realBase;
}

function isUnderDir(target: string, dir: string): boolean {
  const resolvedTarget = resolveRealPath(target);
  const resolvedDir = resolveRealPath(dir);
  const normTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  const normDir = process.platform === 'win32' ? resolvedDir.toLowerCase() : resolvedDir;
  const sep = process.platform === 'win32' ? '\\' : '/';
  return normTarget === normDir || normTarget.startsWith(normDir.endsWith(sep) ? normDir : normDir + sep);
}

function isLedgerTarget(data: Record<string, unknown>, cwd: string, env: NodeJS.ProcessEnv): boolean {
  const candidates = [data.file_path, data.TargetFile, data.path, data.Path]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
  if (!candidates.length) return false;
  const workspaceRoot = defaultWorkspaceRoot(undefined, undefined, env);
  return candidates.every(raw => {
    const target = resolveRealPath(isAbsolute(raw) ? raw : resolve(cwd, raw));
    return isUnderDir(target, workspaceRoot) || /(?:^|[\\/])\.ego-ledger(?:[\\/]|$)/i.test(target);
  });
}

function evaluateWriteGate(input: Record<string, unknown>, env: NodeJS.ProcessEnv): WardDecision | null {
  const tool = typeof input.tool_name === 'string' ? input.tool_name : '';
  const data = isPlainObject(input.tool_input) ? input.tool_input : {};
  const command = typeof data.command === 'string' ? data.command : '';
  const isWriteTool = /write|edit|create|patch|delete|notebook|replace|save|diff/i.test(tool);
  const isShellCall = /bash|shell|cmd|terminal|exec|run_command/i.test(tool) || command.length > 0;
  if (!isWriteTool && !isShellCall) return null;

  let writeGate: unknown = 'off';
  try {
    const policy = loadPersona(undefined, null, { env, strict: true }).policy;
    if (policy !== undefined && !isPlainObject(policy)) throw new Error('Expected a policy table.');
    writeGate = policy?.write_gate ?? 'off';
  } catch {
    return { decision: 'deny', reason: 'Cannot verify the Ward write_gate policy. Check [policy] in persona.toml.' };
  }
  if (writeGate !== 'off' && writeGate !== 'ask' && writeGate !== 'block') {
    return { decision: 'deny', reason: 'Invalid write_gate in [policy]. Expected off, ask, or block.' };
  }
  if (writeGate === 'off') return null;

  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  try {
    if (isWriteTool && isLedgerTarget(data, cwd, env)) return null;

    const activeDir = activeItemDir(cwd);
    if (!activeDir) {
      return {
        decision: writeGate === 'block' ? 'deny' : 'ask',
        reason: 'No active EGO item. Run ego item activate <slug> and ego item gate <slug> before editing product files.',
      };
    }
    const gate = evaluateItemGate(activeDir, { cwd, requireActive: false });
    if (!gate.ok) {
      return {
        decision: writeGate === 'block' ? 'deny' : 'ask',
        reason: 'Active EGO item failed gate: ' + gate.reasons.join('; '),
      };
    }
    return null;
  } catch (error) {
    return {
      decision: 'deny',
      reason: `Cannot verify active EGO item gate: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export function evaluateWard(input: unknown, env: NodeJS.ProcessEnv = process.env): WardDecision {
  const reason = evaluateSafety(input);
  if (reason) return { decision: 'deny', reason };
  if (isPlainObject(input)) {
    const writeDecision = evaluateWriteGate(input, env);
    if (writeDecision) return writeDecision;
  }
  if (!isPlainObject(input) || typeof input.tool_name !== 'string' || !/^mcp_/i.test(input.tool_name)) return { decision: 'allow' };
  const tool = input.tool_name.toLowerCase();

  try {
    const policy = loadPersona(undefined, null, { env, strict: true }).policy;
    if (policy !== undefined && !isPlainObject(policy)) throw new Error('Expected a policy table.');
    const customPrefix = env.EGO_ONLINE_MCP_PREFIX?.trim();
    const legacyMode = customPrefix && env.EGO_ALLOW_ONLINE_MCP !== '1' && env.EGOLESS_ALLOW_ONLINE_MCP !== '1' ? 'blocker' : 'allowed';
    const configuredMode = policy?.online_mcp_mode;
    const mode = configuredMode ?? legacyMode;
    if (mode !== 'blocker' && mode !== 'ask' && mode !== 'allowed') throw new Error('Unknown MCP mode.');

    const configuredPrefixes = policy?.online_mcp_prefixes;
    if (configuredPrefixes !== undefined && (!Array.isArray(configuredPrefixes) || !configuredPrefixes.length || !configuredPrefixes.every(isMcpPrefix))) {
      throw new Error('Expected a nonempty list of literal MCP prefixes.');
    }
    if (configuredMode === undefined && customPrefix && !isMcpPrefix(customPrefix)) throw new Error('Invalid legacy MCP prefix.');
    const prefixes = configuredMode === undefined && customPrefix ? [customPrefix] : configuredPrefixes ?? ['mcp__claude_ai_'];
    if (mode === 'allowed' || !prefixes.some(prefix => tool.startsWith(prefix.toLowerCase()))) return { decision: 'allow' };
    return mode === 'blocker'
      ? { decision: 'deny', reason: 'Online MCP is blocked by the configured Ward policy.' }
      : { decision: 'ask', reason: 'Approve this online MCP call under the configured Ward policy.' };
  } catch {
    return { decision: 'deny', reason: 'Cannot verify the Ward MCP policy. Check [policy] in persona.toml.' };
  }
}

if (import.meta.main) {
  const agy = process.argv.includes('--agy');
  try {
    let input: unknown = JSON.parse(await Bun.stdin.text());
    if (agy && isPlainObject(input) && isPlainObject(input.toolCall)) {
      const { toolCall, workspacePaths } = input;
      const args = isPlainObject(toolCall.args) ? toolCall.args : {};
      input = {
        tool_name: toolCall.name,
        tool_input: { ...args, command: args.CommandLine },
        cwd: args.Cwd ?? (Array.isArray(workspacePaths) ? workspacePaths[0] : undefined),
      };
    } else if (agy) {
      throw new Error('Expected an Antigravity toolCall.');
    }
    const result = evaluateWard(input);
    if (agy) {
      console.log(JSON.stringify(result.decision === 'ask' ? { decision: 'force_ask', reason: result.reason } : result));
    } else if (result.decision === 'ask' && process.argv.includes('--claude')) {
      console.log(JSON.stringify({ hookSpecificOutput: {
        hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: result.reason,
      } }));
    } else if (result.decision !== 'allow') {
      console.error(result.decision === 'ask'
        ? 'This hook cannot request MCP approval in this harness. Configure the harness to prompt for this connector and set Ward to allowed.'
        : result.reason);
      process.exitCode = 2;
    }
  } catch (error) {
    if (agy) {
      console.log(JSON.stringify({ decision: 'deny', reason: 'Invalid hook input.' }));
    } else {
      console.error(`Invalid hook input: ${error}`);
      process.exitCode = 2;
    }
  }
}
