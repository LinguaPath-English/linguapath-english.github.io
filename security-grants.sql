-- Run once on existing projects. Fresh installs get the same rules in supabase.sql.
begin;

revoke all privileges on table public.student_progress, public.teacher_admins
  from public, anon, authenticated;

grant select, insert, update on table public.student_progress to authenticated;

alter policy "Students can read their own progress"
  on public.student_progress to authenticated;
alter policy "Students can create their own progress"
  on public.student_progress to authenticated;
alter policy "Students can update their own progress"
  on public.student_progress to authenticated;

commit;
