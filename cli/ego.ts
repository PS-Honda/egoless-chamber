#!/usr/bin/env bun
import { readFileSync } from 'node:fs';
import { doctor } from './lib/doctor';
import { sync } from './lib/sync';
import { mcpSync } from './lib/mcp-sync';
import { initWorkspace, newItem } from './lib/workspace';
import { syncMemory, listMemory, auditMemory } from './lib/memory';
import { triageHtml, applyDecisions, promote } from './lib/triage';
import { tierlist, route } from './lib/route';
import { shipCheck } from './lib/ship-check';
import { setup } from './lib/setup';
import { buildPlugin } from './lib/build-plugin';

const args = process.argv.slice(2);
function option(name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${name} needs a value`);
  return args[i + 1];
}

try {
  const [command, sub, value, slug] = args;
  const apply = args.includes('--apply');
  if (apply && args.includes('--dry-run')) throw new Error('Choose --apply or --dry-run.');

  if (!command || command === '--help' || command === '-h') {
    console.log(
      'ego doctor | setup | sync | mcp sync | tierlist | route <scope> | workspace init <repo> | item new <type> <slug> | memory list|audit|promote|triage-html|apply|sync | ship-check <item> | build-plugin [--check]'
    );
  } else if (command === 'doctor') {
    console.log(doctor(option('--home')).join('\n'));
  } else if (command === 'setup') {
    console.log(
      await setup({
        host: option('--host'),
        available: option('--available'),
        secondary: option('--secondary'),
        models: option('--models'),
        proofEnv: option('--proof-env'),
        home: option('--home'),
        out: option('--out'),
        dryRun: args.includes('--dry-run'),
        json: args.includes('--json'),
      })
    );
  } else if (command === 'sync') {
    if (args.includes('--mcp-file') || args.includes('--profile')) {
      throw new Error('Use ego mcp sync for --mcp-file and --profile.');
    }
    console.log(sync({ target: option('--target'), apply, home: option('--home') }).join('\n'));
  } else if (command === 'mcp' && sub === 'sync') {
    console.log(mcpSync({ home: option('--home'), file: option('--mcp-file'), profile: option('--profile'), target: option('--target'), apply }).join('\n'));
  } else if (command === 'tierlist' || (command === 'route' && sub === '--list')) {
    console.log(tierlist({ abstract: args.includes('--abstract') || args.includes('--preset'), home: option('--home'), configPath: option('--config') }));
  } else if (command === 'route' && sub) {
    console.log(route(sub, args.includes('--json'), { abstract: args.includes('--abstract') || args.includes('--preset'), home: option('--home'), configPath: option('--config') }));
  } else if (command === 'workspace' && sub === 'init' && value) {
    console.log(initWorkspace(value, option('--root')));
  } else if (command === 'item' && sub === 'new' && value && slug) {
    console.log(newItem(value, slug, option('--repo'), option('--root')));
  } else if (command === 'memory' && sub === 'sync') {
    console.log(syncMemory(option('--dir'), { apply }));
  } else if (command === 'memory' && sub === 'list') {
    console.log(
      listMemory(option('--root'), option('--scope'), args.includes('--untriaged'))
        .map(e => `${e.scope}${e.project ? `/${e.project}` : ''}: ${e.path} — ${e.meta.description || ''}`)
        .join('\n')
    );
  } else if (command === 'memory' && sub === 'audit') {
    const issues = auditMemory(option('--root'));
    console.log(issues.length ? issues.join('\n') : 'Memory audit OK.');
    if (issues.length) process.exitCode = 1;
  } else if (command === 'memory' && sub === 'triage-html') {
    console.log(triageHtml(option('--root'), option('--out')));
  } else if (command === 'memory' && sub === 'promote' && value) {
    const topic = option('--topic');
    if (!topic) throw new Error('promote requires --topic');
    console.log(promote(value, topic, option('--root'), apply).join('\n'));
  } else if (command === 'memory' && sub === 'apply' && value) {
    console.log(applyDecisions(JSON.parse(readFileSync(value, 'utf8')), option('--root'), apply).join('\n'));
  } else if (command === 'ship-check' && sub) {
    const dryRun = args.includes('--dry-run');
    const rows = shipCheck(sub, { repo: option('--repo'), root: option('--root'), env: option('--env'), dryRun });
    console.log(
      rows.map(row => `${row.title}: ${row.classification} (${row.verificationSource})${row.reason ? ` — ${row.reason}` : ''}`)
        .join('\n')
    );
    if (!dryRun && rows.some(row => row.classification === 'FAILED' || row.classification === 'INCOMPLETE')) {
      process.exitCode = 1;
    }
  } else if (command === 'build-plugin') {
    console.log(buildPlugin({ root: option('--root'), check: args.includes('--check') }));
  } else {
    throw new Error('Invalid command. Run ego --help.');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
