const project = 'https://hkqjmbitooohvzjrpqwl.supabase.co';
const key = 'sb_publishable_pPQjL-x6W5jMPmZomRNSGg_bdpcex76';
const $ = id => document.getElementById(id);
let session;
let overview;
let editingGroup = null;
let busy = false;
const message = text => { $('admin-message').textContent = text; };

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

async function refresh(text) {
  overview = await rpc('admin_group_overview');
  editGroup(null);
  setOptions('move-student', 'Choose a student', overview.students.map(s => [s.id, s.email]));
  $('move-student').dispatchEvent(new Event('change'));
  showRows('teacher-list', overview.teachers.map(teacher => [
    teacher.email + ' · ' + (!teacher.active ? 'Disabled' : teacher.confirmed ? 'Active' : 'Email confirmation pending'),
    ...(teacher.user_id === session.user?.id ? [] : [actionButton(teacher.active ? 'Disable access' : 'Enable access', button =>
      run(button, async () => {
        await rpc('admin_set_teacher_access', {target_teacher: teacher.user_id, enabled: !teacher.active});
        await refresh('Teacher access updated.');
      }))]),
  ]), 'No teachers yet.');
  showRows('group-list', overview.groups.map(group => {
    const teacher = overview.teachers.find(t => t.user_id === group.teacher_id);
    const count = overview.students.filter(s => s.group_id === group.id).length;
    return [
      group.name + ' · ' + (teacher?.email || 'No teacher') + ' · ' + count + ' students' + (group.archived_at ? ' · Archived' : ''),
      actionButton('Edit', () => { editGroup(group); $('group-form').elements.name.focus(); }),
      actionButton(group.archived_at ? 'Restore' : 'Archive', button => run(button, async () => {
        await saveGroup(group, !group.archived_at);
        await refresh(group.archived_at ? 'Group restored.' : 'Group archived.');
      })),
    ];
  }), 'No groups yet.');
  renderStudents();
  $('activity-list').replaceChildren(...overview.activity.map(item => {
    const entry = document.createElement('li');
    const student = overview.students.find(s => s.id === item.details.student_id);
    const teacher = overview.teachers.find(t => t.user_id === item.details.teacher_id);
    const actor = overview.teachers.find(t => t.user_id === item.actor_id);
    const subject = student?.email || item.details.email || item.details.group || teacher?.email || item.details.student_id;
    const move = item.action === 'Student moved' ? ' · ' + groupLabel(item.details.from_group) + ' → ' + groupLabel(item.details.to_group) : '';
    entry.textContent = item.action + (subject ? ' · ' + subject : '') + move +
      (actor ? ' · ' + actor.email : '') + ' · ' + new Date(item.occurred_at).toLocaleString();
    return entry;
  }));
  message(text);
}

$('admin-login').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  run(event.submitter, async () => {
    const credentials = {email: form.elements.email.value.trim(), password: form.elements.password.value};
    form.elements.password.value = '';
    session = await request('/auth/v1/token?grant_type=password', credentials, null);
    try {
      await refresh('Signed in.');
    } catch (error) {
      session = null;
      throw error;
    }
    $('admin-login-panel').hidden = true;
    $('admin-dashboard').hidden = false;
  });
};
$('admin-sign-out').onclick = () => location.reload();
$('invite-teacher').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  run(event.submitter, async () => {
    const result = await request('/functions/v1/invite-teacher', {email: form.elements.email.value.trim()}, await token());
    form.reset();
    await refresh(result.message);
  });
};
$('group-form').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  const group = editingGroup;
  run(event.submitter, async () => {
    await saveGroup(group, !!group?.archived_at, form.elements.name.value, form.elements.teacher.value);
    await refresh('Group saved.');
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
