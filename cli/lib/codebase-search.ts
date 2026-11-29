import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';

export const CODEBASE_SEARCH_TOOLS = ['tgrep', 'ast-grep', 'repomix'] as const;
type Tool = (typeof CODEBASE_SEARCH_TOOLS)[number];
type Mode = 'skip' | 'guide' | 'install';

const installDocs: Record<Tool, string> = {
  tgrep: 'https://github.com/microsoft/tgrep/releases',
  'ast-grep': 'https://ast-grep.github.io/guide/quick-start.html#installation',
  repomix: 'https://repomix.com/guide/installation',
};
const platformNames: Partial<Record<NodeJS.Platform, string>> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };

type Runtime = {
  platform: NodeJS.Platform;
  arch: string;
  bun: string;
  find: (name: string) => string | null;
  findBunGlobal: (name: Tool, checkConfiguredBin?: boolean) => string | null;
  nodeMajor: () => number;
  run: (executable: string, args: string[]) => boolean;
};

const runtime: Runtime = {
  platform: process.platform,
  arch: process.arch,
  bun: process.execPath,
  find: name => Bun.which(name, { cwd: homedir() }),
  findBunGlobal(name, checkConfiguredBin) {
    const cwd = homedir();
    const defaultBin = resolve(cwd, process.env.BUN_INSTALL || '.bun', 'bin');
    const installed = Bun.which(name, { PATH: defaultBin, cwd });
    if (installed || !checkConfiguredBin) return installed;
    const result = spawnSync(process.execPath, ['pm', 'bin', '-g'], { cwd, encoding: 'utf8', timeout: 5000 });
    const configuredBin = result.stdout?.trim();
    return result.status === 0 && configuredBin && isAbsolute(configuredBin)
      ? Bun.which(name, { PATH: configuredBin, cwd })
      : null;
  },
  nodeMajor: () => {
    const node = Bun.which('node', { cwd: homedir() });
    if (!node) return 0;
    const result = spawnSync(node, ['--version'], { cwd: homedir(), encoding: 'utf8', timeout: 5000 });
    return result.status === 0 ? Number(/^v(\d+)\./.exec(result.stdout)?.[1] ?? 0) : 0;
  },
  run: (executable, args) => spawnSync(executable, args, { cwd: homedir(), stdio: 'ignore' }).status === 0,
};

export function codebaseSearchMode(value = 'skip'): Mode {
  if (value === 'skip' || value === 'guide' || value === 'install') return value;
  throw new Error('--codebase-search must be skip, guide, or install.');
}

function installCommand(tool: Tool, host: Runtime) {
  if (!platformNames[host.platform] || (host.arch !== 'x64' && host.arch !== 'arm64')) return;
  if (tool === 'tgrep') {
    if (host.platform === 'win32') return;
    const executable = host.find('brew');
    if (executable) return { executable, name: 'brew', args: ['install', 'tgrep'] };
    return;
  }
  const pkg = tool === 'ast-grep' ? '@ast-grep/cli' : 'repomix';
  const args = ['add', '-g', '--ignore-scripts', '--registry=https://registry.npmjs.org', pkg];
  return { executable: host.bun, name: 'bun', args };
}

export function configureCodebaseSearch(
  mode: Mode,
  dryRun: boolean,
  report: (message: string) => void,
  host = runtime,
): void {
  if (mode === 'skip') return;
  const platform = platformNames[host.platform] ?? host.platform;
  let nodeMajor: number | undefined;
  for (const tool of CODEBASE_SEARCH_TOOLS) {
    if (host.find(tool)) {
      report(`${tool}: already available`);
      continue;
    }
    const guide = `See ${installDocs[tool]} for ${platform} (${host.arch}).`;
    const globalTool = tool === 'tgrep' ? null : host.findBunGlobal(tool);
    if (globalTool) {
      report(`${tool}: already installed at ${globalTool}. Add its bin directory to PATH. ${guide}`);
      continue;
    }
    const command = installCommand(tool, host);
    if (!command) {
      report(`${tool}: automatic installation unavailable. ${guide}`);
      continue;
    }
    const required = tool === 'ast-grep' ? 20 : tool === 'repomix' ? 22 : undefined;
    const display = [command.name, ...command.args].join(' ');
    if (mode === 'guide' || dryRun) {
      const prerequisite = required ? `Requires Node.js ${required} or newer on PATH. ` : '';
      report(`${tool}: ${dryRun && mode === 'install' ? 'would run' : 'install with'} ${display}. ${prerequisite}${guide}`);
      continue;
    }
    if (required) {
      nodeMajor ??= host.nodeMajor();
      if (nodeMajor < required) {
        report(`${tool}: automatic installation requires Node.js ${required} or newer on PATH. ${guide}`);
        continue;
      }
      const configuredTool = host.findBunGlobal(tool, true);
      if (configuredTool) {
        report(`${tool}: already installed at ${configuredTool}. Add its bin directory to PATH. ${guide}`);
        continue;
      }
    }
    report(`${tool}: running ${display}`);
    if (!host.run(command.executable, command.args)) {
      report(`${tool}: installation failed. ${guide}`);
      continue;
    }
    const installed = host.find(tool);
    if (installed && host.run(installed, ['--version'])) report(`${tool}: installed and verified on PATH`);
    else report(`${tool}: installer finished but the tool could not be verified on PATH. ${guide}`);
  }
}
