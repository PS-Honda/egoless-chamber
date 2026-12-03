#!/usr/bin/env bun
import { readFileSync } from 'node:fs';
import { doctor } from './lib/doctor';
import { sync } from './lib/sync';
import { mcpSync } from './lib/mcp-sync';
import { findItem, initWorkspace, newItem, scaffoldItem } from './lib/workspace';
import { clearActiveItem, evaluateItemGate, setActiveItem, worktreeGitDir } from './lib/active-item';
import { selectLedgerStorage, selectWorkspace } from './lib/workspace-resolver';
import { syncMemory, listMemory, auditMemory } from './lib/memory';
import { triageHtml, applyDecisions, promote } from './lib/triage';
import { tierlist, route } from './lib/route';
import { shipCheck } from './lib/ship-check';
import { setup } from './lib/setup';
import { buildPlugin } from './lib/build-plugin';
import { recordReviewSummary } from './lib/review-summary';
import { closeLane, openLane } from './lib/lane';
import { configureTracker, linkIssue, trackerStatus, checkJira, createJiraIssue, commentOnItem } from './lib/tracker';

const args = process.argv.slice(2);
function option(name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${name} needs a value`);
  return args[i + 1];
}

const SUBCOMMAND_HELP: Record<string, string> = {
  item: 'Usage:\n  ego item new <type> <slug> [--repo <name>] [--root <path>]\n  ego item scaffold <slug> [--repo <name>] [--root <path>]\n  ego item activate <slug> [--repo <name>] [--root <path>]\n  ego item deactivate\n  ego item gate <slug> [--repo <name>] [--root <path>]\n  ego item review <slug> --summary-file <json> [--repo <name>] [--root <path>]',
  workspace: 'Usage:\n  ego workspace init [name] [--root <path>]\n  ego workspace use <name>\n  ego workspace clear\n  ego workspace storage <external|repo>',
  tracker: 'Usage:\n  ego tracker configure <local|jira> [--site <url>] [--project <key>] [--cloud-id <uuid>]\n  ego tracker link <slug> --issue <KEY>\n  ego tracker status|check <slug>\n  ego tracker create <slug> --title <text> --type-id <id> --details-file <path> [--apply]\n  ego tracker comment <slug> --note-file <path> [--apply]',
  memory: 'Usage:\n  ego memory sync [--dir <path>] [--apply]\n  ego memory list [--root <path>] [--scope <scope>] [--untriaged]\n  ego memory audit [--root <path>]\n  ego memory triage-html [--root <path>] [--out <path>] [--locale <en|th>]\n  ego memory promote <path> --topic <topic> [--root <path>] [--apply]\n  ego memory apply <decisions.json> [--root <path>] [--apply]',
  lane: 'Usage:\n  ego lane open <branch> --worktree <path>\n  ego lane close <branch> --landed <commit>',
  setup: 'Usage: ego setup [--host <h>] [--available <list>] [--models <spec>] [--proof-env <env>] [--codebase-search skip|guide|install] [--global-instructions on|off] [--code-worker auto|<harness>] [--lane-auto-clean on|off] [--dry-run] [--json]',
  sync: 'Usage: ego sync [--target <harness>] [--skills auto|link|skip] [--apply] [--home <path>]',
  mcp: 'Usage: ego mcp sync [--home <path>] [--mcp-file <path>] [--profile <name>] [--target <harness>] [--apply]',
  route: 'Usage: ego route <scope> [--json] [--abstract]',
  tierlist: 'Usage: ego tierlist [--abstract]',
  doctor: 'Usage: ego doctor [--home <path>]',
  'ship-check': 'Usage: ego ship-check <item> [--env <env>] [--locale <en|th>] [--dry-run] [--repo <name>] [--root <path>]',
  'build-plugin': 'Usage: ego build-plugin [--root <path>] [--check]',
};

try {
  const [command, sub, value, slug] = args;
  const apply = args.includes('--apply');
  const workspace = { repo: option('--repo'), root: option('--root') };
  if (apply && args.includes('--dry-run')) throw new Error('Choose --apply or --dry-run.');

  if (!command || command === '--help' || command === '-h') {
    console.log(
      'ego doctor | setup | sync | mcp sync | tierlist | route <scope> | workspace init [name] | workspace use <name> | workspace clear | workspace storage <external|repo> | item new <type> <slug> | item scaffold|activate|gate <slug> | item deactivate | tracker configure|link|status|check|create|comment | memory list|audit|promote|triage-html|apply|sync | ship-check <item> | build-plugin [--check]'
    );
    console.log('Optional setup tools: --codebase-search skip|guide|install (default: skip)');
    console.log('Optional setup rules and worker: --global-instructions on|off | --code-worker auto|<harness>');
    console.log('Skill sync mode: --skills auto|link|skip (default: auto)');
    console.log('Item review summary: ego item review <slug> --summary-file <json>');
    console.log('Lane cleanup: setup --lane-auto-clean on|off | lane open <branch> --worktree <path> | lane close <branch> --landed <commit>');
  } else if ((args.includes('--help') || args.includes('-h')) && SUBCOMMAND_HELP[command]) {
    console.log(SUBCOMMAND_HELP[command]);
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
        codebaseSearch: option('--codebase-search'),
        globalInstructions: option('--global-instructions'),
        codeWorker: option('--code-worker'),
        laneAutoClean: option('--lane-auto-clean'),
        dryRun: args.includes('--dry-run'),
        json: args.includes('--json'),
      })
    );
  } else if (command === 'lane' && sub === 'open' && value) {
    const path = args[3] === '--worktree' && args.length === 5 ? option('--worktree') : undefined;
    if (!path) throw new Error('Usage: ego lane open <branch> --worktree <path>.');
    console.log(openLane(process.cwd(), value, path));
  } else if (command === 'lane' && sub === 'close' && value) {
    const landed = args[3] === '--landed' && args.length === 5 ? option('--landed') : undefined;
    if (!landed) throw new Error('Usage: ego lane close <branch> --landed <commit>.');
    console.log(closeLane(process.cwd(), value, landed));
  } else if (command === 'sync') {
    if (args.includes('--mcp-file') || args.includes('--profile')) {
      throw new Error('Use ego mcp sync for --mcp-file and --profile.');
    }
    console.log(sync({ target: option('--target'), skills: option('--skills'), apply, home: option('--home') }).join('\n'));
  } else if (command === 'mcp' && sub === 'sync') {
    console.log(mcpSync({ home: option('--home'), file: option('--mcp-file'), profile: option('--profile'), target: option('--target'), apply }).join('\n'));
  } else if (command === 'tierlist' || (command === 'route' && sub === '--list')) {
    console.log(tierlist({ abstract: args.includes('--abstract') || args.includes('--preset'), home: option('--home'), configPath: option('--config') }));
  } else if (command === 'route' && sub) {
    console.log(route(sub, args.includes('--json'), { abstract: args.includes('--abstract') || args.includes('--preset'), home: option('--home'), configPath: option('--config') }));
  } else if (command === 'workspace' && sub === 'init') {
    const name = value && !value.startsWith('--') ? value : workspace.repo;
    console.log(initWorkspace(name, workspace.root));
  } else if (command === 'workspace' && sub === 'use' && value) {
    selectWorkspace(process.cwd(), value);
    console.log('Ledger workspace: ' + value);
  } else if (command === 'workspace' && sub === 'clear') {
    selectWorkspace(process.cwd());
    console.log('Ledger workspace selection cleared.');
  } else if (command === 'workspace' && sub === 'storage' && value) {
    selectLedgerStorage(process.cwd(), value);
    console.log('Ledger storage: ' + value);
  } else if (command === 'item' && sub === 'new' && value && slug) {
    console.log(newItem(value, slug, workspace.repo, workspace.root));
  } else if (command === 'item' && sub === 'scaffold' && value && !value.startsWith('--')) {
    const files = scaffoldItem(value, workspace);
    console.log(files.length ? 'Created ' + files.join(', ') : 'All item templates are already present.');
  } else if (command === 'item' && sub === 'review' && value && !value.startsWith('--')) {
    const summary = option('--summary-file');
    if (!summary) throw new Error('item review requires --summary-file <json>.');
    console.log(recordReviewSummary(value, JSON.parse(readFileSync(summary, 'utf8').replace(/^\uFEFF/, '')), workspace));
  } else if (command === 'item' && sub === 'gate' && value && !value.startsWith('--')) {
    const item = findItem(value, workspace);
    const gate = evaluateItemGate(item.dir, { cwd: process.cwd(), requireActive: true });
    if (!gate.ok) {
      throw new Error(`Item gate failed for ${item.name}:\n- ${gate.reasons.join('\n- ')}`);
    }
    console.log(`Gate OK (${gate.riskTier}): ${item.name}`);
  } else if (command === 'item' && (sub === 'activate' || sub === 'deactivate')) {
    const cwd = process.cwd();
    const gitDir = worktreeGitDir(cwd);
    if (!gitDir) throw new Error('Run this command from the product Git worktree.');
    if (sub === 'activate') {
      if (!value || value.startsWith('--')) throw new Error('item activate requires an item slug.');
      const item = findItem(value, workspace);
      setActiveItem(gitDir, item.dir);
      console.log('Active item: ' + item.name);
    } else {
      clearActiveItem(gitDir);
      console.log('Active item cleared.');
    }
  } else if (command === 'tracker' && sub === 'configure' && value) {
    console.log(JSON.stringify(configureTracker({
      type: value,
      site: option('--site'),
      project: option('--project'),
      cloudId: option('--cloud-id'),
    }, workspace), null, 2));
  } else if (command === 'tracker' && value && !value.startsWith('--')) {
    if (sub === 'link') {
      const issue = option('--issue');
      if (!issue) throw new Error('tracker link requires --issue.');
      console.log(JSON.stringify(linkIssue(value, issue, workspace), null, 2));
    } else if (sub === 'status') {
      console.log(JSON.stringify(trackerStatus(value, workspace), null, 2));
    } else if (sub === 'check') {
      console.log(JSON.stringify(await checkJira(value, workspace), null, 2));
    } else if (sub === 'create') {
      const title = option('--title'), typeId = option('--type-id'), details = option('--details-file');
      if (!title || !typeId || !details) throw new Error('tracker create requires --title, --type-id, and --details-file.');
      console.log(JSON.stringify(await createJiraIssue(value, { title, typeId, details: readFileSync(details, 'utf8') }, { ...workspace, apply }), null, 2));
    } else if (sub === 'comment') {
      const notePath = option('--note-file');
      if (!notePath) throw new Error('tracker comment requires --note-file.');
      console.log(JSON.stringify(await commentOnItem(value, readFileSync(notePath, 'utf8'), { ...workspace, apply }), null, 2));
    } else {
      throw new Error('Invalid tracker command. Run ego --help.');
    }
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
    console.log(triageHtml(option('--root'), option('--out'), option('--locale')));
  } else if (command === 'memory' && sub === 'promote' && value) {
    const topic = option('--topic');
    if (!topic) throw new Error('promote requires --topic');
    console.log(promote(value, topic, option('--root'), apply).join('\n'));
  } else if (command === 'memory' && sub === 'apply' && value) {
    console.log(applyDecisions(JSON.parse(readFileSync(value, 'utf8')), option('--root'), apply).join('\n'));
  } else if (command === 'ship-check' && sub) {
    const dryRun = args.includes('--dry-run');
    const rows = shipCheck(sub, { ...workspace, env: option('--env'), locale: option('--locale'), dryRun });
    console.log(
      rows.map(row => `${row.title}: ${row.classification} (${row.verificationSource})${row.reason ? ` — ${row.reason}` : ''}`)
        .join('\n')
    );
    if (!dryRun && rows.some(row => row.classification === 'FAILED' || row.classification === 'INCOMPLETE')) {
      process.exitCode = 1;
    } else if (!dryRun && rows.some(row => row.classification === 'TEST-ONLY (blocked by external credentials)')) {
      process.exitCode = 3;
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
