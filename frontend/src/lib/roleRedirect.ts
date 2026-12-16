const ADMIN_PERMISSIONS = [
  'dashboard.read',
  'students.read',
  'teachers.read',
  'circles.read',
  'schedule.read',
  'attendance.read',
  'finance.read',
  'users.manage',
  'settings.manage',
]

export type PortalPath = '/management' | '/supervisor' | '/teacher' | '/portal'

/**
 * Resolves the target portal path for an authenticated user based on their permissions.
 * Priority: management/admin -> supervisor -> teacher -> /portal (guardian/student coming-soon).
 */
export function resolvePortalPath(permissionCodes: readonly string[]): PortalPath {
  if (ADMIN_PERMISSIONS.some((code) => permissionCodes.includes(code))) {
    return '/management'
  }
  if (permissionCodes.some((code) => code === 'supervisor.portal' || code.startsWith('supervisor.'))) {
    return '/supervisor'
  }
  if (permissionCodes.some((code) => code === 'teacher.portal' || code.startsWith('teacher.'))) {
    return '/teacher'
  }
  return '/portal'
}

export function canAccessPortal(permissionCodes: readonly string[], portal: string | null | undefined): PortalPath | null {
  if (!portal) return null
  const isAdmin = ADMIN_PERMISSIONS.some((code) => permissionCodes.includes(code))
  if (portal === 'admin' || portal === 'management') return isAdmin ? '/management' : null
  if (portal === 'supervisor') {
    return (isAdmin || permissionCodes.some((code) => code === 'supervisor.portal' || code.startsWith('supervisor.'))) ? '/supervisor' : null
  }
  if (portal === 'teacher') {
    return (isAdmin || permissionCodes.some((code) => code === 'teacher.portal' || code.startsWith('teacher.'))) ? '/teacher' : null
  }
  if (portal === 'student' || portal === 'guardian' || portal === 'portal') {
    return !isAdmin && !permissionCodes.some((c) => c === 'teacher.portal' || c === 'supervisor.portal') ? '/portal' : null
  }
  return null
}

export function safeInvitePath(next: string | null | undefined) {
  const candidate = next?.trim() ?? ''
  return /^\/join\/[A-Za-z0-9_-]{4,32}\/?$/.test(candidate) ? candidate : null
}

/** Validates an optional ?next= redirect path and honors an explicit ?portal= choice when the user has access to it. */
export function resolvePostLoginPath(permissionCodes: readonly string[], nextParam?: string | null, requestedPortal?: string | null): string {
  const candidate = nextParam?.trim() ?? ''
  if (safeInvitePath(candidate)) return candidate
  if (candidate.startsWith('/room/') && !candidate.startsWith('//') && !candidate.includes('\\')) {
    return candidate
  }
  const chosen = canAccessPortal(permissionCodes, requestedPortal)
  if (chosen) return chosen
  return resolvePortalPath(permissionCodes)
}
