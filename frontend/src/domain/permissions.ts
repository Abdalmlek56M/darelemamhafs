// User-visible permission groups; identifiers remain stable in the API/database.
export const permissionGroups: { label: string; codes: string[] }[] = [
  { label: 'لوحة التحكم', codes: ['dashboard.read'] },
  { label: 'الطلاب', codes: ['students.read', 'students.create', 'students.edit', 'students.delete'] },
  { label: 'المعلمون والمعلمات', codes: ['teachers.read', 'teachers.create', 'teachers.edit', 'teachers.delete'] },
  { label: 'الحلقات', codes: ['circles.read', 'circles.create', 'circles.edit', 'circles.delete', 'circles.invites.manage', 'circles.requests.approve'] },
  { label: 'جدول الحلقات', codes: ['schedule.read', 'schedule.edit'] },
  { label: 'حضور المعلمين والطلاب والأجور', codes: ['attendance.read', 'attendance.edit'] },
  { label: 'الاشتراكات والتحصيل والمالية', codes: ['finance.read', 'finance.create', 'finance.edit', 'finance.delete', 'finance.void'] },
  { label: 'إدارة النظام', codes: ['users.manage', 'settings.manage', 'audit.read', 'audit.restore', 'trash.manage', 'backup.manage', 'exports.manage'] },
  { label: 'الحساب', codes: ['account.password.self'] },
  { label: 'بوابة المعلمين', codes: ['teacher.portal', 'teacher.attendance', 'teacher.earnings.self', 'teacher.students.read', 'teacher.subscriptions.read', 'teacher.notes.write', 'teacher.calendar', 'teacher.history.self', 'teacher.requests'] },
  { label: 'بوابة الإشراف', codes: ['supervisor.portal', 'supervisor.live', 'supervisor.absences', 'supervisor.unpaid', 'supervisor.attendance.correct', 'supervisor.attendance.requests', 'supervisor.communication', 'supervisor.reports'] },
  { label: 'الإشراف — الطلاب', codes: ['supervisor.students.read', 'supervisor.students.create', 'supervisor.students.edit', 'supervisor.students.delete', 'supervisor.students.notes'] },
  { label: 'الإشراف — الحلقات', codes: ['supervisor.circles.read', 'supervisor.circles.create', 'supervisor.circles.edit', 'supervisor.circles.delete'] },
  { label: 'الإشراف — المعلمون', codes: ['supervisor.teachers.read', 'supervisor.teachers.notes'] },
  { label: 'التسجيل والمحاضرات', codes: ['meet.view', 'meet.manage', 'meet.calendar.manage', 'meet.media.view', 'meet.media.delete', 'meet.bot.control'] },
  { label: 'التقارير', codes: ['reports.finance'] },
  { label: 'بوابة الطالب وولي الأمر', codes: ['student.portal', 'guardian.portal'] },
]
export const knownPermissionNames: Record<string, string> = {
  'dashboard.read': 'عرض لوحة التحكم', 'students.read': 'عرض الطلاب وسجلاتهم', 'students.create': 'إضافة الطلاب', 'students.edit': 'تعديل الطلاب وملاحظاتهم وحلقاتهم', 'students.delete': 'حذف الطلاب وسجلاتهم',
  'teachers.read': 'عرض المعلمين', 'teachers.create': 'إضافة المعلمين', 'teachers.edit': 'تعديل المعلمين وأجر الساعة', 'teachers.delete': 'حذف المعلمين غير المرتبطين بحلقات',
  'circles.read': 'عرض الحلقات', 'circles.create': 'إنشاء الحلقات', 'circles.edit': 'تعديل الحلقات والالتحاقات', 'circles.delete': 'حذف الحلقات الفارغة', 'circles.invites.manage': 'إدارة روابط دعوة الحلقات', 'circles.requests.approve': 'قبول ورفض طلبات الانضمام للحلقات', 'schedule.read': 'عرض جدول الحلقات', 'schedule.edit': 'إنشاء وتعديل مواعيد الحلقات', 'attendance.read': 'عرض سجلات حضور المعلمين والطلاب والمستحقات', 'attendance.edit': 'تسجيل وتعديل حضور المعلمين والطلاب',
  'finance.read': 'عرض الاشتراكات والتحصيلات والمالية', 'finance.create': 'إضافة الاستحقاقات والمدفوعات وحفظ التقارير', 'finance.edit': 'تعديل الاستحقاقات', 'finance.delete': 'حذف المدفوعات والتقارير', 'finance.void': 'إلغاء الاستحقاقات والدفعات (Void) مع الاحتفاظ بالسجل', 'users.manage': 'إدارة الحسابات والصلاحيات', 'settings.manage': 'إدارة إعدادات الدار', 'audit.read': 'عرض سجل التغييرات', 'audit.restore': 'استرجاع نسخ البيانات السابقة', 'trash.manage': 'إدارة سلة المهملات والاستعادة والحذف النهائي', 'backup.manage': 'إنشاء وتنزيل النسخ الاحتياطية', 'exports.manage': 'تصدير بيانات الدار',
  'teacher.portal': 'الدخول إلى بوابة المعلمين', 'teacher.attendance': 'تسجيل حضور الحلقة والطلاب', 'teacher.earnings.self': 'عرض المستحقات الخاصة فقط', 'teacher.students.read': 'عرض طلاب الحلقات المسندة فقط', 'teacher.subscriptions.read': 'عرض حالة اشتراكات طلاب الحلقة', 'teacher.notes.write': 'إضافة ملاحظات الحلقة والطالب', 'teacher.calendar': 'التقويم الأسبوعي للمعلم', 'teacher.history.self': 'سجل الحلقات السابقة', 'teacher.requests': 'تقديم طلبات الغياب والتصحيح',
  'supervisor.portal': 'الدخول إلى بوابة الإشراف', 'supervisor.live': 'عرض الحلقات المباشرة', 'supervisor.absences': 'عرض ومتابعة الغياب', 'supervisor.unpaid': 'عرض المتأخرات والمتابعة', 'supervisor.attendance.correct': 'تصحيح الحضور والوقت والأجر', 'supervisor.teachers.read': 'متابعة المعلمين',
  'account.password.self': 'تغيير كلمة المرور من الحساب',
  'supervisor.students.read': 'عرض الطلاب في النطاق', 'supervisor.students.create': 'إضافة طلاب في النطاق', 'supervisor.students.edit': 'تعديل طلاب في النطاق', 'supervisor.students.delete': 'أرشفة طلاب في النطاق', 'supervisor.students.notes': 'إضافة ملاحظات الطلاب',
  'supervisor.circles.read': 'عرض الحلقات في النطاق', 'supervisor.circles.create': 'إضافة حلقات في النطاق', 'supervisor.circles.edit': 'تعديل حلقات في النطاق', 'supervisor.circles.delete': 'أرشفة حلقات في النطاق',
  'supervisor.teachers.notes': 'إضافة ملاحظات المعلمين', 'supervisor.attendance.requests': 'مراجعة طلبات الغياب والتصحيح', 'supervisor.communication': 'استخدام قوالب واتساب', 'supervisor.reports': 'تقارير الإشراف',
  'meet.view': 'عرض التسجيل والمحاضرات', 'meet.manage': 'إدارة التسجيل وربط الحلقات', 'meet.calendar.manage': 'ربط ومزامنة تقويم Google', 'meet.media.view': 'مشاهدة تسجيلات الحلقات', 'meet.media.delete': 'حذف ملفات التسجيل يدويًا', 'meet.bot.control': 'التحكم في بوت التسجيل',
  'reports.finance': 'الأقسام المالية في التقارير',
  'student.portal': 'الدخول إلى بوابة الطالب',
  'guardian.portal': 'الدخول إلى بوابة ولي الأمر',
}

import type { RoleCode, SystemRoleDef } from './types'

const ALL_ADMIN_PERMS = Object.keys(knownPermissionNames).filter(c => c !== 'student.portal' && c !== 'guardian.portal')

export const SYSTEM_ROLES: SystemRoleDef[] = [
  {
    code: 'admin',
    nameAr: 'مدير الدار',
    descriptionAr: 'صلاحيات كاملة لإدارة الدار والحسابات والمالية والإعدادات.',
    defaultPermissions: ALL_ADMIN_PERMS,
  },
  {
    code: 'supervisor',
    nameAr: 'مشرف / مشرفة',
    descriptionAr: 'متابعة الحلقات والغياب والمتأخرات والمعلمين وطلبات الحضور ضمن نطاق الإشراف.',
    defaultPermissions: [
      'supervisor.portal', 'supervisor.live', 'supervisor.absences', 'supervisor.unpaid',
      'supervisor.attendance.correct', 'supervisor.teachers.read', 'supervisor.students.read',
      'supervisor.students.create', 'supervisor.students.edit', 'supervisor.students.notes',
      'supervisor.circles.read', 'supervisor.circles.edit', 'circles.invites.manage', 'circles.requests.approve', 'supervisor.teachers.notes',
      'supervisor.attendance.requests', 'supervisor.communication', 'supervisor.reports',
      'meet.view', 'meet.media.view', 'account.password.self',
    ],
  },
  {
    code: 'teacher',
    nameAr: 'معلم / معلمة',
    descriptionAr: 'إدارة الحلقات وتسجيل حضور الطلاب ومتابعة المستحقات وتقديم الطلبات.',
    defaultPermissions: [
      'teacher.portal', 'teacher.attendance', 'teacher.earnings.self', 'teacher.students.read',
      'teacher.subscriptions.read', 'teacher.notes.write', 'teacher.calendar',
      'teacher.history.self', 'teacher.requests', 'meet.view', 'account.password.self',
    ],
  },
  {
    code: 'student',
    nameAr: 'طالب / طالبة',
    descriptionAr: 'الدخول إلى بوابة الطالب لمتابعة الحلقات والمواعيد والحضور والاشتراكات.',
    defaultPermissions: ['student.portal', 'account.password.self'],
  },
  {
    code: 'guardian',
    nameAr: 'ولي أمر',
    descriptionAr: 'الدخول إلى بوابة ولي الأمر لمتابعة الأبناء المربوطين من الإدارة فقط.',
    defaultPermissions: ['guardian.portal', 'account.password.self'],
  },
]

export function inferRoleCode(permissions: string[], explicit?: string | null): RoleCode {
  if (explicit === 'admin' || explicit === 'supervisor' || explicit === 'teacher' || explicit === 'student' || explicit === 'guardian') return explicit
  if (permissions.includes('users.manage') || permissions.includes('settings.manage') || permissions.includes('dashboard.read')) return 'admin'
  if (permissions.includes('supervisor.portal')) return 'supervisor'
  if (permissions.includes('teacher.portal')) return 'teacher'
  if (permissions.includes('guardian.portal')) return 'guardian'
  return 'student'
}

export function roleNameAr(code?: string | null): string {
  return SYSTEM_ROLES.find(r => r.code === code)?.nameAr ?? 'حساب مخصص'
}
