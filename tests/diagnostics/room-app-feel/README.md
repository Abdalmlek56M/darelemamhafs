# تشخيص: إحساس التطبيق في غرفة الاجتماع

```bash
npm --prefix services/meet-recorder ci
node tests/diagnostics/room-app-feel/run.mjs
```

يتأكد في Chromium أن عناصر الغرفة لا تُحدَّد، وأن نص المحادثة وحقول الكتابة تُحدَّد،
وأن وميض اللمس مُلغى، وأن الحركات تتوقف مع `prefers-reduced-motion`.
