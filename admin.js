const project = 'https://hkqjmbitooohvzjrpqwl.supabase.co';
const key = 'sb_publishable_pPQjL-x6W5jMPmZomRNSGg_bdpcex76';
const $ = id => document.getElementById(id);
let session;
let overview;
let editingGroup = null;
let selectedGroup = null;
let assignments = [];
let bulkCandidates = [];
let busy = false;
const message = text => { $('admin-message').textContent = text; };

const sectionLinks = [...document.querySelectorAll('.admin-nav a')];
const panels = [...document.querySelectorAll('[data-admin-panel]')];

function showSection(focus = false) {
  const active = sectionLinks.find(link => link.hash === location.hash) || sectionLinks[0];
  for (const link of sectionLinks) {
    if (link === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  for (const panel of panels) panel.hidden = '#' + panel.id !== active.hash;
  if (focus && !$('admin-dashboard').hidden) document.querySelector(active.hash + ' h2').focus();
}

for (const link of sectionLinks) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    showSection(true);
  });
}
window.addEventListener('hashchange', () => showSection(true));

async function request(path, body, token = session?.access_token) {
  const response = await fetch(project + path, {
    method: 'POST',
    headers: {
      apikey: key, 'Content-Type': 'application/json',
      ...(token ? {Authorization: 'Bearer ' + token} : {}),
    },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok && path === '/auth/v1/token?grant_type=password' && captchaError(result)) return null;
  if (!response.ok && path.startsWith('/auth/v1/')) throw Error('Could not sign in. Check your credentials or sign in again.');
  if (!response.ok) throw Error(result?.message || result?.error_description || 'Request failed. Try again.');
  return result;
}

async function token() {
  if (session?.expires_at > Date.now() / 1000 + 60) return session.access_token;
  if (!session?.refresh_token) throw Error('Sign in again.');
  session = await request('/auth/v1/token?grant_type=refresh_token', {refresh_token: session.refresh_token}, null);
  return session.access_token;
}

async function rpc(name, body = {}) {
  return request('/rest/v1/rpc/' + name, body, await token());
}

function run(control, action) {
  if (busy) return;
  busy = true;
  control.disabled = true;
  message('Working…');
  Promise.resolve().then(action).catch(error => message(error.message)).finally(() => {
    busy = false;
    control.disabled = false;
  });
}

function actionButton(label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.textContent = label;
  button.onclick = () => action(button);
  return button;
}

function showRows(id, entries, empty) {
  const container = $(id);
  container.replaceChildren();
  if (!entries.length) container.textContent = empty;
  for (const [label, ...actions] of entries) {
    const row = document.createElement('div');
    row.className = 'admin-row';
    const text = document.createElement('p');
    text.textContent = label;
    row.append(text, ...actions);
    container.append(row);
  }
}

function setOptions(id, placeholder, entries) {
  const select = $(id);
  const previous = select.value;
  select.replaceChildren(new Option(placeholder, ''), ...entries.map(([value, label]) => new Option(label, value)));
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
}

function groupLabel(id) {
  const group = overview.groups.find(item => item.id === id);
  return group ? group.name + (group.archived_at ? ' (archived)' : '') : 'Unassigned';
}

function renderStudents() {
  const query = $('student-filter').value.trim().toLowerCase();
  showRows('student-list', overview.students.filter(student => student.email.toLowerCase().includes(query)).map(student => [
    student.email + ' · ' + groupLabel(student.group_id),
    actionButton('Manage membership', () => {
      $('move-student').value = student.id;
      $('move-student').dispatchEvent(new Event('change'));
      $('move-group').focus();
    }),
    actionButton('Reset progress', button => {
      if (!confirm(`Permanently reset practice progress for ${student.email}? Their login and group will be kept.`)) return;
      run(button, async () => {
        await rpc('reset_student_progress', { target_user_id: student.id });
        await refresh('Student progress reset.');
      });
    }),
  ]), 'No matching students.');
}

function editGroup(group) {
  editingGroup = group;
  $('group-form').elements.name.value = group?.name || '';
  const select = $('group-teacher');
  setOptions('group-teacher', 'Unassigned', overview.teachers
    .filter(t => t.active || t.user_id === group?.teacher_id)
    .map(t => [t.user_id, t.email + (t.active ? '' : ' (disabled)')]));
  select.value = group?.teacher_id || '';
  $('save-group').textContent = group ? 'Save group' : 'Create group';
  $('cancel-group').hidden = !group;
}

function saveGroup(group, archived, name = group?.name, teacher = group?.teacher_id) {
  return rpc('admin_save_group', {
    target_group: group?.id || null, group_name: name, assigned_teacher: teacher || null, archive_group: archived,
  });
}

function listItems(id, labels, empty) {
  $(id).replaceChildren(...(labels.length ? labels : [empty]).map(label => {
    const item = document.createElement('li');
    item.textContent = label;
    return item;
  }));
}

function assignmentLabel(assignment) {
  return assignment.title + ' · ' + assignment.skill + ' · ' + assignment.target + ' exercises · Due ' +
    new Date(assignment.due_at).toLocaleDateString() + (assignment.archived ? ' · Archived' : '');
}

function clearBulkPreview() {
  bulkCandidates = [];
  $('bulk-preview').hidden = true;
  $('bulk-transfer').checked = false;
}

function openGroup(id) {
  selectedGroup = id;
  const group = overview.groups.find(item => item.id === id);
  $('group-detail').hidden = !group;
  $('group-empty').hidden = !!group;
  for (const button of $('group-list').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.group === id));
  }
  clearBulkPreview();
  if (!group) return;
  $('group-detail-title').textContent = groupLabel(id);
  const teacher = overview.teachers.find(item => item.user_id === group.teacher_id);
  $('group-detail-teacher').textContent = teacher ? teacher.email + (teacher.active ? '' : ' · Access disabled') : 'No teacher assigned';
  listItems('group-detail-students', overview.students.filter(student => student.group_id === id).map(student => student.email), 'No students enrolled.');
  listItems('group-detail-assignments', assignments.filter(item => item.group_id === id).map(assignmentLabel), 'No assignments yet.');
  $('bulk-enroll').hidden = !!group.archived_at;
  $('group-actions').replaceChildren(
    actionButton('View progress', () => { location.href = 'teacher.html?group=' + encodeURIComponent(group.id); }),
    actionButton('Edit group', () => { editGroup(group); $('group-form').elements.name.focus(); }),
    actionButton(group.archived_at ? 'Restore group' : 'Archive group', button => run(button, async () => {
      await saveGroup(group, !group.archived_at);
      await refresh(group.archived_at ? 'Group restored.' : 'Group archived.');
      $('group-detail-title').focus();
    })),
  );
  $('bulk-emails').value = '';
}

function renderUnassigned() {
  showRows('unassigned-list', assignments.filter(item => !item.group_id).map(assignment => {
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Destination group for ' + assignment.title);
    select.append(new Option('Choose a group', ''), ...overview.groups.filter(group => !group.archived_at)
      .map(group => new Option(group.name, group.id)));
    const button = actionButton('Place assignment', control => {
      if (!select.value) { select.focus(); return; }
      const groupId = select.value;
      run(control, async () => {
        const placed = await rpc('admin_assign_existing_assignment', {assignment_id: assignment.id, target_group: groupId});
        await refresh(placed ? 'Assignment placed.' : 'Assignment was already placed. The list has been refreshed.');
      });
    });
    return [assignmentLabel(assignment), select, button];
  }), 'All assignments are assigned to a group.');
}

function sendInvitation(email, mode, control, form) {
  run(control, async () => {
    const result = await request('/functions/v1/invite-teacher', {email, mode}, await token());
    form?.reset();
    await refresh(result.message);
  });
}

async function refresh(text) {
  [overview, assignments] = await Promise.all([rpc('admin_group_overview'), rpc('admin_assignment_overview')]);
  editGroup(null);
  setOptions('move-student', 'Choose a student', overview.students.map(s => [s.id, s.email]));
  $('move-student').dispatchEvent(new Event('change'));
  showRows('teacher-list', overview.teachers.map(teacher => [
    teacher.email + ' · ' + (!teacher.active ? 'Disabled' : teacher.confirmed ? (teacher.invited ? 'Invitation accepted' : 'Active') : teacher.invited ? 'Invitation pending' : 'Email confirmation pending'),
    ...(teacher.invited && !teacher.confirmed && teacher.active ? [
      actionButton('Resend invitation', button => sendInvitation(teacher.email, 'resend', button)),
    ] : []),
    ...(teacher.user_id === session.user?.id ? [] : [actionButton(teacher.active ? 'Disable access' : 'Enable access', button =>
      run(button, async () => {
        await rpc('admin_set_teacher_access', {target_teacher: teacher.user_id, enabled: !teacher.active});
        await refresh('Teacher access updated.');
      }))]),
  ]), 'No teachers yet.');
  const groupList = $('group-list');
  groupList.replaceChildren(...overview.groups.map(group => {
    const count = overview.students.filter(student => student.group_id === group.id).length;
    const button = actionButton(groupLabel(group.id), () => {
      openGroup(group.id);
      $('group-detail-title').focus();
    });
    button.dataset.group = group.id;
    button.setAttribute('aria-controls', 'group-detail');
    const subtitle = document.createElement('small');
    subtitle.textContent = count + (count === 1 ? ' student' : ' students');
    button.append(subtitle);
    return button;
  }));
  if (!overview.groups.length) groupList.textContent = 'No groups yet.';
  openGroup(selectedGroup);
  renderUnassigned();
  renderStudents();
  $('activity-list').replaceChildren(...overview.activity.map(item => {
    const entry = document.createElement('li');
    const student = overview.students.find(s => s.id === item.details.student_id);
    const teacher = overview.teachers.find(t => t.user_id === item.details.teacher_id);
    const actor = overview.teachers.find(t => t.user_id === item.actor_id);
    const subject = student?.email || item.details.email || item.details.assignment || item.details.group || teacher?.email || item.details.student_id;
    const move = item.action === 'Student moved' ? ' · ' + groupLabel(item.details.from_group) + ' → ' + groupLabel(item.details.to_group) : '';
    entry.textContent = item.action + (subject ? ' · ' + subject : '') + move +
      (actor ? ' · ' + actor.email : '') + ' · ' + new Date(item.occurred_at).toLocaleString();
    return entry;
  }));
  $('activity-empty').hidden = overview.activity.length > 0;
  message(text);
}

void authCaptcha.show();
$('admin-login').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  run(event.submitter, async () => {
    const captcha = authCaptcha.payload(message);
    if (!captcha) return;
    const credentials = {email: form.elements.email.value.trim(), password: form.elements.password.value, ...captcha};
    form.elements.password.value = '';
    try {
      session = await request('/auth/v1/token?grant_type=password', credentials, null);
      if (!session) {
        message(captchaRetryMessage);
        return;
      }
      await refresh('Signed in.');
    } catch {
      await signOutAdmin();
      throw Error('Could not sign in. Check your credentials and admin access.');
    }
    authCaptcha.hide();
    $('admin-login-panel').hidden = true;
    $('admin-dashboard').hidden = false;
    showSection(true);
  });
};
async function signOutAdmin() {
  const accessToken = session?.access_token;
  session = null;
  if (accessToken) await request('/auth/v1/logout?scope=local', {}, accessToken).catch(() => {});
}

$('admin-sign-out').onclick = async event => {
  event.currentTarget.disabled = true;
  try { await signOutAdmin(); }
  finally { location.reload(); }
};
$('invite-teacher').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  const email = form.elements.email.value.trim();
  if (event.submitter.value !== 'grant') {
    sendInvitation(email, event.submitter.value, event.submitter, form);
    return;
  }
  run(event.submitter, async () => {
    const result = await rpc('admin_enable_teacher', {teacher_email: email});
    if (!result) throw Error('No existing account found. Use Send invitation.');
    form.reset();
    await refresh('Teacher access granted.');
  });
};
$('bulk-emails').oninput = clearBulkPreview;
$('bulk-enroll').onsubmit = event => {
  event.preventDefault();
  const emails = [...new Set($('bulk-emails').value.toLowerCase().trim().split(/[\s,;]+/).filter(Boolean))];
  clearBulkPreview();
  if (!emails.length || emails.length > 200) { message('Enter between 1 and 200 email addresses.'); return; }
  const byEmail = new Map(overview.students.map(student => [student.email.toLowerCase(), student]));
  const labels = emails.map(email => {
    const student = byEmail.get(email);
    if (!student) return email + ' · No student account found';
    if (student.group_id === selectedGroup) return email + ' · Already in this group';
    bulkCandidates.push(student);
    return email + (student.group_id ? ' · Transfer from ' + groupLabel(student.group_id) : ' · Ready to add');
  });
  listItems('bulk-results', labels, '');
  $('bulk-transfer-row').hidden = !bulkCandidates.some(student => student.group_id);
  $('bulk-confirm').disabled = !bulkCandidates.length;
  $('bulk-preview').hidden = false;
};
$('bulk-confirm').onclick = event => {
  const groupId = selectedGroup;
  const memberships = bulkCandidates.filter(student => !student.group_id || $('bulk-transfer').checked)
    .map(student => ({student_id: student.id, expected_group: student.group_id}));
  if (!memberships.length) { message('Confirm transfers to add the selected students.'); return; }
  run(event.currentTarget, async () => {
    const count = await rpc('admin_bulk_enroll', {target_group: groupId, memberships});
    await refresh(count + (count === 1 ? ' student added.' : ' students added.'));
  });
};
$('group-form').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  const group = editingGroup;
  run(event.submitter, async () => {
    selectedGroup = await saveGroup(group, !!group?.archived_at, form.elements.name.value, form.elements.teacher.value);
    await refresh(group ? 'Group updated.' : 'Group created.');
    if (!$('groups').hidden) $('group-detail-title').focus();
  });
};
$('cancel-group').onclick = () => editGroup(null);
$('move-student').onchange = () => {
  const student = overview.students.find(item => item.id === $('move-student').value);
  const group = overview.groups.find(item => item.id === student?.group_id);
  setOptions('move-group', 'Unassigned', overview.groups
    .filter(item => !item.archived_at || item.id === group?.id)
    .map(item => [item.id, groupLabel(item.id)]));
  $('move-group').value = group?.id || '';
};
$('move-form').onsubmit = event => {
  event.preventDefault();
  run(event.submitter, async () => {
    await rpc('admin_move_student', {target_student: $('move-student').value, target_group: $('move-group').value || null});
    await refresh('Membership saved.');
  });
};
$('student-filter').oninput = renderStudents;
