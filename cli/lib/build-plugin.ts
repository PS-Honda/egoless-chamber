import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { projectRoot } from './doctor';
import { ITEM_TEMPLATES } from './workspace';
import { skillAliases } from './skill-aliases';

const HOOK_FILES = ['ward.ts', 'sweep.ts', 'seal.ts', 'bearing.ts'];
const hookDependencies = ['persona.ts', 'active-item.ts', 'workspace-resolver.ts', 'report-markdown.ts', 'ship-check-core.ts'];
const kernelFiles = ['PRINCIPLES.md', 'AGENTS.md', 'DELEGATION.md'];
const bundleResources = [
  ...kernelFiles.map(file => 'kernel/' + file),
  ...ITEM_TEMPLATES.map(file => 'templates/item/' + file),
  'templates/lane-brief.md',
  'templates/delivery-report/report.template.html',
  'templates/delivery-report/paper-theme.css',
  'skills/pick-and-paste/templates/pick-and-paste.html',
  'skills/pick-and-paste/references/mermaid-svg.md',
  'skills/ambient/references/build-or-reuse.md',
  'skills/ambient/references/causal-inquiry.md',
  'skills/service-blueprint/scripts/render-blueprint.ts',
  'skills/service-blueprint/examples/order-fulfillment.json',
];

function writeJson(path: string, value: unknown): void {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

function lifecycleHooks(harness: 'claude' | 'codex') {
  const command = (file: string, args = '') => {
    const root = harness === 'claude' ? '${CLAUDE_PLUGIN_ROOT}' : '${PLUGIN_ROOT}';
    const script = '/hooks/core/' + file + '.ts';
    return {
      type: 'command',
      command: 'bun run "' + root + script + '"' + args,
      ...(harness === 'codex' ? { commandWindows: 'bun run "$env:PLUGIN_ROOT' + script + '"' + args } : {}),
    };
  };
  return {
    hooks: {
      SessionStart: [
        { matcher: harness === 'codex' ? 'startup|resume|clear|compact|fork' : 'startup|resume|clear|compact', hooks: [command('bearing')] },
      ],
      PreToolUse: [{ matcher: '.*', hooks: [command('ward', harness === 'claude' ? ' --claude' : '')] }],
      PostToolUse: [
        { matcher: 'Write|Edit|MultiEdit|Bash', hooks: [command('sweep', ' --hook')] },
      ],
      Stop: [{ hooks: [command('seal')] }],
    },
  };
}

function hasSymlink(dir: string): string | null {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (lstatSync(full).isSymbolicLink()) return full;
    if (entry.isDirectory()) {
      const nested = hasSymlink(full);
      if (nested) return nested;
    }
  }
  return null;
}

export function verifyPluginBundle(root = projectRoot): string[] {
  const errors: string[] = [];
  const bundle = join(root, 'plugins', 'ego');
  const version = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version?: string }).version;
  if (!version) errors.push('Missing version in package.json');
  const versionedMarketplaces = [
    join(root, '.claude-plugin', 'marketplace.json'),
    join(root, '.grok-plugin', 'marketplace.json'),
  ];
  const versionedManifests = [
    join(bundle, 'plugin.json'),
    join(bundle, '.antigravity-plugin', 'plugin.json'),
    join(bundle, '.claude-plugin', 'plugin.json'),
    join(bundle, '.codex-plugin', 'plugin.json'),
    join(bundle, '.grok-plugin', 'plugin.json'),
  ];
  const requiredJson = [
    ...versionedMarketplaces,
    ...versionedManifests,
    join(root, '.agents', 'plugins', 'marketplace.json'),
    join(bundle, 'hooks.json'),
    join(bundle, 'hooks', 'hooks.json'),
    join(bundle, 'hooks', 'codex-hooks.json'),
  ];
  for (const path of requiredJson) {
    if (!existsSync(path)) errors.push(`Missing manifest: ${path}`);
    else {
      try {
        const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
          $schema?: string;
          displayName?: string;
          version?: string;
          plugins?: Array<{ name: string; version?: string }>;
        };
        if (versionedManifests.includes(path) && manifest?.version !== version) {
          errors.push(`Expected plugin version ${version} in ${path}`);
        }
        if (path === join(bundle, 'plugin.json')) {
          if (manifest?.$schema !== 'https://agent-plugins.org/schemas/1.1.0/plugin.schema.json') {
            errors.push(`Expected Agent Plugins 1.1.0 $schema in ${path}`);
          }
          if ('displayName' in manifest) {
            errors.push(`Unexpected displayName in ${path} (not in Agent Plugins 1.1.0 schema)`);
          }
        }
        if (versionedMarketplaces.includes(path) && manifest?.plugins?.find(plugin => plugin.name === 'ego')?.version !== version) {
          errors.push(`Expected plugin version ${version} in ${path}`);
        }
      } catch {
        errors.push(`Invalid JSON: ${path}`);
      }
    }
  }
  for (const { alias, skill } of skillAliases) {
    if (!existsSync(join(bundle, 'skills', skill, 'SKILL.md'))) errors.push(`Missing skill: ${skill}`);
    if (!existsSync(join(bundle, 'commands', `${alias}.md`))) errors.push(`Missing alias command: ${alias}`);
  }
  for (const standaloneSkill of ['pick-and-paste', 'service-blueprint']) {
    if (!existsSync(join(bundle, 'skills', standaloneSkill, 'SKILL.md'))) {
      errors.push(`Missing standalone skill: ${standaloneSkill}`);
    }
  }
  for (const hook of HOOK_FILES) {
    if (!existsSync(join(bundle, 'hooks', 'core', hook))) errors.push(`Missing hook: ${hook}`);
  }
  for (const file of hookDependencies) {
    if (!existsSync(join(bundle, 'cli', 'lib', file))) errors.push('Missing hook dependency: cli/lib/' + file);
  }
  if (!existsSync(join(bundle, 'rules', 'AGENTS.md'))) errors.push('Missing rules/AGENTS.md');
  for (const file of bundleResources) {
    try {
      if (readFileSync(join(bundle, file), 'utf8').trim()) continue;
    } catch {
      // Missing or unreadable resources fail together with empty ones.
    }
    errors.push('Missing, empty, or unreadable bundle resource: ' + file);
  }
  if (existsSync(bundle)) {
    const symlink = hasSymlink(bundle);
    if (symlink) errors.push(`Symlink not allowed inside plugin bundle: ${symlink}`);
  }
  return errors;
}

export function buildPlugin(options: { root?: string; check?: boolean } = {}): string {
  const root = options.root ?? projectRoot;
  if (options.check) {
    const errors = verifyPluginBundle(root);
    if (errors.length) throw new Error(errors.join('\n'));
    return 'Plugin bundle OK.';
  }

  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version?: string; description?: string };
  const version = pkg.version;
  if (!version) throw new Error('Missing version in package.json');
  const description = pkg.description ?? 'EGOLESS//CHAMBER multi-harness framework';
  const bundle = join(root, 'plugins', 'ego');

  if (existsSync(bundle)) rmSync(bundle, { recursive: true, force: true });
  mkdirSync(bundle, { recursive: true });

  writeJson(join(root, '.claude-plugin', 'marketplace.json'), {
    name: 'egoless-chamber',
    owner: { name: 'egoless-chamber' },
    description,
    plugins: [{ name: 'ego', source: './plugins/ego', description, version }],
  });

  writeJson(join(root, '.grok-plugin', 'marketplace.json'), {
    name: 'egoless-chamber',
    description,
    owner: { name: 'egoless-chamber' },
    plugins: [{ name: 'ego', description, version, source: { type: 'local', path: './plugins/ego' } }],
  });

  writeJson(join(root, '.agents', 'plugins', 'marketplace.json'), {
    name: 'egoless-chamber',
    interface: { displayName: 'EGOLESS//CHAMBER (ego)' },
    plugins: [
      {
        name: 'ego',
        source: { source: 'local', path: './plugins/ego' },
        policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL', products: ['CODEX'] },
        category: 'Developer Tools',
      },
    ],
  });

  writeJson(join(bundle, 'plugin.json'), {
    $schema: 'https://agent-plugins.org/schemas/1.1.0/plugin.schema.json',
    name: 'ego',
    version,
    description,
    license: 'MIT',
  });
  writeJson(join(bundle, '.antigravity-plugin', 'plugin.json'), {
    name: 'ego',
    version,
    description,
  });
  writeJson(join(bundle, '.claude-plugin', 'plugin.json'), {
    name: 'ego',
    displayName: 'ego (EGOLESS//CHAMBER)',
    version,
    description,
    license: 'MIT',
    author: { name: 'egoless-chamber' },
    keywords: ['egoless', 'ego', 'workflow', 'skills', 'hooks'],
  });
  writeJson(join(bundle, '.codex-plugin', 'plugin.json'), {
    name: 'ego',
    version,
    description,
    license: 'MIT',
    skills: './skills/',
    hooks: './hooks/codex-hooks.json',
    interface: {
      displayName: 'EGOLESS//CHAMBER (ego)',
      shortDescription: 'Lean harness-agnostic engineering workflow and deterministic guardrails',
      category: 'Developer Tools',
      capabilities: ['Interactive', 'Read', 'Write'],
    },
  });
  writeJson(join(bundle, '.grok-plugin', 'plugin.json'), {
    name: 'ego',
    version,
    description,
    skills: ['./skills'],
    commands: ['./commands'],
  });

  writeJson(join(bundle, 'hooks', 'hooks.json'), lifecycleHooks('claude'));
  writeJson(join(bundle, 'hooks', 'codex-hooks.json'), lifecycleHooks('codex'));
  writeJson(join(bundle, 'hooks.json'), {
    'ego-lifecycle': {
      enabled: true,
      SessionStart: [{ type: 'command', command: 'bun run ./hooks/core/bearing.ts --agy' }],
      PreToolUse: [{ matcher: '.*', hooks: [{ type: 'command', command: 'bun run ./hooks/core/ward.ts --agy' }] }],
    },
  });

  mkdirSync(join(bundle, 'hooks', 'core'), { recursive: true });
  for (const hook of HOOK_FILES) {
    cpSync(join(root, 'hooks', 'core', hook), join(bundle, 'hooks', 'core', hook));
  }
  mkdirSync(join(bundle, 'cli', 'lib'), { recursive: true });
  for (const file of hookDependencies) cpSync(join(root, 'cli', 'lib', file), join(bundle, 'cli', 'lib', file));

  mkdirSync(join(bundle, 'rules'), { recursive: true });
  mkdirSync(join(bundle, 'kernel'), { recursive: true });
  for (const file of kernelFiles) cpSync(join(root, 'kernel', file), join(bundle, 'kernel', file));
  const rulesText = kernelFiles
    .map(file => readFileSync(join(root, 'kernel', file), 'utf8').trim())
    .join('\n\n---\n\n');
  writeFileSync(join(bundle, 'rules', 'AGENTS.md'), rulesText + '\n');

  mkdirSync(join(bundle, 'skills'), { recursive: true });
  let skillCount = 0;
  for (const category of ['core', 'standalone']) {
    const catDir = join(root, 'skills', category);
    for (const entry of readdirSync(catDir, { withFileTypes: true })) {
      if (entry.isDirectory()) skillCount++;
      cpSync(join(catDir, entry.name), join(bundle, 'skills', entry.name), { recursive: true, dereference: true });
    }
  }
  cpSync(join(root, 'templates'), join(bundle, 'templates'), { recursive: true, dereference: true });

  mkdirSync(join(bundle, 'commands'), { recursive: true });
  for (const { alias, skill, summary } of skillAliases) {
    writeFileSync(
      join(bundle, 'commands', `${alias}.md`),
      `---\ndescription: "${summary} (alias for ${skill})"\n---\n\nLoad and follow the \`${skill}\` skill from this plugin (\`skills/${skill}/SKILL.md\`).\n`
    );
  }

  const errors = verifyPluginBundle(root);
  if (errors.length) throw new Error(errors.join('\n'));
  return `Built plugin bundle at ${bundle} (${skillCount} skills, ${skillAliases.length} command aliases, ${HOOK_FILES.length} hooks, 4 harness manifests).`;
}
