# Awenue HR OS — Project Status

## Assessment (initial)
- No existing repo. Requirements PDF (`Complete_HRMS_Product_Requirements.pdf`) was not provided; modules taken from the master instruction.
- Stack chosen: React+Vite+Tailwind / Express / PostgreSQL+Prisma / JWT (modular monolith).

## Milestones
| # | Scope | Status |
|---|-------|--------|
| 1 | Auth, DB connection, app foundation (layout, nav with 23 modules, route protection) | Done (run and confirmed by user) |
| 2 | Organization (departments, designations, teams, locations, hierarchy) | Done (run and confirmed by user) |
| 3 | Employee management (CRUD, IDs, reporting managers, activate/deactivate, login accounts) | Done (user proceeded to Milestone 4) |
| 4 | Roles & access control (roles, permissions, users, passwords), company settings | Done (user proceeded to Milestone 5) |
| 5 | Leave (types, balances, requests, approvals, holidays) + in-app notifications | Done (user proceeded to Milestone 6) |
| 6 | Attendance (check-in/out, daily view, manual entry, corrections, monthly report, CSV) | Code written, NOT yet run; run `npm run test:unit` then `npm run test:attendance` |
| 7 | Announcements (read/unread), self-service (profile, contact edits), dashboard | Code written, NOT yet run; run `npm run test:unit` then `npm run test:milestone7` |
| D1 | Document Management (company library, personal documents, secure storage, expiry tracking) | Code written, NOT yet run; run `npm run test:unit` then `npm run test:documents` |
| E1 | Expense & Reimbursement (categories with limits, claims in paise, receipts, manager/HR approval, payment) | Code written, NOT yet run; run `npm run test:unit` then `npm run test:expenses` |
| R1 | Recruitment & ATS (openings, candidates and pipeline, stage rules, interviews and feedback, hiring into employees) | Code written, NOT yet run |
| C1 | Communication upgrade (audience targeting, scheduled posts, acknowledgements, pinning, reach stats) | Code written, NOT yet run; run `npm run test:unit` then `npm run test:recruitment-comms` |
| C2 | Communication redesigned as a WhatsApp-style messenger (direct chats, groups, ticks, replies, announcements channel) | Code written, NOT yet run; run `npm run test:unit` then `npm run test:chat` |
| 8 | Shift & Schedule Management (shift patterns, roster, bulk assignment, late check-ins) | Code written, NOT yet run; run `npm run test:unit` then `npm run test:shifts-onboarding` |
| 9 | Onboarding (templates, plans with due dates from joining date, owner-based tasks, auto-complete) | Code written, NOT yet run; same test as above |
Post-MVP: ATS, Onboarding, Shifts, Documents, Assets, Tasks, Expenses, Offboarding, Payroll, Performance, L&D, Analytics, Workflow automation, Compliance.

## Architecture decisions
- Modular monolith; each module = `routes / controller / service / validation`; modules talk only through services in `shared/`.
- One `Employee` identity; every module references `employeeId`.
- Permissions enforced server-side via `requirePermission('module.action')`.
- Single-company now; `companyId` deliberately omitted to avoid over-engineering (add via migration later).
- Soft delete (`deletedAt`) + `createdById/updatedById` on core tables.

## Module dependency structure
shared/ (auth, permissions, audit, notifications, approvals, storage)
  ← organization ← employees ← { attendance, leave, announcements, selfService }
  ← dashboard, reports (read-only consumers of the above)
Leave/attendance approvals use shared `approvals`; all mutations call shared `audit`; state changes call shared `notifications`.

## Folder structure
```
awenue-hr-os/
  PROJECT_STATUS.md
  client/src/{app,components/ui,layouts,modules/<module>,lib,routes}
  server/
    prisma/{schema.prisma,seed.js}
    src/
      app.js  server.js  config/env.js
      middleware/{auth,permission,validate,rateLimit,error}.js
      shared/{audit,notifications,approvals,storage}/
      modules/{auth,users,organization,employees,leave,attendance,announcements,dashboard,reports,settings}/
```

## Milestone 1 contents
- Server: env validation, Prisma client, `authenticate` (JWT + fresh DB role/permission load, blocks deactivated users), `requirePermission`, zod `validate`, central error handler, helmet/CORS/global + login rate limits, shared `audit` service, `/api/auth/{login,me,logout}`, seed (21 permissions, 4 roles, admin user).
- Client: Vite+React+Tailwind, login page, auth context, protected routes, collapsible sidebar listing all 23 modules by status (none marked Available yet), Home page.

## Milestone 2 contents
- API `/api/org/{departments,designations,teams,locations}` (list/search/paginate, get, create, PATCH, soft delete) + `/api/org/hierarchy`. Permissions: `organization.read` / `organization.manage`.
- One generic `org.crud.js` serves all four entities: duplicate check (re-creating a soft-deleted name restores it), delete guards (children/teams/employees), audit log on every change.
- Department parent validation incl. cycle prevention.
- Client: reusable `CrudPage`, `Modal`/`ConfirmDialog`, toasts; Organization page with tabs; Organization marked Available.
- Deferred to Milestone 3 (needs Employee records): reporting managers, team leads, employee assignment.
- Smoke test: `cd server && npm run test:org` (API must be running).

## Milestone 3 contents
- API `/api/employees`: list (search by name/ID/email tokens, filters: department, designation, team, location, manager, category, status; pagination), get (with direct reports), create, PATCH, activate/deactivate, create login (`/:id/account`), `/lookup/roles`.
- Unique IDs `AWN-0001…` from an atomic `Counter` table (new model; run `npx prisma db push`).
- Validation: email/date rules, team must belong to department, manager must exist/be active, no self or looped reporting chains.
- Confidential fields (date of birth, gender, address) are returned only to users with `employees.update` or to the employee themselves.
- Deactivating an employee disables their login immediately; users cannot deactivate themselves.
- Creating a login needs `users.manage` (Super Admin only in the seed; grant to HR Admin in `prisma/seed.js` if wanted).
- Audit entries: CREATE, UPDATE (changed fields only), ACTIVATE, DEACTIVATE, ACCOUNT_CREATE.
- Client: employee list with filters, add/edit form, profile page, manager picker. Employees marked Available.
- Smoke test: `cd server && npm run test:employees`.

## Milestone 4 contents
- `/api/access`: permissions list; roles CRUD (system roles: Super Admin locked, others keep their name and cannot be deleted; custom roles fully editable; delete blocked while users hold the role); users list/search, change role, activate/deactivate, admin password reset.
- Safety rules: cannot change/deactivate yourself, cannot remove the last active Super Admin, cannot activate a user whose employee is inactive. Permission changes apply on the user's next request.
- `/api/auth/change-password`; password change/reset invalidates older tokens (`User.passwordChangedAt`, new column: run `npx prisma db push`).
- `/api/settings` (GET any signed-in user, PUT needs `settings.manage`): company details, work week/standard hours, timezone, fiscal year start, employee ID prefix. Shared reader in `shared/settings/settings.service.js`; employee IDs now use the configured prefix.
- `prisma/seed.js` no longer resets customised role permissions on re-seed (Super Admin is always synced to all permissions).
- Client: Roles & Access Control (Users, Roles & permissions tabs), Company Settings, change-password dialog, company name in header. Both modules marked Available.
- Smoke test: `cd server && npm run test:access`.

## Milestone 5 contents
- `/api/leave`: leave types (create/edit/deactivate), holiday calendar, balances (own, HR view, HR adjustment), day calculation, requests (apply, list by scope mine/team/all, details with history, approve, reject, cancel).
- Rules: working days come from Company Settings (work week) minus public holidays; half-day only for a single day; leave cannot span two leave years (leave year starts at the fiscal-year start month); overlapping pending/approved requests blocked; pending days are reserved against the balance; unpaid types are not balance-limited; rejection needs a reason.
- Who can decide: the applicant's reporting manager (`leave.approve`) or HR (`leave.manage`); nobody can decide their own request. Approval deducts the balance atomically; cancelling approved future leave restores it (HR can cancel any; employees only before the start date).
- Balances are created lazily per employee per leave year from each type's default days; HR can adjust a single allocation.
- Shared `notifications` service + `/api/notifications` (list, unread count, mark read/all). Approvers are notified of new requests (manager, or HR when there is no manager), applicants of decisions. Bell with unread badge in the header.
- Client: Leave page tabs (My leave, Team requests, All requests, Balances, Holidays, Leave types), apply dialog with live day count, request history dialog. Leave marked Available.
- Tests: `npm run test:unit` (11 pure date-logic tests, no database) and `npm run test:leave` (55 API checks).
- Schema: `LeaveRequest.halfDay` added (run `npx prisma db push`). Employee date validation moved to `shared/validation/dates.js`.

## Milestone 6 contents
- `/api/attendance`: self check-in/out (uses company timezone for the day), today, my-month calendar with summary; corrections (request within 60 days, manager/HR approve or reject, applied to the record on approval); HR daily view with counts; HR manual entry (times or status, reason required); monthly report (JSON, plus CSV for all matching employees).
- Status rules: a stored record always wins. Otherwise: before joining = none; public holiday; week off; approved leave; future = none; past working day = absent. Worked under half the standard day = half day.
- Shared pieces: `shared/approvals/approvers.js` (manager, else HR holders; never the requester) now used by leave and attendance; leave exposes `approvedLeaveDates` and `publicHolidayDates` for other modules.
- Permissions: `attendance.self`, `attendance.read`, `attendance.approve` (managers, Manager role), `attendance.manage` (HR).
- Pure logic is unit-tested without a DB: `attendance.time.js` (timezone conversion, DST-aware) and `attendance.logic.js` (status rules, month summaries).
- Client: My attendance (punch card and monthly calendar with correction requests), Team corrections, Corrections (HR), Daily, Monthly report with CSV download. Attendance marked Available.

## Milestones 8-9 contents
- Shifts (`/api/shifts`, `/api/schedule`): shift patterns with start, end, break, late grace; roster per employee per day (shift, week off or unscheduled, max 31 days); bulk assignment (up to 200 employees and 366 days, skip non-working days optional) that replaces existing entries; self view `/schedule/my`. Permissions `shifts.read`, `shifts.manage`, `shifts.self`.
- Attendance now uses the schedule: check-in records `lateMinutes` against the shift start plus grace; scheduled week-offs show as WEEKEND; monthly summary includes `late`.
- Onboarding (`/api/onboarding`): templates (tasks with category, owner role HR/manager/new hire, due days relative to joining date); starting a plan copies tasks and assigns owners (manager resolved from reporting line); owners mark tasks done/skipped/reopened; plan auto-completes when all tasks are done or skipped and reopens if a task is reopened; cancelling plans and restarting after cancellation. Permissions `onboarding.manage`, `onboarding.self`.
- Client: Shift & Schedule (Roster with bulk assign, Shift patterns, My schedule); Onboarding (Plans, Templates, My onboarding, My tasks). Both marked Available.
- Schema changes: `Shift`, `ScheduleEntry`, `OnboardingTemplate`, `OnboardingTemplateTask`, `OnboardingPlan`, `OnboardingItem`, enums, `Attendance.lateMinutes`, and back-relations on `Employee`. Run `npx prisma db push`.
- Tests: `npm run test:unit` (now 42 pure tests) and `npm run test:shifts-onboarding` (55 API checks).

## Milestone 7 contents (MVP complete, pending run)
- Announcements (`/api/announcements`): feed for everyone with read/unread state, unread filter, mark one or all read; HR manage list with draft/published/expired status, create (publish now or save as draft), publish a draft (notifies everyone once), edit, soft delete. Published posts cannot be unpublished. Expiry is the end of the chosen day.
- Dashboard (`/api/dashboard`): one call builds the home screen. Everyone gets greeting, today's check-in state, unread announcements, pending own leave and upcoming holidays. Sections are added by permission: approvals (leave.approve, attendance.approve, leave.manage, attendance.manage), company headcount, departments and work anniversaries (employees.read), attendance today (attendance.read or manage), recent activity (audit.read). Birthdays are deliberately not shown.
- Self-service (`/api/self/profile`): own profile including confidential fields; employees may change only phone and address (`profile.self`). Every change is audit logged.
- Client: Dashboard is the Home screen; Announcements (Feed, Manage); Self-Service (profile, quick links). Dashboard shown via the Home link, so it is hidden from the module list.
- Permission added: `profile.self`. Re-running the seed grants it to Super Admin; for HR Admin and existing roles, tick it in Roles & Access Control (it is already in the default Employee/Manager sets on new databases).

## Document Management contents (post-MVP)
- `/api/documents`: list by scope (company, personal, all for HR) with search, category, employee filter and expiring-in-30-days filter. Upload is a raw file body with metadata in the query string (max 10 MB). Download is authenticated and sent as an attachment with `nosniff` and `no-store`. HR can soft-delete.
- Security: file type is detected from the bytes (PDF, PNG, JPEG, DOCX); the name and declared type are ignored. Files are stored under random names in `DOCUMENT_DIR` (default `server/storage/documents`), never in a public folder, and their names are never shown. Downloads and uploads are audit logged. Employees see company documents and their own; other employees' documents return 404.
- Personal document uploads notify the employee.
- Client: Documents screen (Company library, My documents, All documents for HR with upload). Self-service links to it.
- Permissions: `documents.read` (in the default Employee and Manager sets), `documents.manage` (HR).

## Expense & Reimbursement contents (post-MVP)
- `/api/expenses`: categories (name, optional per-item limit, receipt required or optional, active flag). Claims: create, edit title while draft, add/edit/remove expenses while draft, cancel or withdraw, revise after rejection, submit, approve or reject (reason required), mark paid with a payment reference. Lists by scope mine, team (manager) or all (HR).
- Workflow: DRAFT -> SUBMITTED -> APPROVED or REJECTED (back to DRAFT on revise) -> PAID. Submit is blocked without receipts where the category requires one. Nobody decides their own claim. Approval goes to the reporting manager, or HR when there is no manager.
- Money is stored in paise (`amountMinor`) to avoid floating-point errors. Dates: no future expenses, none older than 365 days.
- Receipts are stored as personal documents through the document store, so the same type checks, random names and access rules apply. Replacing a receipt soft-deletes the old one. Receipts appear in the employee's My documents.
- Permissions: `expenses.self` (default for everyone), `expenses.approve` (managers), `expenses.manage` (HR). Each decision, submission, payment and category change is audit logged.

## Recruitment & Communication contents (post-MVP)
- Recruitment (`/api/recruitment`): job openings (department, designation, location, type, number of positions, draft/open/on hold/closed). Candidates are reused by email. Applications move through Applied, Screening, Interview, Offer, then Hired, or Rejected or Withdrawn. Every move is recorded. Rejection needs a reason. Interviews can only be scheduled at the interview stage and go to an interviewer with a login, who submits feedback and a pass/fail result. Hiring needs an offer and creates the employee record through the employee module; the position count fills up and the opening closes when full.
- Communication upgrade (`/api/announcements`): posts target everyone, a department, a location or a team. Feed visibility follows the employee's own department, location and team. Posts can be published now or scheduled; scheduled posts appear automatically at their time and notify the audience once (sent lazily on the next read or change, so no background worker is needed). Policy notices can require acknowledgement. Posts can be pinned. HR sees reach: audience size, read count and acknowledgement count.
- Permissions: `recruitment.read` (Manager and HR; needed for interviewers), `recruitment.manage` (HR).

## Messenger contents (post-MVP)
- `/api/chat` (permission `chat.use`): people directory (names only, active accounts), conversation list with last message, unread counts and ticks, direct chats (one per pair of people), group chats (admins, rename, add, remove, leave; the longest-standing member becomes admin when the last admin leaves), messages up to 2000 characters with replies and older-message paging, delete for everyone within 48 hours, system messages ("X added Y").
- Ticks: one grey = sent, two grey = delivered (the person's app has loaded the chat list or thread), two blue = read; in groups they turn blue only when everyone has read.
- Privacy: only members can read a conversation, including HR and Super Admin. Audit logs record group creation, member changes and deletions but never message text. Removed members lose access to the group immediately. HR (`chat.manage`) can create a group from a whole department.
- Client: the Communication page (route `/announcements`) is a two-pane messenger. "Company announcements" is the first chat: official posts as bubbles, pinned strip, acknowledge button, HR composer and manage view. Header shows unread count next to the module in the sidebar.
- Updates arrive by polling (open chat every 4 s, chat list every 8 s, sidebar badge every 15 s); there are no websockets yet.

## Design and stability pass (no new modules)
- Shared design system: `client/src/index.css` defines the button (`btn`, `btn-primary/secondary/danger/success/outline-danger/ghost`, `btn-sm`), card, table, tab, page-title and loading styles used by every screen; `tailwind.config.js` adds the full brand scale, system-font stack and animations. 48 + 60 hand-styled buttons, 13 pagination blocks (now `Pager`), 20 tables, 10 tab bars, 16 titles and 35 loading states were moved onto these shared styles, so the look can now be changed in one place.
- App shell rewritten: responsive layout with a mobile menu drawer, collapsible sidebar that remembers its state, account menu (change password, sign out), Ctrl/Cmd+K global search (modules and, with permission, employees), unread chat badge, and navigation that only lists modules the signed-in user can open. Unfinished modules sit in a collapsed "On the roadmap" group.
- Dialogs: Escape closes only the top dialog, page scroll is locked, long content scrolls inside the dialog, three widths (md, lg, xl; wide editors such as expense claims and candidates use the larger sizes), bottom-sheet style on phones, focus moves into and back out of the dialog.
- Toasts stack (max four), errors stay longer, each can be dismissed; notification dropdown fits small screens.
- Login redesigned (brand panel, show/hide password); Dashboard redesigned with a "Needs your attention" list that now includes expense claims; roadmap page friendlier.
- An error boundary keeps the menu usable if one screen crashes.
- Bugs fixed: "today" and the current month came from UTC, giving the wrong day for India during the first hours of each day (attendance, daily view, report, expenses, shifts now use the company timezone); attendance clock now ticks; chat height on phones; chat gains a jump-to-latest button and wraps very long words; announcements channel no longer jumps to the bottom on every refresh; self-service no longer promises payslips; dashboard was missing expense approvals.
- Verified here: every import in client and server resolves (bundler check), CSS parses, 57 unit tests pass. Not verified here: how it looks and behaves in a browser (no browser or installed UI packages in the authoring sandbox).
- Optional clean-up: `client/src/pages/Home.jsx` is no longer used and can be deleted.

## Known issues
- Messenger: text only (no files, images, voice or emoji picker); no typing indicators or online status; polling instead of push (a few seconds of delay); no message editing; no per-chat mute or archive; HR cannot moderate private chats by design; permission `chat.use` is granted once to HR Admin, Manager and Employee when the seed first creates it. For any other role, tick Chat in Roles & Access Control.
- Recruitment: no public careers page or candidate self-service; no resume upload (candidates are stored without files); no email to candidates; interviewers need `recruitment.read`, which only Manager and HR hold by default. Scheduled announcements are notified on the next feed or manage request after their time, not at the exact minute.
- Expenses: single currency (INR); no pro-rata or mileage calculations; no approval amount thresholds; receipts appear among personal documents; no reimbursement via payroll yet (the payment reference is recorded only).
- Document Management: no versioning, no virus scanning, no encryption at rest (use an encrypted disk for `DOCUMENT_DIR`), no metadata edit screen yet. Soft-deleted files stay on disk for retention; a purge job is not built. Back up `DOCUMENT_DIR` with the database.
- Milestone 7: 3 new date unit tests pass; API, UI and smoke test are only syntax-checked. Run `npm run test:milestone7` before relying on it; if it fails, set `announcements`, `self-service` back to `development` in `client/src/config/modules.js`.
- Self-service Documents is a placeholder until the Document Management module (post-MVP) is built.
- Announcements go to all active users only; no department or role targeting yet. Notifications for a publish are created in one batch per publish.
- Shifts: a scheduled shift on a company non-working day is not honoured (the company work week still decides working days). Check-out early/overtime is not calculated. Overnight shifts are allowed for display but lateness is measured against the start on the day of check-in.
- Onboarding: no automatic reminders or overdue emails yet (overdue is shown in the app only). Plans are one per employee at a time.
- Seed: re-running `npm run db:seed` grants the new permissions to Super Admin only. Tick Shift & Schedule and Onboarding for HR Admin in Roles & Access Control.
- Attendance: no geolocation or IP restrictions; check-in times come from the server clock; no shift scheduling (planned with Shifts); overtime is not calculated; the daily view shows every active employee, including those without a manager relationship.
- Schema: Attendance gets `updatedById` and new `source` values (run `npx prisma db push`).
- Leave: no pro-rating for mid-year joiners, no carry-forward, no leave-year rollover tooling (new year balances are created from type defaults on first use). Dates use UTC; no team leave calendar yet. Notifications are polled every 60s (no push).
- Manager approval covers direct reports only (not skip-level).
- New permissions added in future milestones need `npm run db:seed` (Super Admin picks them up automatically; assign them to other roles in the UI).
- Users are created via employees (or the seed); there is no standalone "create user" screen.
- Audit log viewer is not built yet (entries are recorded); planned with reports.
- Smoke tests leave tagged test data (departments, deactivated employees) behind; there is no employee delete by design (deactivate only).
- JWT stored in localStorage (acceptable for MVP; revisit with httpOnly cookies + CSRF).
- No `package-lock.json` yet (generated on first install).
- No automated tests yet.
