// Role & permission system for Zero to Skill CRM.
// Shared by the API (enforcement) and the UI (what to show).
// Super Admin always has every permission and cannot be restricted.

export const PERMISSION_GROUPS = [
  {
    key: 'modules', label: 'Modules (sidebar access)',
    items: [
      { key: 'dashboard.view', label: 'Dashboard' },
      { key: 'admissions.view', label: 'Admission CRM (leads & follow-ups)' },
      { key: 'students.view', label: 'Students list' },
      { key: 'faculty.view', label: 'Faculty list' },
      { key: 'batches.view', label: 'Batches' },
      { key: 'courses.view', label: 'Courses' },
      { key: 'lms.view', label: 'LMS (lessons)' },
      { key: 'assignments.view', label: 'Assignments' },
      { key: 'community.view', label: 'Community' },
    ],
  },
  {
    key: 'actions', label: 'Actions',
    items: [
      { key: 'students.manage', label: 'Add / edit / delete students' },
      { key: 'students.view_passwords', label: 'See student login passwords' },
      { key: 'faculty.manage', label: 'Add / delete faculty' },
      { key: 'batches.manage', label: 'Create / edit / delete batches' },
      { key: 'lms.manage', label: 'Add / delete LMS modules & lessons' },
      { key: 'assignments.manage', label: 'Create, delete & grade assignments' },
      { key: 'community.groups', label: 'Create & manage community groups' },
    ],
  },
  {
    key: 'finance', label: 'Fees & Finance',
    note: 'Finance totals (revenue, collected, pending, batch-wise finance, course prices, commissions, expenses) are visible to the Super Admin only.',
    items: [
      { key: 'finance.collect', label: 'Add & manage student fee plans, collect payments (no totals / revenue)' },
      { key: 'finance.payments', label: 'Payment History module (view & update entries)' },
      { key: 'finance.own_fees', label: 'See only OWN fees / pending amount (for students)' },
    ],
  },
  {
    key: 'certificates', label: 'Certificates',
    items: [
      { key: 'certificates.issue', label: 'Mark course complete, issue & download certificates' },
      { key: 'certificates.own', label: 'See & download OWN certificate (for students)' },
    ],
  },
  {
    key: 'scope', label: 'Data scope',
    items: [
      { key: 'scope.own_batches', label: 'Only own batches & their students (hide other batches / faculty)' },
    ],
  },
];

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap(g => g.items.map(i => i.key));
// Permissions that only the Super Admin has. They are not configurable, so no role or user override can grant them.
export const SUPER_ONLY_PERMISSIONS = ['finance.view'];

export const CONFIGURABLE_ROLES = ['academic_manager', 'counselor', 'sales_manager', 'faculty', 'student'];

const on = (...keys) => Object.fromEntries(ALL_PERMISSIONS.map(k => [k, keys.includes(k)]));

export const DEFAULT_ROLE_PERMISSIONS = {
  academic_manager: on(
    'dashboard.view', 'students.view', 'faculty.view', 'batches.view', 'courses.view', 'lms.view', 'assignments.view', 'community.view',
    'students.manage', 'students.view_passwords', 'faculty.manage', 'batches.manage', 'lms.manage', 'assignments.manage', 'community.groups',
    'finance.collect', 'finance.payments',
    'certificates.issue',
  ),
  counselor: on(
    'dashboard.view', 'admissions.view', 'students.view', 'community.view',
    'students.manage', 'students.view_passwords', 'community.groups',
    'finance.collect', 'finance.payments',
    'certificates.issue',
  ),
  sales_manager: on('dashboard.view', 'admissions.view', 'community.view'),
  faculty: on(
    'dashboard.view', 'students.view', 'batches.view', 'lms.view', 'assignments.view', 'community.view',
    'lms.manage', 'assignments.manage', 'community.groups',
    'scope.own_batches',
  ),
  student: on('dashboard.view', 'lms.view', 'assignments.view', 'community.view', 'finance.own_fees', 'certificates.own'),
};

// roleConfig: stored overrides per role (from DB), userOverrides: { perm: true|false } for one user.
export function resolvePermissions(user, roleConfig = {}, userOverrides = null) {
  if (!user) return {};
  if (user.role === 'super_admin') return Object.fromEntries([...ALL_PERMISSIONS, ...SUPER_ONLY_PERMISSIONS].map(k => [k, true]));
  const base = { ...(DEFAULT_ROLE_PERMISSIONS[user.role] || on()) };
  const stored = roleConfig?.[user.role] || {};
  for (const k of ALL_PERMISSIONS) if (typeof stored[k] === 'boolean') base[k] = stored[k];
  const ov = userOverrides || user.permOverrides || {};
  for (const k of ALL_PERMISSIONS) if (typeof ov[k] === 'boolean') base[k] = ov[k];
  return base;
}

export function can(user, key) {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  return !!user.permissions?.[key];
}
