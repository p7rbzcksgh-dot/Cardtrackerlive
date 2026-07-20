const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_MILESTONE_REMAINING,
  MILESTONES,
  parseMilestoneRemaining,
  resolveMilestoneSchedule,
  buildMilestones,
  normalizeMilestoneAlerts,
  updateMilestoneConfirmations,
  dueMilestones,
  dueMilestonesForChannel,
  resetMilestoneAlerts,
  publicMilestones
} = require('./milestones');

function readyState(counter = 999_500_000) {
  return {
    counter,
    alertSent: false,
    alertSending: false,
    alertLastAttemptAt: null,
    milestoneConfirmations: 0,
    milestoneAlerts: normalizeMilestoneAlerts({}),
    settings: { alertTarget: 1_000_000_000 }
  };
}

test('defines the eight countdown alerts plus the final one-billion alert', () => {
  assert.deepEqual(MILESTONES.map((milestone) => milestone.remaining), [10000000, 5000000, 2000000, 500000, 100000, 50000, 10000, 5000, 0]);
  assert.deepEqual(MILESTONES.map((milestone) => milestone.threshold), [990000000, 995000000, 998000000, 999500000, 999900000, 999950000, 999990000, 999995000, 1000000000]);
});

test('each milestone requires two confirmed readings', () => {
  const state = readyState();
  assert.equal(updateMilestoneConfirmations(state, 999500000, 'high'), true);
  assert.equal(dueMilestonesForChannel(state, 'email').length, 0);
  assert.equal(dueMilestonesForChannel(state, 'teams').length, 0);
  assert.equal(updateMilestoneConfirmations(state, 999500000, 'high'), true);
  assert.equal(dueMilestonesForChannel(state, 'email')[0].id, '500000-away');
  assert.equal(dueMilestonesForChannel(state, 'teams')[0].id, '500000-away');
});

test('email and Teams have separate permanent delivery locks', () => {
  const state = readyState();
  updateMilestoneConfirmations(state, 999500000, 'high');
  updateMilestoneConfirmations(state, 999500000, 'high');

  state.milestoneAlerts['500000-away'].emailSent = true;
  state.milestoneAlerts['500000-away'].emailSentAt = new Date().toISOString();

  assert.equal(dueMilestonesForChannel(state, 'email').some((item) => item.id === '500000-away'), false);
  assert.equal(dueMilestonesForChannel(state, 'teams').some((item) => item.id === '500000-away'), true);

  state.milestoneAlerts['500000-away'].teamsSent = true;
  state.milestoneAlerts['500000-away'].teamsSentAt = new Date().toISOString();
  assert.equal(dueMilestonesForChannel(state, 'teams').some((item) => item.id === '500000-away'), false);
});

test('legacy sent fields migrate as email delivery without marking Teams delivered', () => {
  const alerts = normalizeMilestoneAlerts({
    '500000-away': {
      sent: true,
      sentAt: '2026-07-14T20:00:00.000Z'
    }
  });
  assert.equal(alerts['500000-away'].emailSent, true);
  assert.equal(alerts['500000-away'].emailSentAt, '2026-07-14T20:00:00.000Z');
  assert.equal(alerts['500000-away'].teamsSent, false);
});

test('crossing several thresholds exposes every unsent milestone with the most urgent first', () => {
  const state = readyState(1_000_000_000);
  updateMilestoneConfirmations(state, 1_000_000_000, 'high');
  updateMilestoneConfirmations(state, 1_000_000_000, 'high');
  assert.deepEqual(dueMilestones(state).map((milestone) => milestone.id), [
    'one-billion',
    '5000-away',
    '10000-away',
    '50000-away',
    '100000-away',
    '500000-away',
    '2000000-away',
    '5000000-away',
    '10000000-away'
  ]);
});


test('existing milestone state gains the new 10M, 5M and 2M delivery locks without losing old locks', () => {
  const alerts = normalizeMilestoneAlerts({
    '500000-away': {
      emailSent: true,
      teamsSent: true
    }
  });

  assert.equal(alerts['10000000-away'].emailSent, false);
  assert.equal(alerts['5000000-away'].teamsSent, false);
  assert.equal(alerts['2000000-away'].confirmations, 0);
  assert.equal(alerts['500000-away'].emailSent, true);
  assert.equal(alerts['500000-away'].teamsSent, true);
});

test('low-confidence readings do not arm notifications', () => {
  const state = readyState();
  updateMilestoneConfirmations(state, 999500000, 'low');
  updateMilestoneConfirmations(state, 999500000, 'low');
  assert.equal(dueMilestonesForChannel(state, 'email').length, 0);
  assert.equal(dueMilestonesForChannel(state, 'teams').length, 0);
});

test('reset clears all email and Teams locks', () => {
  const state = readyState(1_000_000_000);
  state.milestoneAlerts['500000-away'].emailSent = true;
  state.milestoneAlerts['500000-away'].teamsSent = true;
  state.milestoneAlerts['one-billion'].emailSent = true;
  state.milestoneAlerts['one-billion'].teamsSent = true;
  state.milestoneAlerts = resetMilestoneAlerts();
  const milestones = publicMilestones(state);
  assert.equal(milestones.filter((milestone) => milestone.emailSent).length, 0);
  assert.equal(milestones.filter((milestone) => milestone.teamsSent).length, 0);
});


test('Railway milestone variable parses plain numbers and sorts them from largest to smallest', () => {
  assert.deepEqual(
    parseMilestoneRemaining('2000000, 10000000;5000000|5000000'),
    [10000000, 5000000, 2000000]
  );
});

test('Railway milestone variable accepts a JSON array', () => {
  assert.deepEqual(
    parseMilestoneRemaining('[10000000,5000000,2000000]'),
    [10000000, 5000000, 2000000]
  );
});

test('an invalid Railway milestone variable safely falls back to the default schedule', () => {
  assert.deepEqual(parseMilestoneRemaining('not-a-number'), [...DEFAULT_MILESTONE_REMAINING]);
});

test('dynamic milestone builder always includes the final one-billion milestone', () => {
  const custom = buildMilestones([2500000, 250000]);
  assert.deepEqual(custom.map((item) => item.remaining), [2500000, 250000, 0]);
  assert.equal(custom.at(-1).final, true);
  assert.equal(custom[0].threshold, 997500000);
});

test('delivery locks survive when a milestone is temporarily removed from Railway settings', () => {
  const alerts = normalizeMilestoneAlerts({
    '123456-away': {
      emailSent: true,
      teamsSent: true,
      emailSentAt: '2026-07-19T00:00:00.000Z'
    }
  });
  assert.equal(alerts['123456-away'].emailSent, true);
  assert.equal(alerts['123456-away'].teamsSent, true);
});


test('full replacement works without a Railway milestone variable', () => {
  const result = resolveMilestoneSchedule(undefined);
  assert.equal(result.source, 'built-in-default');
  assert.equal(result.warning, null);
  assert.deepEqual(result.values, [...DEFAULT_MILESTONE_REMAINING]);
});

test('human-formatted thousands separators fall back safely instead of creating tiny milestones', () => {
  const result = resolveMilestoneSchedule('10,000,000,5,000,000,2,000,000');
  assert.equal(result.source, 'built-in-default');
  assert.match(result.warning, /ignored/i);
  assert.deepEqual(result.values, [...DEFAULT_MILESTONE_REMAINING]);
});

test('valid Railway override reports its source and remains supported', () => {
  const result = resolveMilestoneSchedule('12000000,3000000,250000');
  assert.equal(result.source, 'railway-variable');
  assert.equal(result.warning, null);
  assert.deepEqual(result.values, [12000000, 3000000, 250000]);
});
