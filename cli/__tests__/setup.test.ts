import { test, expect, afterAll } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adaptTierlist, loadScopesRegistry, renderLocalModelsToml, SUPPORTED_HARNESSES } from '../lib/setup';
import { routes, route, tierlist } from '../lib/route';

const root = mkdtempSync(join(tmpdir(), 'ego-setup-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const adapt = (host: string, availableHarnesses: string[], modelCatalog?: Record<string, Record<string, string>>) =>
  adaptTierlist({ host, availableHarnesses, modelCatalog, home: join(root, 'empty-home') });

const choices = (a: ReturnType<typeof adaptTierlist>) =>
  Object.values(a.task_routing).flatMap(r => [r.primary, ...r.fallbacks]);

test('core scopes.toml has 14 abstract scopes and zero hardcoded vendor models', () => {
  const reg = loadScopesRegistry();
  expect(Object.keys(reg.scopes)).toHaveLength(14);
  const raw = JSON.stringify(reg);
  for (const vendor of ['gpt-6', 'claude', 'gemini', 'opus', 'sonnet', 'haiku', 'qwen', 'deepseek']) {
    expect(raw.toLowerCase()).not.toContain(vendor);
  }
});

test('multi-harness setup routes prefer_host scopes to host and separates blind_review from code_standard', () => {
  const a = adapt('claude', ['claude', 'codex', 'agy'], {
    claude: { lead: 'claude-lead', mid: 'claude-mid', light: 'claude-light' },
    codex: { lead: 'codex-lead', mid: 'codex-mid', light: 'codex-light' },
    agy: { lead: 'agy-lead', mid: 'agy-mid', light: 'agy-light' },
  });
  expect(a.host_mode).toBe('external-lane-first');
  expect(a.proof_env).toBe('local-container');
  expect(Object.keys(a.task_routing)).toHaveLength(14);
  expect(a.task_routing.frame_grill.primary).toMatchObject({ harness: 'claude', model: 'claude-lead' });
  expect(a.task_routing.code_standard.primary).toMatchObject({ harness: 'codex', model: 'codex-mid' });
  expect(a.task_routing.blind_review.primary.harness).not.toBe(a.task_routing.code_standard.primary.harness);
  expect(a.task_routing.blind_review.adapted_note).toContain('Cross-model review');
});

test('proof_env validates and round-trips through local TOML', () => {
  const a = adaptTierlist({ host: 'claude', availableHarnesses: ['claude'], proofEnv: 'local-device', home: join(root, 'empty-home') });
  expect(a.proof_env).toBe('local-device');
  expect(Bun.TOML.parse(renderLocalModelsToml(a)).proof_env).toBe('local-device');
  expect(() => adaptTierlist({ host: 'claude', availableHarnesses: ['claude'], proofEnv: 'invalid-env', home: join(root, 'empty-home') })).toThrow('Invalid proof environment');
});

test('Claude and OpenCode can separate review and never fall back to the implementer', () => {
  const a = adapt('claude', ['claude', 'opencode'], {
    claude: { mid: 'implementation-model' },
    opencode: { light: 'review-model' },
  });
  expect(a.task_routing.code_standard.primary.harness).toBe('claude');
  expect(a.task_routing.blind_review.primary).toMatchObject({ harness: 'opencode', model: 'review-model' });
  expect(a.task_routing.blind_review.fallbacks).toEqual([]);
  const same = adapt('claude', ['claude', 'opencode'], {
    claude: { mid: 'shared-model' },
    opencode: { light: 'shared-model' },
  });
  expect(same.task_routing.blind_review.adapted_note).toContain('same model ID');
});

test('unbound review model displays setup guidance instead of an invocation', () => {
  const a = adapt('claude', ['claude', 'opencode']);
  const local = join(root, 'unbound.toml');
  writeFileSync(local, renderLocalModelsToml(a));
  const result = JSON.parse(route('blind_review', true, { configPath: local }));
  expect(result.primary.harness).toBe('opencode');
  expect(result.adapted_note).toContain('bind the missing model IDs');
  expect(result.cli_hint).not.toContain('--model ');
});

test('agy host selects host-native-plus-heavy-lanes mode', () => {
  const a = adapt('agy', ['claude', 'codex', 'agy']);
  expect(a.host_mode).toBe('host-native-plus-heavy-lanes');
  for (const name of ['frame_grill', 'just_chatting']) {
    expect(a.task_routing[name].primary.harness).toBe('agy');
  }
});

for (const host of SUPPORTED_HARNESSES) {
  test(`${host} alone handles every route including opencode and grok`, () => {
    const a = adapt(host, [host]);
    expect(a.host_mode).toBe('single-harness');
    expect(Object.keys(a.task_routing)).toHaveLength(14);
    expect(choices(a).every(c => c.harness === host)).toBe(true);
  });
}

test('local TOML round trips and routing selects it unless --abstract requested', () => {
  const a = adapt('grok', ['grok'], { grok: { lead: 'grok-lead', mid: 'grok-mid', light: 'grok-light' } });
  const local = join(root, 'models.local.toml');
  writeFileSync(local, renderLocalModelsToml(a));
  expect(Bun.TOML.parse(readFileSync(local, 'utf8'))).toEqual(a);
  expect(JSON.parse(route('code-standard', true, { configPath: local })).primary).toMatchObject({
    harness: 'grok',
    model: 'grok-mid',
  });
  expect(JSON.parse(route('code_standard', true, { abstract: true })).primary.harness).toBe('setup-required');
  expect(tierlist({ abstract: true })).toContain('setup-required');
});

test('invalid host and empty availability are rejected', () => {
  expect(() => adapt('agy', ['claude'])).toThrow('host must be');
  expect(() => adapt('claude', [])).toThrow('Provide available harnesses');
});
