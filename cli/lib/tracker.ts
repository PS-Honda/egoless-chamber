import { appendFileSync, existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, join } from 'node:path';
import { findItem, initWorkspace, workspacePath, type WorkspaceOptions } from './workspace';

type JiraConfig = { type: 'jira'; site: string; project: string; cloudId?: string };
type TrackerConfig = { type: 'local' } | JiraConfig;
type JiraTarget = { site: string; project: string; issue: string; url: string };
type TrackerStatus =
  | { mode: 'local'; item: string }
  | { mode: 'jira'; item: string; site: string; project: string; issue?: string; url?: string; pending?: true };
type JiraOptions = WorkspaceOptions & {
  fetcher?: (url: string, init: RequestInit) => Promise<Response>;
  env?: Record<string, string | undefined>;
};

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value)) : {};
}

function parseConfig(value: unknown): TrackerConfig {
  const config = object(value);
  if (config.type === 'local') return { type: 'local' };
  if (config.type !== 'jira' || typeof config.site !== 'string' || typeof config.project !== 'string') {
    throw new Error('Tracker must be local or Jira with a site and project key.');
  }
  let url: URL;
  try {
    url = new URL(config.site);
  } catch {
    throw new Error('Jira site must be an HTTPS Atlassian Cloud site.');
  }
  if (url.protocol !== 'https:' || !/^[a-z0-9][a-z0-9-]*\.atlassian\.net$/.test(url.hostname) ||
      url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Jira site must be an HTTPS Atlassian Cloud site.');
  }
  const project = config.project.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*$/.test(project)) throw new Error('Invalid Jira project key.');
  const cloudId = config.cloudId;
  if (cloudId !== undefined && (typeof cloudId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(cloudId))) {
    throw new Error('Invalid Jira Cloud ID.');
  }
  return { type: 'jira', site: url.origin, project, ...(cloudId ? { cloudId } : {}) };
}

function replaceJson(path: string, value: unknown): void {
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(temporary, path);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

function trackerConfig(workspace: string): TrackerConfig {
  const path = join(workspace, 'tracker.json');
  return existsSync(path) ? parseConfig(JSON.parse(readFileSync(path, 'utf8'))) : { type: 'local' };
}

export function configureTracker(value: unknown, options: WorkspaceOptions = {}): TrackerConfig {
  const config = parseConfig(value);
  const workspace = workspacePath(options);
  initWorkspace(basename(workspace), options.root);
  replaceJson(join(workspace, 'tracker.json'), config);
  return config;
}

function issueKey(input: string, project: string): string {
  const key = input.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-[1-9]\d*$/.test(key) || key.split('-')[0] !== project) {
    throw new Error('Issue key must belong to the configured Jira project.');
  }
  return key;
}

function integration(slug: string, options: WorkspaceOptions) {
  const item = findItem(slug, options);
  const config = trackerConfig(item.workspace);
  return { ...item, config, link: join(item.dir, 'tracker-link.json') };
}

export function linkIssue(slug: string, issue: string, options: WorkspaceOptions = {}): JiraTarget {
  const { config, link } = integration(slug, options);
  if (config.type !== 'jira') throw new Error('This workspace uses the local tracker.');
  const key = issueKey(issue, config.project);
  replaceJson(link, { site: config.site, issue: key });
  return { site: config.site, project: config.project, issue: key, url: config.site + '/browse/' + key };
}

export function trackerStatus(slug: string, options: WorkspaceOptions = {}): TrackerStatus {
  const { name, config, link, dir } = integration(slug, options);
  if (config.type === 'local') return { mode: 'local', item: name };
  const status: TrackerStatus = {
    mode: 'jira', item: name, site: config.site, project: config.project,
    ...(existsSync(join(dir, 'tracker-create.pending.json')) ? { pending: true } : {}),
  };
  if (!existsSync(link)) return status;
  const saved = object(JSON.parse(readFileSync(link, 'utf8')));
  if (saved.site !== config.site || typeof saved.issue !== 'string' || !saved.issue.startsWith(config.project + '-')) {
    return status;
  }
  const issue = issueKey(saved.issue, config.project);
  return { mode: 'jira', item: name, site: config.site, project: config.project, issue, url: config.site + '/browse/' + issue };
}

function jiraConnection(slug: string, options: JiraOptions) {
  const status = trackerStatus(slug, options);
  if (status.mode !== 'jira') throw new Error('This workspace uses the local tracker.');
  if (!status.issue || !status.url) throw new Error('Link an issue with ego tracker link first.');
  const config = trackerConfig(workspacePath(options));
  if (config.type !== 'jira' || config.site !== status.site || config.project !== status.project) {
    throw new Error('Tracker configuration changed while resolving the issue.');
  }
  return { config, target: { ...status, issue: status.issue, url: status.url } };
}

function jiraAuthorization(options: JiraOptions): string {
  const env = options.env ?? process.env;
  const email = env.EGO_JIRA_EMAIL?.trim();
  const token = env.EGO_JIRA_API_TOKEN?.trim();
  if (!email || !token) throw new Error('Set EGO_JIRA_EMAIL and EGO_JIRA_API_TOKEN before calling Jira.');
  return 'Basic ' + Buffer.from(email + ':' + token).toString('base64');
}

class JiraHttpError extends Error {
  constructor(readonly status: number) {
    super('Jira returned HTTP ' + status + '.');
  }
}

async function jiraRequest(config: JiraConfig, path: string, options: JiraOptions, body?: unknown): Promise<unknown> {
  const authorization = jiraAuthorization(options);
  const origin = config.cloudId ? 'https://api.atlassian.com/ex/jira/' + config.cloudId : config.site;
  const request = options.fetcher ?? fetch;
  let response: Response;
  try {
    response = await request(origin + '/rest/api/3' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: authorization,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error(body === undefined
      ? 'Jira could not be reached. Check the site and connection.'
      : 'Jira did not confirm the update. Check the item in Jira before retrying.');
  }
  if (!response.ok) throw new JiraHttpError(response.status);
  try {
    return await response.json();
  } catch {
    throw new Error('Jira returned an unreadable result.');
  }
}

async function confirmSite(config: JiraConfig, options: JiraOptions) {
  if (config.cloudId) {
    const server = object(await jiraRequest(config, '/serverInfo', options));
    if (typeof server.baseUrl !== 'string' || server.baseUrl.replace(/\/$/, '') !== config.site) {
      throw new Error('The Jira Cloud ID belongs to a different site.');
    }
  }
}

async function confirmedIssue(config: JiraConfig, target: JiraTarget, options: JiraOptions) {
  await confirmSite(config, options);
  const result = object(await jiraRequest(config, '/issue/' + target.issue + '?fields=project,summary,status', options));
  const fields = object(result.fields);
  const project = object(fields.project);
  if (result.key !== target.issue || project.key !== target.project) {
    throw new Error('Jira returned an issue outside the configured link. Check the issue key before continuing.');
  }
  if (typeof result.id !== 'string' || !/^\d+$/.test(result.id)) throw new Error('Jira did not return an issue ID.');
  const status = object(fields.status).name;
  return {
    id: result.id,
    summary: typeof fields.summary === 'string' ? fields.summary : '',
    status: typeof status === 'string' ? status : '',
  };
}

export async function checkJira(slug: string, options: JiraOptions = {}) {
  const { config, target } = jiraConnection(slug, options);
  return { ...target, ...await confirmedIssue(config, target, options) };
}

const adfText = (text: string) => ({ type: 'text', text });

function adfDocument(text: string, headings = false) {
  return { type: 'doc', version: 1, content: text.split(/\r?\n/).map(line => {
    const heading = headings ? line.match(/^(#{1,4})\s+(\S.*)$/) : undefined;
    if (heading) return { type: 'heading', attrs: { level: heading[1].length }, content: [adfText(heading[2])] };
    return { type: 'paragraph', ...(line ? { content: [adfText(line)] } : {}) };
  }) };
}

export async function createJiraIssue(
  slug: string,
  input: { title: string; details: string; typeId: string },
  options: JiraOptions & { apply?: boolean } = {}
) {
  const { config, dir } = integration(slug, options);
  if (config.type !== 'jira') throw new Error('Use ego item new to create a card in the local tracker.');
  const title = input.title.trim();
  const details = input.details.trim();
  if (!title || title.length > 255 || /[\r\n]/.test(title)) throw new Error('Provide a one-line Jira title of 1–255 characters.');
  if (!details || details.length > 20_000) throw new Error('Provide Jira issue details of 1–20,000 characters.');
  if (!/^\d+$/.test(input.typeId)) throw new Error('Provide the numeric Jira issue type ID.');
  const current = trackerStatus(slug, options);
  if (current.mode === 'jira' && current.issue) throw new Error('This item already has a Jira issue.');
  if (current.mode === 'jira' && current.pending) throw new Error('An earlier creation is pending. Check Jira for the issue and link it if it exists.');
  if (!options.apply) return { action: 'preview', site: config.site, project: config.project, typeId: input.typeId, title, details };

  jiraAuthorization(options);
  await confirmSite(config, options);
  const pending = join(dir, 'tracker-create.pending.json');
  try {
    writeFileSync(pending, JSON.stringify({ site: config.site, project: config.project }) + '\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') {
      throw new Error('An earlier creation is pending. Check Jira for the issue and link it if it exists.');
    }
    throw error;
  }

  let created: Record<string, unknown>;
  try {
    created = object(await jiraRequest(config, '/issue', options, {
      fields: {
        project: { key: config.project },
        issuetype: { id: input.typeId },
        summary: title,
        description: adfDocument(details, true),
      },
    }));
  } catch (error) {
    if (error instanceof JiraHttpError && error.status >= 400 && error.status < 500 && error.status !== 408) unlinkSync(pending);
    throw error;
  }
  if (typeof created.key !== 'string') throw new Error('Jira did not confirm an issue key. Check Jira before retrying.');
  const confirmed = trackerStatus(slug, options);
  if (confirmed.mode !== 'jira' || confirmed.site !== config.site || confirmed.project !== config.project || confirmed.issue) {
    throw new Error('Created Jira issue ' + created.key + '. The local tracker changed during creation. Confirm the link manually.');
  }
  const target = linkIssue(slug, created.key, options);
  if (existsSync(pending)) unlinkSync(pending);
  return { ...target, action: 'created' };
}

export async function commentOnItem(slug: string, note: string, options: JiraOptions & { apply?: boolean } = {}) {
  const { config: tracker, name, dir } = integration(slug, options);
  const message = note.trim();
  if (tracker.type === 'local') {
    if (!message || message.length > 16_000) throw new Error('Provide a local update of 1–16,000 characters.');
    if (!options.apply) return { mode: 'local', action: 'preview', item: name, note: message };
    appendFileSync(join(dir, 'UPDATES.md'), '\n## ' + new Date().toISOString() + '\n\n' + message + '\n');
    return { mode: 'local', action: 'recorded', item: name, file: join(dir, 'UPDATES.md') };
  }

  const { config, target } = jiraConnection(slug, options);
  if (!message || message.length > 4_000) throw new Error('Provide an update of 1–4,000 characters.');
  if (!options.apply) return { ...target, action: 'preview', note: message };
  const confirmed = await confirmedIssue(config, target, options);
  const response = object(await jiraRequest(config, '/issue/' + confirmed.id + '/comment', options, { body: adfDocument(message) }));
  if (typeof response.id !== 'string' || !/^\d+$/.test(response.id)) {
    throw new Error('Jira did not return a comment ID. Check the item in Jira before retrying.');
  }
  return { ...target, action: 'published', commentId: response.id, url: target.url + '?focusedCommentId=' + response.id };
}
