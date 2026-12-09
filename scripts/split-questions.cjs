const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const questions = require('../questions.json');
const skills = ['Listening', 'Reading', 'Writing', 'Speaking'];
const check = process.argv.includes('--check');
const files = new Map();
for (const skill of skills) {
  for (const tier of [1, 2, 3]) {
    const rows = questions.filter(q => q.skill === skill && q.tier === tier);
    if (rows.length !== 100 || new Set(rows.map(q => q.number)).size !== 100) {
      throw new Error(`Expected 100 distinct questions for ${skill} Tier ${tier}`);
    }
    files.set(`${skill.toLowerCase()}-${tier}.json`, JSON.stringify(rows) + '\n');
  }
}
if (questions.length !== 1200) throw new Error('Expected 1,200 questions');
const directory = path.join(root, 'question-sets');
if (!check) fs.mkdirSync(directory, {recursive: true});
for (const [name, content] of files) {
  const target = path.join(directory, name);
  if (check) {
    if (fs.readFileSync(target, 'utf8') !== content) throw new Error(`Regenerate ${name} with node scripts/split-questions.cjs`);
  } else fs.writeFileSync(target, content);
}
console.log(check ? 'All 12 question sets match questions.json.' : 'Generated 12 question sets.');
