# LinguaPath

Classroom dashboard (2026-10-18): run `classroom.sql` after the existing Supabase/teacher setup. It adds a teacher-only all-account roster (excluding teachers), authenticated class assignments with teacher-only create/archive RPCs, and retains protected account deletion for accounts without progress. This project represents one class: every student account can read active assignments, but only authorized teachers see other students' progress. No accounts are deleted by the migration. Teachers can open student details, see clear attention flags and cloud-receipt times, create assignments, and view completion; deletion is inside student Account settings. New answered exercises store immutable per-attempt activity records, merged by ID across devices; recall reviews do not count. Weekly comparisons require 14 recorded days and never invent old history. Assignment credit is answered attempts after creation, including retries, not a proficiency grade; late completion is labelled, archiving retains the assignment, and an explicit progress reset clears activity/credit. Run `node tests/classroom.cjs` and the existing suites. The isolated QA server has fake roster and assignment backends; no real class assignment is created by QA. The production migration and rollback-only authorization/create/archive checks succeeded on 2026-10-18.

Meaningful achievements: seven learning badges reward distinct corrected mistakes (5), successful delayed recalls (10 different questions), explicit speaking self-checks (5), saved changed writing revisions (5), practice across four skills, completion of a full skill tier including mandatory reviews, and five 10-exercise goal days within any seven-day calendar window. Existing eight milestone badges remain in a secondary section. Earned evidence and up to three profile favorites sync per account; missing a day never removes a badge, but an explicit progress reset does. New action history starts with this release; existing verified writing revisions, skill progress, and totals count. Speaking and writing badges are practice achievements, not automatic quality grades. Run `node tests/achievements.cjs`; `/qa-achievements` in the isolated QA server uses near-threshold fictitious data for browser checks. No Supabase migration is required.

Privacy & Help: `privacy.html` is public and linked from the student login, profile menu, and teacher page. It describes Supabase account/progress storage, local caches, teacher visibility, temporary microphone recordings, account-deletion requests, and common troubleshooting. Students are directed to contact their teacher through their usual class communication channel; the page publishes no personal email address. It uses system fonts and no JavaScript, tracking, or contact-form service. Review the notice when data handling changes; it is a description of implemented behavior, not a legal-compliance certification.

Learning quality improvements: incorrect-answer feedback contrasts the selected answer with the correct choice and its explanation/source evidence. Corrected mistakes enter account-synced recall practice after 3 days; successful recalls return after 7, 15, then 30 days, and a missed recall returns after 1 day. Recall sessions are separate from lessons: they never move the saved lesson cursor, clear mandatory tier reviews, or award tier/daily/achievement credit. Reloading keeps answered recall schedules; unanswered recalls stay due. Existing mistakes enter scheduling when next answered, without inventing historical dates. No database migration is needed.

The teacher dashboard and CSV now show inactivity (7 days without recorded exercises), lowest skill completion (not a proficiency grade), delayed reviews due, and recurring question difficulties tracked since this release. Use “Show students needing attention” to filter. Save status explicitly warns before switching devices with unsynced changes. Resume buttons name the skill, mobile controls support larger text, and particles respond to live reduced-motion changes and pause in hidden tabs.

Run `node tests/learning-tools.cjs` and the existing regression tests. For safe browser checks, run `node tests/serve-qa.cjs` and open `http://127.0.0.1:8766/qa` or `/qa-teacher`; these use fictitious local data, not student accounts. Never use real credentials in QA fixtures.

Writing practice: all 300 lessons start with multiple-choice answers and include lesson-specific explanations and aligned optional writing prompts and examples. After checking an answer, students can continue immediately or open optional writing practice with a word counter, autosave, and save button. No draft or review checkboxes are required to continue. Original writing and latest revisions sync with each account and appear in Profile → My writing portfolio and in teacher reports. Quiz scores do not grade free writing. Existing progress is preserved. Run `node tests/writing.cjs` for task coverage, optional-writing flow, and portfolio merge checks.

Question-quality revision: 140 writing questions and 47 reading questions have revised prompts or choices. Writing Tier 3 now has 100 distinct tasks rather than 80 tasks with reordered duplicates. All 300 speaking lessons now have explicit communication goals, four complete answer choices, and specific explanations. Each tier practises 20 communication skills in five concrete contexts; advanced tasks focus on qualification, attribution, constraints, and negotiation rather than philosophical knowledge or agreement with a preferred belief. The authored source is `speaking-curriculum.cjs`; the site reads the resulting entries in `questions.json` with no extra runtime dependency. This is not an official exam-level calibration. Lesson IDs remain unchanged, and already-graded sessions keep their original question snapshot across bank updates. Run `node tests/question-quality.cjs` to check answer integrity, task coverage, stable IDs, answer-length cues, and graded-session compatibility.

LinguaPath is a lightweight English-practice website for Cambridge Linguaskill learners. It runs as a static site—there is no build step or package manager.

**Live site:** https://linguapath-english.github.io/

## Features

- Listening, Reading, Writing, and Speaking practice
- Tier progression based on correct answers
- Daily practice goal, streaks, review history, and achievements
- Daily motivational quotes and a randomized three-minute warm-up
- Light and dark themes, with a mouse-reactive particle background
- Email sign-in and cloud-synced student progress using Supabase

## Run locally

From the repository root, start a small local web server:

```sh
STATIC_DIR="$(node scripts/static-assets.cjs)"
python3 -m http.server 8000 --bind 127.0.0.1 --directory "$STATIC_DIR"
```

Then open http://localhost:8000. A local server is recommended because the app loads its question and quote data from JSON files.

## Supabase setup

The site uses Supabase Auth and the `student_progress` table to keep each signed-in learner’s progress separate and available across devices.

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase.sql`](supabase.sql) to create the progress table and row-level security policies.
3. In `supabase-auth.js`, set `SUPABASE_URL` and `SUPABASE_KEY` to your project URL and **publishable** key.
4. Enable email sign-in in Supabase Auth. Configure the site URL and allowed redirect URLs for your deployed site. The browser uses the fixed official LinguaPath origin for auth email redirects.
5. Deploy the site and test account creation, sign-in, sign-out, password recovery, and progress syncing.
6. For a fresh group-enabled project, create and confirm the owner account first.
   Apply `teacher-delete.sql` and `classroom.sql`, then run `groups.sql` with
   `REPLACE_WITH_OWNER_UUID` set to that account’s Auth user ID. Apply
   `teacher-group-links.sql` before opening enrollment. See the group release checklist below.
7. For an existing project, apply [`security-grants.sql`](security-grants.sql)
   to restrict API roles to the table privileges required for progress sync.
   Keep the current group migrations in place.

The publishable key is intended for browser use; database access is restricted by the row-level security policies. Never put a Supabase `service_role` or other secret key in this repository or in browser code.

## Quick checks

Run `node tests/smoke.cjs` to check save status, teacher controls, and answer feedback without touching real accounts.

Run `node tests/progress-sync.cjs` for concurrent-device saves, conflicting writes, offline reloads, retry deduplication, and reset protection. Progress saves use a persistent per-account outbox and conditional updates of the existing `student_progress` table; no additional SQL migration is needed.

## Deploy with GitHub Pages

The live site is served from the repository’s `main` branch. To publish changes, push or merge them to `main`, then check the repository’s **Settings → Pages** to confirm the Pages source is configured for the branch and root folder. GitHub Pages publishes the static files. The Jekyll exclusions in `_config.yml` keep migrations, tests, source maps, and server/tooling files out of the Pages artifact.

## Project files

- `index.html` — page structure and content
- `style.css`, `liquid-navigation.css`, `achievements.css`, `ambient-background.css` — visual styles
- `script.js` — practice flow, navigation, profiles, and progress UI
- `questions.json` — exercise bank
- `quotes.json` — daily quote collection
- `achievements.js` — achievement tracking and display
- `supabase-auth.js` — Supabase authentication and cloud progress sync
- `sync-indicator.js` — visible save status and retry control
- `supabase.sql` — progress table and row-level security policies
- `teacher-delete.sql` — teacher-only progress access and account removal functions; run this in the SQL Editor after `supabase.sql`
- `teacher.html`, `teacher.js`, `teacher.css`, `teacher-upgrades.css` — protected teacher progress dashboard


### Question bank

Browse questions at [question-bank.html](https://linguapath-english.github.io/question-bank.html),
or open **Question bank** at the top of the teacher dashboard.

Edit `questions.json` as the source of truth. Then run `node scripts/split-questions.cjs`
and commit the generated `question-sets/` files with it. Run
`node scripts/split-questions.cjs --check` to check that the files match.
Keep the skill, tier, and number of existing questions stable so saved progress can find them.

### Admin and teacher groups

- `admin.html` is the owner dashboard. It includes teacher invitations, group
  assignment and archiving, bulk enrollment with a transfer preview, and recent activity.
  The Groups view shows each roster, teacher, assignments, and a progress shortcut.
- Each active group has one assigned teacher. A teacher may have several groups.
  A student has one group membership at a time. Moving a student leaves their
  account and progress intact. Archived groups remain available to the admin.
- The teacher dashboard scopes reports, CSVs, and assignments to the selected
  group. Only admins can delete student accounts.

- Teachers can create one active group from their dashboard, show its student
  join QR code, and disable it to generate a new one. Students sign in and confirm
  before joining. Existing group members ask for a transfer.
- Deleting a group closes it and releases its roster. Student accounts and
  saved progress stay available, and the teacher can create another group.
- Apply `teacher-group-links.sql` to Supabase after `groups.sql` to enable these controls.

#### Release checklist

1. Test the migration and invite flow in a disposable Supabase project first.
   Apply the existing schema and classroom migrations, then `groups.sql`.
   Replace `REPLACE_WITH_OWNER_UUID` in `groups.sql` and the optional cutover script with the existing confirmed owner’s Auth user ID.
2. Deploy the `invite-teacher` Supabase Edge Function. Add
   `https://linguapath-english.github.io/teacher-setup.html` to the project's
   allowed Auth redirects and test delivery, resend, and password setup. Grant access
   for existing accounts from its separate admin action.
   The function uses the project service role key from its server environment.
3. Plan a short cutover for the teacher dashboard. `groups.sql` revokes the
   old shared roster endpoints and changes assignment visibility immediately.
   Publish the new frontend and apply the SQL and cutover in the same window.
   Do not reapply `classroom.sql` or `teacher-delete.sql` after enabling groups.
4. Before running `groups-cutover.sql`, review the existing class roster and
   assignments. The script adds existing students to **Original class**, and
   keeps existing assignments unassigned by default. Set `adopt_assignments`
   to true only if those assignments should all go to that class. Otherwise place them
   individually from **Unassigned assignments** in Admin. Compare the
   returned membership and progress counts against the original roster.
5. Verify teacher isolation, one student move, and assignment visibility with
   two test groups before adding real teacher accounts. To rerun the SQL
   isolation test, use `tests/group-isolation.sql` in a disposable database
   initialized with the owner UUID used by that test.

### Auth hardening

On an existing group-enabled project, apply `auth-grants.sql` to require a
confirmed account before promoting an existing student. Pending staff invites
are allowed only when issued by Auth and the account has no password set.

In Supabase, keep email confirmation enabled and unused OAuth providers and
manual linking disabled. Keep the Auth site URL on the official HTTPS origin.
For a separate development project, use its own approved redirect URLs.
The browser normalizes account-specific messages, while the hosted Auth API
controls HTTP status codes and rate limits.

#### CAPTCHA rollout

Create a Cloudflare Turnstile Managed widget restricted to
`linguapath-english.github.io`. Set the public site key in `auth-captcha.js`
and update that script's version in the student, teacher, and admin pages.
An empty site key leaves the widget inactive. After GitHub Pages serves the
configured widget on all three pages, enable **CAPTCHA protection** in
Supabase Auth → Attack Protection. Select Turnstile and save the widget's
secret there. Only the public site key belongs in the repository.

Run `node tests/auth-signup.cjs` and verify the deployed sign-in, signup,
confirmation resend, and reset-email flows with controlled test accounts.
Already-issued reset links and session refreshes don't require a challenge.

### Frontend security

The six public pages enforce page-specific CSP through HTML metadata. Script
sources are same-origin, plus Cloudflare Turnstile on sign-in pages only.
Turnstile's loader changes independently and must be loaded from Cloudflare's
documented URL. The QR library is vendored. The question bank and privacy page pin inline styles by hash. The student,
teacher, and admin pages permit inline CSS for dynamic styles and Turnstile.
Inline scripts and evaluation are blocked.

GitHub Pages does not serve custom response headers. To run the header-enabled
configuration on a Caddy host, stage with `node scripts/static-assets.cjs`, set
`LINGUAPATH_STATIC_DIR` to the printed directory and
`LINGUAPATH_SITE_ADDRESS` to the site's address, then run
`caddy run --config deploy/Caddyfile --adapter caddyfile`. The response policy
blocks framing and is enforced alongside each page's resource policy. If
changing the public origin, update Supabase Auth callbacks, invitation CORS and
redirects, the Turnstile hostname, and the canonical group join URL before cutover.

Supabase production uses the official HTTPS root as its Site URL. The explicit
redirect list contains the official root, the exact `/teacher-setup.html` URL,
and the previously approved development root `http://localhost:8000/`.
Supabase treats the Site URL origin as trusted. The app constructs its URLs
from that origin and forwards only a valid group UUID where applicable.
