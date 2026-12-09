// Small, progressive enhancements layered over the existing practice flow.
let writingSaveTimer;
const originalPracticeDraw = draw;
const originalDashboardRender = render;
const originalPracticeOpen = openPractice;
const originalShowSpeakingOptions = showSpeakingOptions;

showSpeakingOptions = message => {
  if (message.startsWith('Recording is not available')) message = 'Recording is unavailable here. Say the model answer aloud and compare the sounds and stress.';
  originalShowSpeakingOptions(message);
  if (speakingUrl) {
    document.querySelector('#start-speaking').style.display = '';
    document.querySelector('#start-speaking').textContent = 'Record again';
  }
  savePracticeSession(true);
};

function explainAnswer(question) {
  if (question.explanation) return `Why: ${question.explanation}`;
  if (question.s === 'Reading' || question.s === 'Listening') {
    const source = question.s === 'Listening' ? question.transcript || question.audio || ''
      : question.p.match(/Passage:\s*"([\s\S]*?)"\s*\n/)?.[1] || '';
    const terms = (question.a.toLowerCase().match(/[a-z]{4,}/g) || [])
      .filter(word => !['that', 'this', 'with', 'from', 'they', 'their', 'there', 'would', 'could', 'should', 'about', 'because'].includes(word));
    const sentences = source.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]?/g) || [];
    const ranked = sentences.map(sentence => ({ sentence: sentence.trim(), matches: terms.filter(word => sentence.toLowerCase().includes(word)).length }))
      .sort((a, b) => b.matches - a.matches)[0];
    if (ranked?.matches) return `Why: ${question.s === 'Listening' ? 'The speaker says' : 'The passage says'} “${ranked.sentence.slice(0, 210)}”`;
    return `Why: This option matches the ${question.s === 'Listening' ? 'speaker’s' : 'passage’s'} key detail or meaning.`;
  }
  if (question.s === 'Writing') {
    const task = question.p.toLowerCase();
    if (task.includes('complete sentence')) return 'Why: It has a subject and a verb and expresses a complete thought.';
    if (/formal|polite|email|request|tutor|closing|opening/.test(task)) return 'Why: Its tone is polite and appropriate for the message’s purpose.';
    if (/punctuation|comma|capital|apostrophe/.test(task)) return 'Why: Its punctuation and capitalization make the meaning clear.';
    if (/link|connect|transition/.test(task)) return 'Why: The linking word shows how the ideas relate.';
    if (/grammar|tense|verb|subject/.test(task)) return 'Why: Its grammar matches the structure asked for in the task.';
    return 'Why: It expresses the requested idea clearly and directly.';
  }
  return 'Why: It answers the examiner directly and adds a relevant detail.';
}

draw = () => {
  originalPracticeDraw();
  const writing = P.skill === 'Writing';
  const speaking = P.skill === 'Speaking';
  const writingPanel = document.querySelector('#writing-practice');
  const writingInput = document.querySelector('#writing-response');
  const compare = document.querySelector('#show-writing-samples');
  const answers = document.querySelector('#answer-options');
  const speakingPanel = document.querySelector('#speaking-practice');
  const speakingUnlocked = speaking && P.checked && P.selected === P.queue[P.i % P.queue.length].a;
  writingPanel.style.display = writing ? 'block' : 'none';
  if (writingInput.value !== (P.draft || '')) writingInput.value = P.draft || '';
  compare.disabled = !(P.draft || '').trim();
  answers.style.display = '';
  speakingPanel.style.display = speakingUnlocked ? 'block' : 'none';
  speakingPanel.querySelector('p').textContent = 'Correct! Practice saying the model answer aloud, record yourself, then listen back and check your pronunciation.';
  let model = document.querySelector('#speaking-model');
  if (!model) {
    model = document.createElement('p');
    model.id = 'speaking-model';
    model.className = 'speaking-model';
    speakingPanel.insertBefore(model, speakingPanel.querySelector('ul'));
  }
  model.textContent = P.queue[P.i % P.queue.length].a;
  const checks = speakingPanel.querySelectorAll('li');
  ['Are the sounds clear?', 'Did I stress the important words?', 'Was my speech steady and easy to understand?'].forEach((text, i) => { checks[i].textContent = text; });
  document.querySelector('#continue-speaking').style.display = 'none';
  let playModel = document.querySelector('#play-speaking-model');
  if (!playModel) {
    playModel = document.createElement('button');
    playModel.id = 'play-speaking-model';
    playModel.type = 'button';
    playModel.className = 'secondary';
    playModel.textContent = '▶ Hear model answer';
    document.querySelector('#start-speaking').before(playModel);
    playModel.addEventListener('click', () => {
      if (!window.speechSynthesis) { document.querySelector('#speaking-status').textContent = 'Audio playback is not available in this browser.'; return; }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(P.queue[P.i % P.queue.length].a);
      utterance.rate = .9;
      window.speechSynthesis.speak(utterance);
    });
  }
  document.querySelector('#start-speaking').textContent = speakingUrl ? 'Record again' : 'Start recording';
  if (P.checked) {
    const result = document.querySelector('#answer-result');
    result.textContent = `${P.selected === P.queue[P.i % P.queue.length].a ? 'Correct — great work!' : `Not quite. Correct answer: ${P.queue[P.i % P.queue.length].a}.`} ${explainAnswer(P.queue[P.i % P.queue.length])}`;
  }
};

document.querySelector('#writing-response').addEventListener('input', event => {
  P.draft = event.target.value;
  document.querySelector('#show-writing-samples').disabled = !P.draft.trim();
  clearTimeout(writingSaveTimer);
  writingSaveTimer = setTimeout(() => savePracticeSession(true), 350);
});
document.querySelector('#show-writing-samples').addEventListener('click', () => {
  if (!P.draft?.trim()) return;
  clearTimeout(writingSaveTimer);
  P.revealed = true;
  draw();
  savePracticeSession(true);
});
document.querySelector('#continue-speaking').addEventListener('click', () => {
  P.spoken = true;
  savePracticeSession(true);
});
document.querySelector('#start-speaking').addEventListener('click', () => window.speechSynthesis?.cancel(), true);
document.querySelector('#close-practice').addEventListener('click', () => clearTimeout(writingSaveTimer));

const checkButton = document.querySelector('#check-answer');
let priorExercise = 0;
checkButton.addEventListener('click', () => {
  setTimeout(() => {
    if (!P.checked && P.i > priorExercise) {
      if (P.skill !== 'Writing') P.draft = '';
      P.revealed = false;
      P.spoken = false;
      draw();
      savePracticeSession(true);
    }
    priorExercise = P.i;
  }, 0);
});

function missedList(skill, tier) {
  if (!st.missedBySkillTier || typeof st.missedBySkillTier !== 'object' || Array.isArray(st.missedBySkillTier)) st.missedBySkillTier = {};
  const key = `${skill}:${tier}`;
  if (!Array.isArray(st.missedBySkillTier[key])) {
    const base = Q.filter(q => q.s === skill && q.t === tier);
    if (!base.length) return [];
    const oldMistakes = (st.mistakes || []).filter(m => m.skill === skill && Number(m.tier) === tier);
    st.missedBySkillTier[key] = [...new Set(oldMistakes.flatMap(m => base.filter(q =>
      [q.p, q.previousQuestion?.p, q.previousQuestion?.p?.replace(/(Examiner: “[\s\S]*?”)[\s\S]*$/, '$1')].filter(Boolean).includes(m.prompt)
    ).map(q => q.id)))];
  }
  return st.missedBySkillTier[key];
}
function hasMissesInTier(tier) { return skills.some(([skill]) => missedList(skill, tier).length > 0); }
const tierFromCorrectCount = currentTier;
currentTier = () => {
  if (st.correctByTier[0] < 100 || hasMissesInTier(1)) return 1;
  if (st.correctByTier[1] < 100 || hasMissesInTier(2)) return 2;
  return 3;
};
tierUnlocked = tier => tier === 1 || st.correctByTier[tier - 2] >= 100 && !hasMissesInTier(tier - 1);

function idForQuestion(q) { return q.id || `${q.s}:${q.t}:${q.p}`; }
function queueFor(skill, tier) {
  const queue = Q.filter(q => q.s === skill && q.t === tier);
  return queue.length ? queue : Q.filter(q => q.s === skill);
}
function missedTierFor(skill, limit) {
  for (let tier = 1; tier <= limit; tier++) if (missedList(skill, tier).length) return tier;
  return 0;
}

function sessionKey(skill, tier) { return `${skill}:${tier}`; }
function savedQuestionForSession(question, session) {
  if (!session.checked) return question;
  if (session.question?.id === question.id) return session.question;
  if (question.previousQuestion) return question.previousQuestion;
  return question;
}
function practiceSessions() {
  const sessions = st.practiceSessions && typeof st.practiceSessions === 'object' && !Array.isArray(st.practiceSessions)
    ? st.practiceSessions : (st.practiceSessions = {});
  const legacy = st.practiceSession;
  if (legacy?.skill && legacy.tier && !sessions[sessionKey(legacy.skill, legacy.tier)]) {
    sessions[sessionKey(legacy.skill, legacy.tier)] = legacy;
  }
  return sessions;
}
window.lpNormalizePracticeSessions = () => { practiceSessions(); };

savePracticeSession = (active = true) => {
  if (!P.skill) return;
  const saved = {
    skill: P.skill, tier: P.tier, i: P.i, selected: P.selected,
    checked: P.checked, draft: P.draft || '', revealed: !!P.revealed,
    spoken: !!P.spoken, phase: P.phase || 'base',
    question: Object.fromEntries(['id','s','t','p','o','a','audio','transcript','explanation','writingTask','writingModel'].map(key => [key, P.queue[P.i]?.[key]])),
    queueIds: P.queue.map(idForQuestion), active, updatedAt: Date.now()
  };
  practiceSessions()[sessionKey(P.skill, P.tier)] = saved;
  st.practiceSession = saved;
  save();
};

function loadLegacyQuestionSets() {
  const sets = new Set();
  for (const mistake of st.mistakes || []) {
    const key = `${mistake.skill}:${mistake.tier}`;
    if (!Array.isArray(st.missedBySkillTier?.[key])) sets.add(key);
  }
  return Promise.all([...sets].map(key => questionSetForId(`${key}:1`)).filter(Boolean)
    .map(([skill, tier]) => loadQuestionSet(skill, tier)));
}
window.addEventListener('lp:cloud-ready', () => {
  const owner = session;
  loadLegacyQuestionSets().then(() => {
    if (owner === session) render();
  }).catch(() => {}); // Opening practice retries any failed request.
});

let practiceRequest = 0;
openPractice = async (skill, resume = null) => {
  const request = ++practiceRequest;
  const owner = session;
  const resetId = st._resetId;
  const sameRequest = () => request === practiceRequest && owner === session && resetId === st._resetId;
  try {
    await loadLegacyQuestionSets();
  } catch {
    if (sameRequest()) note('Could not load practice. Try again.');
    return;
  }
  if (!sameRequest()) return;
  const normalTier = tierFromCorrectCount();
  const firstMissedTier = missedTierFor(skill, currentTier());
  const sessions = Object.values(practiceSessions()).filter(item => item.skill === skill);
  const saved = resume || sessions.find(item => item.tier === (firstMissedTier || currentTier())) ||
    sessions.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  const keep = saved?.skill === skill && tierUnlocked(saved.tier);
  const tier = firstMissedTier || (keep ? saved.tier : currentTier());
  const reviewOnly = !!firstMissedTier && firstMissedTier < normalTier &&
    !(keep && saved.tier === firstMissedTier);
  const savedAttempt = keep && saved.tier === tier ? saved : { skill, tier, i: 0, active: true };
  if (!Q.some(q => q.s === skill && q.t === tier)) note('Loading practice questions…');
  try {
    await loadQuestionSet(skill, tier);
  } catch {
    if (sameRequest()) note('Could not load these questions. Try again.');
    return;
  }
  if (!sameRequest() || document.querySelector('#review-dialog').open) return;
  originalPracticeOpen(skill, { ...savedAttempt, skill, tier, active: true });
  const base = queueFor(skill, tier);
  const byId = new Map(base.map(q => [idForQuestion(q), q]));
  const phase = reviewOnly || savedAttempt.phase === 'review' ? 'review' : 'base';
  if (phase === 'review') {
    for (const q of base) byId.set(idForQuestion(q), q);
    P.queue = reviewOnly ? missedList(skill, tier).map(id => byId.get(id)).filter(Boolean)
      : (savedAttempt.queueIds || []).map(id => byId.get(id)).filter(Boolean);
    if (!P.queue.length) P.queue = [...base, ...missedList(skill, tier).map(id => byId.get(id)).filter(Boolean)];
  } else P.queue = base;
  P.baseLength = reviewOnly ? 0 : base.length;
  P.phase = phase;
  P.i = Math.min(Math.max(0, Number(savedAttempt.i) || 0), P.queue.length - 1);
  P.queue[P.i] = savedQuestionForSession(P.queue[P.i], savedAttempt);
  P.selected = savedAttempt.selected || '';
  P.checked = !!savedAttempt.checked;
  if (!P.checked && !P.queue[P.i].o.includes(P.selected)) P.selected = '';
  P.draft = savedAttempt.draft || '';
  P.revealed = !!savedAttempt.revealed;
  P.spoken = !!savedAttempt.spoken;
  priorExercise = P.i;
  draw();
  savePracticeSession(true);
};

function completePracticeSession(skill, tier) {
  const sessions = practiceSessions();
  st.sessionCompletedAt = { ...st.sessionCompletedAt, [sessionKey(skill, tier)]: Date.now() };
  delete sessions[sessionKey(skill, tier)];
  if (st.practiceSession?.skill === skill && st.practiceSession?.tier === tier) {
    st.practiceSession = Object.values(sessions).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;
  }
  save();
}

const drawWithRetries = draw;
draw = () => {
  drawWithRetries();
  if (!P.skill) return;
  const count = P.phase === 'review' ? P.queue.length - P.baseLength : P.baseLength;
  document.querySelector('#practice-count').textContent = P.phase === 'review'
    ? `Review ${P.i - P.baseLength + 1} of ${count} missed`
    : `Exercise ${P.i + 1} of ${P.baseLength}`;
  if (P.phase === 'review') {
    document.querySelector('#practice-lesson').textContent = `Missed questions · Tier ${P.tier}`;
    document.querySelector('#lesson-progress-bar').style.width = Math.min(100, ((P.i - P.baseLength + (P.checked ? 1 : 0)) / Math.max(1, count)) * 100) + '%';
  }
  if (P.checked && P.i === P.queue.length - 1) {
    const pending = missedList(P.skill, P.tier).length;
    document.querySelector('#check-answer').textContent = P.phase === 'review' ? (pending ? 'Retry missed questions' : 'Finish review') : (pending ? 'Review missed questions' : 'Finish tier');
  }
};

checkButton.addEventListener('click', event => {
  if (!P.skill || !P.queue.length) return;
  const question = P.queue[P.i];
  const pending = missedList(P.skill, P.tier);
  const id = idForQuestion(question);
  if (P.checked && P.i === P.queue.length - 1 && !pending.length) {
    const skill = P.skill, tier = P.tier;
    setTimeout(() => completePracticeSession(skill, tier), 0);
  }
  if (!P.checked) {
    st.lastActivityAt = Date.now();
    if (P.selected === question.a) st.missedBySkillTier[`${P.skill}:${P.tier}`] = pending.filter(item => item !== id);
    else if (!pending.includes(id)) pending.push(id);
    const skill = P.skill, tier = P.tier, state = st, correct = P.selected === question.a;
    if (correct) setTimeout(() => {
      state.correctBySkillTier[skill][tier - 1] = Math.min(100, Number(state.correctBySkillTier[skill][tier - 1]) || 0);
      save();
    }, 0);
    return;
  }
  if (P.i !== P.queue.length - 1 || !pending.length) return;
  event.stopImmediatePropagation();
  const base = queueFor(P.skill, P.tier);
  const byId = new Map(base.map(q => [idForQuestion(q), q]));
  P.queue = [...base, ...pending.map(item => byId.get(item)).filter(Boolean)];
  P.baseLength = base.length;
  P.phase = 'review';
  P.i = P.baseLength;
  P.selected = '';
  P.checked = false;
  draw();
  savePracticeSession(true);
}, true);

render = () => {
  originalDashboardRender();
  const count = Math.max(0, Number(st.today) || 0);
  const goalCount = Math.min(10, count);
  const extra = count - goalCount;
  const accent = document.querySelector('.momentum .accent-text');
  if (accent) accent.textContent = extra ? `Daily goal complete · ${extra} extra exercise${extra === 1 ? '' : 's'}` : `${goalCount} of 10 exercises answered today`;
  document.querySelector('#momentum-today').textContent = `${goalCount} / 10`;
  document.querySelector('#momentum-extra').textContent = extra ? `${extra} extra exercise${extra === 1 ? '' : 's'} today` : 'Exercises answered';
  document.querySelectorAll('#daily-dots span').forEach((dot, i) => dot.classList.toggle('done', i < goalCount));
  const tier = currentTier(), pending = skills.reduce((sum, [skill]) => sum + missedList(skill, tier).length, 0);
  const left = Math.max(0, 100 - st.correctByTier[tier - 1]);
  const next = document.querySelector('#momentum-next');
  const nextNote = document.querySelector('#momentum-next + small');
  const tierNote = document.querySelector('.tier-card .muted');
  if (tier === 3) {
    next.textContent = 'All unlocked';
    nextNote.textContent = 'Tier 3 is the final tier';
    tierNote.textContent = 'Tier 3 is the final tier.';
    return;
  }
  const retry = `${pending} missed question${pending === 1 ? '' : 's'} to retry`;
  next.textContent = left ? `${left} correct to go` : retry;
  nextNote.textContent = left && pending ? retry : `To unlock Tier ${tier + 1}`;
  const correct = `${left} more correct answer${left === 1 ? '' : 's'} across all skills in this tier`;
  tierNote.textContent = `To unlock Tier ${tier + 1}, ${left
    ? `get ${correct}${pending ? ` and clear your ${pending} missed question${pending === 1 ? '' : 's'}` : ''}`
    : `clear your ${pending} missed question${pending === 1 ? '' : 's'}`}.`;
};
render();
