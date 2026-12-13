const TEACHER_URL = 'https://hkqjmbitooohvzjrpqwl.supabase.co';
const TEACHER_KEY = 'sb_publishable_pPQjL-x6W5jMPmZomRNSGg_bdpcex76';
const teacherAuth = (path, options = {}) => fetch(`${TEACHER_URL}/auth/v1/${path}`, {
  ...options,
  headers: { apikey: TEACHER_KEY, 'Content-Type': 'application/json', ...(options.headers || {}) }
});
let teacherSession = null;
let studentRows = [];
let teacherQuestions = [];
let selectedStudent = null;
let studentDetailId = null, teacherAssignments = [];
let groupId = new URLSearchParams(location.search).get('group'), groups = [], adminAccess = false;
let groupControls = { enabled: false, groups: {} };
let rosterFilter = 'all';
let rosterRequest = 0;
const $ = selector => document.querySelector(selector);
const showError = message => { $('#teacher-error').textContent = message; };
const showMessage = message => { $('#teacher-dashboard-message').textContent = message; };
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const formatDate = value => value && Number.isFinite(+new Date(value)) ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
const skillTotal = (state, skill) => (state.correctBySkillTier?.[skill] || []).reduce((sum, count) => sum + (Number(count) || 0), 0);
const missedQuestions = state => Object.values(state.missedBySkillTier || {}).flat();
function skillOverview(state) {
  return ['Listening', 'Reading', 'Writing', 'Speaking'].map(skill => {
    const counts = [0, 1, 2].map(i => Math.min(100, Number(state.correctBySkillTier?.[skill]?.[i]) || 0));
    return `<details class="teacher-skill"><summary>${skill}: ${skillTotal(state, skill)} / 300</summary>${counts.map((count, i) => `<div>Tier ${i + 1}: ${count} / 100<progress max="100" value="${count}" aria-label="${skill} tier ${i + 1} correct answers"></progress></div>`).join('')}</details>`;
  }).join('');
}
function reviewOverview(state) {
  const ids = [...new Set(missedQuestions(state))];
  if (!ids.length) return '<span class="muted">No pending tier retries</span>';
  return `<details class="teacher-review"><summary>${ids.length} to review</summary><ul>${ids.map(id => {
    const question = teacherQuestions.find(q => `${q.skill}:${q.tier}:${q.number}` === id);
    return `<li>${escapeHtml(question ? `${question.skill} · Tier ${question.tier} · Question ${question.number}: ${question.prompt}` : id)}</li>`;
  }).join('')}</ul></details>`;
}

function writingOverview(state) {
  const items = Object.entries(state.writingPortfolio || {}).sort((a,b)=>(b[1].updatedAt||0)-(a[1].updatedAt||0));
  if (!items.length) return '';
  return `<details class="teacher-writing"><summary>Writing portfolio: ${items.length} responses (${items.filter(([,item])=>item.completedAt).length} self-reviewed)</summary><p>Self-review is not a teacher grade.</p>${items.map(([id,item])=>`<details><summary>${escapeHtml(id.replaceAll(':',' · '))} · ${item.completedAt ? 'Self-reviewed' : 'In progress'}</summary><h4>Original</h4><p>${escapeHtml(item.original || item.draft || '')}</p>${item.revision ? `<h4>Latest revision</h4><p>${escapeHtml(item.revision)}</p>` : ''}<small>Saved ${escapeHtml(formatDate(item.updatedAt))}</small></details>`).join('')}</details>`;
}

function attentionOverview(state) {
  const info = studentInsights(state);
  const notes = [info.inactive ? state.lastActivityAt ? 'No recorded exercise in the last 7 days' : 'No exercise activity date recorded' : '',
    info.focus ? `Least-practised skill(s): ${info.focus} (completion, not proficiency)` : '',
    info.due ? `${info.due} delayed review(s) due` : ''].filter(Boolean);
  const repeated = info.recurring.map(([id, item]) => {
    const q = teacherQuestions.find(q => `${q.skill}:${q.tier}:${q.number}` === id);
    return `${q ? `${q.skill} · ${q.prompt.split('\n')[0]}` : id}: ${item.failures} incorrect attempts`;
  });
  return `<div class="teacher-attention">${notes.map(note => `<p>${escapeHtml(note)}</p>`).join('')}${repeated.length ? `<details><summary>Recurring difficulties (${repeated.length})</summary><ul>${repeated.map(note => `<li>${escapeHtml(note)}</li>`).join('')}</ul></details>` : ''}</div>`;
}

async function teacherToken() {
  if (teacherSession?.expires_at > Date.now() / 1000 + 60) return teacherSession.access_token;
  if (!teacherSession?.refresh_token) throw new Error('Teacher session expired. Sign in again.');
  const response = await teacherAuth('token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: teacherSession.refresh_token }) });
  if (!response.ok) throw new Error('Teacher session expired. Sign in again.');
  teacherSession = await response.json();
  return teacherSession.access_token;
}

async function teacherRpc(name, body = {}) {
  const token = await teacherToken();
  return fetch(`${TEACHER_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: TEACHER_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

const rosterMetrics = [
  ['all', 'Enrolled students', () => true],
  ['new', 'Not started', row => !row.state?.exercisesCompleted],
  ['active', 'Active in last 7 days', row => row.state?.lastActivityAt && Date.now() - row.state.lastActivityAt < 7 * reviewDay],
  ['overdue', 'Overdue assignments', row => teacherAssignments.some(a => !a.archived && assignmentProgress(a, row.state || {}).overdue)],
];

function renderStudents() {
  const search = $('#teacher-search').value.trim().toLowerCase();
  const metric = rosterMetrics.find(([id]) => id === rosterFilter);
  const visible = studentRows.filter(row => {
    if (!metric[2](row)) return false;
    const info = studentInsights(row.state || {});
    return `${row.state?.profile?.name || ''} ${row.email || ''}`.toLowerCase().includes(search) &&
      (!$('#teacher-attention-only')?.checked || !row.state?.exercisesCompleted || info.inactive || info.due || info.recurring.length);
  });
  $('#teacher-rows').innerHTML = visible.map(row => {
    const state = row.state || {};
    const week=weeklyPractice(state);
    const streak=state.lastStreakAt&&Date.now()-state.lastStreakAt>=reviewDay?0:Number(state.streak)||0;
    return `<tr><td><button class="teacher-student-button" type="button" data-open-student="${escapeHtml(row.user_id)}">${escapeHtml(state.profile?.name || row.email?.split('@')[0] || 'Learner')}</button></td><td>${escapeHtml(row.email||'')}</td><td>${Number(state.exercisesCompleted)||0}</td><td>${Number(state.correct)||0}</td><td>${skillOverview(state)}${writingOverview(state)}</td><td>${reviewOverview(state)}${attentionOverview(state)}</td><td>${streak} days</td><td>${state.lastActivityAt?escapeHtml(formatDate(state.lastActivityAt)):'No exercise activity recorded'}</td><td>${row.updated_at?escapeHtml(formatDate(row.updated_at)):'No progress received'}</td><td>${studentStatus(row)}</td><td>${state.practiceTrackingSince?`${week.current} recorded exercises · ${week.days} practice days`:'History not yet recorded'}</td></tr>`;
  }).join('');
  $('#teacher-empty').hidden = studentRows.length > 0;
  $('#teacher-filter-empty').hidden = !studentRows.length || !!visible.length;
  $('#teacher-export').disabled = !studentRows.length;
  $('#teacher-summary').innerHTML = rosterMetrics.map(([id, label, matches]) =>
    `<button type="button" class="teacher-stat" data-roster-filter="${id}" aria-pressed="${id === rosterFilter}"><span class="eyebrow">${label}</span><strong>${studentRows.filter(matches).length}</strong></button>`
  ).join('');
  renderStudentDetail();renderAssignments();
}

function studentStatus(row){
  const state=row.state||{},info=studentInsights(state),labels=[];
  if(row.email_confirmed_at===null)labels.push('Email not confirmed');
  if(!state.exercisesCompleted)labels.push('Not started');
  else if(info.inactive)labels.push(state.lastActivityAt?'Inactive 7+ days':'Activity date unavailable');
  if(info.due)labels.push(`${info.due} review${info.due===1?'':'s'} due`);
  if(info.recurring.length)labels.push(`${info.recurring.length} recurring difficult${info.recurring.length===1?'y':'ies'}`);
  return `<div class="teacher-badges">${(labels.length?labels:['Practising']).map(label=>`<span class="teacher-badge ${labels.length?'attention':''}">${escapeHtml(label)}</span>`).join('')}</div>`;
}
function renderStudentDetail(){
  const panel=$('#teacher-student-detail');if(!panel)return;
  const row=studentRows.find(r=>r.user_id===studentDetailId);panel.hidden=!row;if(!row){panel.innerHTML='';return}
  const state=row.state||{},week=weeklyPractice(state);
  const trend=week.complete?`${week.current-week.previous>=0?'+':''}${week.current-week.previous} exercises versus the previous 7 days.`:'A full 14 days of recorded history is needed for a fair week-to-week comparison.';
  const action = `<details class="teacher-account-settings"><summary>Account settings</summary>
    <button class="secondary" type="button" data-reset-student="${escapeHtml(row.user_id)}">Reset progress</button>
    ${adminAccess ? `<p>Permanent removal deletes this login and saved progress. Export anything you need first.</p><button class="teacher-delete-button" type="button" data-delete-user="${escapeHtml(row.user_id)}">Delete student account</button>` : ''}</details>`;
  panel.innerHTML=`<div class="teacher-detail-header"><div><p class="eyebrow">Student details</p><h2 id="teacher-detail-title" tabindex="-1">${escapeHtml(state.profile?.name||row.email?.split('@')[0]||'Learner')}</h2><p>${escapeHtml(row.email||'')}</p>${studentStatus(row)}</div><button class="secondary" type="button" data-close-student>Close details</button></div><p class="teacher-data-note">Enrolled: ${escapeHtml(formatDate(row.created_at))} · Last exercise: ${escapeHtml(formatDate(state.lastActivityAt))}<br>Last progress received: ${escapeHtml(formatDate(row.updated_at))}. This is not an online/offline indicator.</p><div class="teacher-detail-grid"><section><h3>Last 7 days</h3><p>${week.current} recorded exercises · ${week.correct} correct · ${week.days} practice days</p><p class="teacher-data-note">${trend} Tracking started ${escapeHtml(formatDate(state.practiceTrackingSince))}. Older activity is not reconstructed.</p><h3>Lifetime progress</h3><p>${Number(state.exercisesCompleted)||0} exercises answered. Tier scores below count correct quiz answers, not an assessed proficiency level.</p>${skillOverview(state)}</section><section><h3>Support and review</h3>${reviewOverview(state)}${attentionOverview(state)}<h3>Class assignments</h3>${teacherAssignments.filter(a=>!a.archived).map(a=>{const p=assignmentProgress(a,state);return `<p>${escapeHtml(a.title)}: ${p.count}/${p.target} · ${p.complete?(p.onTime?'Completed':'Completed late'):p.overdue?'Past due':'In progress'}</p>`}).join('')||'<p>No active assignments.</p>'}</section></div><section><h3>Saved writing</h3>${writingOverview(state)||'<p>No writing responses saved.</p>'}</section>${action}`;
}

async function loadAssignments(targetGroup){
  const token=await teacherToken(),response=await fetch(TEACHER_URL+'/rest/v1/class_assignments?select=id,title,skill,target,created_at,due_at,archived&group_id=eq.'+encodeURIComponent(targetGroup)+'&order=created_at.desc',{headers:{apikey:TEACHER_KEY,Authorization:`Bearer ${token}`}});
  if(!response.ok)throw Error('Assignments unavailable. Check classroom migration or select Refresh.');
  return response.json();
}
function renderAssignments(){
  const list=$('#teacher-assignment-list');if(!list)return;
  const active=teacherAssignments.filter(a=>!a.archived);
  list.innerHTML=active.length?active.map(a=>{
    const results=studentRows.map(row=>({row,p:assignmentProgress(a,row.state||{})}));
    const done=results.filter(x=>x.p.complete).length;
    return `<article class="teacher-assignment"><h3>${escapeHtml(a.title)}</h3><p>${escapeHtml(a.skill)} · ${a.target} answered exercises · Due ${escapeHtml(formatDate(a.due_at))}</p><p>${done}/${studentRows.length} students completed · ${results.filter(x=>x.p.overdue).length} past due</p><details><summary>Student completion</summary><ul>${results.map(({row,p})=>`<li>${escapeHtml(row.state?.profile?.name||row.email||'Learner')}: ${p.count}/${p.target} · ${p.complete?(p.onTime?'Completed':'Completed late'):p.overdue?'Past due':'In progress'}</li>`).join('')}</ul></details><button type="button" class="text-button" data-archive-assignment="${escapeHtml(a.id)}">Archive assignment</button></article>`;
  }).join(''):'<p>No active assignments. Archived assignments remain stored.</p>';
}

async function loadGroups() {
  const [response, role, controls] = await Promise.all([
    teacherRpc('teacher_groups'), teacherRpc('site_is_admin'), teacherRpc('teacher_group_controls'),
  ]);
  if (!response.ok) throw Error('This account does not have teacher access, or the groups setup is pending.');
  groups = await response.json();
  adminAccess = role.ok && await role.json() === true;
  $('#teacher-admin-link').hidden = !adminAccess;
  const select = $('#teacher-group');
  select.replaceChildren(...groups.map(group => new Option(group.name + (group.archived_at ? ' (archived)' : ''), group.id)));
  if (!groups.some(group => group.id === groupId)) groupId = groups[0]?.id ?? null;
  select.value = groupId || '';
  select.disabled = !groups.length;
  groupControls = controls.ok ? await controls.json() : { enabled: false, groups: {} };
  renderGroupControls();
}

function renderGroupControls() {
  const canCreate = groupControls.enabled && !Object.keys(groupControls.groups).length;
  const ownsGroup = Object.hasOwn(groupControls.groups, groupId);
  $('#teacher-group-tools').hidden = !canCreate && !ownsGroup;
  $('#teacher-create-group').hidden = !canCreate;
  $('#teacher-owned-group').hidden = !ownsGroup;
  $('#teacher-disable-join').hidden = !groupControls.groups[groupId];
  $('#teacher-join-qr').hidden = true;
  $('#teacher-join-qr-image').removeAttribute('src');
  $('#teacher-show-qr').setAttribute('aria-expanded', 'false');
  $('#teacher-group-status').textContent = '';
}

let groupActionPending = false;
async function groupAction(action, nextFocus) {
  if (groupActionPending) return;
  groupActionPending = true;
  const select = $('#teacher-group');
  const controls = [...$('#teacher-group-tools').querySelectorAll('button'), select, $('#teacher-refresh')];
  const disabled = controls.map(control => control.disabled);
  controls.forEach(control => { control.disabled = true; });
  const status = $('#teacher-group-status');
  status.textContent = 'Working…';
  try {
    status.textContent = await action();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    controls.forEach((control, index) => { control.disabled = disabled[index]; });
    select.disabled = !groups.length;
    groupActionPending = false;
  }
  if (nextFocus && !$(nextFocus).closest('[hidden]')) $(nextFocus).focus();
}

async function groupRpc(name, body) {
  const response = await teacherRpc(name, body);
  const result = await response.json().catch(() => null);
  if (!response.ok) throw Error(result?.message || 'Could not update the group. Try again.');
  return result;
}

$('#teacher-create-group').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  groupAction(async () => {
    groupId = await groupRpc('teacher_create_group', { group_name: form.elements.groupName.value });
    form.reset();
    await loadGroups();
    await loadStudents();
    return 'Group created. Show the QR code to invite students.';
  }, '#teacher-show-qr');
});

$('#teacher-show-qr').addEventListener('click', () => groupAction(async () => {
  const code = await groupRpc('teacher_group_join_link', { target_group: groupId, link_action: 'get' });
  groupControls.groups[groupId] = true;
  renderGroupControls();
  const link = new URL('https://linguapath-english.github.io/');
  link.searchParams.set('join', code);
  const qr = qrcode(0, 'M');
  qr.addData(link.href);
  qr.make();
  const group = groups.find(item => item.id === groupId);
  const image = $('#teacher-join-qr-image');
  image.src = qr.createDataURL(8);
  image.alt = 'QR code to join ' + group.name;
  $('#teacher-join-qr-group').textContent = group.name;
  $('#teacher-join-qr').hidden = false;
  $('#teacher-show-qr').setAttribute('aria-expanded', 'true');
  return 'QR code ready to scan.';
}, '#teacher-show-qr'));

$('#teacher-disable-join').addEventListener('click', () => groupAction(async () => {
  await groupRpc('teacher_group_join_link', { target_group: groupId, link_action: 'disable' });
  groupControls.groups[groupId] = false;
  renderGroupControls();
  return 'QR code disabled. Show a new code when you’re ready.';
}, '#teacher-show-qr'));

$('#teacher-close-group').addEventListener('click', () => {
  const group = groups.find(item => item.id === groupId);
  if (!group || !confirm('Delete “' + group.name + '”? Its students will become unassigned and keep their accounts and progress. Its assignments and join link will close.')) return;
  groupAction(async () => {
    await groupRpc('teacher_close_group', { target_group: group.id });
    groupId = null;
    await loadGroups();
    await loadStudents();
    return 'Group deleted. You can create a new group.';
  }, '#teacher-create-group input');
});

async function loadStudents() {
  const request = ++rosterRequest;
  studentRows = [];
  rosterFilter = 'all';
  teacherAssignments = [];
  studentDetailId = null;
  renderStudents();
  $('#assignment-create').disabled = true;
  showMessage('');
  $('#teacher-refreshed').textContent = '';
  const group = groups.find(item => item.id === groupId);
  if (!group) {
    $('#teacher-roster-note').textContent = 'No groups assigned yet.';
    return true;
  }
  $('#teacher-roster-note').textContent = 'Loading ' + group.name + '…';
  try {
    const response = await teacherRpc('teacher_group_roster', {target_group: group.id});
    if (!response.ok) throw Error('Could not load this group. Try Refresh.');
    const rows = await response.json();
    const assignments = await loadAssignments(group.id).catch(error => {
      if (request === rosterRequest) $('#assignment-message').textContent = error.message;
      return [];
    });
    if (request !== rosterRequest) return false;
    studentRows = rows;
    teacherAssignments = assignments;
    $('#assignment-create').disabled = !!group.archived_at;
    $('#teacher-roster-note').textContent = group.name + (group.archived_at ? ' · Archived' : ' · Student roster');
    $('#teacher-refreshed').textContent = 'Report refreshed ' + formatDate(Date.now());
    renderStudents();
    if (!teacherQuestions.length) {
      fetch('questions.json').then(response => response.ok ? response.json() : [])
        .then(rows => { teacherQuestions = rows; renderStudentDetail(); }).catch(() => {});
    }
    return true;
  } catch (error) {
    if (request === rosterRequest) showMessage(error.message);
    return false;
  }
}

const csvCell = value => {
  let text = String(value ?? '');
  if (/^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};
function exportStudents() {
  const headers = ['Name', 'Email', 'Exercises', 'Correct', 'Listening correct', 'Reading correct', 'Writing correct', 'Speaking correct', 'Pending review', 'Streak days', 'Last exercise activity', 'Last progress received', 'Least practised (completion only)', 'Inactive 7 days', 'Delayed reviews due', 'Repeated mistakes','Enrolled','Recorded exercises last 7 days','Recorded practice days last 7 days','History tracking started'];
  const lines = studentRows.map(row => {
    const state = row.state || {};
    const info = studentInsights(state);
    return [state.profile?.name || 'Learner', row.email || '', Number(state.exercisesCompleted) || 0, Number(state.correct) || 0,
      ...['Listening', 'Reading', 'Writing', 'Speaking'].map(skill => skillTotal(state, skill)), missedQuestions(state).length, state.lastStreakAt && Date.now() - state.lastStreakAt >= reviewDay ? 0 : Number(state.streak) || 0, state.lastActivityAt ? new Date(state.lastActivityAt).toISOString() : '', row.updated_at || '', info.focus, info.inactive ? 'Yes' : 'No', info.due, info.recurring.map(([id, item]) => `${id}: ${item.failures}`).join('; '),row.created_at||'',weeklyPractice(state).current,weeklyPractice(state).days,state.practiceTrackingSince?new Date(state.practiceTrackingSince).toISOString():''];
  });
  const csv = [headers, ...lines].map(row => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `linguapath-students-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showMessage('Student report downloaded.');
}

async function signOutTeacher() {
  const accessToken = teacherSession?.access_token;
  teacherSession = null;
  if (accessToken) await teacherAuth('logout?scope=local', {
    method: 'POST', headers: { Authorization: 'Bearer ' + accessToken },
  }).catch(() => {});
}

void authCaptcha.show();
$('#teacher-login').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter || $('#teacher-login .primary');
  if (button.disabled) return;
  button.disabled = true;
  showError('');
  try {
    const captcha = authCaptcha.payload(showError);
    if (!captcha) return;
    const response = await teacherAuth('token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email: $('#teacher-email').value.trim().toLowerCase(), password: $('#teacher-password').value, ...captcha }),
    });
    if (await isCaptchaRejection(response)) {
      showError(captchaRetryMessage);
      return;
    }
    if (!response.ok) throw Error('Sign-in denied');
    teacherSession = await response.json();
    $('#teacher-password').value = '';
    await loadGroups();
    if (!await loadStudents()) throw Error('Roster unavailable');
    authCaptcha.hide();
    $('#teacher-auth').hidden = true;
    $('#teacher-dashboard').hidden = false;
  } catch {
    await signOutTeacher();
    showError('Could not sign in. Check your credentials and teacher access.');
  } finally {
    button.disabled = false;
  }
});
$('#teacher-group').addEventListener('change', event => {
  groupId = event.target.value;
  renderGroupControls();
  $('#assignment-message').textContent = '';
  loadStudents();
});
$('#teacher-refresh').addEventListener('click', async () => {
  try { await loadGroups(); await loadStudents(); }
  catch (error) {
    groups = []; groupId = null;
    groupControls = { enabled: false, groups: {} };
    renderGroupControls();
    await loadStudents();
    showMessage(error.message);
  }
});
$('#teacher-summary').addEventListener('click', event => {
  const button = event.target.closest('[data-roster-filter]');
  if (!button) return;
  rosterFilter = button.dataset.rosterFilter;
  $('#teacher-search').value = '';
  $('#teacher-attention-only').checked = false;
  studentDetailId = null;
  renderStudents();
  $('#teacher-summary').querySelector(`[data-roster-filter="${rosterFilter}"]`)?.focus();
});
$('#teacher-search').addEventListener('input', renderStudents);
$('#teacher-attention-only')?.addEventListener('change', renderStudents);
$('#teacher-export').addEventListener('click', exportStudents);

const deleteDialog = $('#teacher-delete-dialog');
function openDelete(event) {
  const button = event.target.closest('[data-delete-user]');
  if (!button || !adminAccess) return;
  selectedStudent = studentRows.find(row => row.user_id === button.dataset.deleteUser);
  if (!selectedStudent) return;
  $('#teacher-delete-description').textContent = `Student: ${selectedStudent.state?.profile?.name || 'Learner'} (${selectedStudent.email})`;
  $('#teacher-delete-confirm').value = '';
  $('#teacher-delete-error').textContent = '';
  $('#teacher-delete-submit').disabled = true;
  deleteDialog.showModal();
  $('#teacher-delete-confirm').focus();
}
$('#teacher-student-detail')?.addEventListener('click',async event=>{
  const reset = event.target.closest('[data-reset-student]');
  if (reset) {
    const student = studentRows.find(row => row.user_id === reset.dataset.resetStudent);
    if (!student || reset.disabled || !confirm(`Permanently reset practice progress for ${student.email}? Their login and group will be kept.`)) return;
    reset.disabled = true;
    try {
      const response = await teacherRpc('reset_student_progress', { target_user_id: student.user_id });
      if (!response.ok) throw Error('Could not reset progress. Check that the student is still in your group.');
      const refreshed = await loadStudents();
      showMessage(refreshed ? 'Student progress reset.' : 'Student progress reset. Refresh to see the latest totals.');
      $('#teacher-detail-title')?.focus();
    } catch (error) {
      showMessage(error.message);
    } finally {
      reset.disabled = false;
    }
    return;
  }
  if(event.target.closest('[data-close-student]')){const id=studentDetailId;studentDetailId=null;renderStudentDetail();document.querySelector(`[data-open-student="${CSS.escape(id)}"]`)?.focus();return}
  openDelete(event);
});
$('#teacher-rows').addEventListener('click',event=>{
  const button=event.target.closest('[data-open-student]');if(!button)return;
  studentDetailId=button.dataset.openStudent;renderStudentDetail();$('#teacher-detail-title')?.focus();
});
$('#teacher-assignment-form')?.addEventListener('submit',async event=>{
  event.preventDefault();const button=$('#assignment-create');button.disabled=true;
  try{
    const due=new Date($('#assignment-due').value+'T23:59:59');
    if(!Number.isFinite(+due)||+due<=Date.now())throw Error('Choose a future due date.');
    const response=await teacherRpc('teacher_group_create_assignment',{target_group:groupId,assignment_title:$('#assignment-title').value.trim(),assignment_skill:$('#assignment-skill').value,assignment_target:Number($('#assignment-target').value),assignment_due:due.toISOString()});
    if(!response.ok)throw Error('Could not create the assignment. Check the fields and retry.');
    $('#teacher-assignment-form').reset();await loadStudents();$('#assignment-message').textContent='Assignment created for the selected group.';
  }catch(error){$('#assignment-message').textContent=error.message}finally{button.disabled=false}
});
$('#teacher-assignment-list')?.addEventListener('click',async event=>{
  const button=event.target.closest('[data-archive-assignment]');if(!button)return;
  if(!confirm('Archive this assignment? It will be hidden from students, but its record is retained.'))return;
  button.disabled=true;
  try{const response=await teacherRpc('teacher_group_archive_assignment',{assignment_id:button.dataset.archiveAssignment});if(!response.ok || await response.json() !== true)throw Error('Could not archive the assignment.');await loadStudents();$('#assignment-message').textContent='Assignment archived.'}catch(error){$('#assignment-message').textContent=error.message;button.disabled=false}
});
$('#teacher-delete-confirm').addEventListener('input', event => {
  $('#teacher-delete-submit').disabled = event.target.value.trim().toLowerCase() !== selectedStudent?.email?.toLowerCase();
});
$('#teacher-delete-cancel').addEventListener('click', () => deleteDialog.close());
deleteDialog.addEventListener('close', () => { selectedStudent = null; });
$('#teacher-delete-submit').addEventListener('click', async () => {
  if (!selectedStudent || $('#teacher-delete-confirm').value.trim().toLowerCase() !== selectedStudent.email.toLowerCase()) return;
  const target = selectedStudent;
  $('#teacher-delete-submit').disabled = true;
  $('#teacher-delete-error').textContent = 'Deleting account…';
  try {
    const response = await teacherRpc('admin_delete_student', { target_user_id: target.user_id });
    if (!response.ok) {
      $('#teacher-delete-error').textContent = response.status === 404 ? 'Account removal is not set up yet. Ask the site owner to finish teacher setup.' : 'Could not delete this account. Its progress has not been changed.';
      return;
    }
    if (await response.json() !== true) { $('#teacher-delete-error').textContent = 'This student account was not found.'; return; }
    deleteDialog.close();
    await loadStudents();
    showMessage(`${target.email} and its saved progress were deleted.`);
  } catch { $('#teacher-delete-error').textContent = 'Could not connect to Supabase. No account was deleted.'; }
});

$('#teacher-logout').addEventListener('click', async event => {
  event.currentTarget.disabled = true;
  try { await signOutTeacher(); }
  finally { location.reload(); }
});
