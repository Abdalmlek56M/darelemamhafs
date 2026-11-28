# تشخيص: وضوح أرقام العدّادات في غرفة الاجتماع

```bash
npm --prefix services/meet-recorder ci
node tests/diagnostics/room-badge-contrast/run.mjs
```

يحمّل `foundation.css` وCSS الغرفة الحقيقي في Chromium، ويتأكد أن تباين رقم العدّاد مع خلفيته
لا يقل عن `4.5:1` وأن العدّاد يبقى صغيرًا. سبب وجوده: قاعدة `footer span` العامة كانت تلوّن
الرقم داخل شريط التحكم بلون الواجهة فوق الخلفية الصفراء. نسخة الـmarkup مكتوبة داخل الأداة.
