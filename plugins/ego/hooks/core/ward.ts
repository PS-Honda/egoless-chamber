import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { activeItemDir, evaluateItemGate, hasRecentRouteReceipt } from '../../cli/lib/active-item';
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
    return 'git checkout --theirs can overwrite shared files. Resolve conflicts per hunk instead (git diff --name-only --diff-filter=U).';
  }

  for (const [, pushArgs] of command.matchAll(gitPush)) {
    const args = (pushArgs.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(arg => arg.replace(/^["']|["']$/g, ''));
    const force = args.some(arg => forceOption.test(arg));
    const hit = args.find(arg => (force || arg.startsWith('+')) && protectedBranch.test(arg.replace(/^\+/, '').split(':').at(-1) ?? ''));
    if (hit) {
      return `Force push to a protected branch (${hit}) is blocked. Push to a working branch instead.`;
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

function splitShellSegments(command: string): string[] | null {
  const segments: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    const next = command[i + 1];
    if (quote) {
      if (quote === '"' && (ch === '`' || (ch === '$' && next === '('))) {
        return null;
      }
      if (ch === '\\' && quote === '"' && next !== undefined) {
        current += ch + next;
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '`' || ch === '(' || ch === ')' || ch === '>') {
      return null;
    }
    if ((ch === '&' && next === '&') || (ch === '|' && next === '|')) {
      const trimmed = current.trim();
      if (!trimmed) return null;
      segments.push(trimmed);
      current = '';
      i++;
      continue;
    }
    if (ch === ';' || ch === '|' || ch === '&' || ch === '\n' || ch === '\r') {
      const trimmed = current.trim();
      if (trimmed) segments.push(trimmed);
      else if (ch === ';' || ch === '|' || ch === '&') return null;
      current = '';
      continue;
    }
    current += ch;
  }
  if (quote) return null;
  const trimmed = current.trim();
  if (!trimmed) return null;
  segments.push(trimmed);
  return segments;
}

function isReadOnlyGitSegment(tokens: string[]): boolean {
  let i = 1;
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === '-c' || t.startsWith('-c=') || t === '--config-env' || t.startsWith('--config-env=')) return false;
    if (t === '-C' || t === '--git-dir' || t === '--work-tree') {
      i += 2;
      continue;
    }
    if (t.startsWith('-')) {
      i++;
      continue;
    }
    break;
  }
  const sub = tokens[i]?.toLowerCase();
  if (!sub) return false;
  const rest = tokens.slice(i + 1);
  if (sub === 'diff' || sub === 'log' || sub === 'show') {
    return !rest.some(a => a === '--output' || a.startsWith('--output=') || a === '--ext-diff');
  }
  if (['status', 'rev-parse', 'ls-files', 'ls-tree', 'check-ignore', 'merge-base'].includes(sub)) {
    return true;
  }
  if (sub === 'remote') {
    return rest.length === 0 || rest[0] === '-v' || rest[0] === 'show' || rest[0] === 'get-url';
  }
  if (sub === 'branch') {
    const allowedFlags = new Set(['-a', '--all', '-r', '--remotes', '-v', '-vv', '--verbose', '--list', '--show-current', '--abbrev', '--no-abbrev', '-l']);
    const allowedWithArg = new Set(['--contains', '--no-contains', '--merged', '--no-merged', '--points-at', '--format', '--sort']);
    for (let j = 0; j < rest.length; j++) {
      const a = rest[j];
      if (allowedFlags.has(a)) continue;
      if (allowedWithArg.has(a)) {
        j++;
        continue;
      }
      if (allowedWithArg.has(a.split('=')[0])) continue;
      return false;
    }
    return true;
  }
  if (sub === 'tag') {
    return rest.length === 0 || rest.every(a => a === '-l' || a === '--list' || a.startsWith('--list=') || a === '-n');
  }
  if (sub === 'worktree') return rest[0] === 'list';
  return false;
}

function isReadOnlyEgoSegment(tokens: string[]): boolean {
  let offset = 0;
  if (tokens[0] === 'bun' && tokens[1] === 'run' && /(?:^|[\\/])ego(?:\.ts)?$/i.test(tokens[2] ?? '')) {
    offset = 3;
  } else if (/^ego(?:\.exe)?$/i.test(tokens[0] ?? '')) {
    offset = 1;
  } else {
    return false;
  }
  const cmd = tokens[offset];
  const sub = tokens[offset + 1];
  if (!cmd) return true;
  if (['route', 'tierlist', 'doctor'].includes(cmd)) return true;
  if (cmd === 'item' && (sub === 'decisions' || sub === 'gate')) return true;
  if (cmd === 'tracker' && (sub === 'status' || sub === 'check')) return true;
  if (cmd === 'memory' && (sub === 'list' || sub === 'audit')) return true;
  if (cmd === 'ship-check' && tokens.includes('--dry-run')) return true;
  if (cmd === 'build-plugin' && tokens.includes('--check')) return true;
  return false;
}

const READ_ONLY_COMMANDS = new Set([
  'ls', 'dir', 'pwd', 'cat', 'head', 'tail', 'wc', 'grep', 'rg', 'tgrep',
  'ast-grep', 'which', 'where', 'echo', 'get-childitem', 'get-content', 'select-string',
]);

export function isReadOnlyOrEgoShell(command: string): boolean {
  const segments = splitShellSegments(command);
  if (!segments) return false;
  return segments.every(segment => {
    const tokens = (segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(t => t.replace(/^["']|["']$/g, ''));
    if (!tokens.length) return false;
    const head = tokens[0].toLowerCase();
    if (head === 'git' || head === 'git.exe') return isReadOnlyGitSegment(tokens);
    if (head === 'bun' && tokens[1] === 'test') return true;
    if (isReadOnlyEgoSegment(tokens)) return true;
    if (head === 'rg' && tokens.some(t => t === '--pre' || t.startsWith('--pre='))) return false;
    if (head === 'ast-grep' && tokens.some(t => ['-U', '--update-all', '-i', '--interactive', '-r', '--rewrite'].includes(t) || t.startsWith('--rewrite='))) return false;
    return READ_ONLY_COMMANDS.has(head);
  });
}

function branchMatchesPattern(branch: string, patterns: string[]): boolean {
  const clean = branch.replace(/^refs\/heads\//i, '');
  return patterns.some(pattern => {
    if (pattern.endsWith('*')) {
      return clean.toLowerCase().startsWith(pattern.slice(0, -1).toLowerCase());
    }
    return clean.toLowerCase() === pattern.toLowerCase();
  });
}

export function evaluateProtectedBranchPush(input: Record<string, unknown>, env: NodeJS.ProcessEnv): WardDecision | null {
  const data = isPlainObject(input.tool_input) ? input.tool_input : {};
  const command = typeof data.command === 'string' ? data.command : '';
  if (!command) return null;

  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  const gitPushCmd = new RegExp(gitCommand + String.raw`push(?=\s|$)([^\r\n;&|]*)`, 'gi');
  const matches = [...command.matchAll(gitPushCmd)];
  if (!matches.length) return null;

  let mode: unknown = 'ask';
  let patterns = ['main', 'master', 'develop', 'release*'];
  try {
    const policy = loadPersona(undefined, null, { env, strict: true }).policy;
    if (policy !== undefined && !isPlainObject(policy)) throw new Error('Expected a policy table.');
    mode = policy?.protected_branch_push ?? 'ask';
    if (Array.isArray(policy?.protected_branches) && policy.protected_branches.every(p => typeof p === 'string' && p.trim())) {
      patterns = policy.protected_branches;
    }
  } catch {
    return { decision: 'deny', reason: 'Cannot verify protected_branch_push policy. Check [policy] in persona.toml.' };
  }
  if (mode !== 'off' && mode !== 'ask' && mode !== 'block') {
    return { decision: 'deny', reason: 'Invalid protected_branch_push in [policy]. Expected off, ask, or block.' };
  }
  if (mode === 'off') return null;

  for (const match of matches) {
    const pushArgs = match[1];
    const tokens = (pushArgs.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(arg => arg.replace(/^["']|["']$/g, ''));
    const positional: string[] = [];
    let hasExplicitRepo = false;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token === '--repo') {
        hasExplicitRepo = true;
        i++;
        continue;
      }
      if (token.startsWith('--repo=')) {
        hasExplicitRepo = true;
        continue;
      }
      if (token === '-o' || token === '--push-option' || token === '--receive-pack' || token === '--exec') {
        i++;
        continue;
      }
      if (token.startsWith('-')) continue;
      positional.push(token);
    }
    const refspecs = hasExplicitRepo ? positional : positional.slice(1);
    const pushAll = tokens.some(t => t === '--all' || t === '--mirror' || t === '--matching') || refspecs.some(r => r === ':');
    const destinations = refspecs.map(refspec => refspec.replace(/^\+/, '').split(':').at(-1) ?? '').filter(Boolean);
    let hitsProtected = pushAll || destinations.some(dest => dest !== 'HEAD' && branchMatchesPattern(dest, patterns));
    if (!hitsProtected && (destinations.length === 0 || destinations.includes('HEAD'))) {
      let effectivePushDefault = 'simple';
      if (destinations.length === 0) {
        const inlinePushDefault = [...match[0].matchAll(/push\.default\s*=\s*([a-z]+)/gi)].at(-1)?.[1]?.toLowerCase();
        if (inlinePushDefault) {
          effectivePushDefault = inlinePushDefault;
        } else {
          const pushDefault = spawnSync('git', ['-C', cwd, 'config', '--get', 'push.default'], { encoding: 'utf8' });
          if (pushDefault.status === 0 && pushDefault.stdout.trim()) {
            effectivePushDefault = pushDefault.stdout.trim().toLowerCase();
          }
        }
        if (effectivePushDefault === 'matching') {
          hitsProtected = true;
        }
      }
      if (!hitsProtected) {
        const head = spawnSync('git', ['-C', cwd, 'symbolic-ref', '--quiet', '--short', 'HEAD'], { encoding: 'utf8' });
        const headBranch = head.status === 0 ? head.stdout.trim() : '';
        if (headBranch) {
          hitsProtected = branchMatchesPattern(headBranch, patterns);
          if (!hitsProtected && destinations.length === 0 && (effectivePushDefault === 'upstream' || effectivePushDefault === 'tracking')) {
            const mergeRef = spawnSync('git', ['-C', cwd, 'config', '--get', `branch.${headBranch}.merge`], { encoding: 'utf8' });
            const upstreamBranch = mergeRef.status === 0 ? mergeRef.stdout.trim().replace(/^refs\/heads\//, '') : '';
            if (upstreamBranch && branchMatchesPattern(upstreamBranch, patterns)) {
              hitsProtected = true;
            }
          }
        }
      }
    }
    if (hitsProtected) {
      const target = pushAll ? '--all/--mirror/--matching' : (destinations.filter(d => d !== 'HEAD' && branchMatchesPattern(d, patterns))[0] ?? 'HEAD/upstream');
      return {
        decision: mode === 'block' ? 'deny' : 'ask',
        reason: `Pushing to a protected branch (${target}) requires explicit owner authorization (EGO Law 11). Push to a working branch (feat/*, fix/*, improve/*) or ask the owner.`,
      };
    }
  }
  return null;
}

function detectLanePattern(text: string): { matched: boolean; harness?: string } {
  if (/\bkiro-cli(?:\.exe)?\s+chat\b/i.test(text)) return { matched: true, harness: 'kiro-cli' };
  if (/\bcodex(?:\.exe)?\s+exec\b/i.test(text)) return { matched: true, harness: 'codex' };
  if (/\bopencode(?:\.exe)?\s+run\b/i.test(text)) return { matched: true, harness: 'opencode' };
  if (/\bclaude(?:\.exe)?\s+(?:-p|--print)\b/i.test(text)) return { matched: true, harness: 'claude' };
  if (/\bagy(?:\.exe)?\s+(?:run|chat|exec)\b/i.test(text)) return { matched: true, harness: 'agy' };
  if (/(?:^|[\s/\\])run-lanes?\.sh\b/i.test(text)) return { matched: true };
  return { matched: false };
}

function detectSingleSegmentLaneLaunch(segment: string): { matched: boolean; harness?: string } {
  if (/^\s*(?:bun\s+run\s+[^\s]*ego(?:\.ts)?|ego(?:\.exe)?)\s+(?:lane\s+run|route)\b/i.test(segment)) {
    // The command given to --check runs in a shell of its own and gets no exemption.
    const check = /\s--check\b/.exec(segment);
    return check ? detectLanePattern(segment.slice(check.index)) : { matched: false };
  }
  return detectLanePattern(segment);
}

function detectExternalLaneLaunch(command: string): { matched: boolean; harness?: string } {
  const segments = splitShellSegments(command);
  if (!segments) {
    // Unparseable shell syntax (e.g. command substitution $(...) or redirection) must not get an ego prefix exemption.
    return detectLanePattern(command);
  }
  for (const segment of segments) {
    const res = detectSingleSegmentLaneLaunch(segment);
    if (res.matched) return res;
  }
  return { matched: false };
}

export function evaluateRouteGate(input: Record<string, unknown>, env: NodeJS.ProcessEnv): WardDecision | null {
  if (env.EGO_LANE_DISPATCH === '1') return null;

  const tool = typeof input.tool_name === 'string' ? input.tool_name : '';
  const data = isPlainObject(input.tool_input) ? input.tool_input : {};
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  const command = typeof data.command === 'string' ? data.command : '';
  const isShellCall = /bash|shell|cmd|terminal|exec|run_command/i.test(tool) || command.length > 0;
  const launch = isShellCall && command ? detectExternalLaneLaunch(command) : { matched: false };

  if (tool !== 'Agent' && !launch.matched) return null;

  let mode: unknown = 'ask';
  try {
    const policy = loadPersona(undefined, null, { env, strict: true }).policy;
    if (policy !== undefined && !isPlainObject(policy)) throw new Error('Expected a policy table.');
    mode = policy?.route_gate ?? 'ask';
  } catch {
    return { decision: 'deny', reason: 'Cannot verify route_gate policy. Check [policy] in persona.toml.' };
  }
  if (mode !== 'off' && mode !== 'ask' && mode !== 'block') {
    return { decision: 'deny', reason: 'Invalid route_gate in [policy]. Expected off, ask, or block.' };
  }
  if (mode === 'off') return null;

  if (tool === 'Agent') {
    const model = typeof data.model === 'string' ? data.model.trim() : '';
    if (!model) {
      return {
        decision: mode === 'block' ? 'deny' : 'ask',
        reason: 'Subagent delegation requires an explicit model parameter after running ego route <scope> --json.',
      };
    }
    if (/opus/i.test(model)) {
      return {
        decision: mode === 'block' ? 'deny' : 'ask',
        reason: `Subagent delegation with Opus model (${model}) requires approval and ego route <scope> --json unless escalation is approved.`,
      };
    }
    if (!hasRecentRouteReceipt(cwd, { env })) {
      return {
        decision: mode === 'block' ? 'deny' : 'ask',
        reason: 'Subagent delegation needs ego route <scope> --json and an explicit non-Opus model unless escalation is approved.',
      };
    }
    return null;
  }

  if (launch.matched && !hasRecentRouteReceipt(cwd, { harness: launch.harness, env })) {
    const label = launch.harness ? ` (${launch.harness})` : '';
    return {
      decision: mode === 'block' ? 'deny' : 'ask',
      reason: `Unrouted external lane launch${label}. Run ego lane run <scope> --brief <file> or ego route <scope> --json first.`,
    };
  }
  return null;
}

function evaluateWriteGate(input: Record<string, unknown>, env: NodeJS.ProcessEnv): WardDecision | null {
  const tool = typeof input.tool_name === 'string' ? input.tool_name : '';
  const data = isPlainObject(input.tool_input) ? input.tool_input : {};
  const command = typeof data.command === 'string' ? data.command : '';
  const isWriteTool = /write|edit|create|patch|delete|notebook|replace|save|diff/i.test(tool);
  const isShellCall = /bash|shell|cmd|terminal|exec|run_command/i.test(tool) || command.length > 0;
  if (!isWriteTool && !isShellCall) return null;
  if (!isWriteTool && isShellCall && command && isReadOnlyOrEgoShell(command)) return null;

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

    const activeDir = activeItemDir(cwd, env);
    if (!activeDir) {
      return {
        decision: writeGate === 'block' ? 'deny' : 'ask',
        reason: 'No active EGO item. Run ego item quick <slug> --goal "<outcome>" (Tier 1/2) or ego item activate <slug> && ego item gate <slug> before editing product files.',
      };
    }
    const gate = evaluateItemGate(activeDir, { cwd, requireActive: false, env });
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
    const pushDecision = evaluateProtectedBranchPush(input, env);
    if (pushDecision) return pushDecision;
    const routeDecision = evaluateRouteGate(input, env);
    if (routeDecision) return routeDecision;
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
        ? (result.reason.includes('MCP')
          ? 'This hook cannot request MCP approval in this harness. Configure the harness to prompt for this connector and set Ward to allowed.'
          : `${result.reason} (Approve in harness or configure policy in persona.toml.)`)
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
