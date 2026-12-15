import React, { lazy } from 'react'
import { createRoot } from 'react-dom/client'
import LazyBoundary from './components/common/LazyBoundary'
import RootErrorBoundary from './components/common/RootErrorBoundary'
import { reportUiError } from './lib/errorReporting'
import { initLocale } from './i18n'
import './styles/index.css'

const AdminApp = lazy(() => import('./App'))
const HomePage = lazy(() => import('./home/HomePage'))
const UnifiedLoginPage = lazy(() => import('./pages/UnifiedLoginPage'))
const MemberPortalComingSoonPage = lazy(() => import('./pages/MemberPortalComingSoonPage'))
const MeetingRoomPage = lazy(() => import('./room/MeetingRoomPage'))
const TeacherApp = lazy(() => import('./teacher/TeacherApp'))
const CircleJoinPage = lazy(() => import('./circleHub/CircleJoinPage'))
const CircleHubPage = lazy(() => import('./circleHub/CircleHubPage'))
const ZZErrorBomb = import.meta.env.VITE_ZZ_TEST_ERRORS === '1' ? lazy(() => import('./test/ErrorBomb')) : null
initLocale() // Bilingual Arabic (RTL) & English (LTR) synced to documentElement.lang/dir
const path = window.location.pathname
// White (light) is the base look everywhere. A person who picked dark in the admin keeps it; the meeting room stays dark by design.
try {
  const saved = localStorage.getItem('dar-theme')
  document.documentElement.dataset.theme = path === '/room' || path.startsWith('/room/') ? 'dark' : saved === 'dark' ? 'dark' : 'light'
} catch { document.documentElement.dataset.theme = 'light' }
const isHome = path === '/' || path === '/home'
const isLogin = path === '/login' || path === '/login/'
const isPortal = path === '/portal' || path.startsWith('/portal/')
const isRoom = path === '/room' || path.startsWith('/room/')
const isSupervisor = path === '/supervisor' || path.startsWith('/supervisor/')
const isTeacher = path === '/teacher' || path.startsWith('/teacher/')
const joinMatch = /^\/join\/([A-Za-z0-9_-]{4,32})\/?$/.exec(path)
const circleHubMatch = /^\/circle\/([0-9a-fA-F-]{36})\/?$/.exec(path)

if (isHome) {
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode><RootErrorBoundary page="الرئيسية" homeHref="/">
      {ZZErrorBomb && <ZZErrorBomb scope="app" />}
      <LazyBoundary page="الرئيسية" label="جارٍ تحميل الصفحة…"><HomePage /></LazyBoundary>
    </RootErrorBoundary></React.StrictMode>,
  )
} else if (isLogin) {
  document.title = 'تسجيل الدخول — دار الإمام حفص'
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode><RootErrorBoundary page="تسجيل الدخول" homeHref="/login">
      {ZZErrorBomb && <ZZErrorBomb scope="app" />}
      <LazyBoundary page="تسجيل الدخول" label="جارٍ تحميل صفحة الدخول…"><UnifiedLoginPage /></LazyBoundary>
    </RootErrorBoundary></React.StrictMode>,
  )
} else if (isPortal) {
  document.title = 'بوابة الطالب وولي الأمر — دار الإمام حفص'
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode><RootErrorBoundary page="بوابة الطالب وولي الأمر" homeHref="/portal">
      {ZZErrorBomb && <ZZErrorBomb scope="app" />}
      <LazyBoundary page="بوابة الطالب وولي الأمر" label="جارٍ تحميل البوابة…"><MemberPortalComingSoonPage /></LazyBoundary>
    </RootErrorBoundary></React.StrictMode>,
  )
} else if (joinMatch) {
  document.title = 'دعوة للانضمام إلى حلقة — دار الإمام حفص'
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode><RootErrorBoundary page="دعوة الحلقة" homeHref="/">
      {ZZErrorBomb && <ZZErrorBomb scope="app" />}
      <LazyBoundary page="دعوة الحلقة" label="جارٍ تحميل بيانات الحلقة…"><CircleJoinPage code={joinMatch[1]} /></LazyBoundary>
    </RootErrorBoundary></React.StrictMode>,
  )
} else if (circleHubMatch) {
  document.title = 'مساحة الحلقة — دار الإمام حفص'
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode><RootErrorBoundary page="مساحة الحلقة" homeHref="/portal">
      {ZZErrorBomb && <ZZErrorBomb scope="app" />}
      <LazyBoundary page="مساحة الحلقة" label="جارٍ فتح مساحة الحلقة…"><CircleHubPage circleId={circleHubMatch[1]} /></LazyBoundary>
    </RootErrorBoundary></React.StrictMode>,
  )
} else if (isRoom) {
  document.title = 'غرفة الحلقة — دار الإمام حفص'
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode><RootErrorBoundary page="غرفة الحلقة" homeHref="/login">
      {ZZErrorBomb && <ZZErrorBomb scope="app" />}
      <LazyBoundary page="غرفة الحلقة" label="جارٍ تحميل غرفة الحلقة…"><MeetingRoomPage /></LazyBoundary>
    </RootErrorBoundary></React.StrictMode>,
  )
} else if (isTeacher || isSupervisor) {
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', '/manifest-teacher.webmanifest')
  document.title = 'بوابة المعلمة — دار الإمام حفص'
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <RootErrorBoundary page={isSupervisor ? 'بوابة المشرفة' : 'بوابة المعلمة'} homeHref={isSupervisor ? '/supervisor' : '/teacher'}>
        {ZZErrorBomb && <ZZErrorBomb scope="app" />}
        <LazyBoundary page={isSupervisor ? 'بوابة المشرفة' : 'بوابة المعلمة'} label="جارٍ تحميل البوابة…">
          <TeacherApp mode={isSupervisor ? 'supervisor' : 'teacher'} />
        </LazyBoundary>
      </RootErrorBoundary>
    </React.StrictMode>,
  )
} else {
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode><RootErrorBoundary page="لوحة الإدارة" homeHref="/management">
      {ZZErrorBomb && <ZZErrorBomb scope="app" />}
      <LazyBoundary page="لوحة الإدارة" label="جارٍ تحميل لوحة الإدارة…"><AdminApp /></LazyBoundary>
    </RootErrorBoundary></React.StrictMode>,
  )
}

function currentPageName() {
  if (isHome) return 'الرئيسية'
  if (isLogin) return 'تسجيل الدخول'
  if (isPortal) return 'بوابة الطالب وولي الأمر'
  if (joinMatch) return 'دعوة الحلقة'
  if (circleHubMatch) return 'مساحة الحلقة'
  if (isRoom) return 'غرفة الحلقة'
  if (isSupervisor) return 'بوابة المشرفة'
  if (isTeacher) return 'بوابة المعلمة'
  return 'لوحة الإدارة'
}
window.addEventListener('error', () => reportUiError({ scope: 'global', page: currentPageName(), componentStack: '' }))
window.addEventListener('unhandledrejection', () => reportUiError({ scope: 'global', page: currentPageName(), componentStack: '' }))

// The school assistant: on every portal except the meeting room, loaded after the page is ready so it never slows the first paint.
const startAssistant = () => void import('./components/assistant/mountAssistant').then((m) => m.mountAssistant()).catch(() => { /* the page works without it */ })
const startPwa = () => void import('./pwa/mountPwa').then((m) => m.mountPwa()).catch(() => { /* optional */ })
const startExtras = () => { startAssistant(); startPwa() }
if (document.readyState === 'complete') setTimeout(startExtras, 300)
else window.addEventListener('load', () => setTimeout(startExtras, 300), { once: true })

// PWA baseline: cache only the shell, never API responses or sensitive administrative data.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('تعذر تسجيل Service Worker:', error)
    })
  })
}
