const test = require('node:test');
const assert = require('node:assert/strict');
const {
  teamsPreferences,
  teamsConfigured,
  teamsMessageContent,
  buildTeamsPayload,
  sendTeamsPost
} = require('./teams');
const { MILESTONES } = require('./milestones');

function state(counter = 999_500_000) {
  return {
    counter,
    settings: {
      emailSubject: 'TCG Machines has PhyzBatched 1 BILLION cards!',
      emailBody: 'We did it.'
    }
  };
}

test('builds an Adaptive Card message for a countdown milestone', () => {
  const milestone = MILESTONES.find((item) => item.id === '500000-away');
  const payload = buildTeamsPayload(state(), { milestone });
  assert.equal(payload.type, 'message');
  assert.equal(payload.attachments[0].contentType, 'application/vnd.microsoft.card.adaptive');
  const raw = JSON.stringify(payload);
  assert.match(raw, /500,000 CARDS TO GO/i);
  assert.match(raw, /999,500,000/);
  assert.match(raw, /tcgmachines\.com\/product/);
});


test('builds an Adaptive Card for the new 5,000,000-cards-away milestone', () => {
  const milestone = MILESTONES.find((item) => item.id === '5000000-away');
  const payload = buildTeamsPayload(state(995_000_000), { milestone });
  const raw = JSON.stringify(payload);
  assert.match(raw, /5,000,000 CARDS TO GO/i);
  assert.match(raw, /995,000,000/);
});

test('builds a final one-billion Teams announcement', () => {
  const milestone = MILESTONES.find((item) => item.final);
  const content = teamsMessageContent(state(1_000_000_000), milestone, false);
  assert.match(content.title, /1 BILLION/i);
  assert.equal(content.statusValue, '1,000,000,000');
});

test('posts JSON to a configured Teams webhook', async () => {
  let captured;
  const fakeFetch = async (url, options) => {
    captured = { url: String(url), options };
    return {
      ok: true,
      status: 202,
      text: async () => ''
    };
  };

  const result = await sendTeamsPost(state(), {
    test: true,
    fetchImpl: fakeFetch,
    config: {
      enabled: true,
      webhookUrl: 'https://example.com/private-teams-workflow',
      streamMode: false,
      timeoutMs: 5000
    }
  });

  assert.equal(result.status, 202);
  assert.equal(captured.url, 'https://example.com/private-teams-workflow');
  assert.equal(captured.options.method, 'POST');
  const body = JSON.parse(captured.options.body);
  assert.equal(body.type, 'message');
  assert.match(JSON.stringify(body), /Teams test/i);
});

test('stream mode validates the Teams route without network access', async () => {
  const result = await sendTeamsPost(state(), {
    test: true,
    config: {
      enabled: true,
      webhookUrl: '',
      streamMode: true,
      timeoutMs: 5000
    }
  });
  assert.equal(result.simulated, true);
  assert.equal(result.payload.type, 'message');
});

test('rejects an invalid or insecure webhook URL', async () => {
  await assert.rejects(
    () => sendTeamsPost(state(), {
      test: true,
      config: {
        enabled: true,
        webhookUrl: 'http://example.com/not-secure',
        streamMode: false,
        timeoutMs: 5000
      }
    }),
    /HTTPS/
  );
});
