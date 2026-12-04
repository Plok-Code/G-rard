#!/usr/bin/env node
/**
 * Offline smoke test: formats fake GitHub / Trello / Drive events and prints the
 * text the bot would post. Nothing is sent to Discord and no network call is made.
 *
 * Run with: npm test
 */
process.env.DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN || 'test';
process.env.DISCORD_TARGET_CHANNEL_ID = process.env.DISCORD_TARGET_CHANNEL_ID || '0';
process.env.TRELLO_WEBHOOK_CALLBACK_URL =
  process.env.TRELLO_WEBHOOK_CALLBACK_URL || 'https://example.test/webhooks/trello';
process.env.TRELLO_WEBHOOK_SECRET = process.env.TRELLO_WEBHOOK_SECRET || 'test';

const assert = require('assert');
const { formatGithubEvent } = require('../src/github/formatter');
const { formatAction, shouldNotifyAction } = require('../src/trello/formatter');
const { formatChange } = require('../src/drive/formatter');
const {
  driveChangeKey,
  isDriveCreation,
  shouldNotifyDriveChange,
} = require('../src/drive/filter');

// Identities that no user directory is expected to map, so the assertions below
// hold whatever the local mapping is.
const repository = {
  name: 'demo',
  full_name: 'acme/demo',
  html_url: 'https://github.com/acme/demo',
};
const sender = { login: 'smoke-test-github-user' };
const options = { mentionActor: false };

// --- GitHub -----------------------------------------------------------------

const cases = {
  push: formatGithubEvent(
    'push',
    {
      sender,
      repository,
      ref: 'refs/heads/feature/login',
      compare: 'https://github.com/acme/demo/compare/a...b',
      commits: [
        {
          id: 'abcdef1234',
          url: 'https://github.com/acme/demo/commit/abcdef1',
          message: 'Ajout page accueil',
          author: { username: sender.login },
        },
      ],
    },
    '',
    options,
  ),
  emptyPush: formatGithubEvent(
    'push',
    { sender, repository, ref: 'refs/heads/x', commits: [] },
    '',
    options,
  ),
  issue: formatGithubEvent(
    'issues',
    {
      action: 'opened',
      sender,
      repository,
      issue: {
        title: 'Bug formulaire',
        number: 3,
        html_url: 'https://github.com/acme/demo/issues/3',
        body: 'Le bouton ne repond pas',
      },
    },
    '',
    options,
  ),
  ignoredIssue: formatGithubEvent(
    'issues',
    { action: 'labeled', sender, repository, issue: { title: 'x', number: 1 } },
    '',
    options,
  ),
  branch: formatGithubEvent(
    'create',
    { sender, repository, ref: 'feature/login', ref_type: 'branch' },
    '',
    options,
  ),
  pullRequest: formatGithubEvent(
    'pull_request',
    {
      action: 'opened',
      sender,
      repository,
      pull_request: {
        title: 'Page login',
        number: 4,
        html_url: 'https://github.com/acme/demo/pull/4',
        state: 'open',
        head: { ref: 'feature/login' },
        base: { ref: 'main' },
      },
    },
    '',
    options,
  ),
};

assert.strictEqual(cases.emptyPush, null, 'a push without commits must be ignored');
assert.strictEqual(cases.ignoredIssue, null, 'a "labeled" issue event must be ignored');
assert.ok(
  cases.push.content.includes(`**${sender.login}**`),
  'an unmapped actor falls back to the GitHub login',
);
assert.ok(cases.push.content.includes('`feature/login`'), 'the full branch name is expected');
assert.ok(cases.push.content.includes('https://github.com/acme/demo/compare/a...b'));
assert.ok(cases.issue.content.includes('https://github.com/acme/demo/issues/3'));
assert.ok(cases.branch.content.includes('https://github.com/acme/demo/tree/feature/login'));
assert.ok(cases.pullRequest.content.includes('https://github.com/acme/demo/pull/4'));

// --- Trello -----------------------------------------------------------------

const trelloAction = {
  id: 'action1',
  type: 'createCard',
  date: new Date().toISOString(),
  memberCreator: { id: 'm1', username: 'smoke-test-trello-user', fullName: 'Smoke Test' },
  data: {
    board: { name: 'Demo board' },
    list: { name: 'A faire' },
    card: { name: 'Maquette accueil', shortLink: 'AbCd1234' },
  },
};
assert.strictEqual(shouldNotifyAction(trelloAction), true, 'createCard must be announced');
const trelloMessage = formatAction(
  trelloAction,
  `**${trelloAction.memberCreator.fullName}**`,
  '',
);
assert.ok(trelloMessage.content.includes('https://trello.com/c/AbCd1234'));

// --- Google Drive -----------------------------------------------------------

const driveActor = { displayName: 'Smoke Test', emailAddress: 'smoke-test@example.com' };

// A Google Doc created in place: created and modified at the same time.
const created = {
  fileId: 'f1',
  time: '2026-01-10T10:00:02Z',
  file: {
    name: 'Compte rendu',
    mimeType: 'application/vnd.google-apps.document',
    webViewLink: 'https://docs.google.com/document/d/f1',
    createdTime: '2026-01-10T10:00:00Z',
    modifiedTime: '2026-01-10T10:00:01Z',
    lastModifyingUser: driveActor,
  },
};
// A file uploaded from a computer: created just now, but with an old modification date.
const uploaded = {
  fileId: 'f2',
  time: '2026-01-10T10:00:05Z',
  file: {
    name: 'Maquette.pdf',
    mimeType: 'application/pdf',
    webViewLink: 'https://drive.google.com/file/d/f2/view',
    createdTime: '2026-01-10T10:00:00Z',
    modifiedTime: '2025-12-01T08:00:00Z',
    lastModifyingUser: driveActor,
  },
};
// The same file moved or re-shared the next day: no longer an addition.
const movedLater = { ...uploaded, time: '2026-01-11T09:00:00Z' };
const trashed = {
  ...movedLater,
  time: '2026-01-12T09:00:00Z',
  file: { ...uploaded.file, trashed: true },
};
const trashedAgain = { ...trashed, time: '2026-01-13T09:00:00Z' };
const removed = { fileId: 'f3', time: '2026-01-12T09:00:00Z', removed: true };

assert.ok(isDriveCreation(created));
assert.ok(isDriveCreation(uploaded), 'an uploaded file with an old modifiedTime is an addition');
assert.ok(shouldNotifyDriveChange(created));
assert.ok(shouldNotifyDriveChange(uploaded));
assert.ok(!shouldNotifyDriveChange(movedLater), 'a later move or share is not announced');
assert.ok(shouldNotifyDriveChange(trashed));
assert.ok(shouldNotifyDriveChange(removed));

const driveMessage = formatChange(created, '', options);
assert.ok(driveMessage.content.includes('https://docs.google.com/document/d/f1'));
assert.ok(driveMessage.content.includes('a ajoute'));
assert.ok(formatChange(uploaded, '', options).content.includes('a ajoute'));
assert.ok(formatChange(trashed, '', options).content.includes('corbeille'));

// Keys are used to avoid announcing the same change twice. They must differ from
// one change to the next: with a constant key the bot announces the first Drive
// change and then silently drops every following one.
assert.strictEqual(
  driveChangeKey(uploaded),
  driveChangeKey({ ...uploaded, time: '2026-01-10T10:02:00Z' }),
  'an addition is announced once per file',
);
assert.notStrictEqual(driveChangeKey(uploaded), driveChangeKey(trashed));
assert.notStrictEqual(driveChangeKey(trashed), driveChangeKey(trashedAgain));
assert.notStrictEqual(driveChangeKey(uploaded), driveChangeKey({ ...uploaded, fileId: 'f9' }));
assert.ok(!driveChangeKey(trashed).includes('undefined'));
assert.ok(!driveChangeKey(removed).includes('undefined'));

// --- Output -----------------------------------------------------------------

for (const [name, message] of Object.entries(cases)) {
  if (message) {
    console.log(`${name.padEnd(12)} ${message.content}`);
  }
}
console.log(`${'trello'.padEnd(12)} ${trelloMessage.content}`);
console.log(`${'drive'.padEnd(12)} ${driveMessage.content}`);
console.log('\nOK - all checks passed.');
