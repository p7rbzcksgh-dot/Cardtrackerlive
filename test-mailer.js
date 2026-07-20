const test = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const { sendAnnouncement } = require('./mailer');
const { MILESTONES } = require('./milestones');

function state(counter = 999_500_000) {
  return {
    counter,
    recipients: [{ email: 'team@tcgmachines.com', enabled: true }],
    settings: {
      emailSubject: 'TCG Machines has PhyzBatched 1 BILLION cards!',
      emailBody: 'We did it.'
    }
  };
}

function transport() {
  return nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
}

test('builds a 500,000-cards-away email for every enabled recipient', async () => {
  const result = await sendAnnouncement(state(), {
    milestone: MILESTONES.find((milestone) => milestone.id === '500000-away'),
    transport: transport()
  });
  const content = result.generatedMessage.toString('utf8');
  assert.equal(result.recipientCount, 1);
  assert.match(content, /500,000 cards from 1 BILLION/i);
  assert.match(content, /999,500,000/);
});


test('builds a 10,000,000-cards-away email and points to the 5,000,000 milestone next', async () => {
  const result = await sendAnnouncement(state(990_000_000), {
    milestone: MILESTONES.find((milestone) => milestone.id === '10000000-away'),
    transport: transport()
  });
  const content = result.generatedMessage.toString('utf8');
  assert.match(content, /10,000,000 cards from 1 BILLION/i);
  assert.match(content, /990,000,000/);
  assert.match(content, /Next target: 5,000,000 cards remaining/i);
});

test('builds the final one-billion email from the editable final template', async () => {
  const result = await sendAnnouncement(state(1_000_000_000), {
    milestone: MILESTONES.find((milestone) => milestone.final),
    transport: transport()
  });
  const content = result.generatedMessage.toString('utf8');
  assert.equal(result.recipientCount, 1);
  assert.match(content, /1 BILLION cards/i);
  assert.match(content, /We did it/i);
  assert.match(content, /1,000,000,000/);
});

test('test email does not require a milestone and identifies itself as a test', async () => {
  const result = await sendAnnouncement(state(), { test: true, transport: transport() });
  assert.match(result.generatedMessage.toString('utf8'), /Milestone email test/i);
});

test('refuses to send with no enabled recipients', async () => {
  const disabled = state();
  disabled.recipients[0].enabled = false;
  await assert.rejects(() => sendAnnouncement(disabled, {
    milestone: MILESTONES[0],
    transport: transport()
  }), /no enabled email recipients/i);
});
