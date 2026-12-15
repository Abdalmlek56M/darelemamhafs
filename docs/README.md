# Dar El-Emam Hafs — Documentation Index

> **مصدر الحقيقة للحالة الحالية:** [`00-current-state.md`](00-current-state.md).
> **قواعد الوكلاء والهندسة الملزمة:** [`../AGENTS.md`](../AGENTS.md) و[`WORKFLOW.md`](WORKFLOW.md).

---

## Active Living Docs

| File | Purpose |
|---|---|
| [`../AGENTS.md`](../AGENTS.md) | القواعد الهندسية والأمنية الملزمة (الإنتاج، الترحيلات، الأسرار، الاختبارات) |
| [`00-current-state.md`](00-current-state.md) | **الحالة الحالية الموثّقة** — البنية، المسارات، البوابات، الحفظ والشهادات، والـ AI |
| [`WORKFLOW.md`](WORKFLOW.md) | قواعد التشغيل الآمن والنشر وإدارة الحوادث |
| [`01-business.md`](01-business.md) | المجال، الأدوار الخمسة، القواعد المالية المعتمدة |
| [`02-architecture.md`](02-architecture.md) | البنية المعمارية (Single-Host `Dar.Api` .NET 10 Modular Monolith + React 19 Vite SPA + OpenAPI) |
| [`03-security.md`](03-security.md) | المصادقة، الصلاحيات، النطاقات، والتدقيق الأمني |
| [`04-engineering-standards.md`](04-engineering-standards.md) | معايير كود C# / TypeScript والـ DoD |
| [`06-operations.md`](06-operations.md) | الإعداد، الترحيلات، النسخ الاحتياطي، والنشر |
| [`08-testing.md`](08-testing.md) | استراتيجية الاختبارات (.NET Unit/Integration + Vitest + Tier-2 Deploy) |
| [`11-deployment.md`](11-deployment.md) | النشر الإنتاجي على الخادم (Single-Host + Nginx + systemd) |
| [`13-teacher-portal-requirements.md`](13-teacher-portal-requirements.md) | متطلبات بوابة المعلمين |
| [`19-meet-operations.md`](19-meet-operations.md) | تشغيل الحصص المباشرة والتسجيل (Self-hosted LiveKit + Track-only Egress) |
| [`22-inhouse-meetings-design.md`](22-inhouse-meetings-design.md) | تصميم منصة الاجتماعات الداخلية |
| [`25-meetings-capacity-plan.md`](25-meetings-capacity-plan.md) | تخطيط سعة الحصص والتسجيل |
| [`26-money-safety-tools.md`](26-money-safety-tools.md) | ضوابط السلامة المالية وقفل الرواتب |
| [`naming.md`](naming.md) | تسمية المستودعات والخدمات وقواعد البيانات |
| [`route-catalog.md`](route-catalog.md) | فهرس المسارات |
| [`adr/`](adr/) | قرارات معمارية ملزمة (ADRs) |
| [`runbooks/`](runbooks/) | أدلة التشغيل والاسترجاع والنسخ الاحتياطي |
| [`archive/`](archive/) | الخطط والتقارير التاريخية المؤرشفة (للمرجع فقط — لا تُعتمد على حساب `00-current-state.md`) |

---

## Rules

- أي تعارض بين وثيقة قديمة والحالة الحالية يُحل بالرجوع إلى [`00-current-state.md`](00-current-state.md) ثم الكود الفعلي.
- **ممنوع** وضع أي أسرار أو كلمات مرور أو مفاتيح API في الوثائق.
- الباك إند القديم (`backend/DarEltahfeez.Api`) وبيئة `staging` متقاعدان نهائيًا — `Dar.Api` (`src/Host/Dar.Api`) هو المصدر الوحيد للحقيقة وعقد OpenAPI.
