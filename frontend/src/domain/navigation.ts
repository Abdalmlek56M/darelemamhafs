import { Bell, BookOpen, CalendarClock, ClipboardCheck, GraduationCap, LayoutDashboard, MessageSquareText, Settings, ShieldCheck, Users, Video, Wallet } from 'lucide-react'
import type { Page } from './types'

export type NavGroup = 'daily' | 'academic' | 'admin'

export const navItems: { id: Page; label: string; group: NavGroup; icon: typeof LayoutDashboard; permission: string }[] = [
  { id: 'dashboard', label: 'لوحة التحكم', group: 'daily', icon: LayoutDashboard, permission: 'dashboard.read' },
  { id: 'notifications', label: 'الإشعارات', group: 'daily', icon: Bell, permission: 'dashboard.read' },
  { id: 'requests', label: 'الطلبات', group: 'daily', icon: ClipboardCheck, permission: 'attendance.edit' },
  { id: 'students', label: 'الطلاب', group: 'academic', icon: Users, permission: 'students.read' },
  { id: 'teachers', label: 'المعلمون', group: 'academic', icon: GraduationCap, permission: 'teachers.read' },
  { id: 'teacher-notes', label: 'ملاحظات المعلمين', group: 'academic', icon: MessageSquareText, permission: 'teachers.read' },
  { id: 'circles', label: 'الحلقات', group: 'academic', icon: BookOpen, permission: 'circles.read' },
  { id: 'schedule', label: 'الجدول والحضور', group: 'academic', icon: CalendarClock, permission: 'schedule.read' },
  { id: 'meet', label: 'القاعات والتسجيلات', group: 'academic', icon: Video, permission: 'meet.view' },
  { id: 'members', label: 'سجل الأعضاء', group: 'admin', icon: Users, permission: 'students.read' },
  { id: 'payments', label: 'المالية والاشتراكات', group: 'admin', icon: Wallet, permission: 'finance.read' },
  { id: 'users', label: 'الحسابات والأدوار', group: 'admin', icon: ShieldCheck, permission: 'users.manage' },
  { id: 'system', label: 'إعدادات النظام', group: 'admin', icon: Settings, permission: 'settings.manage' },
]
