import fs from 'node:fs'

const code = (m) => {
  if (m.failed) return 'FAIL'
  const f = []
  if (m.overflowX > 0 || m.overflowSamples?.length) f.push('تمرير أفقي')
  if (m.small > 0) f.push(`لمس<44:${m.small}`)
  if (m.unlabeled > 0) f.push(`بلا اسم:${m.unlabeled}`)
  if (m.clipped > 0) f.push(`قص:${m.clipped}`)
  if (m.lowContrast > 0) f.push(`تباين:${m.lowContrast}`)
  if (m.consoleErrors?.length) f.push(`console:${m.consoleErrors.length}`)
  if (m.crashed) f.push('انهيار')
  return f.length ? f.join(' · ') : 'OK'
}

export function writeReport(r, { widths, base }) {
  const L = []
  L.push('# تقرير فحص الواجهة (UI sweep)', '', `> مولّد آليًا بـ\`frontend/scripts/ui-sweep\` (Playwright + Chromium + API وهمي بحسابات اختبار؛ لا كلمات سر حقيقية ولا إرسال حقيقي). الخادم: ${base}. بدأ ${r.started} وانتهى ${r.finished}. الأرقام الخام: \`frontend/.ui-sweep/results.json\`.`, '')
  L.push('## ما تم تغطيته فعليًا وما لم يُغطَّ', '')
  const routes = new Set(r.layout.map((x) => x.role + x.route))
  L.push(`- **تخطيط:** ${routes.size} مسارًا × ${widths.join('/')}px = ${r.layout.length} فحصًا (تمرير أفقي، لمس <44px، حقول/أزرار بلا اسم، نص مقصوص، تباين، أخطاء console، انهيار).`)
  L.push(`- **حالات:** ${r.states.length} فحصًا (بيانات فارغة / فشل الخادم) على 390px.`)
  L.push(`- **تفاعل:** ${r.interact.length} صفحة × (390 و1440)؛ كل رابط وزر وحقل ظاهر (حتى 45 عنصرًا فريدًا لكل صفحة) يُفعَّل على الصفحة الحقيقية، مع تنقّل Tab لـ25 محطة.`)
  L.push('- **لم يُغطَّ:** غرفة `/room` (جلسة أخرى)؛ ما يظهر بعد حوار/ورقة مفتوحة (يُفتح ويُغلق فقط ولا يُفحص داخله)؛ عناصر بعد الـ45 الأولى في صفحات طويلة؛ الحالات البطيئة (loading) لم تُلتقط آليًا؛ التباين يتجاهل الخلفيات المتدرجة/الصور؛ لا سفاري/iOS ولا جهاز حقيقي؛ خدمة الـworker محجوبة في الفحص.', '')

  L.push('## 1) مسار × مقاس (تخطيط)', '', '`OK` = لا ملاحظات من الفحوص الآلية. غير ذلك: عدّاد كل نوع ملاحظة.', '')
  L.push(`| الدور | المسار | ${widths.join(' | ')} |`, `|---|---|${widths.map(() => '---').join('|')}|`)
  for (const key of routes) {
    const rows = r.layout.filter((x) => x.role + x.route === key)
    L.push(`| ${rows[0].role} | \`${rows[0].route}\` | ${widths.map((w) => { const m = rows.find((x) => x.width === w); return m ? code(m) : '—' }).join(' | ')} |`)
  }
  const bad = r.layout.filter((m) => code(m) !== 'OK')
  L.push('', `**المجموع:** ${r.layout.length - bad.length} من ${r.layout.length} فحصًا بلا ملاحظات.`, '')

  const agg = (field, label) => {
    const hit = r.layout.filter((m) => m[field] > 0 || m[field]?.length)
    if (!hit.length) return
    L.push(`### ${label}`, '')
    const seen = new Map()
    for (const m of hit) {
      const sample = (m[field + 'Samples'] ?? []).slice(0, 3).join('؛ ')
      const k = `${m.role} ${m.route}`
      const e = seen.get(k) ?? { widths: [], sample }
      e.widths.push(m.width); if (!e.sample) e.sample = sample; seen.set(k, e)
    }
    for (const [k, e] of seen) L.push(`- ${k} (${e.widths.join('، ')}px): ${e.sample}`)
    L.push('')
  }
  L.push('## تفاصيل الملاحظات', '')
  agg('overflowX', 'تمرير أفقي'); agg('small', 'أهداف لمس أصغر من 44px'); agg('unlabeled', 'عناصر بلا اسم'); agg('clipped', 'نص مقصوص'); agg('lowContrast', 'تباين منخفض')
  const errs = r.layout.filter((m) => m.consoleErrors?.length)
  if (errs.length) { L.push('### أخطاء console', ''); for (const m of errs) L.push(`- ${m.role} ${m.route} (${m.width}): ${m.consoleErrors[0]}`); L.push('') }
  const apiFail = new Map(); for (const m of r.layout) for (const a of m.apiFailed ?? []) apiFail.set(a, (apiFail.get(a) ?? 0) + 1)
  if (apiFail.size) { L.push('### نداءات API غير مُحاكاة في الفحص (404/5xx)', '', 'هذه لا تعني خللًا في الواجهة بالضرورة؛ هي ما لم تغطّه البيانات الوهمية، فشاشاتها فُحصت في حالة خطأ/فراغ فقط.', ''); for (const [a] of apiFail) L.push(`- \`${a}\``); L.push('') }

  L.push('## 2) حالات الفراغ والخطأ (390px)', '', '| الدور | المسار | فارغ | فشل الخادم |', '|---|---|---|---|')
  const st = (m) => !m ? '—' : m.failed ? 'FAIL' : m.crashed ? 'انهيار' : m.blank ? 'صفحة فارغة' : m.mode === 'error' ? (m.hasMessage ? 'رسالة خطأ ✓' : 'لا رسالة ظاهرة') : 'يعرض ✓'
  for (const key of new Set(r.states.map((x) => x.role + x.route))) {
    const rows = r.states.filter((x) => x.role + x.route === key)
    L.push(`| ${rows[0].role} | \`${rows[0].route}\` | ${st(rows.find((x) => x.mode === 'empty'))} | ${st(rows.find((x) => x.mode === 'error'))} |`)
  }
  L.push('')

  L.push('## 3) التفاعل: هل كل شيء يصل إليه ويعمل؟', '', 'ناتج الضغط: `opens dialog` / `navigates` / `changes page` / `sends request` = له معالج. `NO VISIBLE EFFECT` = مرشّح لزر ميت (قد يكون زر تحديث بلا تغيير مرئي). `DEAD` = رابط فارغ أو هدف ناقص.', '')
  L.push('| الدور | المسار | العرض | عناصر | اختُبر | ميت/مشكوك | محطات Tab بلا مؤشر تركيز |', '|---|---|---|---|---|---|---|')
  for (const m of r.interact) L.push(m.failed ? `| ${m.role} | \`${m.route}\` | ${m.width} | FAIL ${m.failed} | | | |` : `| ${m.role} | \`${m.route}\` | ${m.width} | ${m.total} | ${m.tested} | ${m.dead.length} | ${m.focusMissing.length}/${m.focusStops} |`)
  L.push('', '### العناصر الميتة أو المشكوك فيها', '')
  const seen = new Set()
  for (const m of r.interact) for (const d of m.dead ?? []) { const k = `${m.role} ${m.route} ${d.text} ${d.outcome}`; if (seen.has(k)) continue; seen.add(k); L.push(`- ${m.role} \`${m.route}\` (${m.width}): «${d.text}» → ${d.outcome}`) }
  L.push('', '### محطات Tab بلا مؤشر تركيز مرئي', '')
  const fseen = new Set()
  for (const m of r.interact) if (m.focusMissing?.length) { const k = `${m.role} ${m.route}`; if (fseen.has(k)) continue; fseen.add(k); L.push(`- ${k}: ${m.focusMissing.join('، ')}`) }
  const pops = r.interact.filter((m) => m.popups?.length)
  if (pops.length) { L.push('', '### روابط تفتح نوافذ خارجية', ''); for (const m of pops) L.push(`- ${m.role} \`${m.route}\`: ${m.popups.join(' ')}`) }
  L.push('')
  fs.writeFileSync('../docs/ui-sweep-report.md', L.join('\n'))
}
