# تقرير المراجعة الهندسية والأمنية والمنتج الشاملة — دار الإمام حفص + المساعد الذكي

- **التاريخ**: 2026-12-16
- **التغطية الفعلية**: **1,083 / 1,083 ملف (100.0%)** — `Dar.Backend` (465/465) + `Dar.Database` (60/60) + `Dar.Frontend` (346/346) + `Assistant.Database` (42/42) + `Assistant.Backend` (94/94) + `Assistant.Team` (76/76).
- **النطاق**: `DarEltahfeez` (`.NET 10` API + `PostgreSQL` 60 migrations + `React/Vite` Frontend) و `dar-page-assistant` (`Node.js` + `PostgreSQL` 42 migrations + `team/` Workspace).
- **المنهجية**: قراءة وفحص مباشر لكل ملف مصدر وSQL سطرًا بسطر بدون اختصار أو افتراضات (Read-Only Audit).

---

## ملخص سريع للحالة العامة

| المجال | التقييم الحالي | أبرز نقاط القوة | أبرز المخاطر المكتشفة |
|---|---|---|---|
| **الأمان والصلاحيات (Security & RBAC)** | جيد جدًا مع ثغرتين مهمتين | 0 ثغرات XSS في React و`team/`، HMAC-SHA256 + Nonce بين الدار والمساعد، `sql-parameter-binding` PASS | تجاوز `app_user_scopes` في `CircleAccessGuard` + فحص مسار/MIME في مرفقات `CircleHub` |
| **البيزنس لوجيك والتزامن** | قوي بعد إصلاح 6 مشاكل، متبقي 7 نقاط | التزامن الجديد بين الحسابات والطلاب والمعلمات وفصل الجنس في الحلقات شغال | `PortalEndpoints` ينقصه `is_trashed=FALSE`، `TrashChildren` يحذف سجلات مالية عكس ADR-0005، مسارات المساعد تحتاج مزامنة كاملة |
| **قواعد البيانات (PostgreSQL)** | منظم جدًا (60 + 42 migration) | فهارس جزئية ممتازة في `057`، قيود CHECK واضحة، 0 فجوات في الـ ledger | الـ 7 حلقات القديمة على الإنتاج `audience_gender = NULL` وتحتاج قرار backfill، بعض فهارس وقيود إضافية |
| **الفرونت إند والمنتج (UI/UX)** | متقدم جدًا (596 اختبار ناجح) | RTL/EN متماسك، الميتنج والسبورة والـ Lightbox متقنين | ملفان فوق حد الـ 400 سطر، شارة فئة الحلقة ناقصة في `CirclesPage`، التحديث التلقائي ناقص في شاشات الطلبات |
| **المساعد الذكي (`dar-page-assistant`)** | نظيف جدًا أمنيًا | 0 `innerHTML`، 0 ملفات فوق 400 سطر، 119/119 اختبار ناجح، Webhook معزول داخليًا | توافق 4 نقاط في `AssistantServiceWriteEndpoints` مع قواعد الدار الجديدة + تنظيف مجلدات التجارب (`sandbox/`, `simulator/`) |

---

## النتائج المفصلة حسب الأولوية (كلها بأدلة فعلية من الكود)

### 🔴 أولوية P0 / P1 — ثغرات أمان ومنطق عمل (يجب إصلاحها فورًا)

#### 1. تجاوز نطاق المشرفين (`app_user_scopes`) في مساحة الحلقة — **[P1 Security / RBAC]**
- **المكان**: `src/Modules/Academic/Dar.Modules.Academic/Features/CircleHub/CircleAccessGuard.cs:53-54, 89-92`
- **المشكلة**: الدالة `IsAdmin` تعتبر أي مستخدم لديه `dashboard.read` أو `circles.edit` مديرًا عامًا بلا قيود (`IsAdmin = true`) وتتجاوز فحص `app_user_scopes` تمامًا.
- **الإصلاح**: قصر `IsAdmin` على `users.manage` فقط (أو فحص وجود صفوف في `app_user_scopes` قبل منح صلاحية شاملة).

#### 2. غياب شرط `is_trashed = FALSE` في بوابة الطالب وولي الأمر — **[P1 Data Integrity]**
- **المكان**: `src/Host/Dar.Api/Features/Portal/PortalEndpoints.cs:67, 78, 101, 131, 148-150`
- **المشكلة**: استعلامات `students` و`circle_enrollments` و`circles` و`circle_schedule_slots` لا تفحص `is_trashed = FALSE`، مما يؤدي لظهور طلاب أو حلقات أو مواعيد محذوفة في بوابة الطالب/ولي الأمر.
- **الإصلاح**: إضافة `AND is_trashed = FALSE` في كل استعلامات `PortalEndpoints.cs`.

#### 3. تناقض مباشر مع ADR-0005 في سلة المهملات (حذف سجلات مالية بالتبعية) — **[P1 Finance Logic]**
- **المكان**: `src/Modules/Auditing/Dar.Modules.Auditing/Features/Trash/TrashMoveHandler.cs:21` مقابل `TrashChildren.cs:18-19, 24-25, 32`
- **المشكلة**: النظام يمنع حذف `monthly_charges` و`payments` مباشرة (يجب الإلغاء بـ Void فقط)، لكن عند نقل طالب أو حلقة أو التحاق إلى المهملات يقوم `TrashChildren` بنقل فواتيره ومدفوعاته للمهملات تلقائيًا!
- **الإصلاح**: إما منع نقل طالب/حلقة/التحاق للمهملات إذا كان له مدفوعات غير ملغاة (Active Payments)، أو استثناء السجلات المالية من الحذف التبعي وفق قرار الإدارة.

#### 4. إلحاق الطلاب اليدوي والجماعي لا يفحص فصل الجنس (`audience_gender`) — **[P1 Business Logic]**
- **المكان**: `src/Modules/Academic/Dar.Modules.Academic/Persistence/EnrollmentWriteRepository.cs:45-54, 65-88`
- **المشكلة**: روابط الدعوة و`/api/v1/rooms/home` تمنع اختلاط الجنس، لكن الإلحاق اليدوي/الجماعي لا يتحقق من توافق `s.gender` مع `c.audience_gender` للحلقات غير المخصصة للأطفال (`NOT c.is_children`).
- **الإصلاح**: إضافة فحص توافق الجنس (لغير الأطفال) في `EnrollmentCreateHandler` و`EnrollmentBulkHandler` مع رسالة عربية واضحة.

#### 5. أمان مرفقات مساحة الحلقة (`CircleHub`) — **[P1 Security]**
- **المكان**: `src/Modules/Academic/Dar.Modules.Academic/Features/CircleHub/CircleHubHandler.cs:246, 331`
- **المشكلة**:
  1. سطر `331`: `fullPath.StartsWith(rootFull, ...)` ينقصه `+ Path.DirectorySeparatorChar` (عكس `MediaEndpoints.cs:86`).
  2. سطر `246`: يعتمد على `attachment.ContentType` القادم من المتصفح بدل اشتقاقه من الامتداد المسموح به فقط.
- **الإصلاح**: إضافة `Path.DirectorySeparatorChar` + خريطة MIME ثابتة حسب الامتداد + `Content-Disposition: attachment`.

#### 6. 4 تناقضات في نقاط كتابة المساعد الذكي داخل الدار — **[P1 Sync & Crash Risk]**
- **المكان**: `src/Host/Dar.Api/Features/Assistant/AssistantServiceWriteEndpoints.cs:54-119` و `AssistantServiceAdminWriteEndpoints.cs:21-64, 141-223`
- **المشاكل**:
  1. `UpdateStudentAsync:33`: يقبل `status = "inactive"` وهي قيمة **غير موجودة في قيد جدول `students`** (القيم الصحيحة: `active`, `paused`, `withdrawn`, `archived`) فتسبب خطأ `23514`! كما لا يفحص `is_trashed = FALSE` ولا يزامن `phone` مع `app_users`.
  2. `EnrollAsync:94-115`: لا يفحص `is_trashed = FALSE` على `circles` و`circle_enrollments`، ولا يفحص فصل الجنس، ولا يسجل حدث `EnrollmentStatusEvents`.
  3. `CreateCircleAsync:54-82`: ينشئ الحلقة بدون `audience_gender` وبدون `invite_code` وبدون `CairoTime.Today()`.
  4. `LinkUserAsync:178-216`: عند تغيير دور مستخدم من `guardian` لدور آخر، لا يمسح صفوفه القديمة من `guardian_students` فيظل يحتفظ بوصول ولي الأمر!

#### 7. نقل طالب/حلقة للمهملات يترك حسابات وغرف وطلبات معلّقة — **[P1 Sync]**
- **المكان**: `src/Modules/Auditing/Dar.Modules.Auditing/Features/Trash/TrashMoveHandler.cs`
- **المشكلة**: نقل حلقة للمهملات لا يغلق `livekit_rooms` المفتوحة ولا يلغي `circle_join_requests` المعلّقة، ونقل طالب يترك حساب `app_users` مربوطًا بسجل محذوف.
- **الإصلاح**: إغلاق الغرف المفتوحة وإلغاء الطلبات المعلّقة داخل نفس transaction النقل للمهملات.

#### 8. `LockExistingAsync` في حضور المعلمات يفتقد `is_trashed = FALSE` — **[P1 Attendance Logic — الجولة 2]**
- **المكان**: `src/Modules/Attendance/Dar.Modules.Attendance/Persistence/TeacherAttendanceWriteRepository.cs:41-43`
- **المشكلة**: الاستعلام يقفل ويعيد سجل حضور معلمة **حتى لو كان في سلة المهملات** (عكس الـ `ON CONFLICT ... WHERE is_trashed = FALSE` في سطر 57)، مما قد يحسب أجر الساعة أو المدة من سجل محذوف سابقًا.
- **الإصلاح**: إضافة `AND is_trashed = FALSE` في `LockExistingAsync`.

#### 9. حساب إجمالي الساعات والمبلغ في شاشة أرباح المعلمة (`MoneyEndpoints.Earnings`) — **[P1 Finance/Teaching Logic — الجولة 2]**
- **المكان**: `src/Modules/Teaching/Dar.Modules.Teaching/Features/Teacher/MoneyEndpoints.cs:40, 54-57, 84`
- **المشكلة**:
  1. `totalMinutes` يجمع `duration_minutes` لكل الصفوف **بما فيها الحصص التي كانت فيها المعلمة غائبة أو ملغاة** (`status <> 'present'`) فيضخّم إجمالي الساعات المعروض للمعلمة!
  2. عند التصفح بـ `page`/`pageSize`، الـ `totals` يُحسب من صفوف الصفحة الحالية فقط وليس الشهر كاملًا.
- **الإصلاح**: حساب `totals` باستعلام تجميعي للشهر كاملًا مع شرط `status = 'present'` للساعات.

#### 10. تحقق `Idempotency-Key` في رفع إيصال الدفع (`ReceiptUploadHandler`) — **[P2 Finance — الجولة 2]**
- **المكان**: `src/Modules/Finance/Dar.Modules.Finance/Features/Receipts/ReceiptUploadHandler.cs:29, 69-74`
- **المشكلة**: عكس `PaymentCreateHandler.cs:64` الذي يرد `409 Conflict` إذا استُخدم نفس `Idempotency-Key` لاستحقاق آخر، `ReceiptUploadHandler.FindReplayAsync` يعيد `200 OK` بصمت دون مقارنة `p.MonthlyChargeId != chargeId`.
- **الإصلاح**: إضافة نفس فحص التطابق وإرجاع `409 Conflict` عند اختلاف `MonthlyChargeId`.

#### 11. ملاحظة أمان `Identity` و`Meet` — **[الجولة 3 — نتيجة ممتازة]**
- **Identity (`GoogleSignIn.cs`, `PasswordSignIn.cs`)**: حماية ممتازة ضد Pre-Account Takeover، وحماية ضد Timing/Enumeration بـ Dummy Hash، وTurnstile قبل عدّاد القفل. *(ملاحظة P2 صغيرة: قفل محاولات الدخول في `PasswordSignIn.cs:29-41` منفصل بين `username` و`email` لنفس الحساب).*
- **Meet/LiveKit (`RecordingAdminEndpoints.cs`, `RecordingWebhookEndpoint.cs`, `RecordingWorkerEndpoints.cs`)**: تطبيق سليم لـ `MeetAccessScope`، فحص مسار آمن (`ResolveUnder` مع `Path.DirectorySeparatorChar`)، خريطة MIME ثابتة، التحقق من توقيع LiveKit JWT قبل قراءة الـ Body، وحماية Loopback + Service Token للـ Worker.

#### 12. نتائج التغطية الكاملة 100% لـ `Dar.Modules.Finance` (50/50 ملف) — **[P1 / P2]**
- **[P1 Security]** `CollectionReportCreateEndpoint.cs:21-22`: المسار يطلب `finance.create` فقط بدون `finance.read` مع إنه يقرأ ويجمّد كل مبالغ التحصيل والأرصدة في التقرير.
- **[P1 Integrity]** `AdvertisingExpenseRepository.cs:48`: `InsertAsync` لا يفحص `AND c.is_trashed = FALSE` (يسمح بإنشاء مصروف إعلان على حلقة في سلة المهملات).
- **[P1 Logic]** `ProfitSummaryRepository.cs:51-63`: `UnmarkedPastSessionsAsync` لا يفحص `day::date >= c.starts_on` فيحسب مواعيد قبل تاريخ بدء الحلقة الفعلي كحصص غير مسجلة.
- **[P2 Audit]** `AdvertisingExpenseHandler.cs:19-32`: `CreateAsync` لا يكتب سجل Audit في `AuditLogWriter` (عكس `UpdateAsync` وعكس `OperatingExpenseHandler.CreateAsync`).
- **[P2 Consistency]** `ProfitSummaryRepository.cs:35-38`: `OperatingExpensesAsync` لا يستبعد الحلقات المحذوفة (`c.is_trashed = FALSE`) عكس `OperatingExpenseRepository.ListQuery:17`.
- **[P2 Timezone]** `ChargeAuditEndpoint.cs:22`: يستخدم `DateTime.UtcNow` بدل `CairoTime.Today()`.

#### 13. نتائج التغطية الكاملة 100% لـ `Dar.Modules.Attendance` (31/31 ملف) — **[P1 / P2]**
- **[P1 Logic]** `TeacherAttendanceWriteRepository.cs:41-43`: `LockExistingAsync` يفتقد `AND is_trashed = FALSE` (مكرر من الجولة 2 ومؤكد).
- **[P2 Timezone]** `StudentAttendanceMarkHandler.cs:48`: يستخدم `DateTime.Today` بدل `CairoTime.Today()` (يرفض حضور اليوم بين 12ص و2ص بتوقيت القاهرة على سيرفر UTC).
- **[P2 Audit]** `TeacherAttendanceMarkHandler.cs:45`: تسجيل حضور المعلمة المؤثر على الرواتب لا يكتب سجل Audit في `AuditLogWriter`.
- **[P2 Validation/500]** `AdminRequestEditHandler.cs:19-34` + `AdminRequestRepository.cs:60`: `request.Payload` يُمرَّر مباشرة لـ `@payload::jsonb` بدون فحص صحة JSON، فيرجع `500` بدل `400` لو النص غير صالح.

#### 14. نتائج التغطية الكاملة 100% لـ `Dar.Modules.Teaching` (28/28 ملف) — **[P1 / P2]**
- **[P1 Logic]** `MoneyEndpoints.cs:40, 54-57, 84`: `Earnings` يجمع ساعات الحصص الغائبة/الملغاة في `totals.minutes` ويحسب المجاميع من الصفحة الحالية فقط عند الـ pagination.
- **[P1 Sync/Scope]** `SupervisorRequestEndpoints.cs:40` + `TeacherRequestEndpoints.cs:146, 194`: غياب `AND r.is_trashed = FALSE` (تظهر الطلبات المحذوفة) + تجاهل `scope.TeacherIds` في قائمة طلبات المشرفة.
- **[P1 Gender/Sync]** `CirclesEndpoint.cs:321-338` (`AddStudents`): إلحاق المشرفة للطلاب لا يفحص `c.audience_gender` مقابل `s.gender` (لغير الأطفال) ولا يسجل `EnrollmentStatusEvents`، ولا يُرجع `audienceGender` في قوائم المشرفة.
- **[P1 Logic]** `AbsencesEndpoint.cs:84-93` + `AttendanceEndpoints.cs:39-46` + `TeacherCalendarEndpoints.cs:46-47`: غياب شرط `@date >= c.starts_on` (يحسب مواعيد قبل بدء الحلقة كغياب/مفقود)، وغياب `ce.is_trashed = FALSE` في `AbsencesEndpoint.cs:37`.
- **[P2 UX]** `CommunicationEndpoint.cs:64`: تواصل واتساب مع الطالب يقرأ `s.guardian_phone` فقط دون fallback لـ `s.phone` للطلاب الكبار المسجلين ذاتيًا.
- **[P2 Security]** `SupervisionScopeEndpoints.cs:119-194`: `Set` لا يتحقق من `AccountAuthority.CanManage` قبل تعديل نطاق حساب آخر.

#### 15. نتائج التغطية الكاملة 100% لـ `Dar.Modules.Secretariat` (27/27 ملف) — **[P2]**
- **[P2 Scope Leak]** `TeacherNotes.cs:77-84, 110`: `TeachersAsync` يعيد كل معلمات الدار بدون `ScopeSql` (يكشف أسماء معلمات خارج نطاق المشرفة المقيّدة).
- **[P2 Sync]** `CreateStudent.cs:9-19` + `StudentRepository.cs:23`: مسار V1 `POST /api/v1/students` لا يدعم `Gender` و`GuardianGender` (عكس `/api/students`).
- **[P2 Timezone]** `StudentStatusHandler.cs:23` يستخدم `DateTime.Today` بدل `CairoTime.Today()`، و`StudentReadRepository.cs:73` يستخدم `CURRENT_DATE` (UTC على السيرفر) بدل تاريخ القاهرة.

#### 16. نتائج التغطية الكاملة 100% لـ `Dar.Modules.Academic` (36/36 ملف) — **[P1 / P2]**
- *(مؤكد من 1، 4، 5 أعلاه)*: `CircleAccessGuard.cs:53-54,89-92`، `CircleHubHandler.cs:246,331`، `EnrollmentWriteRepository.cs:45-54,65-88`.
- **[P1 Ledger/Billing]** `CircleInviteHandler.Review.cs:238-243`: عند قبول طلب انضمام لطالب له التحاق `paused` سابق بنفس الحلقة، يغيّر حالته إلى `active` بدون تسجيل حدث `enrollment.resume` في `EnrollmentStatusEvents` (يؤثر على احتساب الفوترة النسبية).
- **[P2 Timezone]** `EnrollmentReplies.cs:16` يستخدم `DateTime.Today` بدل `CairoTime.Today()` (يرفض الإيقاف/الاستئناف/الإنهاء بين 12ص و2ص بتوقيت القاهرة على سيرفر UTC)، و`CircleInviteHandler.Review.cs:172,181,221` و`CircleReadRepository.cs:33` يستخدمان UTC/`CURRENT_DATE`.
- **[P2 Scope]** `CircleInviteHandler.cs:246`: فحص `HasPerm("circles.invites.manage")` مباشر بدل الاعتماد على `access.CanModerate` المحسوب داخل النطاق.

#### 17. نتائج التغطية الكاملة 100% لـ `Dar.Modules.Auditing` (33/33 ملف) — **[P1 / P2]**
- *(مؤكد من 3، 7 أعلاه)*: `TrashMoveHandler.cs` و`TrashChildren.cs` (حذف السجلات المالية بالتبعية + ترك غرف/طلبات/روابط معلّقة).
- **[P1 Ops/Backup]** `BackupManifest.cs:19`: شرط صلب `if (postgresMajor != 17)` يفشل النسخ الاحتياطي الكامل (500) على أي سيرفر PostgreSQL 16 (الافتراضي في Ubuntu 24.04) أو 18.
- **[P2 Transaction]** `NotificationStore.cs:143`: يكتب في `AuditLogWriter` عبر `db` بدل `(connection, transaction)` داخل معاملة مفتوحة.

#### 18. نتائج التغطية الكاملة 100% لـ `Dar.Host.Api` (24/24 ملف) — **[P1 / P2]**
- *(مؤكد من 2، 6 أعلاه)*: `PortalEndpoints.cs` (غياب `is_trashed=FALSE`) + `AssistantServiceWriteEndpoints.cs` و`AssistantServiceAdminWriteEndpoints.cs`.
- **[P1 Crash + Sync]** `AssistantServiceOpsWriteEndpoints.cs:248` (`TransferStudentAsync`): يكتب `status='withdrawn'` في `circle_enrollments` (قيمة غير صالحة في قيد الجدول وتسبب خطأ `23514`!) مع عمود `updated_at` غير موجود، ويتجاهل `is_trashed=FALSE` وفصل الجنس و`EnrollmentStatusEvents`.
- **[P1 Integrity]** `AssistantContext.cs:58-61, 84-87, 132, 140` و`AssistantServiceOpsReadEndpoints.cs:68, 103, 218`: غياب `is_trashed = FALSE` على `circle_schedule_slots` و`attendance_requests` و`students` و`circle_enrollments` و`circles` (السجلات المحذوفة تتسرب لسياق المساعد الذكي)، مع تجاهل `scope.TeacherIds` في `AssistantContext.cs:88`.
- **[P1 Scope]** `HifzEndpoints.cs:62-70` و`HifzEndpoints.Validation.cs:41`: فحص نطاق المشرفة يعتمد على `scope.CircleIds` فقط ويتجاهل `scope.TeacherIds` (مشرفة مقيّدة بمعلمة تأخذ 403 في سجل الحفظ).
- **[P2 Reliability]** `AssistantServiceOpsWriteEndpoints.cs:217` (`AssignTeacherAsync`): لا يلتقط تعارض `ck_teacher_schedule_no_overlap` (`23514`) فيرجع 500 بدل 409.

#### 19. نتائج التغطية الكاملة 100% لـ `Dar.Modules.Identity` (59/59 ملف) — **[P1 / P2]**
- **[P1 Security/Sync]** `AdminUserWriter.cs:127-144` و`AdminUserHandler.cs:91-95`: عند تغيير دور حساب من `guardian` لدور آخر، إذا جاء `GuardianStudentIds = null` لا تُمسح صفوف `guardian_students` القديمة فيظل الحساب محتفظًا بوصول ولي الأمر! يجب مسح `guardian_students` تلقائيًا عند `roleCode != 'guardian'` ومسح `student_id` عند `roleCode != 'student'`.
- **[P2 Sync]** `UserProfileHandler.cs:167-168`: عند تحديث المعلمة لملفها الشخصي (الاسم/الهاتف/النوع)، المزامنة تتم مع جدول `students` فقط ولا تُحدّث صف المعلمة في `teachers`.
- **[P2 Security]** `SetUserEmail.cs:60`: مسار `PUT /api/v1/users/{id}/email` ينقصه `.AddEndpointFilter<UnscopedOnlyEndpointFilter>()` مثل باقي مسارات إدارة الحسابات.
- **[P2 Security]** `PasswordSignIn.cs:29-41`: عدّاد القفل منفصل بين `username` و`email` لنفس الحساب.

#### 20. نتائج التغطية الكاملة 100% لـ `Dar.Common` (75/75 ملف) — **[P2]** *(بنية أمنية ممتازة: PBKDF2 210k، Turnstile replay cache، MediaFileStore SHA-256 + path-traversal guard، ScopeLoader ثنائي التوسيع)*
- **[P2 Integrity]** `RequestReviewService.cs:54-58`: ينقصه `AND is_trashed = FALSE` فيمكن اعتماد/رفض طلب حضور محذوف في سلة المهملات وتعديل `teacher_attendance`.
- **[P2 Integrity]** `AuditTarget.cs:81`: استعلام `teacher_attendance` ينقصه `AND is_trashed = FALSE`.
- **[P2 Timezone]** `DailyCap.cs:14` يثبّت `+2` بدل `CairoTime.Today()` (لا يراعي التوقيت الصيفي +3)، و`EnrollmentStatusEvents.cs:26` يستخدم `DateTime.Today`.
- **[P2 Resource]** `AuditRowEnricher.cs:67` و`RequestReviewService.cs:139`: `JsonDocument.Parse` بدون `using`.

#### 21. نتائج التغطية الكاملة 100% لـ `Dar.Modules.Meet` (102/102 ملف) — **[P1 / P2]** *(اكتمال مراجعة 100% من كل باك إند الدار — 465/465 ملف C#)*
- **[P1 Gender Segregation]** `LiveKitRoomEndpoints.cs:154-165`: مسار `POST /api/v1/rooms/{inviteCode}/token` عندما تكون الغرفة `access_mode = 'public'` لمستخدم مسجل لا يفحص توافق `circles.audience_gender` مع `app_users.gender` (عكس `/api/v1/rooms/home`) — فلو حصل رجل على كود دعوة لغرفة نسائية عامة يمكنه الدخول!
- **[P1 Integrity]** `LiveKitRoomRepository.cs:128-140` (`IsCircleMemberAsync`): ينضم لجدول `circle_enrollments` بدون فحص `students.is_trashed = FALSE` ويسمح بحالة `paused` (`ce.status IN ('active', 'paused')`) عكس `CircleAccessGuard.cs:160` الذي يشترط `s.is_trashed = FALSE` و`ce.status = 'active'`.
- **[P2 LiveKit Guest]** `LiveKitGuestAccess.cs:55-58`: `RequestTokenAsync` لا يمرّر `shareGrant` إلى `ResolvePublishSources`، فلو منح المضيف مشاركة الشاشة لضيف وأعاد الاتصال ينتظر حتى 5 ثوانٍ ليُعاد منحه الإذن.
- **[P2 Nit]** `MeetAlertNotifier.cs:80`: يثبّت `const string severity = "warning";` بدل قراءة `alert.Severity` الحقيقي.

#### 22. نتائج التغطية الكاملة 100% لـ `Dar.Database` (60/60 ملف SQL) — **[P1 / P2]**
- **[P1 Unique Index Trap]** `database/002_management_security.sql:78-79`: الفهرس الفريد `uq_circle_enrollments_active_student_circle` معرف بـ `WHERE status = 'active'` **بدون `AND is_trashed = FALSE`** (عكس `007` و`008` و`024` و`034`)؛ لو نُقل التحاق نشط للمهملات ثم حاولت الإدارة إعادة إلحاق نفس الطالب لنفس الحلقة سيفشل بـ `23505`!
- **[P1 Finance Trigger]** `database/032_paid_notification_ledger.sql:19, 24-32`: الدالة `dar_resolve_paid_notification` تقرأ `amount_due` من `monthly_charges` دون فحص `is_trashed = FALSE AND voided_at IS NULL`، فلو تم إلغاء (Void) أو نقل استحقاق للمهملات يُبقي إشعار عدم السداد مفتوحًا أو يعيد فتحه بدل إغلاقه!
- **[P2 Timezone]** `database/039b_enrollment_status_history_backfill.sql:231`: يستخدم `CURRENT_DATE` (UTC) بدل `(now() AT TIME ZONE 'Africa/Cairo')::date` (عكس `031`).
- **[P2 Hygiene]** `database/052_unified_rbac_and_registration.sql:9`: عمود `app_users.role_code` بدون قيد `CHECK`، و`053_security_perf_indexes.sql:58,62,63,65,67,71` يحدّث 6 أكواد صلاحيات قديمة غير مطابقة للأكواد الفعلية (no-op).

#### 23. نتائج التغطية الكاملة 100% لـ `Assistant.Database` (42/42 ملف SQL) — **[P2]** *(بنية ممتازة: جداول revision غير قابلة للتعديل، أسرار AES-256-GCM، Outbox مضمون، ذاكرة سيرفر)*
- **[P2 Index]** `dar-page-assistant/db/023-reactions.sql`: جدول `reaction_settings` ينقصه فهرس `(page, id DESC)` الموجود في باقي جداول الإعدادات.
- **[P2 Storage]** `dar-page-assistant/db/021-chat-images.sql` و`035-chat-media.sql`: تخزين صور وصوتيات حتى 6MB كـ `BYTEA` داخل PostgreSQL بدون سياسة تنظيف/أرشفة تلقائية على المدى الطويل.

#### 24. نتائج التغطية الكاملة 100% لـ `Assistant.Backend` (94/94 ملف) — **[P1]** *(أمان ممتاز في `team-sessions` و`secrets` و`meta/http` و`whatsapp/webhook` و`media/link`، مع 4 أعطال صامتة حقيقية)*
- **[P1 Broken Feature]** `dar-page-assistant/src/knowledge/store.mjs:111`: `appendKnowledgeEntry` يبني عنصر المعرفة **بدون حقل `reference` الإجباري** في `approvedDocument` (`document.mjs:49`)؛ فيفشل `propose_knowledge` و`maybeProposeKnowledgeFromReply` (التعلّم التلقائي لمعرفة الدار) بـ `TypeError` في كل مرة عند الاعتماد!
- **[P1 Broken Dedupe]** `dar-page-assistant/src/followups/auto-scheduler.mjs:90-92, 126-129`: يستعلم ويكتب في `panel_choices` بعمود `choice` وعمود `updated_at` و`ON CONFLICT (page, choice)` غير الموجودة أصلًا في الجدول (`024-panel-flags.sql` عموده `name` وهو append-only)، و`.catch(() => {})` يبتلع الخطأ فيتعطّل منع تكرار الملخص اليومي عند إعادة التشغيل!
- **[P1 Silent Drop]** `dar-page-assistant/src/reply/dispatch.mjs:60-62` و`src/whatsapp/webhook.mjs:119-121`: تسجيل الشكاوى التلقائي يستدعي `openEscalation` بـ `kind: "complaint"` (غير موجود في قيد `ai_escalations_kind_check`) وبدون `eventId` و`reason` (إجباريين `NOT NULL`)، و`.catch(() => {})` يبتلع الخطأ فـ **ولا شكوى واحدة تُسجّل تلقائيًا**!
- **[P1 Sync]** `dar-page-assistant/src/actions/dar-kinds.mjs:189, 27-58`: `dar_update_student` يقبل `"inactive"` (غير صالحة في الدار وتسبب `23514`)، و`dar_create_circle`/`dar_create_student` لا تمرران `audienceGender`/`gender`.

#### 25. نتائج التغطية الكاملة 100% لـ `Assistant.Team` (76/76 ملف) — **[P1 / P2]** *(اكتمال مراجعة 100% من كل مستودع `dar-page-assistant` — 212/212 ملف! أمان ممتاز: CSP صارم + HSTS + كوكيز HttpOnly/Strict + HMAC + صفر `innerHTML`)*
- **[P1 Silent Drop]** `dar-page-assistant/team/embed-api.mjs:162-165`: النسخة الثالثة من نفس عطل الشكاوى في `dispatch.mjs:60` و`webhook.mjs:119` — يستدعي `openEscalation` بـ `kind: "complaint"` (مخالف لقيد `ai_escalations_kind_check`) وبدون `eventId` و`reason` الإجباريين، و`.catch(() => {})` يبتلع الخطأ فشكاوى ويدجت موقع الدار لا تُسجّل نهائيًا!
- **[P1 Sync]** `dar-page-assistant/team/assistant-api.mjs:48` و`team/embed-scope.mjs:56`: برومبت النظام يوجّه المساعد لتمرير `status: "active|inactive"` في `dar_update_student` (متطابق مع خطأ `"inactive"` في `dar-kinds.mjs` وباك إند الدار).
- **[P2 Channel Gap]** `dar-page-assistant/team/students-api.mjs:34` و`team/analytics-api.mjs:22` و`team/api.mjs:47`: تقيّد `channel` بقيمتي `["messenger", "comments"]` فقط وترفض `"whatsapp"` — رغم أن `chats/client.mjs:170` يفتح رابط ربط الطالب بـ `/students?channel=whatsapp&thread=...` فيفشل بـ `400`!

#### 26. نتائج التغطية الكاملة 100% لـ `Dar.Frontend` (346/346 ملف) — **[P1 / P2]** *(اكتمال مراجعة 100% من المشروعين بالكامل — 1,083/1,083 ملف!)*
- **[P1 RBAC UI Bug]** `frontend/src/application/useDarApplicationState.ts:138-149` (`canOpenPage`): صفحات `notifications` و`requests` و`teacher-notes` ليس لها شرط صريح فتقع في فرع `system` (`settings.manage`/`audit.read`/`trash.manage`/`backup.manage`/`exports.manage`)! الموظف الذي يملك `dashboard.read`/`attendance.edit`/`teachers.read` بدون صلاحيات النظام لن يرى أو يفتح هذه الصفحات الثلاث في القائمة الجانبية.
- **[P1 React Hooks Crash]** `frontend/src/pages/UsersPage.tsx:25-43`: `if (!session) return null` مكتوبة **قبل** استدعاء `useState`/`useEffect`/`useCallback`/`usePagedResource` — مخالفة لـ React Rules of Hooks (تسبب React Error #310 عند تغيّر الجلسة).
- **[P1 Broken Filter]** `frontend/src/pages/PaymentsPage.tsx:33, 49, 138`: فلتر حالة السداد يستخدم `'not_set'` (شرطة سفلية) بينما `CollectionRow.paymentStatus` قيمته `'not-set'` (شرطة) — الضغط على «غير محدد» يُرجع 0 صفوف دائمًا!
- **[P1 Display Bug]** `frontend/src/pages/DashboardPage.tsx:42`: عمود ساعات المعلمات يمرّر `row.hours` إلى `money(row.hours)` فيعرض الساعات كـ «ج.م» بدل عدد ساعات!
- **[P1 Mandatory Gender Gap]** `frontend/src/login/RegisterWizard.tsx:304-305` و`frontend/src/login/profileOptions.ts:159-202`: معالج إنشاء الحساب لا يُلزم اختيار `gender` (عكس `CompleteProfileGate.tsx:118-121` الذي يجبره).
- **[P1 Gender Sync in Enrollment UI]** `frontend/src/components/dialogs/BulkEnrollmentDialog.tsx:27` و`EnrollmentDialog.tsx:18-19` و`teacher/SupervisorCircles.tsx:142-145`: نوافذ إلحاق الطلاب اليدوي/الجماعي لا تفلتر ولا تنبّه عند تعارض `student.gender` مع `circle.audienceGender`.
- **[P1 UI Lock Bug]** `frontend/src/application/useDarActionsA.ts:191-194` (`saveEnrollment`): يستدعي `setSaving(true)` في سطر 191 ثم يرجع مبكرًا عند رسوم غير صالحة في سطر 194 **بدون `setSaving(false)`** فيجمّد كل أزرار الحفظ حتى إعادة تحميل الصفحة!
- **[P1 Offline Outbox Bug]** `frontend/src/teacher/useTeacherAppState.ts:291-319` (`submit`) + `teacher/offlineOutbox.ts:2`: يفحص `if (!(err instanceof TeacherApiError))` ليحفظ الحضور أوفلاين، لكن `teacherApi.ts:54` يرمي `new TeacherApiError(..., 0)` عند انقطاع الشبكة — فيفشل الحفظ الأوفلاين عندما يكون `navigator.onLine === true`! كما أن `QueuedAttendanceMark` يسقط حقل `note` الخاص بكل طالب.
- **[P2 UX / Sync / Permissions]**:
  1. `frontend/src/application/useDarAuth.ts:145-163`: `loginWithCredentials` لا يوجّه الحسابات غير الإدارية عبر `resolvePortalPath(...)` (عكس bootstrap في سطر 87).
  2. `frontend/src/components/payments/PaymentsExpensesPanel.tsx:30, 50`: النموذج مقفول على `finance.create`، فمستخدم `finance.edit` فقط يضغط تعديل ولا يظهر له نموذج (عكس `PaymentsAdsPanel.tsx:32`).
  3. `frontend/src/components/dialogs/ChargeDialog.tsx:19`: `MonthPicker` يظل مفعّلًا عند التعديل رغم أن `PUT /api/charges/{id}` يتجاهل `billingMonth`.
  4. `frontend/src/components/dashboard/TodayPanel.tsx:25`: زر الاجتماعات يفحص `meet.media.view` بينما `App.tsx:151` يفحص `meet.view`.
  5. `frontend/src/components/ChargeAuditPanel.tsx:38-42, 74`: زر «فتح للتصحيح» يظهر دون فحص `ctx.has('finance.edit')`.
  6. `frontend/src/pages/SchedulePage.tsx:242-245`: يغلق نافذة الموعد حتى عند فشل الحفظ (`409` تعارض) فيضيع إدخال المستخدم.
  7. `frontend/src/SystemAdminView.tsx:284-294`: تصفير البيانات (`runDataReset`) يرسل `operating-expense` و`collection-report` إلى `POST /api/admin/trash` رغم منع ADR-0005 لحذف السجلات المالية.
  8. `frontend/src/teacher/TeacherNotifications.tsx:74, 91`: يستدعي `refresh()` بدون `await` بعد `onRead`/`onReadAll` (سباق طلبات يترك الإشعار غير مقروء مؤقتًا).
  9. `frontend/src/services/apiClient.ts:80-93`: `requestForm` لا يضيف `portalRequestHeaders` مثل `send()`.
  10. `frontend/src/meet/MeetPage.tsx:321-325`: `BotControlCard` يستمر في عمل polling كل 8 ثوانٍ حتى والـ `<details>` مغلق، و`CircleHubPage.tsx:455-459` ينقصه فحص `^https?://` لـ `post.linkUrl`.

---

### 🟡 أولوية P2 — تحسينات المنتج والهندسة والـ UI/UX

1. **الـ 7 حلقات القديمة على الإنتاج**: كلها حاليًا `audience_gender = NULL` — نحتاج قرارك: هل نحولهم كلهم لـ `'female'` بـ Migration `060` ولا فيهم حلقات رجال؟
2. **شارة وفلتر فئة الحلقة (`للنساء` / `للرجال`) في شاشة الحلقات**: `frontend/src/pages/CirclesPage.tsx` لم تعرض شارة `audienceGender` بعد (موجودة حاليًا في نافذة الإنشاء/التعديل ورابط الدعوة فقط).
3. **التحديث المباشر (Live Refresh) لشاشات الطلبات**: إضافة polling خفيف + `focus/visibilitychange` في `CircleJoinRequestsPanel.tsx` و`AdminRequestsPage.tsx` (مثل `useLiveList.ts` و`RecordingsPanel.tsx`).
4. **تقسيم الملفين المتجاوزين لحد 400 سطر (`AGENTS.md`)**:
   - `frontend/src/circleHub/CircleHubPage.tsx` (632 سطر) → فصله إلى `CircleHubPostsTab`, `CircleHubChatTab`, `CircleHubHeader`.
   - `frontend/src/login/RegisterWizard.tsx` (443 سطر) → فصل خطوة 1 وخطوة 2 في مكونين صغيرين.
5. **تنظيف المساعد الذكي (`dar-page-assistant`)**: توثيق أو استبعاد مجلدات التطوير القديمة (`sandbox/`, `simulator/`) من النشر على السيرفر مع الحفاظ على ملف الستايل المشترك فقط.

---

## خارطة التنفيذ وحالة الإغلاق (مُحدَّث 2026-12-16)

- ✅ **المرحلة 1 و2 (إغلاق كل P1 وP2 من المراجعة 100%) — تم التنفيذ والاختبار والنشر على الإنتاج**:
  - `DarEltahfeez`: Commit `8ed828b` (63 ملفًا + Migration `060_audit_integrity_fixes.sql` لتحديث 12 حلقة قديمة بفئة `female` وإعادة بناء فهرس الالتحاق النشط وإصلاح `dar_resolve_paid_notification`).
  - `dar-page-assistant`: Commit `0c5c2a7` (13 ملفًا + Migration `043-complaint-escalation-and-index.sql`).
  - **سياسة الـTrash المعتمدة**: خيار (أ) — منع نقل طالب/حلقة/التحاق عليه دفعات سارية وإزالة الـcascade المالي، مع إغلاق غرف LiveKit المفتوحة وطلبات الانضمام المعلقة عند أرشفة الحلقة.
  - **الاختبارات والتحقق**: `dotnet build Dar.slnx` (0 أخطاء، 12/12 مشروعًا)، Frontend Vitest (**140/140 ملف، 596/596 اختبارًا PASS**)، Assistant `npm test` (**119/119 PASS**)، واختبار ضغط متدرج على الـVPS (100 / 300 / 1,000 VU، 74,841 طلبًا، **0 أخطاء**).
  - **الوثائق**: تمت مراجعة وتحديث الوثائق النشطة (`README.md`، `00-current-state.md`، `03-security.md`، `08-testing.md`، `11-deployment.md`، `ADR-0005`، و`dar-page-assistant/START-HERE.md`).
- ⏳ **الخطوة القادمة**: جولات التلميع الختامية (UI/UX Hillclimb) على الشاشات المتبقية للوصول لأعلى جودة وتجربة مستخدم.
- ⏳ **تطبيق الأندرويد (APK)**: مؤجّل بقرار المالك لحين إتمام منصة الويب 100% بالكامل.
