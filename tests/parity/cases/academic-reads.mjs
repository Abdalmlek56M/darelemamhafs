// Wave 2 reads: students, teachers, circles and the weekly schedule. Circle A / teacher T1 / students S1..S3 are
// the ZZ fixture; the scoped accounts see circle A only, so circle B and teacher T2 answer 403 for them.
const READERS = ['manager', 'scopedManager', 'academic', 'finance', 'anonymous'];
const T1 = 'a0000000-0000-4000-8000-000000000001';
const T2 = 'a0000000-0000-4000-8000-000000000002';
const CIRCLE_A = 'b0000000-0000-4000-8000-00000000000a';
const CIRCLE_B = 'b0000000-0000-4000-8000-00000000000b';
const S1 = 'd0000000-0000-4000-8000-000000000001';
const S3 = 'd0000000-0000-4000-8000-000000000003';
const MISSING = 'ffffffff-0000-4000-8000-0000000000ff';

export const cases = [
  { id: 'students-list', method: 'GET', path: '/api/students', roles: READERS },
  { id: 'students-search', method: 'GET', path: '/api/students?search=Student%20One', roles: ['manager', 'scopedManager'] },
  { id: 'students-search-percent', method: 'GET', path: '/api/students?search=%25', roles: ['manager'] },
  { id: 'students-status', method: 'GET', path: '/api/students?status=active', roles: ['manager'] },
  { id: 'students-paged', method: 'GET', path: '/api/students?page=2&pageSize=1', roles: ['manager', 'scopedManager'] },
  { id: 'students-page-past-end', method: 'GET', path: '/api/students?page=9&pageSize=1', roles: ['manager'] },
  { id: 'student-detail', method: 'GET', path: `/api/students/${S1}`, roles: READERS },
  { id: 'student-detail-other-circle', method: 'GET', path: `/api/students/${S3}`, roles: ['manager', 'scopedManager'] },
  { id: 'student-detail-missing', method: 'GET', path: `/api/students/${MISSING}`, roles: ['manager', 'scopedManager'] },
  { id: 'student-history', method: 'GET', path: `/api/students/${S1}/history`, roles: READERS },
  { id: 'student-history-paged', method: 'GET', path: `/api/students/${S1}/history?page=1&pageSize=1`, roles: ['manager'] },
  { id: 'student-history-other-circle', method: 'GET', path: `/api/students/${S3}/history`, roles: ['manager', 'scopedManager'] },
  { id: 'student-history-missing', method: 'GET', path: `/api/students/${MISSING}/history`, roles: ['manager', 'scopedManager'] },

  { id: 'teachers-list', method: 'GET', path: '/api/teachers', roles: READERS },
  { id: 'teachers-search', method: 'GET', path: '/api/teachers?search=Teacher%20One', roles: ['manager', 'scopedManager'] },
  { id: 'teachers-paged', method: 'GET', path: '/api/teachers?page=1&pageSize=1', roles: ['manager'] },
  { id: 'teacher-history', method: 'GET', path: `/api/teachers/${T1}/history`, roles: READERS },
  { id: 'teacher-history-other', method: 'GET', path: `/api/teachers/${T2}/history`, roles: ['manager', 'scopedManager'] },
  { id: 'teacher-history-missing', method: 'GET', path: `/api/teachers/${MISSING}/history`, roles: ['manager', 'scopedManager'] },

  { id: 'circles-list', method: 'GET', path: '/api/circles', roles: [...READERS, 'owner'] },
  { id: 'circles-search', method: 'GET', path: '/api/circles?search=Circle%20A', roles: ['manager', 'scopedManager'] },
  { id: 'circles-paged', method: 'GET', path: '/api/circles?page=1&pageSize=1', roles: ['manager'] },
  { id: 'circle-students', method: 'GET', path: `/api/circles/${CIRCLE_A}/students`, roles: READERS },
  { id: 'circle-students-paged', method: 'GET', path: `/api/circles/${CIRCLE_A}/students?page=1&pageSize=1`, roles: ['manager'] },
  { id: 'circle-students-other', method: 'GET', path: `/api/circles/${CIRCLE_B}/students`, roles: ['manager', 'scopedManager'] },
  { id: 'circle-students-missing', method: 'GET', path: `/api/circles/${MISSING}/students`, roles: ['manager', 'scopedManager'] },

  { id: 'schedule-slots', method: 'GET', path: '/api/schedule-slots', roles: [...READERS, 'scoped'] },
  { id: 'schedule-slots-paged', method: 'GET', path: '/api/schedule-slots?page=1&pageSize=1', roles: ['manager'] },
  { id: 'schedule-slots-page-past-end', method: 'GET', path: '/api/schedule-slots?page=9&pageSize=1', roles: ['manager'] },

  // The versioned student URLs are not on the legacy host. They are recorded from the new host before the
  // shared read repository replaced their own SQL, so the replay proves the collapse changed nothing.
  { id: 'v1-students-list', method: 'GET', path: '/api/v1/students', roles: ['manager', 'scopedManager', 'academic', 'anonymous'], hosts: ['new'] },
  { id: 'v1-students-search', method: 'GET', path: '/api/v1/students?search=Student%20One&status=active', roles: ['manager'], hosts: ['new'] },
  { id: 'v1-students-paged', method: 'GET', path: '/api/v1/students?page=2&pageSize=1', roles: ['manager', 'scopedManager'], hosts: ['new'] },
  { id: 'v1-student-detail', method: 'GET', path: `/api/v1/students/${S1}`, roles: ['manager', 'scopedManager', 'anonymous'], hosts: ['new'] },
  { id: 'v1-student-other-circle', method: 'GET', path: `/api/v1/students/${S3}`, roles: ['manager', 'scopedManager'], hosts: ['new'] },
  { id: 'v1-student-missing', method: 'GET', path: `/api/v1/students/${MISSING}`, roles: ['manager'], hosts: ['new'] },
];
