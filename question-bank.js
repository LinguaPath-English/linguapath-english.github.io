const byId = id => document.getElementById(id);
const filters = byId('bank-filters');
const status = byId('bank-status');
const results = byId('bank-results');
const previous = byId('bank-prev');
const next = byId('bank-next');
const retry = byId('bank-retry');
const pageSize = 20;
let bank = [];
let page = 0;
let ready = false;

function textElement(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function questionCard(question) {
  const article = document.createElement('article');
  const details = document.createElement('details');
  const summary = textElement('summary', question.prompt.split('\n')[0].slice(0, 140));
  summary.prepend(textElement('small', `${question.skill} · Tier ${question.tier} · Exercise ${question.number}`));
  const prompt = textElement('p', question.prompt);
  prompt.className = 'bank-question';
  const options = document.createElement('ol');
  for (const option of question.options) options.append(textElement('li', option));
  details.append(summary, prompt, options, textElement('p', `Correct answer: ${question.answer}`));
  if (question.explanation) details.append(textElement('p', question.explanation));
  article.append(details);
  return article;
}

function renderBank() {
  if (!ready) return;
  const query = byId('bank-search').value.trim().toLowerCase();
  const skill = byId('bank-skill').value;
  const tier = byId('bank-tier').value;
  const number = byId('bank-number').value;
  const matches = bank.filter(({question, searchText}) =>
    (!skill || question.skill === skill) && (!tier || question.tier === Number(tier)) &&
    (!number || question.number === Number(number)) && searchText.includes(query));
  const start = page * pageSize;
  status.textContent = matches.length
    ? `Showing ${start + 1}–${Math.min(start + pageSize, matches.length)} of ${matches.length.toLocaleString()} questions`
    : 'No questions match. Try changing the filters.';
  results.replaceChildren(...matches.slice(start, start + pageSize).map(({question}) => questionCard(question)));
  previous.disabled = page === 0;
  next.disabled = start + pageSize >= matches.length;
}

async function loadBank() {
  retry.hidden = true;
  status.textContent = 'Loading questions…';
  try {
    const response = await fetch('questions.json', {cache: 'no-cache'});
    if (!response.ok) throw new Error('Question bank unavailable');
    bank = (await response.json()).map(question => ({
      question,
      searchText: [question.prompt, ...question.options, question.answer].join('\n').toLowerCase()
    }));
    ready = true;
    renderBank();
  } catch {
    status.textContent = 'Could not load the question bank.';
    retry.hidden = false;
  }
}

filters.addEventListener('submit', event => event.preventDefault());
filters.addEventListener('input', () => { page = 0; renderBank(); });
previous.addEventListener('click', () => { page--; renderBank(); });
next.addEventListener('click', () => { page++; renderBank(); });
retry.addEventListener('click', loadBank);
loadBank();
