import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newItem } from '../lib/workspace';
import { checkJira, commentOnItem, configureTracker, createJiraIssue, linkIssue, trackerStatus } from '../lib/tracker';

const root = mkdtempSync(join(tmpdir(), 'ego-tracker-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const site = 'https://example.atlassian.net';

test('tracker mode and issue links are per project and usable without credentials', async () => {
  const solo = { repo: 'solo', root };
  const team = { repo: 'team', root };
  const soloItem = newItem('feat', 'same', solo.repo, root);
  const item = newItem('feat', 'same', team.repo, root);
  expect(trackerStatus('same', solo)).toEqual({ mode: 'local', item: 'feat-same' });
  expect(() => linkIssue('same', 'APP-3', solo)).toThrow('local tracker');
  expect(() => configureTracker({ type: 'jira', site: 'https://example.com', project: 'APP' }, team)).toThrow('Atlassian Cloud');
  configureTracker({ type: 'jira', site, project: 'app' }, team);
  expect(() => linkIssue('same', 'OTHER-3', team)).toThrow('configured Jira project');
  expect(linkIssue('same', 'app-3', team).url).toBe(site + '/browse/APP-3');
  expect(trackerStatus('same', solo).mode).toBe('local');
  const preview = await commentOnItem('same', 'Reviewed summary', {
    ...team, env: {}, fetcher: () => { throw new Error('Preview contacted Jira'); },
  });
  expect(preview).toMatchObject({ action: 'preview', note: 'Reviewed summary', issue: 'APP-3' });
  const update = '[Raw output](evidence/run.log)\n\nCompared the expected and observed totals.';
  expect(await commentOnItem('same', update, solo)).toMatchObject({ mode: 'local', action: 'preview' });
  expect(existsSync(join(soloItem, 'UPDATES.md'))).toBe(false);
  expect(await commentOnItem('same', update, { ...solo, apply: true })).toMatchObject({ mode: 'local', action: 'recorded' });
  expect(readFileSync(join(soloItem, 'UPDATES.md'), 'utf8')).toContain(update);
  expect(readFileSync(join(item, 'tracker-link.json'), 'utf8')).toContain('APP-3');
  configureTracker({ type: 'local' }, team);
  expect(trackerStatus('same', team).mode).toBe('local');
  await expect(checkJira('same', team)).rejects.toThrow('local tracker');
  configureTracker({ type: 'jira', site: 'https://other.atlassian.net', project: 'APP' }, team);
  expect(trackerStatus('same', team)).not.toHaveProperty('issue');
});

test('Jira check and comment verify the bound issue and send only an approved ADF comment', async () => {
  const team = { repo: 'jira-wire', root };
  const cloudId = '11111111-2222-3333-4444-555555555555';
  newItem('bug', 'flow', team.repo, root);
  configureTracker({ type: 'jira', site, project: 'APP', cloudId }, team);
  linkIssue('flow', 'APP-5', team);
  const requests: { path: string; method: string; auth: string | null; payload?: unknown }[] = [];
  let confirmedSite = site;
  let confirmedProject = 'APP';
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      requests.push({
        path, method: request.method, auth: request.headers.get('Authorization'),
        ...(request.method === 'POST' ? { payload: await request.json() } : {}),
      });
      if (path.endsWith('/serverInfo')) return Response.json({ baseUrl: confirmedSite });
      if (path.endsWith('/issue/APP-5')) {
        return Response.json({ id: '800', key: 'APP-5', fields: {
          project: { key: confirmedProject }, summary: 'Observed user flow', status: { name: 'For review' },
        } });
      }
      if (path.endsWith('/issue/800/comment')) return Response.json({ id: '12345' }, { status: 201 });
      return new Response('Unknown endpoint', { status: 404 });
    },
  });
  try {
    const fetcher = (input: string, init: RequestInit) => {
      const url = new URL(input);
      expect(url.origin).toBe('https://api.atlassian.com');
      expect(url.pathname.startsWith('/ex/jira/' + cloudId + '/rest/api/3/')).toBe(true);
      expect(init.redirect).toBe('error');
      return fetch(new URL(url.pathname + url.search, server.url), init);
    };
    const options = { ...team, fetcher, env: { EGO_JIRA_EMAIL: 'writer@example.com', EGO_JIRA_API_TOKEN: 'fixture-token' } };
    expect(await checkJira('flow', options)).toMatchObject({ issue: 'APP-5', status: 'For review' });
    expect(requests.map(request => request.method)).toEqual(['GET', 'GET']);
    requests.length = 0;
    confirmedSite = 'https://other.atlassian.net';
    await expect(commentOnItem('flow', 'summary', { ...options, apply: true })).rejects.toThrow('different site');
    expect(requests.map(request => request.method)).toEqual(['GET']);
    requests.length = 0;
    confirmedSite = site;
    confirmedProject = 'OTHER';
    await expect(commentOnItem('flow', 'summary', { ...options, apply: true })).rejects.toThrow('outside the configured link');
    expect(requests.map(request => request.method)).toEqual(['GET', 'GET']);
    requests.length = 0;
    confirmedProject = 'APP';
    expect(await commentOnItem('flow', 'ผ่านแล้ว\nReviewed', { ...options, apply: true })).toMatchObject({
      action: 'published', commentId: '12345', url: site + '/browse/APP-5?focusedCommentId=12345',
    });
    expect(requests.map(request => request.method)).toEqual(['GET', 'GET', 'POST']);
    expect(requests[2].auth).toBe('Basic ' + Buffer.from('writer@example.com:fixture-token').toString('base64'));
    expect(requests[2].payload).toEqual({ body: { version: 1, type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'ผ่านแล้ว' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Reviewed' }] },
    ] } });
  } finally {
    server.stop(true);
  }
});

test('Jira issue creation formats the details, links a success, and pauses ambiguous retries', async () => {
  const team = { repo: 'jira-create', root };
  newItem('feat', 'created', team.repo, root);
  newItem('bug', 'pending', team.repo, root);
  configureTracker({ type: 'jira', site, project: 'APP' }, team);
  const input = { title: 'Report a missing total', typeId: '10042', details: '## Expected\nA total appears.\n\n## Observed\nThe total is blank.' };
  let calls = 0;
  let confirmed = true;
  const fetcher = async (url: string, init: RequestInit) => {
    calls++;
    expect(url).toBe(site + '/rest/api/3/issue');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toMatchObject({ fields: {
      project: { key: 'APP' }, issuetype: { id: '10042' }, summary: input.title,
      description: { content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Expected' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'A total appears.' }] },
        { type: 'paragraph' },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Observed' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'The total is blank.' }] },
      ] },
    } });
    if (!confirmed) throw new Error('Connection dropped after sending');
    return Response.json({ key: 'APP-7', id: '800' }, { status: 201 });
  };
  expect(await createJiraIssue('created', input, { ...team, fetcher, env: {} })).toMatchObject({ action: 'preview', ...input });
  expect(calls).toBe(0);
  const apply = { ...team, apply: true, fetcher, env: { EGO_JIRA_EMAIL: 'fixture-user', EGO_JIRA_API_TOKEN: 'fixture-token' } };
  expect(await createJiraIssue('created', input, apply)).toMatchObject({ action: 'created', issue: 'APP-7' });
  expect(trackerStatus('created', team)).toMatchObject({ mode: 'jira', issue: 'APP-7' });
  await expect(createJiraIssue('created', input, apply)).rejects.toThrow('already has a Jira issue');
  expect(calls).toBe(1);
  confirmed = false;
  await expect(createJiraIssue('pending', input, apply)).rejects.toThrow('did not confirm');
  expect(trackerStatus('pending', team)).toMatchObject({ mode: 'jira', pending: true });
  await expect(createJiraIssue('pending', input, apply)).rejects.toThrow('earlier creation is pending');
  expect(calls).toBe(2);
  linkIssue('pending', 'APP-8', team);
  expect(trackerStatus('pending', team)).toMatchObject({ mode: 'jira', issue: 'APP-8' });
  expect(trackerStatus('pending', team)).not.toHaveProperty('pending');
});
