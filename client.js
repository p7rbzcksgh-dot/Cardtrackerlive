(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  let state = null;
  let socket = null;
  let reconnectTimer = null;
  let reconnectDelay = 1000;
  let settingsInitialized = false;
  let settingsDirty = false;
  let celebrationShown = false;
  let toastTimer = null;

  async function api(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });

    let payload = {};
    try { payload = await response.json(); } catch (_) { /* no JSON body */ }
    if (!response.ok) {
      if (response.status === 401 && !url.endsWith('/login')) showLogin();
      throw new Error(payload.error || `Request failed (${response.status})`);
    }
    return payload;
  }

  function showLogin() {
    socket?.close();
    $('#app').classList.add('hidden');
    $('#loginScreen').classList.remove('hidden');
    $('#passwordInput').focus();
  }

  function showApp() {
    $('#loginScreen').classList.add('hidden');
    $('#app').classList.remove('hidden');
  }

  function formatNumber(value) {
    return Number(value || 0).toLocaleString('en-CA');
  }

  function timeAgo(iso) {
    if (!iso) return 'Waiting';
    const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
    if (seconds < 3) return 'Just now';
    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return new Date(iso).toLocaleString('en-CA');
  }

  function statusLabel(status) {
    return ({
      connected: 'Connected',
      connecting: 'Connecting',
      reconnecting: 'Reconnecting',
      starting: 'Starting',
      disabled: 'Disabled'
    })[status] || 'Starting';
  }

  function frequencyLabel(milliseconds) {
    const value = Number(milliseconds || 250);
    if (value < 1000) return `Every ${value} ms`;
    const seconds = value / 1000;
    return `Every ${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)} second${seconds === 1 ? '' : 's'}`;
  }

  function watcherLabel(status) {
    return ({
      live: 'Live — instant DOM changes',
      discovering: 'Discovering counter',
      reinstalling: 'Reinstalling watcher',
      rediscovering: 'Rediscovering counter',
      'not-found': 'Counter element not found',
      error: 'Watcher error',
      crashed: 'Browser page crashed',
      disabled: 'Disabled',
      stopped: 'Stopped',
      starting: 'Starting'
    })[status] || String(status || 'Starting');
  }

  function scraperModeLabel(mode) {
    return ({
      'live-dom': 'Live DOM watcher',
      'fallback-scan': 'Fallback page scan',
      refreshing: 'Refreshing page',
      reconnecting: 'Reconnecting',
      disabled: 'Disabled',
      starting: 'Starting'
    })[mode] || String(mode || 'Starting');
  }

  function showToast(message, error = false) {
    const toast = $('#toast');
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.className = `toast${error ? ' error' : ''}`;
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 4200);
  }

  function setBusy(button, busy, label) {
    if (!button.dataset.originalLabel) button.dataset.originalLabel = button.textContent;
    button.disabled = busy;
    button.textContent = busy ? label : button.dataset.originalLabel;
  }

  function render() {
    if (!state) return;
    const target = Number(state.settings.alertTarget || 1000000000);
    const counter = Number(state.counter || 0);
    const percent = Math.min(100, Math.max(0, (counter / target) * 100));
    const remaining = Math.max(0, target - counter);

    $('#counter').textContent = formatNumber(counter);
    $('#progressFill').style.width = `${percent}%`;
    $('#progressPercent').textContent = `${percent.toFixed(4)}%`;
    $('#remaining').textContent = formatNumber(remaining);
    const diagnostics = state.scraperDiagnostics || {};
    $('#lastReading').textContent = timeAgo(state.lastSuccessAt);
    $('#lastChanged').textContent = timeAgo(state.lastChangedAt);
    $('#frequency').textContent = diagnostics.watcherStatus === 'live'
      ? `Instant changes + ${frequencyLabel(state.settings.checkIntervalMs).replace('Every ', '')} fallback`
      : frequencyLabel(state.settings.checkIntervalMs);
    $('#monitorStatus').textContent = statusLabel(state.monitorStatus);
    $('#statusDot').className = `status-dot ${state.monitorStatus || ''}`;
    const sentMilestones = Number(state.milestoneEmailsSent || 0);
    const totalMilestones = Number(state.milestoneEmailsTotal || 9);
    const teamsSent = Number(state.milestoneTeamsSent || 0);
    const teamsTotal = Number(state.milestoneTeamsTotal || 9);
    const anySending = state.milestoneEmailSending || state.milestoneTeamsSending;
    $('#alertStatus').textContent = anySending
      ? 'Delivering…'
      : `Email ${sentMilestones}/${totalMilestones} · Teams ${teamsSent}/${teamsTotal}`;
    $('#milestoneSummary').textContent = `E ${sentMilestones}/${totalMilestones} · T ${teamsSent}/${teamsTotal}`;
    $('#recipientCount').textContent = `${state.enabledRecipientCount} ready`;
    $('#checksToday').textContent = formatNumber(state.checksToday);
    $('#source').textContent = state.source || 'Waiting for first reading';
    $('#scraperMode').textContent = scraperModeLabel(diagnostics.mode);
    $('#watcherStatus').textContent = watcherLabel(diagnostics.watcherStatus);
    $('#watcherStatus').style.color = diagnostics.watcherStatus === 'live' ? 'var(--green)' : 'var(--yellow)';
    $('#watchedElement').textContent = diagnostics.elementDescriptor || 'Waiting for discovery';
    $('#currentDomValue').textContent = diagnostics.currentDomValue === null || diagnostics.currentDomValue === undefined
      ? 'Waiting'
      : formatNumber(diagnostics.currentDomValue);
    $('#lastDomRead').textContent = timeAgo(diagnostics.lastDomReadAt);
    $('#lastDomChange').textContent = timeAgo(diagnostics.lastDomChangeAt);
    $('#lastPageRefresh').textContent = timeAgo(diagnostics.lastPageRefreshAt);
    $('#browserState').textContent = `${diagnostics.browserConnected ? 'Browser online' : 'Browser offline'} · ${diagnostics.pageConnected ? 'Page online' : 'Page offline'}`;
    $('#browserState').style.color = diagnostics.browserConnected && diagnostics.pageConnected ? 'var(--green)' : 'var(--yellow)';
    $('#diagnosticPageUrl').textContent = diagnostics.pageUrl || state.settings.targetUrl || 'https://tcgmachines.com/product';
    $('#watcherReadCount').textContent = formatNumber(diagnostics.watcherReads || 0);
    $('#smtpStatus').textContent = state.smtpConfigured ? 'Configured' : 'Not configured';
    $('#smtpStatus').style.color = state.smtpConfigured ? 'var(--green)' : 'var(--yellow)';
    const teamsLabel = state.teamsConfigured
      ? 'Configured'
      : state.teamsEnabled
        ? 'URL missing or invalid'
        : 'Not configured';
    $('#teamsStatus').textContent = teamsLabel;
    $('#teamsStatus').style.color = state.teamsConfigured ? 'var(--green)' : 'var(--yellow)';
    $('#teamsStatusSecondary').textContent = teamsLabel;
    $('#teamsStatusSecondary').style.color = state.teamsConfigured ? 'var(--green)' : 'var(--yellow)';
    $('#teamsDeliveryCount').textContent = `${Number(state.milestoneTeamsSent || 0)} of ${Number(state.milestoneTeamsTotal || 9)}`;
    $('#lastError').textContent = state.lastError || '';

    if (!settingsInitialized || (!settingsDirty && !document.activeElement?.closest('.settings-panel'))) {
      $('#targetUrl').value = state.settings.targetUrl || '';
      $('#counterLabelInput').value = state.settings.counterLabel || '';
      $('#counterSelector').value = state.settings.counterSelector || '';
      $('#checkIntervalMs').value = String(state.settings.checkIntervalMs || 250);
      $('#pageReloadSeconds').value = String(state.settings.pageReloadSeconds || 60);
      $('#emailSubject').value = state.settings.emailSubject || '';
      $('#emailBody').value = state.settings.emailBody || '';
      settingsInitialized = true;
      settingsDirty = false;
    }

    renderRecipients();
    renderMilestones();

    if (state.alertSent && !celebrationShown) {
      celebrationShown = true;
      showCelebration();
    }
  }

  function deliveryText(milestone, channel) {
    const isEmail = channel === 'email';
    const configured = isEmail
      ? state.smtpConfigured && state.enabledRecipientCount > 0
      : state.teamsConfigured && (milestone.final ? state.teamsNotifyFinal : state.teamsNotifyCountdown);
    const sent = isEmail ? milestone.emailSent : milestone.teamsSent;
    const sentAt = isEmail ? milestone.emailSentAt : milestone.teamsSentAt;
    const sending = isEmail ? milestone.emailSending : milestone.teamsSending;
    const lastError = isEmail ? milestone.emailLastError : milestone.teamsLastError;
    const label = isEmail ? 'Email' : 'Teams';

    if (!configured) return `${label}: not configured`;
    if (sent) return `${label}: sent ${timeAgo(sentAt)}`;
    if (sending) return `${label}: sending…`;
    if (lastError) return `${label}: retry pending`;
    if (milestone.reached) return `${label}: armed`;
    return `${label}: waiting`;
  }

  function renderMilestones() {
    const list = $('#milestoneList');
    list.replaceChildren();

    const milestones = Array.isArray(state.milestones) ? state.milestones : [];
    for (const milestone of milestones) {
      const emailActive = state.smtpConfigured && state.enabledRecipientCount > 0;
      const teamsActive = state.teamsConfigured &&
        (milestone.final ? state.teamsNotifyFinal : state.teamsNotifyCountdown);
      const hasActiveChannel = emailActive || teamsActive;
      const delivered = hasActiveChannel &&
        (!emailActive || milestone.emailSent) &&
        (!teamsActive || milestone.teamsSent);
      const sending = milestone.emailSending || milestone.teamsSending;

      const row = document.createElement('div');
      row.className = `milestone-row${delivered ? ' sent' : sending ? ' sending' : milestone.reached ? ' reached' : ''}`;

      const marker = document.createElement('span');
      marker.className = 'milestone-marker';
      marker.textContent = delivered ? '✓' : sending ? '…' : milestone.reached ? '!' : '○';
      marker.setAttribute('aria-hidden', 'true');

      const copy = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = milestone.final
        ? '1,000,000,000 cards'
        : `${formatNumber(milestone.remaining)} cards remaining`;

      const detail = document.createElement('span');
      detail.textContent = milestone.reached
        ? `${deliveryText(milestone, 'email')} • ${deliveryText(milestone, 'teams')}`
        : `Triggers at ${formatNumber(milestone.threshold)}`;

      copy.append(title, detail);
      row.append(marker, copy);
      list.append(row);
    }
  }

  function renderRecipients() {
    const list = $('#recipientList');
    list.replaceChildren();

    if (!state.recipients.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No recipients yet. Add the first email address above.';
      list.append(empty);
      return;
    }

    for (const recipient of state.recipients) {
      const row = document.createElement('div');
      row.className = 'recipient';

      const email = document.createElement('div');
      email.className = 'recipient-email';
      email.textContent = recipient.email;
      email.title = recipient.email;

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'toggle-label';
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = recipient.enabled;
      toggle.setAttribute('aria-label', `Enable alerts for ${recipient.email}`);
      toggle.addEventListener('change', async () => {
        toggle.disabled = true;
        try {
          state = await api(`/api/recipients/${encodeURIComponent(recipient.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ enabled: toggle.checked })
          });
          render();
        } catch (error) {
          toggle.checked = !toggle.checked;
          showToast(error.message, true);
        } finally {
          toggle.disabled = false;
        }
      });
      toggleLabel.append(toggle, document.createTextNode('Enabled'));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove-button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Remove ${recipient.email}`);
      remove.addEventListener('click', async () => {
        if (!window.confirm(`Remove ${recipient.email} from the alert list?`)) return;
        remove.disabled = true;
        try {
          state = await api(`/api/recipients/${encodeURIComponent(recipient.id)}`, { method: 'DELETE' });
          render();
          showToast('Email removed.');
        } catch (error) {
          showToast(error.message, true);
          remove.disabled = false;
        }
      });

      row.append(email, toggleLabel, remove);
      list.append(row);
    }
  }

  function connectSocket() {
    clearTimeout(reconnectTimer);
    socket?.close();
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(`${protocol}//${location.host}/ws`);

    socket.addEventListener('open', () => {
      reconnectDelay = 1000;
    });

    socket.addEventListener('message', (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.type === 'state') {
          state = message.payload;
          render();
        } else if (message.type === 'celebration') {
          showCelebration();
        }
      } catch (_) {
        // Ignore malformed messages.
      }
    });

    socket.addEventListener('close', () => {
      if ($('#app').classList.contains('hidden')) return;
      $('#monitorStatus').textContent = 'Dashboard reconnecting';
      $('#statusDot').className = 'status-dot reconnecting';
      reconnectTimer = setTimeout(connectSocket, reconnectDelay);
      reconnectDelay = Math.min(15000, reconnectDelay * 1.7);
    });
  }

  function showCelebration() {
    $('#celebration').classList.remove('hidden');
    const final = state?.milestones?.find((milestone) => milestone.final);
    const emailDone = Boolean(final?.emailSent);
    const teamsDone = Boolean(final?.teamsSent);
    $('#celebrationDelivery').textContent = emailDone && teamsDone
      ? 'Email and Microsoft Teams notifications have been sent.'
      : emailDone
        ? 'The final email has been sent. Microsoft Teams delivery is pending or disabled.'
        : teamsDone
          ? 'The Microsoft Teams announcement has been posted. Email delivery is pending or disabled.'
          : 'The milestone has been reached. Notification delivery is pending.';

    for (let index = 0; index < 90; index += 1) {
      const piece = document.createElement('div');
      piece.className = 'confetti';
      piece.style.left = `${Math.random() * 100}vw`;
      piece.style.background = index % 3 === 0 ? '#f47a20' : index % 3 === 1 ? '#7cdd72' : '#f8f8f5';
      piece.style.setProperty('--drift', `${(Math.random() - 0.5) * 260}px`);
      piece.style.animationDuration = `${2.7 + Math.random() * 2.3}s`;
      piece.style.animationDelay = `${Math.random() * 0.8}s`;
      document.body.append(piece);
      setTimeout(() => piece.remove(), 6000);
    }
  }

  async function initialize() {
    const session = await api('/api/session');
    if (!session.authenticated) {
      showLogin();
      return;
    }
    showApp();
    state = await api('/api/state');
    render();
    connectSocket();
  }

  $('#loginButton').addEventListener('click', async () => {
    const button = $('#loginButton');
    $('#loginError').textContent = '';
    setBusy(button, true, 'Entering…');
    try {
      await api('/api/login', {
        method: 'POST',
        body: JSON.stringify({ password: $('#passwordInput').value })
      });
      $('#passwordInput').value = '';
      showApp();
      state = await api('/api/state');
      render();
      connectSocket();
    } catch (error) {
      $('#loginError').textContent = error.message;
    } finally {
      setBusy(button, false);
    }
  });

  $('#passwordInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $('#loginButton').click();
  });

  $('#logoutButton').addEventListener('click', async () => {
    try { await api('/api/logout', { method: 'POST' }); } finally { location.reload(); }
  });

  $('#addEmail').addEventListener('click', async () => {
    const input = $('#newEmail');
    const email = input.value.trim().toLowerCase();
    const button = $('#addEmail');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showToast('Enter a valid email address.', true);
      input.focus();
      return;
    }

    setBusy(button, true, 'Adding…');
    try {
      state = await api('/api/recipients', {
        method: 'POST',
        body: JSON.stringify({ email })
      });
      input.value = '';
      render();
      showToast('Email added to the alert list.');
    } catch (error) {
      showToast(error.message, true);
    } finally {
      setBusy(button, false);
    }
  });

  $('#newEmail').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $('#addEmail').click();
  });

  $('#testEmail').addEventListener('click', async () => {
    const button = $('#testEmail');
    setBusy(button, true, 'Sending…');
    try {
      const result = await api('/api/test-email', { method: 'POST' });
      showToast(`Test email sent to ${result.recipientCount} recipient${result.recipientCount === 1 ? '' : 's'}.`);
    } catch (error) {
      showToast(error.message, true);
    } finally {
      setBusy(button, false);
    }
  });

  $('#testTeams').addEventListener('click', async () => {
    const button = $('#testTeams');
    setBusy(button, true, 'Posting…');
    try {
      await api('/api/test-teams', { method: 'POST' });
      showToast('Test message posted to Microsoft Teams.');
    } catch (error) {
      showToast(error.message, true);
    } finally {
      setBusy(button, false);
    }
  });

  $('#checkNow').addEventListener('click', async () => {
    const button = $('#checkNow');
    setBusy(button, true, 'Checking…');
    try {
      await api('/api/check', { method: 'POST' });
      showToast('Live page refresh and counter rediscovery started.');
    } catch (error) {
      showToast(error.message, true);
    } finally {
      setTimeout(() => setBusy(button, false), 800);
    }
  });

  document.querySelectorAll('.settings-panel input, .settings-panel textarea, .settings-panel select').forEach((control) => {
    control.addEventListener('input', () => { settingsDirty = true; });
    control.addEventListener('change', () => { settingsDirty = true; });
  });

  $('#saveSettings').addEventListener('click', async () => {
    const button = $('#saveSettings');
    setBusy(button, true, 'Saving…');
    try {
      state = await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          targetUrl: $('#targetUrl').value,
          counterLabel: $('#counterLabelInput').value,
          counterSelector: $('#counterSelector').value,
          checkIntervalMs: Number($('#checkIntervalMs').value),
          pageReloadSeconds: Number($('#pageReloadSeconds').value),
          emailSubject: $('#emailSubject').value,
          emailBody: $('#emailBody').value
        })
      });
      settingsDirty = false;
      render();
      showToast('Monitor settings saved.');
    } catch (error) {
      showToast(error.message, true);
    } finally {
      setBusy(button, false);
    }
  });

  $('#resetAlert').addEventListener('click', async () => {
    if (!window.confirm('Reset all email and Microsoft Teams milestone locks? This allows every countdown and final notification to send again.')) return;
    const button = $('#resetAlert');
    setBusy(button, true, 'Resetting…');
    try {
      state = await api('/api/reset-alert', { method: 'POST' });
      celebrationShown = false;
      render();
      showToast('All email and Microsoft Teams milestone locks reset.');
    } catch (error) {
      showToast(error.message, true);
    } finally {
      setBusy(button, false);
    }
  });

  $('#closeCelebration').addEventListener('click', () => {
    $('#celebration').classList.add('hidden');
  });

  setInterval(() => {
    if (!state) return;
    $('#lastReading').textContent = timeAgo(state.lastSuccessAt);
    $('#lastChanged').textContent = timeAgo(state.lastChangedAt);
  }, 1000);

  initialize().catch((error) => {
    $('#loginError').textContent = error.message;
    showLogin();
  });
})();
