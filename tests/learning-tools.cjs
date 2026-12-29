const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const context = vm.createContext({ Date, explainAnswer: () => 'Why: Match the passage’s detail.' });
vm.runInContext(read('learning-tools.js'), context);
vm.runInContext(read('progress-sync.js'), context);
const now = 1_800_000_000_000, day = 86400000;
const wrong = context.scheduleReview(null, false, 'Wrong option', now);
assert.equal(wrong.failures, 1);
assert.equal(context.dueReviews({ learningReview: { q: wrong } }, now + 20 * day).length, 0, 'Uncorrected mistakes remain in the tier review, not recall');
const corrected = context.scheduleReview(wrong, true, 'Correct option', now + day);
assert.equal(corrected.dueAt, now + 4 * day);
assert.equal(context.dueReviews({ learningReview: { q: corrected } }, now + 4 * day - 1).length, 0);
assert.equal(context.dueReviews({ learningReview: { q: corrected } }, now + 4 * day)[0], 'q');
assert.equal(context.scheduleReview(corrected, true, 'Correct option', now + 4 * day, true).intervalDays, 7);
assert.equal(context.scheduleReview(corrected, false, 'Wrong option', now + 4 * day, true).intervalDays, 1);
assert.equal(context.scheduleReview({ intervalDays: 30 }, true, 'a', now, true).intervalDays, 30);
const q = { s: 'Reading', a: 'Use the printed index.', explanation: 'The online catalogue is unavailable.' };
const feedback = context.choiceFeedback(q, 'Wait until tomorrow.');
assert.match(feedback, /Wait until tomorrow/);
assert.match(feedback, /Use the printed index/);
assert.match(feedback, /online catalogue is unavailable/);
const stats = context.studentInsights({ lastActivityAt: now - 8 * day, correctBySkillTier: { Writing: [10,0,0], Reading: [4,0,0], Speaking: [2,0,0], Listening: [7,0,0] }, learningReview: { q: { ...corrected, failures: 3 } } }, now + 5 * day);
assert.equal(stats.focus, 'Speaking');
assert.equal(stats.inactive, true);
assert.equal(stats.recurring.length, 1);
assert.equal(stats.due, 1);
assert.equal(context.studentInsights({}, now).focus, '', 'No invented proficiency diagnosis for new accounts');

// Two independent devices can add reviews without clobbering each other.
const base = { learningReview: {} }, remote = { learningReview: { a: wrong } }, next = { learningReview: { b: corrected } };
const change = context.progressChange(base, next);
assert.equal(Object.keys(context.mergeProgress(remote, change.base, change.next).learningReview).length, 2);
const newer = { ...corrected, updatedAt: now + 100 * day, dueAt: now + 107 * day };
const merged = context.mergeProgress({ learningReview: { q: newer } }, { learningReview: { q: wrong } }, { learningReview: { q: { ...wrong, failures: 2 } } });
assert.equal(merged.learningReview.q.dueAt, newer.dueAt, 'Stale schedule cannot overwrite a newer review');
assert.equal(merged.learningReview.q.failures, 2, 'Concurrent wrong attempts retained');
const reset = context.mergeProgress({ learningReview: { q: wrong } }, {}, { _resetId: 'new', learningReview: {} });
assert.equal(Object.keys(reset.learningReview).length, 0, 'Reset clears recall data');
// Review handler has no ordinary quiz path or tier award.
const handler = read('learning-tools.js').split("$('#review-check').addEventListener")[1].split("$('#review-listen')")[0];
assert.doesNotMatch(handler, /exercisesCompleted|correctByTier|correctBySkillTier|openPractice|P\.i\+\+/);
console.log('Recall scheduling, answer contrasts, teacher insights, cross-device merges, and reset safety passed.');

// Particles respond to a mouse, return to their original positions, and stop.
const backgroundEvents = {}, classes = new Set();
let redraw, fills = [], points = [], clock = 0, nextFrame;
const motion = { matches: true, addEventListener() {} };
const canvas = { setAttribute() {}, getContext: () => ({ setTransform() {}, clearRect() { fills = []; points = []; }, beginPath() {}, arc(x,y) { points.push([x,y]); }, fill() { fills.push(this.fillStyle); } }) };
const body = { prepend() {}, classList: { contains: name => classes.has(name) } };
vm.runInNewContext(read('ambient-background.js'), { document: { body, createElement: () => canvas, addEventListener() {} },
  window: { addEventListener: (name, cb) => backgroundEvents[name] = cb },
  matchMedia: () => motion, performance: { now: () => clock },
  requestAnimationFrame: callback => { nextFrame = callback; return 1; },
  cancelAnimationFrame: () => { nextFrame = undefined; },
  innerWidth: 375, innerHeight: 812, devicePixelRatio: 1,
  MutationObserver: class { constructor(cb) { redraw = cb; } observe() {} } });
assert.equal(nextFrame, undefined, 'No idle animation');
assert.ok(fills.length >= 55, 'Static decorative particles are retained');
const color = fills[0]; classes.add('dark'); redraw();
assert.notEqual(fills[0], color, 'Particles still adapt to dark mode');
const darkFills = fills;
classes.add('authenticated'); redraw();
assert.equal(fills, darkFills, 'Unrelated body classes do not redraw');
backgroundEvents.resize();
const resizeFrame = nextFrame;
backgroundEvents.resize();
assert.equal(nextFrame, resizeFrame);
nextFrame = undefined;
resizeFrame();
assert.ok(fills.length >= 55);
assert.doesNotMatch(read('index.html'), /(?:src|href)="cursor-glass/);
const home = points;
const [x, y] = home[0];
const move = pointerType => backgroundEvents.pointermove({ clientX: x + 10, clientY: y, pointerType });
const tick = () => { const callback = nextFrame; nextFrame = undefined; callback(clock += 34); };
move('touch');
assert.equal(nextFrame, undefined);
move('mouse');
tick();
assert.ok(points[0][0] < x, 'Particle moves away from pointer');
for (let i = 0; nextFrame && i < 500; i++) tick();
assert.equal(nextFrame, undefined, 'Animation stops after settling');
assert.deepEqual(points, home);
motion.matches = false;
move('mouse');
assert.equal(nextFrame, undefined, 'Reduced motion keeps particles static');
const studentStyles = read('student-design.css');
assert.match(read('index.html'), /href="student-design\.css\?/);
assert.doesNotMatch(studentStyles, /pointer-active|--pointer-/);
assert.match(studentStyles, /\.ambient-canvas\{[^}]*pointer-events:none/);
assert.match(studentStyles, /@media\(forced-colors:active\)\{\.ambient-canvas\{display:none/);
console.log('Native cursor, particle motion, reduced motion, and dark-mode redraw passed.');
