const nodemailer = require('nodemailer');
const { TARGET, MILESTONES } = require('./milestones');

function streamModeEnabled() {
  return String(process.env.MAIL_STREAM_MODE || 'false').toLowerCase() === 'true';
}

function smtpConfigured() {
  return streamModeEnabled() || Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function createTransport() {
  if (streamModeEnabled()) {
    return nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
  }

  if (!smtpConfigured()) {
    throw new Error('Email is not configured. Add SMTP_HOST, SMTP_USER and SMTP_PASS to the Railway variables.');
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    },
    pool: true,
    maxConnections: 2,
    maxMessages: 100,
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 30000
  });
}

function enabledRecipients(state) {
  return state.recipients
    .filter((recipient) => recipient.enabled && recipient.email)
    .map((recipient) => recipient.email);
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-CA');
}

function nextMilestoneText(milestone) {
  const index = MILESTONES.findIndex((item) => item.id === milestone?.id);
  const next = index >= 0 ? MILESTONES[index + 1] : null;

  if (!next || next.final) {
    return `${formatNumber(TARGET)} cards`;
  }

  return `${formatNumber(next.remaining)} cards remaining`;
}

function milestoneContent(state, milestone, test) {
  const current = Number(state.counter || 0);
  const remaining = Math.max(0, TARGET - current);

  if (test) {
    return {
      subject: `[TEST] ${state.settings.emailSubject}`,
      heading: 'Milestone email test',
      kicker: 'TCG Machines alert system',
      paragraphs: [
        'This test confirms that every enabled address can receive the countdown and final one-billion notifications.',
        'No milestone locks were changed.'
      ],
      statusLabel: 'Current verified Cards PhyzBatched',
      statusValue: formatNumber(current),
      footer: 'This is only a test message.'
    };
  }

  if (milestone?.final) {
    return {
      subject: state.settings.emailSubject,
      heading: '1 BILLION CARDS!',
      kicker: 'Milestone complete',
      paragraphs: String(state.settings.emailBody || '').split('\n').filter(Boolean),
      statusLabel: 'Verified Cards PhyzBatched',
      statusValue: formatNumber(current),
      footer: 'The final milestone alert has been sent once to every enabled recipient.'
    };
  }

  const milestoneRemaining = Number(milestone?.remaining || remaining);
  return {
    subject: `TCG Machines is only ${formatNumber(milestoneRemaining)} cards from 1 BILLION!`,
    heading: `${formatNumber(milestoneRemaining)} CARDS TO GO`,
    kicker: 'One-billion countdown',
    paragraphs: [
      `TCG Machines is now only ${formatNumber(milestoneRemaining)} Cards PhyzBatched away from one billion.`,
      'The live product-page counter has confirmed this countdown milestone twice.'
    ],
    statusLabel: 'Current verified total',
    statusValue: formatNumber(current),
    footer: `Next target: ${nextMilestoneText(milestone)}.`
  };
}

function buildHtml(state, { test = false, milestone = null } = {}) {
  const content = milestoneContent(state, milestone, test);
  const body = content.paragraphs.map((line) =>
    `<p style="margin:0 0 12px">${escapeHtml(line)}</p>`
  ).join('');

  return `
    <div style="background:#0a0c0d;padding:28px;font-family:Arial,sans-serif;color:#f7f7f5">
      <div style="max-width:620px;margin:0 auto;border:1px solid #303438;border-radius:18px;overflow:hidden;background:#111416">
        <div style="padding:22px 26px;border-bottom:4px solid #f47a20">
          <div style="font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#f47a20;font-weight:700">${escapeHtml(content.kicker)}</div>
          <h1 style="font-size:30px;margin:8px 0 0;color:#fff">${escapeHtml(content.heading)}</h1>
        </div>
        <div style="padding:26px">
          ${body}
          <div style="margin:24px 0;padding:18px;border-radius:14px;background:#1a1e21;text-align:center">
            <div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#a8ada8">${escapeHtml(content.statusLabel)}</div>
            <div style="font-size:34px;font-weight:800;color:#fff;margin-top:6px">${escapeHtml(content.statusValue)}</div>
          </div>
          <p style="margin:0;color:#a8ada8;font-size:13px">Verified at ${escapeHtml(new Date().toLocaleString('en-CA'))}.</p>
          <p style="margin:10px 0 0;color:${test ? '#f0c54c' : '#7cdd72'};font-size:13px">${escapeHtml(content.footer)}</p>
        </div>
      </div>
    </div>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

async function sendAnnouncement(state, { test = false, milestone = null, transport = null } = {}) {
  const recipients = enabledRecipients(state);
  if (!recipients.length) throw new Error('There are no enabled email recipients.');

  const mailer = transport || createTransport();
  const content = milestoneContent(state, milestone, test);
  const currentTotal = formatNumber(state.counter);
  const text = [
    content.heading,
    '',
    ...content.paragraphs,
    '',
    `${content.statusLabel}: ${currentTotal}`,
    `Verified at: ${new Date().toLocaleString('en-CA')}`,
    '',
    content.footer
  ].join('\n');

  const from = process.env.MAIL_FROM || process.env.SMTP_USER || 'TCG Machines Monitor <monitor@localhost>';
  const to = process.env.SMTP_USER || from;
  const info = await mailer.sendMail({
    from,
    to,
    bcc: recipients,
    subject: content.subject,
    text,
    html: buildHtml(state, { test, milestone })
  });

  return {
    messageId: info.messageId || null,
    recipientCount: recipients.length,
    generatedMessage: info.message || null,
    subject: content.subject
  };
}

module.exports = {
  smtpConfigured,
  createTransport,
  enabledRecipients,
  milestoneContent,
  buildHtml,
  sendAnnouncement
};
