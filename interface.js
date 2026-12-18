// Presentation and keyboard behavior; learning state stays in the practice flow.
(() => {
  const $ = selector => document.querySelector(selector);
  const welcome = $('#welcome-guide');
  const paths = {
    today: '<path d="m3 10 7.6-6.3a2.2 2.2 0 0 1 2.8 0L21 10M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/><path d="M9 21v-6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6"/>',
    journey: '<path d="M6 18h9a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h7"/><circle cx="5" cy="18" r="2.5" fill="currentColor" stroke="none"/><circle cx="18" cy="4" r="2.5"/><circle cx="12" cy="10" r="1.5" fill="currentColor" stroke="none"/>',
    skills: '<path d="M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2Z"/><path d="M12 6c-4 4 4 5 4 8 0 3-7 3-4 7"/>',
    profile: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20v-1a7 7 0 0 1 14 0v1c-4 1-10 1-14 0Z"/>',
    Listening: '<path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="12" width="4" height="8" rx="2"/><rect x="17" y="12" width="4" height="8" rx="2"/>',
    Reading: '<path d="M12 5v16M12 5C8 2 3 3 3 3v16s5-1 9 2c4-3 9-2 9-2V3s-5-1-9 2Z"/>',
    Writing: '<path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14v6Z"/>',
    Speaking: '<rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>'
  };
  const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
  document.querySelectorAll('.nav-item').forEach(button => { button.querySelector('span').innerHTML = icon(button.dataset.nav); });
  document.querySelectorAll('.skill-card').forEach(button => { button.querySelector('.skill-icon').innerHTML = icon(button.dataset.skill); });
  $('.round-arrow').setAttribute('aria-label', 'Start a random skill warm-up');
  $('#close-practice').setAttribute('aria-label', 'Pause practice and go back');
  $('#close-edit').setAttribute('aria-label', 'Close profile editor');
  $('#answer-result').setAttribute('role', 'status');
  $('#answer-result').setAttribute('aria-live', 'polite');
  $('.lesson-progress').setAttribute('role', 'progressbar');
  $('.lesson-progress').setAttribute('aria-label', 'Exercises completed in this session');
  $('.lesson-progress').setAttribute('aria-valuemin', '0');
  $('.lesson-progress').setAttribute('aria-valuemax', '100');

  const resumeContext = $('#resume-context');
  const resumeTitle = $('#resume-title');
  const resumeHint = $('#resume-hint');
  const todayPractice = $('#today [data-action="practice"]');
  const keyboardHint = document.createElement('p');
  keyboardHint.className = 'keyboard-hint';
  keyboardHint.textContent = '1–4 to choose an answer · Esc to pause';
  $('#answer-options').after(keyboardHint);
  const footer = document.createElement('div');
  footer.className = 'practice-actions';
  $('#check-answer').before(footer);
  footer.append($('#check-answer'));
  const rules = document.createElement('details');
  rules.className = 'practice-rules';
  const summary = document.createElement('summary');
  summary.textContent = 'How tier progress works';
  rules.append(summary, $('.practice-note'));
  footer.after(rules);

  const renderBeforePolish = render;
  const canResume = saved => saved && skills.some(([name]) => name === saved.skill) &&
    tierUnlocked(saved.tier) &&
    (st.sessionCompletedAt?.[`${saved.skill}:${saved.tier}`] || 0) < (saved.updatedAt || 1);
  const resumeTarget = () => {
    const saved = Object.values(st.practiceSessions || {}).filter(canResume)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    return saved || (canResume(st.practiceSession) ? st.practiceSession : null);
  };
  document.querySelectorAll('[data-action="practice"]').forEach(button => button.addEventListener('click', event => {
    event.stopImmediatePropagation();
    const saved = resumeTarget();
    if (button === todayPractice && !saved) {
      const firstSkill = $('#today .practice-skills [data-skill]');
      firstSkill.focus({ preventScroll: true });
      const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      firstSkill.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'instant' : 'smooth' });
      return;
    }
    if (button === todayPractice && !welcome.hidden) {
      st.onboardingSeen = true;
      save();
      welcome.hidden = true;
    }
    openPractice(saved?.skill || 'Listening', saved || null);
  }, true));
  render = () => {
    renderBeforePolish();
    welcome.hidden = !window.__lpCloudUser || !!st.onboardingSeen || (Number(st.exercisesCompleted) || 0) > 0;
    document.body.classList.toggle('dark', !!st.profile.dark);
    const saved = resumeTarget();
    resumeContext.hidden = !saved;
    resumeTitle.textContent = saved?.skill || 'Start your practice';
    resumeHint.textContent = 'Choose Listening, Reading, Writing, or Speaking.';
    todayPractice.textContent = 'Choose a skill →';
    if (saved) {
      const tier = missedTierFor(saved.skill, currentTier()) || saved.tier;
      const review = tier === saved.tier ? saved.phase === 'review' : tier < tierFromCorrectCount();
      const count = 100;
      const exercise = tier === saved.tier ? Math.max(0, Number(saved.i) || 0) + 1 : 1;
      const position = count ? `Exercise ${Math.min(exercise, count)} of ${count}` : `Exercise ${exercise}`;
      resumeHint.textContent = `Tier ${tier} · ${review ? 'Missed questions' : position}`;
      todayPractice.textContent = `Continue ${saved.skill}${review ? ' review' : ''} →`;
    }
    const dailyCount = Math.min(10, Math.max(0, Number(st.today) || 0));
    $('#goal-percent').textContent = `${dailyCount * 10}%`;
    $('#goal-hint').textContent = dailyCount === 10 ? 'Daily goal complete' : `${10 - dailyCount} more exercise${dailyCount === 9 ? '' : 's'} to keep your streak`;
    document.querySelectorAll('#today .skill-card').forEach(button => {
      const skill = button.dataset.skill;
      const current = currentTier();
      const missed = missedTierFor(skill, current);
      const sessions = Object.values(st.practiceSessions || {}).filter(item => item.skill === skill);
      const saved = sessions.find(item => item.tier === (missed || current)) ||
        sessions.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
      const tier = missed || (saved && tierUnlocked(saved.tier) ? saved.tier : current);
      const correct = Math.min(100, Math.max(0, Number(st.correctBySkillTier?.[skill]?.[tier - 1]) || 0));
      button.querySelector('.skill-count').textContent = `Tier ${tier} · ${correct}/100 correct`;
      button.querySelector('.skill-progress').value = correct;
    });
    const dark = document.body.classList.contains('dark');
    $('#theme-switch').setAttribute('role', 'switch');
    $('#theme-switch').setAttribute('aria-checked', String(dark));
    $('#profile-theme-state').textContent = dark ? 'Dark mode' : 'Light mode';
    $('#theme-toggle').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    $('#profile-menu-toggle').textContent = st.profile.emoji || '🌱';
  };
  new MutationObserver(() => {
    const dark = document.body.classList.contains('dark');
    $('#theme-switch').setAttribute('aria-checked', String(dark));
    $('#profile-theme-state').textContent = dark ? 'Dark mode' : 'Light mode';
    $('#theme-toggle').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  const drawBeforePolish = draw;
  let lastQuestion = '';
  draw = () => {
    drawBeforePolish();
    const question = P.queue[P.i];
    if (!question) return;
    const questionKey = `${P.skill}:${P.tier}:${P.i}:${P.phase}`;
    if (lastQuestion !== questionKey) {
      $('.practice-dialog').scrollTop = 0;
      $('#question-text').tabIndex = -1;
      if ($('#practice-modal').classList.contains('open') && $('.shell').inert) $('#question-text').focus({ preventScroll: true });
    }
    lastQuestion = questionKey;
    document.querySelectorAll('.answer-option').forEach((option, i) => {
      option.disabled = !!P.checked;
      option.setAttribute('aria-pressed', String(P.selected === question.o[i]));
      option.classList.toggle('is-correct', !!P.checked && question.o[i] === question.a);
      option.classList.toggle('is-incorrect', !!P.checked && question.o[i] === P.selected && P.selected !== question.a);
    });
    keyboardHint.hidden = P.checked || $('#answer-options').style.display === 'none';
    keyboardHint.textContent = `1–${Math.min(9, question.o.length)} to choose an answer · Esc to pause`;
    if (P.phase !== 'review') $('#practice-lesson').textContent = `Lesson ${P.i + 1} · Tier ${P.tier}`;
    $('.lesson-progress').setAttribute('aria-valuenow', String(parseFloat($('#lesson-progress-bar').style.width) || 0));
    $('#toggle-transcript').textContent = 'Show transcript';
    $('#toggle-transcript').setAttribute('aria-expanded', 'false');
    if (P.checked) {
      const result = P.selected === question.a
        ? (P.skill === 'Speaking' ? 'Correct! Now practice saying the model answer aloud.' : 'Correct — nicely done. Continue when you’re ready.')
        : 'Not quite. The correct answer is highlighted above. You’ll review this question at the end of the tier.';
      $('#answer-result').textContent = `${result} ${explainAnswer(question)}`;
    }
  };
  $('#toggle-transcript').addEventListener('click', event => {
    event.stopImmediatePropagation();
    const visible = $('.question-card').classList.toggle('show-transcript');
    event.currentTarget.textContent = visible ? 'Hide transcript' : 'Show transcript';
    event.currentTarget.setAttribute('aria-expanded', String(visible));
  }, true);
  $('#toggle-transcript').setAttribute('aria-controls', 'question-transcript');

  const originalGo = go;
  go = (id, fromHistory = false) => {
    if (!document.querySelector(`.view[id="${CSS.escape(id)}"]`)) return;
    originalGo(id);
    document.querySelectorAll('.nav-item').forEach(button => {
      const active = button.dataset.nav === id || (id === 'momentum' && button.dataset.nav === 'today');
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    if (!fromHistory && location.hash !== `#${id}`) history.pushState(null, '', `#${id}`);
    const heading = document.querySelector('.view.active h1');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  };
  window.addEventListener('popstate', () => go(location.hash.slice(1) || 'today', true));
  $('.topbar .brand').addEventListener('click', event => { event.preventDefault(); go('today'); });

  // Keep focus in an open dialog, return it to the opener, and stop background scroll.
  const panels = [$('#practice-modal'), $('#edit-modal')];
  panels.forEach(panel => {
    const dialog = panel.firstElementChild;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', panel.id === 'practice-modal' ? 'Skill practice' : 'Edit profile');
    dialog.tabIndex = -1;
    let wasOpen = false, opener;
    const syncPanel = () => {
      const open = panel.classList.contains('open');
      if (open === wasOpen) return;
      wasOpen = open;
      if (open) opener = document.activeElement;
      panel.setAttribute('aria-hidden', String(!open));
      const anyOpen = panels.some(item => item.classList.contains('open'));
      $('.shell').inert = anyOpen;
      document.body.classList.toggle('dialog-open', anyOpen);
      if (open) {
        (panel.id === 'edit-modal' ? $('#profile-name') : dialog).focus({ preventScroll: true });
      } else {
        if (panel.id === 'practice-modal') { window.speechSynthesis?.cancel(); clearSpeakingCapture(); }
        if (opener?.isConnected) opener.focus({ preventScroll: true });
        render();
      }
    };
    new MutationObserver(syncPanel).observe(panel, { attributes: true, attributeFilter: ['class'] });
    syncPanel();
  });
  document.addEventListener('keydown', event => {
    const panel = panels.find(item => item.classList.contains('open'));
    if (!panel) {
      if (event.key === 'Escape' && $('#profile-popout').classList.contains('open')) {
        $('#profile-menu-toggle').click();
        $('#profile-menu-toggle').focus();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      $(panel.id === 'practice-modal' ? '#close-practice' : '#close-edit').click();
      return;
    }
    const editing = event.target.closest('input,textarea,select,[contenteditable="true"]');
    if (panel.id === 'practice-modal' && !editing && !event.ctrlKey && !event.metaKey && !event.altKey && /^[1-9]$/.test(event.key)) {
      const option = document.querySelectorAll('.answer-option')[Number(event.key) - 1];
      if (option && !option.disabled && option.getClientRects().length) {
        event.preventDefault();
        option.click();
        document.querySelector('.answer-option.selected')?.focus();
      }
    }
    if (event.key !== 'Tab') return;
    const focusable = [...panel.querySelectorAll('button:not(:disabled),input,textarea,summary,a[href],[tabindex="0"],audio[controls]')].filter(el => el.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.firstElementChild)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  render();
  go(location.hash.slice(1) || 'today', true);
  if ($('#practice-modal').classList.contains('open')) draw();
})();
