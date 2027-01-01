#!/usr/bin/env bun
import { readFileSync } from 'node:fs';
import { doctor } from './lib/doctor';
import { sync } from './lib/sync';
import { mcpSync } from './lib/mcp-sync';
import { findItem, initWorkspace, newItem, quickItem, scaffoldItem } from './lib/workspace';
import { clearActiveItem, evaluateItemGate, evaluateReviewGate, listItemDecisions, setActiveItem, setItemStage, worktreeGitDir } from './lib/active-item';
import { selectLedgerStorage, selectWorkspace } from './lib/workspace-resolver';
import { syncMemory, listMemory, auditMemory } from './lib/memory';
import { triageHtml, applyDecisions, promote } from './lib/triage';
import { tierlist, route } from './lib/route';
import { shipCheck } from './lib/ship-check';
import { setup } from './lib/setup';
import { buildPlugin } from './lib/build-plugin';
import { recordReviewSummary } from './lib/review-summary';
import { closeLane, openLane } from './lib/lane';
import { runLane } from './lib/lane-run';
import { configureTracker, linkIssue, trackerStatus, checkJira, createJiraIssue, commentOnItem } from './lib/tracker';
import {
  formatDoctor,
  formatError,
  formatMainHelp,
  formatMemoryList,
  formatRoute,
  formatSetup,
  formatShipCheck,
  formatStatusLine,
  formatSubcommandHelp,
  formatSync,
  formatTierlist,
  resolveUiMode,
  stripGlobalUiFlags,
} from './lib/ui';

const { args, flags: uiFlags } = stripGlobalUiFlags(process.argv.slice(2));
const jsonRequested = args.includes('--json');
const prettyOut = jsonRequested ? false : resolveUiMode(uiFlags, process.env, process.stdout);
const prettyErr = jsonRequested ? false : resolveUiMode(uiFlags, process.env, process.stderr);
function option(name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${name} needs a value`);
  return args[i + 1];
}

const SUBCOMMAND_HELP: Record<string, string> = {
  item: 'Usage:\n  ego item new <type> <slug> [--repo <name>] [--root <path>]\n  ego item quick [type] <slug> --goal <text> [--tier <1|2>] [--no-activate] [--repo <name>] [--root <path>]\n  ego item scaffold <slug> [--repo <name>] [--root <path>]\n  ego item activate <slug> [--repo <name>] [--root <path>]\n  ego item deactivate\n  ego item gate <slug> [--review] [--repo <name>] [--root <path>]\n  ego item stage <slug> <stage> [--mode <Step-Gate|Run-to-Merge-Gate>] [--ball <Owner|Agent>] [--note <text>] [--repo <name>] [--root <path>]\n  ego item decisions <slug> [--repo <name>] [--root <path>]\n  ego item review <slug> --summary-file <json> [--repo <name>] [--root <path>]',
  workspace: 'Usage:\n  ego workspace init [name] [--root <path>]\n  ego workspace use <name>\n  ego workspace clear\n  ego workspace storage <external|repo>',
  tracker: 'Usage:\n  ego tracker configure <local|jira> [--site <url>] [--project <key>] [--cloud-id <uuid>]\n  ego tracker link <slug> --issue <KEY>\n  ego tracker status|check <slug>\n  ego tracker create <slug> --title <text> --type-id <id> --details-file <path> [--apply]\n  ego tracker comment <slug> --note-file <path> [--apply]',
  memory: 'Usage:\n  ego memory sync [--dir <path>] [--apply]\n  ego memory list [--root <path>] [--scope <scope>] [--untriaged]\n  ego memory audit [--root <path>]\n  ego memory triage-html [--root <path>] [--out <path>] [--locale <en|th>]\n  ego memory promote <path> --topic <topic> [--root <path>] [--apply]\n  ego memory apply <decisions.json> [--root <path>] [--apply]',
  lane: 'Usage:\n  ego lane open <branch> --worktree <path>\n  ego lane close <branch> --landed <commit>\n  ego lane run <scope> --brief <file> [--check <command>] [--cwd <dir>] [--dry-run] [--json] [--timeout <sec>]',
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
    console.log(formatMainHelp(prettyOut));
  } else if ((args.includes('--help') || args.includes('-h')) && SUBCOMMAND_HELP[command]) {
    console.log(formatSubcommandHelp(command, SUBCOMMAND_HELP[command], prettyOut));
  } else if (command === 'doctor') {
    console.log(formatDoctor(doctor(option('--home')), prettyOut));
  } else if (command === 'setup') {
    const setupJson = args.includes('--json');
    const setupOutput = await setup({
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
      json: setupJson,
    });
    console.log(setupJson ? setupOutput : formatSetup(setupOutput, prettyOut));
  } else if (command === 'lane' && sub === 'open' && value) {
    const path = args[3] === '--worktree' && args.length === 5 ? option('--worktree') : undefined;
    if (!path) throw new Error('Usage: ego lane open <branch> --worktree <path>.');
    console.log(formatStatusLine('ok', openLane(process.cwd(), value, path), prettyOut));
  } else if (command === 'lane' && sub === 'close' && value) {
    const landed = args[3] === '--landed' && args.length === 5 ? option('--landed') : undefined;
    if (!landed) throw new Error('Usage: ego lane close <branch> --landed <commit>.');
    console.log(formatStatusLine('ok', closeLane(process.cwd(), value, landed), prettyOut));
  } else if (command === 'lane' && sub === 'run' && value && !value.startsWith('--')) {
    const briefPath = option('--brief');
    if (!briefPath) throw new Error('Usage: ego lane run <scope> --brief <file> [--check <command>] [--cwd <dir>] [--dry-run] [--json] [--timeout <sec>].');
    const timeoutRaw = option('--timeout');
    const timeoutSec = timeoutRaw ? Number(timeoutRaw) : undefined;
    if (timeoutRaw !== undefined && (!Number.isFinite(timeoutSec) || timeoutSec! <= 0)) {
      throw new Error('--timeout must be a positive number of seconds.');
    }
    const result = runLane(value, {
      briefPath,
      cwd: option('--cwd'),
      dryRun: args.includes('--dry-run'),
      check: option('--check'),
      timeoutSec,
      home: option('--home'),
      configPath: option('--config'),
    });
    if (jsonRequested || result.dryRun) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      if (!result.steps) {
        console.error(`Lane ${result.scope} (${result.harness} ${result.model}) exited ${result.exitCode} in ${result.elapsedSeconds}s.`);
      } else {
        const final = result.steps[result.steps.length - 1]!;
        if (final.exitCode !== 0 && final.output) console.error(final.output.trimEnd());
        for (const step of result.steps) {
          const name = step.step === 'worker' ? `worker ${step.scope} (${step.harness} ${step.model})` : 'check';
          console.error(`Step ${name} exited ${step.exitCode} in ${step.elapsedSeconds}s${step.timedOut ? ', time limit reached' : ''}.`);
        }
        for (const note of result.notes ?? []) console.error(note);
        console.error(`Lane ${result.scope}: ${result.check!.passed ? 'check passed' : `${final.step} failed`} after ${result.elapsedSeconds}s.`);
      }
    }
    if (!result.dryRun && result.exitCode !== 0) process.exitCode = result.exitCode;
  } else if (command === 'sync') {
    if (args.includes('--mcp-file') || args.includes('--profile')) {
      throw new Error('Use ego mcp sync for --mcp-file and --profile.');
    }
    console.log(formatSync('ego sync', sync({ target: option('--target'), skills: option('--skills'), apply, home: option('--home') }), prettyOut, apply));
  } else if (command === 'mcp' && sub === 'sync') {
    console.log(formatSync('ego mcp sync', mcpSync({ home: option('--home'), file: option('--mcp-file'), profile: option('--profile'), target: option('--target'), apply }), prettyOut, apply));
  } else if (command === 'tierlist' || (command === 'route' && sub === '--list')) {
    console.log(formatTierlist(tierlist({ abstract: args.includes('--abstract') || args.includes('--preset'), home: option('--home'), configPath: option('--config') }), prettyOut));
  } else if (command === 'route' && sub) {
    const routeJson = args.includes('--json');
    const routeOut = route(sub, routeJson, { abstract: args.includes('--abstract') || args.includes('--preset'), home: option('--home'), configPath: option('--config') });
    console.log(routeJson ? routeOut : formatRoute(routeOut, prettyOut));
  } else if (command === 'workspace' && sub === 'init') {
    const name = value && !value.startsWith('--') ? value : workspace.repo;
    console.log(formatStatusLine('ok', initWorkspace(name, workspace.root), prettyOut));
  } else if (command === 'workspace' && sub === 'use' && value) {
    selectWorkspace(process.cwd(), value);
    console.log(formatStatusLine('ok', 'Ledger workspace: ' + value, prettyOut));
  } else if (command === 'workspace' && sub === 'clear') {
    selectWorkspace(process.cwd());
    console.log(formatStatusLine('info', 'Ledger workspace selection cleared.', prettyOut));
  } else if (command === 'workspace' && sub === 'storage' && value) {
    selectLedgerStorage(process.cwd(), value);
    console.log(formatStatusLine('ok', 'Ledger storage: ' + value, prettyOut));
  } else if (command === 'item' && sub === 'new' && value && slug) {
    console.log(formatStatusLine('ok', newItem(value, slug, workspace.repo, workspace.root), prettyOut));
  } else if (command === 'item' && sub === 'quick' && value && !value.startsWith('--')) {
    const goal = option('--goal');
    if (!goal) throw new Error('item quick requires --goal <text>.');
    const isTyped = ['feat', 'bug', 'improve', 'spike'].includes(value) && !!slug && !slug.startsWith('--');
    const created = quickItem({
      type: isTyped ? value : 'improve',
      slug: isTyped ? slug! : value,
      goal,
      tier: option('--tier'),
      activate: !args.includes('--no-activate'),
      repo: workspace.repo,
      root: workspace.root,
    });
    console.log(
      formatStatusLine(
        'ok',
        `Quick item ${created.name} (${created.tier})${created.activated ? ' [active]' : ''} -> ${created.dir}`,
        prettyOut
      )
    );
  } else if (command === 'item' && sub === 'scaffold' && value && !value.startsWith('--')) {
    const files = scaffoldItem(value, workspace);
    console.log(formatStatusLine(files.length ? 'ok' : 'info', files.length ? 'Created ' + files.join(', ') : 'All item templates are already present.', prettyOut));
  } else if (command === 'item' && sub === 'review' && value && !value.startsWith('--')) {
    const summary = option('--summary-file');
    if (!summary) throw new Error('item review requires --summary-file <json>.');
    console.log(formatStatusLine('ok', recordReviewSummary(value, JSON.parse(readFileSync(summary, 'utf8').replace(/^\uFEFF/, '')), workspace), prettyOut));
  } else if (command === 'item' && sub === 'gate' && value && !value.startsWith('--')) {
    const item = findItem(value, workspace);
    const gate = evaluateItemGate(item.dir, { cwd: process.cwd(), requireActive: true });
    if (!gate.ok) {
      throw new Error(`Item gate failed for ${item.name}:\n- ${gate.reasons.join('\n- ')}`);
    }
    if (args.includes('--review')) {
      const reviewErr = evaluateReviewGate(item.dir);
      if (reviewErr) throw new Error(`Item review gate failed for ${item.name}: ${reviewErr}`);
    }
    console.log(formatStatusLine('ok', `Gate OK (${gate.riskTier}${args.includes('--review') ? ', reviewed' : ''}): ${item.name}`, prettyOut));
  } else if (command === 'item' && sub === 'stage' && value && !value.startsWith('--') && slug && !slug.startsWith('--')) {
    const item = findItem(value, workspace);
    const state = setItemStage(item.dir, {
      stage: slug,
      runMode: option('--mode'),
      ballInCourt: option('--ball'),
      note: option('--note'),
    });
    console.log(
      formatStatusLine(
        'ok',
        `Stage: ${state.stage} | Mode: ${state.runMode ?? 'unset'} | Ball: ${state.ballInCourt ?? 'unset'}`,
        prettyOut
      )
    );
  } else if (command === 'item' && sub === 'decisions' && value && !value.startsWith('--')) {
    const item = findItem(value, workspace);
    const decisions = listItemDecisions(item.dir);
    console.log(decisions.length ? decisions.map(d => `- ${d}`).join('\n') : 'No locked decisions recorded in SPEC.md.');
  } else if (command === 'item' && (sub === 'activate' || sub === 'deactivate')) {
    const cwd = process.cwd();
    const gitDir = worktreeGitDir(cwd);
    if (!gitDir) throw new Error('Run this command from the product Git worktree.');
    if (sub === 'activate') {
      if (!value || value.startsWith('--')) throw new Error('item activate requires an item slug.');
      const item = findItem(value, workspace);
      setActiveItem(gitDir, item.dir);
      console.log(formatStatusLine('ok', 'Active item: ' + item.name, prettyOut));
    } else {
      clearActiveItem(gitDir);
      console.log(formatStatusLine('info', 'Active item cleared.', prettyOut));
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
    console.log(formatStatusLine('ok', syncMemory(option('--dir'), { apply }), prettyOut));
  } else if (command === 'memory' && sub === 'list') {
    console.log(formatMemoryList(listMemory(option('--root'), option('--scope'), args.includes('--untriaged')), prettyOut));
  } else if (command === 'memory' && sub === 'audit') {
    const issues = auditMemory(option('--root'));
    console.log(issues.length ? issues.map(i => formatStatusLine('warn', i, prettyOut)).join('\n') : formatStatusLine('ok', 'Memory audit OK.', prettyOut));
    if (issues.length) process.exitCode = 1;
  } else if (command === 'memory' && sub === 'triage-html') {
    console.log(formatStatusLine('ok', triageHtml(option('--root'), option('--out'), option('--locale')), prettyOut));
  } else if (command === 'memory' && sub === 'promote' && value) {
    const topic = option('--topic');
    if (!topic) throw new Error('promote requires --topic');
    console.log(formatSync('ego memory promote', promote(value, topic, option('--root'), apply), prettyOut, apply));
  } else if (command === 'memory' && sub === 'apply' && value) {
    console.log(formatSync('ego memory apply', applyDecisions(JSON.parse(readFileSync(value, 'utf8')), option('--root'), apply), prettyOut, apply));
  } else if (command === 'ship-check' && sub) {
    const dryRun = args.includes('--dry-run');
    const rows = shipCheck(sub, { ...workspace, env: option('--env'), locale: option('--locale'), dryRun });
    console.log(formatShipCheck(rows, prettyOut));
    if (!dryRun && rows.some(row => row.classification === 'FAILED' || row.classification === 'INCOMPLETE')) {
      process.exitCode = 1;
    } else if (!dryRun && rows.some(row => row.classification === 'TEST-ONLY (blocked by external credentials)')) {
      process.exitCode = 3;
    }
  } else if (command === 'build-plugin') {
    console.log(formatStatusLine('ok', buildPlugin({ root: option('--root'), check: args.includes('--check') }), prettyOut));
  } else {
    throw new Error('Invalid command. Run ego --help.');
  }
} catch (error) {
  process.stderr.write(formatError(error instanceof Error ? error.message : String(error), prettyErr) + '\n');
  process.exitCode = 2;
}
