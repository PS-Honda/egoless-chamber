import { existsSync, readFileSync, mkdirSync, writeFileSync, copyFileSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { projectRoot } from './doctor';

type Server = {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  profile?: string;
  type?: string;
};
type Servers = Record<string, Server>;

const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
const inline = (value: Record<string, string>) =>
  '{ ' + Object.entries(value).map(([k, v]) => `${JSON.stringify(k)} = ${JSON.stringify(v)}`).join(', ') + ' }';

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function serverMap(value: unknown, key: string): Record<string, unknown> {
  if (value === undefined) return {};
  if (!isObject(value)) throw new Error('Existing ' + key + ' must be an object.');
  return value;
}

function newServers<T>(incoming: Record<string, T>, existing: Record<string, unknown>): [string, T][] {
  return Object.entries(incoming).filter(([name]) => !Object.hasOwn(existing, name));
}

function validateStringMap(name: string, field: string, value: unknown): void {
  if (value === undefined) return;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Server ${name} ${field} must be an object.`);
  }
  for (const [k, v] of Object.entries(value)) {
    if (typeof v !== 'string') throw new Error(`Server ${name} ${field}.${k} must be a string.`);
  }
}

export function renderToml(servers: Servers, old = ''): string {
  const current = Bun.TOML.parse(old);
  const tables = newServers(servers, serverMap(current.mcp_servers, 'mcp_servers')).map(([name, s]) =>
    [
      `[mcp_servers.${JSON.stringify(name)}]`,
      ...(s.command
        ? [
            `command = ${JSON.stringify(s.command)}`,
            ...(s.args ? [`args = ${JSON.stringify(s.args)}`] : []),
            ...(s.env ? [`env = ${inline(s.env)}`] : []),
          ]
        : [`url = ${JSON.stringify(s.url)}`, ...(s.headers ? [`http_headers = ${inline(s.headers)}`] : [])]),
    ].join('\n')
  );
  if (!tables.length) return old;
  const body = [old.trimEnd(), ...tables].filter(Boolean).join('\n\n') + '\n';
  Bun.TOML.parse(body);
  return body;
}

export function renderAgy(servers: Servers) {
  return {
    mcpServers: Object.fromEntries(
      Object.entries(servers).map(([n, s]) => [
        n,
        s.command
          ? { command: s.command, ...(s.args ? { args: s.args } : {}), ...(s.env ? { env: s.env } : {}) }
          : s.headers && Object.keys(s.headers).length
            ? {
                command: 'bunx',
                args: ['-y', 'mcp-remote', s.url, ...Object.entries(s.headers).flatMap(([k, v]) => ['--header', `${k}: ${v}`])],
              }
            : { serverUrl: s.url },
      ])
    ),
  };
}

function renderJson(existing: string, key: string, incoming: Record<string, unknown>): string {
  const config: unknown = existing ? JSON.parse(existing) : {};
  if (!isObject(config)) throw new Error('Existing MCP config must be an object.');
  const current = serverMap(config[key], key);
  const additions = newServers(incoming, current);
  if (!additions.length) return existing;
  return json({ ...config, [key]: { ...current, ...Object.fromEntries(additions) } });
}

export function mcpSync(options: { home?: string; file?: string; profile?: string; apply?: boolean; target?: string } = {}): string[] {
  const home = options.home ?? homedir();
  const local = join(home, '.agents', 'mcp.json');
  const file = options.file ?? (existsSync(local) ? local : join(projectRoot, 'registry', 'mcp.local.json'));
  if (!existsSync(file)) {
    if (options.file) throw new Error(`MCP file not found: ${file}`);
    return ['MCP config absent; skipped.'];
  }
  if (options.profile && !['core', 'work'].includes(options.profile)) throw new Error('Invalid MCP profile.');
  const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!isObject(data) || !isObject(data.mcpServers)) {
    throw new Error('Invalid mcpServers.');
  }

  const servers: Servers = Object.create(null);
  for (const [name, s] of Object.entries(data.mcpServers)) {
    if (!isObject(s)) throw new Error(`Invalid server: ${name}`);
    const hasCommand = typeof s.command === 'string' && s.command.trim().length > 0;
    const hasUrl = typeof s.url === 'string' && s.url.trim().length > 0;
    if (!hasCommand && !hasUrl) throw new Error(`Server ${name} needs non-empty command or url.`);
    if (s.args !== undefined && (!Array.isArray(s.args) || s.args.some(a => typeof a !== 'string'))) {
      throw new Error(`Server ${name} args must be an array of strings.`);
    }
    validateStringMap(name, 'env', s.env);
    validateStringMap(name, 'headers', s.headers);
    if (s.profile !== undefined && (typeof s.profile !== 'string' || !['core', 'work'].includes(s.profile))) {
      throw new Error(`Server ${name} has invalid profile.`);
    }
    const typed = s as Server;
    if (!options.profile || !typed.profile || typed.profile === options.profile) {
      const { profile, ...entry } = typed;
      servers[name] = entry;
    }
  }

  const targets: Record<string, string> = {
    claude: join(home, '.claude.json'),
    codex: join(home, '.codex', 'config.toml'),
    agy: join(home, '.gemini', 'config', 'mcp_config.json'),
    kiro: join(home, '.kiro', 'settings', 'mcp.json'),
    grok: join(home, '.grok', 'config.toml'),
    opencode: join(home, '.config', 'opencode', 'opencode.json'),
  };
  if (options.target && options.target !== 'all' && !targets[options.target]) {
    throw new Error(`Unknown target: ${options.target}`);
  }

  const plans: { path: string; old: string; body: string }[] = [];
  for (const [target, path] of Object.entries(targets)) {
    if (options.target && options.target !== 'all' && target !== options.target) continue;
    const old = existsSync(path) ? readFileSync(path, 'utf8') : '';
    let body: string;
    if (target === 'codex' || target === 'grok') body = renderToml(servers, old);
    else if (target === 'agy') body = renderJson(old, 'mcpServers', renderAgy(servers).mcpServers);
    else if (target === 'kiro' || target === 'claude') body = renderJson(old, 'mcpServers', servers);
    else {
      body = renderJson(
        old,
        'mcp',
        Object.fromEntries(
          Object.entries(servers).map(([name, s]) => [
            name,
            s.command
              ? { type: 'local', command: [s.command, ...(s.args ?? [])], ...(s.env ? { environment: s.env } : {}), enabled: true }
              : { type: 'remote', url: s.url, ...(s.headers ? { headers: s.headers } : {}), enabled: true },
          ])
        ),
      );
    }
    plans.push({ path, old, body });
  }
  const lines: string[] = [];
  for (const { path, old, body } of plans) {
    lines.push(`${body === old ? 'no new servers in' : options.apply ? 'write' : 'would write'} ${path}`);
    if (options.apply && body !== old) {
      mkdirSync(dirname(path), { recursive: true });
      if (existsSync(path)) copyFileSync(path, path + '.bak-ego');
      const tmp = path + `.tmp-ego-${process.pid}`;
      writeFileSync(tmp, body, { mode: 0o600 });
      renameSync(tmp, path);
    }
  }
  return lines;
}
