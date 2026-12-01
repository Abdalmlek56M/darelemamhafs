import { randomUUID } from 'node:crypto';
import { assertSafeTargets, login as libLogin, psql as libPsql, q, requireEnv } from '../../lib/index.mjs';

const CONN=process.env.DAR_TEST_DATABASE||'', LEGACY=process.env.Q5_LEGACY_URL||'', NEW=process.env.Q5_NEW_URL||'', SETUP=process.env.Q5_SETUP_TOKEN||'', PASSWORD=process.env.Q5_PASSWORD||'Q5-StrongPass!';
requireEnv(['DAR_TEST_DATABASE','Q5_LEGACY_URL','Q5_NEW_URL','Q5_SETUP_TOKEN'], 'Q5_FAIL');
assertSafeTargets({ db: CONN, urls: [LEGACY, NEW], requireDb: true, label: 'Q5_FAIL' });
const psql=s=>libPsql(CONN,s);
const one=s=>psql(s);
const login=(base,path,user)=>libLogin(base,user,PASSWORD,path);
async function reqForm(base,cookie,path,fields){const f=new FormData();for(const [k,v] of Object.entries(fields))f.append(k,v);const r=await fetch(base+path,{method:'POST',headers:{cookie},body:f});return{status:r.status,text:await r.text()}}
async function reqReceipt(base,cookie,chargeId,amount){const f=new FormData();f.append('monthlyChargeId',chargeId);f.append('amount',String(amount));const bytes=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);f.append('receipt',new Blob([bytes],{type:'image/png'}),'x.png');const r=await fetch(base+'/api/payments/with-receipt',{method:'POST',headers:{cookie},body:f});return{status:r.status,text:await r.text()}}
async function req(base,cookie,method,path,body){const sameOrigin=base===NEW?{origin:NEW}:{};const r=await fetch(base+path,{method,headers:{...(body?{'content-type':'application/json'}:{}),...sameOrigin,cookie},body:body?JSON.stringify(body):undefined});return{status:r.status,text:await r.text()}}
function seedAttendance(target,date,duration=60,rate=60){const s=randomUUID(),a=randomUUID();one("INSERT INTO teacher_sessions(id,teacher_id,circle_id,schedule_slot_id,session_date,started_at,ended_at,status,scheduled_duration_minutes,actual_duration_minutes,payable_duration_minutes,pay_basis) VALUES ("+q(s)+','+q(target.teacher)+','+q(target.circle)+','+q(target.slot)+","+q(date)+",now() - INTERVAL '10 minutes',now() + INTERVAL '60 minutes','completed',60,"+duration+','+duration+",'actual');");one("INSERT INTO teacher_attendance(id,schedule_slot_id,circle_id,teacher_id,session_date,scheduled_start,duration_minutes,status,hourly_rate_snapshot,payable_amount,marked_by,teacher_session_id,actual_duration_minutes,pay_basis) VALUES ("+q(a)+','+q(target.slot)+','+q(target.circle)+','+q(target.teacher)+','+q(date)+",'10:00',"+duration+",'present',"+rate+','+ (Math.round(duration*rate/60)) +
','+q(process.env.Q5_ADMIN_ID||'00000000-0000-4000-8000-000000000001')+','+q(s)+","+duration+",'manual');");return a}
async function createUser(admin,user,perms){const r=await req(LEGACY,admin,'POST','/api/admin/users',{username:user,displayName:user,password:PASSWORD,permissionCodes:perms});if(![201,409].includes(r.status))throw new Error('create '+user+' '+r.status+' '+r.text.slice(0,160));return one("SELECT id FROM app_users WHERE username="+q(user)+';')}
(async()=>{
 const setup=await fetch(LEGACY+'/api/setup/admin',{method:'POST',headers:{'content-type':'application/json','X-Setup-Token':SETUP},body:JSON.stringify({username:'q5_admin',displayName:'Q5 Admin',password:PASSWORD})});if(![200,409].includes(setup.status))throw new Error('setup '+setup.status);
 const adminCookie=await login(LEGACY,'/api/auth/login','q5_admin');const adminId=one("SELECT id FROM app_users WHERE username='q5_admin';");process.env.Q5_ADMIN_ID=adminId;
 const perms=['attendance.read','attendance.edit','supervisor.portal','supervisor.live','supervisor.attendance.correct','supervisor.attendance.requests','audit.restore','trash.manage','circles.delete','meet.view','meet.manage','finance.create','finance.edit','students.edit','teachers.edit','circles.edit','circles.read','finance.read','finance.void','account.password.self','students.read','supervisor.students.read','supervisor.teachers.read'];
 function seedBrokenReMark(target,date){const a=randomUUID();one("INSERT INTO teacher_attendance(id,schedule_slot_id,circle_id,teacher_id,session_date,scheduled_start,duration_minutes,status,hourly_rate_snapshot,payable_amount,marked_by,actual_duration_minutes,pay_basis) VALUES ("+q(a)+","+q(target.slot)+","+q(target.circle)+","+q(target.teacher)+","+q(date)+",'10:00',360,'present',9999999999.99,0,"+q(adminId)+",360,'manual');");return a}
 const scopedId=await createUser(adminCookie,'q5_scoped',perms);const unscopedId=await createUser(adminCookie,'q5_unscoped',perms);const managerId=await createUser(adminCookie,'q5_manager',['users.manage','attendance.edit','supervisor.portal','meet.view']);
 const ta=randomUUID(),tb=randomUUID();one("INSERT INTO teachers(id,teacher_code,full_name,status,hourly_rate) VALUES ("+q(ta)+",'Q5-TA','Q5 Teacher A','active',60),("+q(tb)+",'Q5-TB','Q5 Teacher B','active',60);");
 const circA=randomUUID(),circB=randomUUID();one("INSERT INTO circles(id,circle_code,name,teacher_id,monthly_fee,is_active,starts_on) VALUES ("+q(circA)+",'Q5-CA','Q5 A',"+q(ta)+",0,TRUE,DATE '2026-01-01'),("+q(circB)+",'Q5-CB','Q5 B',"+q(tb)+",0,TRUE,DATE '2026-01-01');");
 const slotA=randomUUID(),slotB=randomUUID();one("INSERT INTO circle_schedule_slots(id,circle_id,day_of_week,starts_at,duration_minutes,is_active) VALUES ("+q(slotA)+","+q(circA)+",1,'10:00',60,TRUE),("+q(slotB)+","+q(circB)+",1,'11:00',60,TRUE);");
 const A={teacher:ta,circle:circA,slot:slotA},B={teacher:tb,circle:circB,slot:slotB};
 const studentId=randomUUID(),enrollmentId=randomUUID(); one("INSERT INTO students(id,student_code,full_name,status,joined_on) VALUES ("+q(studentId)+",'Q5-S','Q5 Student','active',DATE '2026-01-01');"); one("INSERT INTO circle_enrollments(id,student_id,circle_id,starts_on,agreed_monthly_fee,status) VALUES ("+q(enrollmentId)+","+q(studentId)+","+q(circA)+",DATE '2026-01-01',0,'active');");
 const studentB=randomUUID(),enrollmentB=randomUUID(),chargeA=randomUUID(),chargeB=randomUUID(); one("INSERT INTO students(id,student_code,full_name,status,joined_on) VALUES ("+q(studentB)+",'Q5-SB','Q5 Student B','active',DATE '2026-01-01');"); one("INSERT INTO circle_enrollments(id,student_id,circle_id,starts_on,agreed_monthly_fee,status) VALUES ("+q(enrollmentB)+","+q(studentB)+","+q(circB)+",DATE '2026-01-01',0,'active');"); one("INSERT INTO monthly_charges(id,enrollment_id,billing_month,amount_due) VALUES ("+q(chargeA)+","+q(enrollmentId)+",DATE '2026-12-01',10),("+q(chargeB)+","+q(enrollmentB)+",DATE '2026-12-01',10);");
 one('INSERT INTO app_user_scopes(user_id,scope_type,scope_id) VALUES ('+q(scopedId)+",'circle',"+q(circA)+') ON CONFLICT DO NOTHING;');
 one('INSERT INTO app_user_scopes(user_id,scope_type,scope_id) VALUES ('+q(managerId)+",'circle',"+q(circB)+') ON CONFLICT DO NOTHING;');
 const aAtt=seedAttendance(A,'2026-11-02');const bAtt=seedAttendance(B,'2026-11-02');
 one("INSERT INTO audit_log(actor_user_id,actor_display_name,action_code,entity_type,entity_id,details,before_data,after_data,request_path,http_method,can_restore) VALUES ("+q(adminId)+",'Q5','test','school_settings',NULL,'{}','{}','{}','/x','POST',TRUE);");
 one("INSERT INTO teacher_sessions(id,teacher_id,circle_id,schedule_slot_id,session_date,started_at,status,scheduled_duration_minutes) VALUES ("+q(randomUUID())+","+q(ta)+","+q(circA)+","+q(slotA)+",CURRENT_DATE,now(),'in_progress',60),("+q(randomUUID())+","+q(tb)+","+q(circB)+","+q(slotB)+",CURRENT_DATE,now(),'in_progress',60);");
 const meetAccount=randomUUID(),meetA=randomUUID(),meetB=randomUUID();
 one("INSERT INTO meet_calendar_accounts(id,provider,account_email,encrypted_refresh_token,status,connected_by) VALUES ("+q(meetAccount)+",'google','q5@example.test','x','connected',"+q(adminId)+");");
 one("INSERT INTO meet_events(id,account_id,google_event_id,occurrence_start,occurrence_end,summary,meet_link,google_status) VALUES ("+q(meetA)+","+q(meetAccount)+",'q5-a',now()+INTERVAL '1 day',now()+INTERVAL '2 day','Q5 Event A','https://meet.example/q5-a','confirmed'),("+q(meetB)+","+q(meetAccount)+",'q5-b',now()+INTERVAL '1 day',now()+INTERVAL '2 day','Q5 Event B','https://meet.example/q5-b','confirmed');");
 one("INSERT INTO meet_event_links(event_id,circle_id,linked_by) VALUES ("+q(meetA)+","+q(circA)+","+q(adminId)+"),("+q(meetB)+","+q(circB)+","+q(adminId)+");");
 const reqA=randomUUID(),reqB=randomUUID(); one("INSERT INTO attendance_requests(id,request_type,teacher_id,circle_id,requested_by,reason,status) VALUES ("+q(reqA)+",'absence',"+q(ta)+","+q(circA)+","+q(adminId)+",'Q5 request A','pending'),("+q(reqB)+",'absence',"+q(tb)+","+q(circB)+","+q(adminId)+",'Q5 request B','pending');");
 const unlinkedAudit=one("SELECT id FROM audit_log WHERE entity_type='school_settings' ORDER BY id DESC LIMIT 1;");
 const scopedLegacy=await login(LEGACY,'/api/auth/login','q5_scoped');const unscopedLegacy=await login(LEGACY,'/api/auth/login','q5_unscoped');const scopedNew=await login(NEW,'/api/v1/auth/password','q5_scoped');const unscopedNew=await login(NEW,'/api/v1/auth/password','q5_unscoped');const manager=await login(LEGACY,'/api/auth/login','q5_manager');
 const results=[];
 async function check(name,actual,expected){results.push({name,actual,expected,ok:actual===expected});if(actual!==expected)throw new Error(name+' got '+actual+' expected '+expected)}
 await check('duration_outside_403',(await req(LEGACY,scopedLegacy,'PUT','/api/teacher-attendance/'+bAtt+'/duration',{durationMinutes:30})).status,403);
 await check('duration_unscoped_allowed',(await req(LEGACY,unscopedLegacy,'PUT','/api/teacher-attendance/'+bAtt+'/duration',{durationMinutes:30})).status,200);
 await check('mark_outside_403',(await req(LEGACY,scopedLegacy,'POST','/api/teacher-attendance',{scheduleSlotId:slotB,sessionDate:'2026-11-02',status:'present'})).status,403);
 await check('mark_unscoped_allowed',(await req(LEGACY,unscopedLegacy,'POST','/api/teacher-attendance',{scheduleSlotId:slotB,sessionDate:'2026-11-02',status:'present'})).status,200);
 one("INSERT INTO audit_log(actor_user_id,actor_display_name,action_code,entity_type,entity_id,details,before_data,after_data,request_path,http_method,can_restore) VALUES ("+q(adminId)+",'Q5','test','teacher_attendance',"+q(bAtt)+",'{}','{}','{}','/x','POST',TRUE);");
 // audit id is generated by DB, not our local auditId; fetch latest
 const linkedAudit=one("SELECT id FROM audit_log WHERE entity_type='teacher_attendance' AND entity_id="+q(bAtt)+' ORDER BY id DESC LIMIT 1;');
 await check('audit_linked_outside_403',(await req(LEGACY,scopedLegacy,'POST','/api/admin/audit-log/'+linkedAudit+'/restore-before')).status,403);
 await check('audit_unlinked_403',(await req(LEGACY,scopedLegacy,'POST','/api/admin/audit-log/'+unlinkedAudit+'/restore-before')).status,403);
 await check('unresolved_restore_target_403',(await req(LEGACY,scopedLegacy,'POST','/api/admin/trash/'+randomUUID()+'/restore')).status,403);
 await check('trash_linked_outside_403',(await req(LEGACY,scopedLegacy,'POST','/api/admin/trash',{entityType:'teacher-attendance',entityId:bAtt})).status,403);
 await check('trash_unlinked_403',(await req(LEGACY,scopedLegacy,'POST','/api/admin/trash',{entityType:'school_settings',entityId:randomUUID()})).status,403);
 const brokenDate='2026-11-09'; seedBrokenReMark(B,brokenDate); const broken=await req(LEGACY,unscopedLegacy,'POST','/api/teacher-attendance',{scheduleSlotId:slotB,sessionDate:brokenDate,status:'present'}); await check('remark_pay_failure_is_rejected',broken.status,400); if(!broken.text.includes('المستحق المحسوب')) throw new Error('remark failure message changed: '+broken.text.slice(0,300));
 const managerDuration=await req(LEGACY,manager,'PUT','/api/teacher-attendance/'+aAtt+'/duration',{durationMinutes:30}); await check('users_manage_with_scope_is_all',managerDuration.status,200);
 const studentMark=await req(LEGACY,scopedLegacy,'POST','/api/student-attendance',{scheduleSlotId:slotA,enrollmentId:enrollmentId,sessionDate:'2026-11-02',status:'present',allowHistoricalEntry:true}); await check('student_attendance_inside_scope_200',studentMark.status,200);
 const auditInsideId=one("INSERT INTO audit_log(actor_user_id,actor_display_name,action_code,entity_type,entity_id,details,before_data,after_data,request_path,http_method,can_restore) VALUES ("+q(adminId)+",'Q5','test','teachers',"+q(ta)+",'{}','{\"teacher_code\":\"Q5-OLD\",\"full_name\":\"Q5 Old\",\"phone\":null,\"status\":\"active\",\"notes\":null}'::jsonb,'{}','/x','PUT',TRUE) RETURNING id;");
 const auditInside=await req(LEGACY,scopedLegacy,'POST','/api/admin/audit-log/'+auditInsideId+'/restore-before'); await check('audit_linked_inside_scope_200',auditInside.status,200);
 const scopedCircles=await req(NEW,scopedNew,'GET','/api/v1/meet/circles'); const unscopedCircles=await req(NEW,unscopedNew,'GET','/api/v1/meet/circles'); const sc=JSON.parse(scopedCircles.text),uc=JSON.parse(unscopedCircles.text); await check('meet_circles_scoped',sc.circles.length===1&&sc.circles[0].name==='Q5 A',true); await check('meet_circles_unscoped',uc.circles.length===2,true);
 const circTrash=randomUUID(); one("INSERT INTO circles(id,circle_code,name,monthly_fee,is_active,starts_on) VALUES ("+q(circTrash)+",'Q5-CT','Q5 Trash',0,TRUE,DATE '2026-01-01');"); one('INSERT INTO app_user_scopes(user_id,scope_type,scope_id) VALUES ('+q(scopedId)+",'circle',"+q(circTrash)+') ON CONFLICT DO NOTHING;'); const moved=await req(LEGACY,scopedLegacy,'POST','/api/admin/trash',{entityType:'circle',entityId:circTrash}); await check('trash_linked_inside_move_200',moved.status,200); const trashId=JSON.parse(moved.text).id; const restored=await req(LEGACY,scopedLegacy,'POST','/api/admin/trash/'+trashId+'/restore'); await check('trash_linked_inside_restore_200',restored.status,200);
 const scopedEvents=await req(NEW,scopedNew,'GET','/api/v1/meet/events'); const unscopedEvents=await req(NEW,unscopedNew,'GET','/api/v1/meet/events'); const se=JSON.parse(scopedEvents.text),ue=JSON.parse(unscopedEvents.text); if(se.items.length!==1) throw new Error('meet_events_scoped '+JSON.stringify(se).slice(0,800)); if(ue.items.length!==2) throw new Error('meet_events_unscoped '+JSON.stringify(ue).slice(0,800)); await check('meet_events_scoped',true,true); await check('meet_events_unscoped',true,true);
 const chargeBodyB={enrollmentId:enrollmentB,billingMonth:'bad',amountDue:0}; const chargeBodyA={enrollmentId:enrollmentId,billingMonth:'bad',amountDue:0};
 await check('charge_outside_403',(await req(LEGACY,scopedLegacy,'POST','/api/charges',chargeBodyB)).status,403);
 const chargeInA=await req(LEGACY,scopedLegacy,'POST','/api/charges',chargeBodyA); const chargeUnscoped=await req(LEGACY,unscopedLegacy,'POST','/api/charges',chargeBodyA); await check('charge_inside_same_as_unscoped',chargeInA.status,chargeUnscoped.status);
 await check('payment_outside_403',(await req(LEGACY,scopedLegacy,'POST','/api/payments',{monthlyChargeId:chargeB,amount:0})).status,403);
 const payIn=await req(LEGACY,scopedLegacy,'POST','/api/payments',{monthlyChargeId:chargeA,amount:0}); const payUn=await req(LEGACY,unscopedLegacy,'POST','/api/payments',{monthlyChargeId:chargeA,amount:0}); await check('payment_inside_same_as_unscoped',payIn.status,payUn.status);
 await check('payment_with_receipt_outside_403',(await reqForm(LEGACY,scopedLegacy,'/api/payments/with-receipt',{monthlyChargeId:chargeB,amount:'10'})).status,403);
 await check('advertising_outside_403',(await req(LEGACY,scopedLegacy,'POST','/api/advertising-expenses',{circleId:circB,platform:'x',startDate:'2026-12-01',daysCount:1,dailyCost:1})).status,403);
 const advIn=await req(LEGACY,scopedLegacy,'POST','/api/advertising-expenses',{circleId:circA,platform:'x',startDate:'2026-12-01',daysCount:1,dailyCost:1}); const advUn=await req(LEGACY,unscopedLegacy,'POST','/api/advertising-expenses',{circleId:circA,platform:'x',startDate:'2026-12-01',daysCount:1,dailyCost:1}); await check('advertising_inside_same_as_unscoped',advIn.status,advUn.status);
 await check('operating_unlinked_403',(await req(LEGACY,scopedLegacy,'POST','/api/operating-expenses',{expenseDate:'2026-12-01',category:'x',description:'x',amount:1,circleId:null})).status,403);
 await check('student_outside_403',(await req(LEGACY,scopedLegacy,'PUT','/api/students/'+studentB,{studentCode:'Q5-SB',fullName:'Q5 Student B',joinedOn:'2026-01-01',status:'active'})).status,403);
 const stuIn=await req(LEGACY,scopedLegacy,'PUT','/api/students/'+studentId,{studentCode:'Q5-S',fullName:'Q5 Student',joinedOn:'2026-01-01',status:'active'}); const stuUn=await req(LEGACY,unscopedLegacy,'PUT','/api/students/'+studentId,{studentCode:'Q5-S',fullName:'Q5 Student',joinedOn:'2026-01-01',status:'active'}); await check('student_inside_same_as_unscoped',stuIn.status,stuUn.status);
 await check('teacher_outside_403',(await req(LEGACY,scopedLegacy,'PUT','/api/teachers/'+tb,{teacherCode:'Q5-TB',fullName:'Q5 Teacher B',status:'active'})).status,403);
 const teaIn=await req(LEGACY,scopedLegacy,'PUT','/api/teachers/'+ta,{teacherCode:'Q5-TA',fullName:'Q5 Teacher A',status:'active'}); const teaUn=await req(LEGACY,unscopedLegacy,'PUT','/api/teachers/'+ta,{teacherCode:'Q5-TA',fullName:'Q5 Teacher A',status:'active'}); await check('teacher_inside_same_as_unscoped',teaIn.status,teaUn.status);
 await check('circle_outside_403',(await req(LEGACY,scopedLegacy,'PUT','/api/circles/'+circB,{circleCode:'Q5-CB',name:'Q5 B',monthlyFee:0,isActive:true,startsOn:'2026-01-01'})).status,403);
 const cirIn=await req(LEGACY,scopedLegacy,'PUT','/api/circles/'+circA,{circleCode:'Q5-CA',name:'Q5 A',monthlyFee:0,isActive:true,startsOn:'2026-01-01'}); const cirUn=await req(LEGACY,unscopedLegacy,'PUT','/api/circles/'+circA,{circleCode:'Q5-CA',name:'Q5 A',monthlyFee:0,isActive:true,startsOn:'2026-01-01'}); await check('circle_inside_same_as_unscoped',cirIn.status,cirUn.status);
 await check('enrollment_outside_403',(await req(LEGACY,scopedLegacy,'POST','/api/enrollments',{studentId:studentId,circleId:circB,startsOn:'2026-12-01',agreedMonthlyFee:0})).status,403);
 await check('payroll_unlinked_403',(await req(LEGACY,scopedLegacy,'POST','/api/admin/payroll/lock',{month:'2026-12'})).status,403);
 const circleEdit=await req(LEGACY,scopedLegacy,'PUT','/api/circles/'+circA,{circleCode:'Q5-CA',name:'Q5 A',monthlyFee:0,isActive:true,startsOn:'2026-01-01'}); await check('circle_inside_200',circleEdit.status,200);
 const advCreate=await req(LEGACY,unscopedLegacy,'POST','/api/advertising-expenses',{circleId:circA,platform:'x',startDate:'2026-12-01',daysCount:1,dailyCost:1}); const advId=JSON.parse(advCreate.text).id; const advUpdate=await req(LEGACY,scopedLegacy,'PUT','/api/advertising-expenses/'+advId,{circleId:circA,platform:'y',startDate:'2026-12-01',daysCount:1,dailyCost:2}); await check('advertising_update_inside_200',advUpdate.status,200);
 const opCreate=await req(LEGACY,unscopedLegacy,'POST','/api/operating-expenses',{expenseDate:'2026-12-01',category:'x',description:'x',amount:1,circleId:circA}); const opId=JSON.parse(opCreate.text).id; const opUpdate=await req(LEGACY,scopedLegacy,'PUT','/api/operating-expenses/'+opId,{expenseDate:'2026-12-01',category:'y',description:'y',amount:2,circleId:circA}); await check('operating_update_inside_200',opUpdate.status,200);
 const payCreate=await req(LEGACY,unscopedLegacy,'POST','/api/payments',{monthlyChargeId:chargeA,amount:1}); const payId=JSON.parse(payCreate.text).id; await check('payment_void_inside_200',(await req(LEGACY,scopedLegacy,'POST','/api/payments/'+payId+'/void',{reason:'q5 reason'})).status,200);
 await check('charge_void_inside_200',(await req(LEGACY,scopedLegacy,'POST','/api/charges/'+chargeA+'/void',{reason:'q5 reason'})).status,200);
 await check('with_receipt_inside_201',(await reqReceipt(LEGACY,scopedLegacy,chargeB,1)).status,403); // chargeB outside is 403; inside charge A tested next
 const chargeR=randomUUID(); one("INSERT INTO monthly_charges(id,enrollment_id,billing_month,amount_due) VALUES ("+q(chargeR)+","+q(enrollmentId)+",DATE '2027-01-01',10);"); const receiptInside=await reqReceipt(LEGACY,scopedLegacy,chargeR,1); await check('with_receipt_inside_allowed',[200,201].includes(receiptInside.status),true);
 const pause=await req(LEGACY,scopedLegacy,'PATCH','/api/enrollments/'+enrollmentId+'/pause',{effectiveOn:'2026-11-01',reason:'q5'}); const resume=await req(LEGACY,scopedLegacy,'PATCH','/api/enrollments/'+enrollmentId+'/resume',{effectiveOn:'2026-11-02',reason:'q5'}); const end=await req(LEGACY,scopedLegacy,'PATCH','/api/enrollments/'+enrollmentId+'/end',{endsOn:'2026-11-03'}); await check('enrollment_pause_200',pause.status,200); await check('enrollment_resume_200',resume.status,200); await check('enrollment_end_200',end.status,200);
 const studentC=randomUUID(); one("INSERT INTO students(id,student_code,full_name,status,joined_on) VALUES ("+q(studentC)+",'Q5-SC','Q5 Student C','active',DATE '2026-01-01');"); const bulk=await req(LEGACY,scopedLegacy,'POST','/api/circle-enrollments/bulk',{circleId:circA,startsOn:'2026-12-01',studentIds:[studentC]}); await check('enrollment_bulk_inside_200',bulk.status,200);
 // FINAL 0.7: new backend scope holes.
 const studentsList=await req(NEW,scopedNew,'GET','/api/v1/students'); const listed=JSON.parse(studentsList.text).items.map(item=>item.id);
 await check('secretariat_list_scoped',listed.includes(studentId)&&!listed.includes(studentB),true);
 await check('secretariat_get_outside_404',(await req(NEW,scopedNew,'GET','/api/v1/students/'+studentB)).status,404);
 await check('secretariat_get_inside_200',(await req(NEW,scopedNew,'GET','/api/v1/students/'+studentId)).status,200);
 await check('meet_link_steal_forbidden',(await req(NEW,scopedNew,'PUT','/api/v1/meet/events/'+meetB+'/link',{circleId:circA,enableRecording:false})).status,403);
 await check('adjust_outside_403',(await req(NEW,scopedNew,'POST','/api/v1/supervisor/attendance/'+bAtt+'/adjust',{payableDurationMinutes:30,payableAmount:null,note:'outside scope'})).status,403);
 // A circle update earlier in this suite may legitimately clear the teacher assignment; the scope rule derives teacher access from the circle, so restore the assignment before checking adjust.
 one("UPDATE circles SET teacher_id="+q(ta)+" WHERE id="+q(circA)+";");
 const adjustInside=await req(NEW,scopedNew,'POST','/api/v1/supervisor/attendance/'+aAtt+'/adjust',{payableDurationMinutes:30,payableAmount:null,note:'inside scope'});
 if(adjustInside.status!==200)throw new Error('adjust_inside '+adjustInside.status+' '+adjustInside.text);
 await check('adjust_inside_200',adjustInside.status,200);
 const circA2=randomUUID(), slotA2=randomUUID();
 one("INSERT INTO circles(id,circle_code,name,teacher_id,monthly_fee,is_active,starts_on) VALUES ("+q(circA2)+",'Q5-CA2','Q5 A2',"+q(ta)+",0,TRUE,DATE '2026-01-01');");
 one("INSERT INTO circle_schedule_slots(id,circle_id,day_of_week,starts_at,duration_minutes,is_active) VALUES ("+q(slotA2)+","+q(circA2)+",1,'12:00',60,TRUE);");
 one("INSERT INTO teacher_attendance(id,schedule_slot_id,circle_id,teacher_id,session_date,scheduled_start,duration_minutes,status,hourly_rate_snapshot,payable_amount,marked_by,actual_duration_minutes,pay_basis) VALUES ("+q(randomUUID())+","+q(slotA2)+","+q(circA2)+","+q(ta)+",DATE '2026-11-04','12:00',60,'present',60,60,"+q(adminId)+",60,'manual');");
 await check('teacher_detail_outside_404',(await req(NEW,scopedNew,'GET','/api/v1/supervisor/teachers/'+tb)).status,404);
 const teacherDetail=await req(NEW,scopedNew,'GET','/api/v1/supervisor/teachers/'+ta+'?from=2026-11-01&to=2026-11-30'); const teacherBody=JSON.parse(teacherDetail.text);
 await check('teacher_detail_summary_scoped',teacherBody.attendance.present===1,true);
 const live=await req(NEW,scopedNew,'GET','/api/v1/supervisor/live');if(live.status!==200)throw new Error('live '+live.status);const liveBody=JSON.parse(live.text);const names=liveBody.sessions.map(s=>s.circleName);await check('live_only_scope',names.length===1&&names[0]==='Q5 A',true);
 // Wave 3.2: reads and schedule writes follow the same scope (students, slots, receipts, wage summary).
 const w3User=await createUser(adminCookie,'q5_w3',['students.read','schedule.read','schedule.edit','attendance.read','finance.read','circles.read']);
 one('INSERT INTO app_user_scopes(user_id,scope_type,scope_id) VALUES ('+q(w3User)+",'circle',"+q(circA)+') ON CONFLICT DO NOTHING;');
 const w3=await login(LEGACY,'/api/auth/login','q5_w3');
 const payA=randomUUID(),payB=randomUUID();
 one("INSERT INTO payments(id,monthly_charge_id,amount,paid_at,receipt_data,receipt_content_type,receipt_file_name) VALUES ("+q(payA)+","+q(chargeA)+",5,now(),decode('89504e470d0a1a0a','hex'),'image/png','a.png'),("+q(payB)+","+q(chargeB)+",5,now(),decode('89504e470d0a1a0a','hex'),'image/png','b.png');");
 const studentList=JSON.parse((await req(LEGACY,w3,'GET','/api/students')).text);
 await check('students_list_scoped',studentList.some(x=>x.id===studentId)&&!studentList.some(x=>x.id===studentB),true);
 const studentListAll=JSON.parse((await req(LEGACY,unscopedLegacy,'GET','/api/students')).text);
 await check('students_list_unscoped_sees_both',studentListAll.some(x=>x.id===studentId)&&studentListAll.some(x=>x.id===studentB),true);
 await check('student_get_outside_403',(await req(LEGACY,w3,'GET','/api/students/'+studentB)).status,403);
 await check('student_get_inside_200',(await req(LEGACY,w3,'GET','/api/students/'+studentId)).status,200);
 await check('student_history_outside_403',(await req(LEGACY,w3,'GET','/api/students/'+studentB+'/history')).status,403);
 await check('student_history_inside_200',(await req(LEGACY,w3,'GET','/api/students/'+studentId+'/history')).status,200);
 const slotList=JSON.parse((await req(LEGACY,w3,'GET','/api/schedule-slots')).text);
 await check('slots_list_scoped',slotList.some(x=>x.id===slotA)&&!slotList.some(x=>x.id===slotB),true);
 await check('slot_create_outside_403',(await req(LEGACY,w3,'POST','/api/schedule-slots',{circleId:circB,dayOfWeek:3,startsAt:'15:00',durationMinutes:60})).status,403);
 await check('slot_update_outside_403',(await req(LEGACY,w3,'PUT','/api/schedule-slots/'+slotB,{dayOfWeek:3,startsAt:'16:00',durationMinutes:60})).status,403);
 await check('slot_update_inside_200',(await req(LEGACY,w3,'PUT','/api/schedule-slots/'+slotA,{dayOfWeek:1,startsAt:'10:00',durationMinutes:60})).status,200);
 await check('receipt_outside_403',(await req(LEGACY,w3,'GET','/api/payments/'+payB+'/receipt')).status,403);
 await check('receipt_inside_200',(await req(LEGACY,w3,'GET','/api/payments/'+payA+'/receipt')).status,200);
 const wageScoped=JSON.parse((await req(LEGACY,w3,'GET','/api/summary/teacher-attendance?month=2026-11')).text);
 const wageAll=JSON.parse((await req(LEGACY,unscopedLegacy,'GET','/api/summary/teacher-attendance?month=2026-11')).text);
 await check('wage_summary_scoped_counts_less',wageScoped.sessionCount<wageAll.sessionCount,true);
 const w3NoFinance=await createUser(adminCookie,'q5_w3nf',['attendance.read']);
 const w3nf=await login(LEGACY,'/api/auth/login','q5_w3nf');
 await check('wage_summary_no_finance_hides_amount',JSON.parse((await req(LEGACY,w3nf,'GET','/api/summary/teacher-attendance?month=2026-11')).text).payableAmount,null);
 // Wave 3.3: remaining legacy lists follow the scope; exports and school-wide reports are closed to restricted accounts.
 const w33User=await createUser(adminCookie,'q5_w33',['circles.read','teachers.read','exports.manage','audit.read','finance.read','finance.create','attendance.read','students.read']);
 one('INSERT INTO app_user_scopes(user_id,scope_type,scope_id) VALUES ('+q(w33User)+",'circle',"+q(circA)+') ON CONFLICT DO NOTHING;');
 const w33=await login(LEGACY,'/api/auth/login','q5_w33');
 const circleList=JSON.parse((await req(LEGACY,w33,'GET','/api/circles')).text);
 await check('circles_list_scoped',circleList.some(x=>x.id===circA)&&!circleList.some(x=>x.id===circB),true);
 const teacherList=JSON.parse((await req(LEGACY,w33,'GET','/api/teachers')).text);
 await check('teachers_list_scoped',teacherList.some(x=>x.id===ta)&&!teacherList.some(x=>x.id===tb),true);
 await check('circle_students_outside_403',(await req(LEGACY,w33,'GET','/api/circles/'+circB+'/students')).status,403);
 await check('circle_students_inside_200',(await req(LEGACY,w33,'GET','/api/circles/'+circA+'/students')).status,200);
 await check('teacher_history_outside_403',(await req(LEGACY,w33,'GET','/api/teachers/'+tb+'/history')).status,403);
 await check('teacher_history_inside_200',(await req(LEGACY,w33,'GET','/api/teachers/'+ta+'/history')).status,200);
 await check('export_scoped_403',(await req(LEGACY,w33,'GET','/api/admin/export')).status,403);
 await check('audit_log_scoped_403',(await req(LEGACY,w33,'GET','/api/admin/audit-log')).status,403);
 await check('profit_summary_scoped_403',(await req(LEGACY,w33,'GET','/api/summary/profit?month=2026-12')).status,403);
 await check('collection_reports_scoped_403',(await req(LEGACY,w33,'GET','/api/collection-reports')).status,403);
 const collScoped=JSON.parse((await req(LEGACY,w33,'GET','/api/collections?month=2026-12')).text);
 await check('collections_scoped',collScoped.every(x=>x.circleId===circA)&&collScoped.length>0,true);
 const attScoped=JSON.parse((await req(LEGACY,w33,'GET','/api/teacher-attendance?month=2026-11')).text);
 await check('teacher_attendance_list_scoped',attScoped.length>0&&attScoped.every(x=>x.circleId===circA),true);
 await check('student_roster_outside_403',(await req(LEGACY,w33,'GET','/api/student-attendance/roster?scheduleSlotId='+slotB+'&date=2026-11-02')).status,403);
 // Wave 3.4: alerts carry their circle; a restricted account sees only its circles' alerts.
 const w34User=await createUser(adminCookie,'q5_w34',['dashboard.read']);
 one('INSERT INTO app_user_scopes(user_id,scope_type,scope_id) VALUES ('+q(w34User)+",'circle',"+q(circA)+') ON CONFLICT DO NOTHING;');
 const noteA=randomUUID(),noteB=randomUUID();
 one("INSERT INTO notifications(id,role_scope,category,status,severity,title,body,entity_type,entity_id,action_url,dedupe_key,scope_circle_id,scope_teacher_id) VALUES ("+q(noteA)+",'supervisor','attendance','open','info','Q5 note A','x','student_attendance',"+q(randomUUID())+",'/x','q5-note-a',"+q(circA)+","+q(ta)+"),("+q(noteB)+",'supervisor','attendance','open','info','Q5 note B','x','student_attendance',"+q(randomUUID())+",'/x','q5-note-b',"+q(circB)+","+q(tb)+");");
 const w34=await login(LEGACY,'/api/auth/login','q5_w34');
 const noteList=JSON.parse((await req(LEGACY,w34,'GET','/api/admin/notifications?status=all')).text).notifications;
 await check('notifications_scoped',noteList.some(x=>x.id===noteA)&&!noteList.some(x=>x.id===noteB),true);
 await check('notification_read_outside_404',(await req(LEGACY,w34,'POST','/api/admin/notifications/'+noteB+'/read')).status,404);
 await check('notification_read_inside_200',(await req(LEGACY,w34,'POST','/api/admin/notifications/'+noteA+'/read')).status,200);
 // Wave 3.5: a restricted account may enroll only its own students or unassigned ones.
 await check('enroll_other_circle_student_403',(await req(LEGACY,scopedLegacy,'POST','/api/enrollments',{studentId:studentB,circleId:circA,startsOn:'2026-12-01',agreedMonthlyFee:0})).status,403);
 await check('enroll_bulk_other_circle_student_403',(await req(LEGACY,scopedLegacy,'POST','/api/circle-enrollments/bulk',{circleId:circA,startsOn:'2026-12-01',studentIds:[studentB]})).status,403);
 const freeStudent=randomUUID(); one("INSERT INTO students(id,student_code,full_name,status,joined_on) VALUES ("+q(freeStudent)+",'Q5-SF','Q5 Free Student','active',DATE '2026-01-01');");
 const freeEnroll=await req(LEGACY,scopedLegacy,'POST','/api/enrollments',{studentId:freeStudent,circleId:circA,startsOn:'2026-12-01',agreedMonthlyFee:0}); await check('enroll_unassigned_student_not_blocked_by_scope',freeEnroll.status!==403,true);
 console.log(JSON.stringify({ok:true,scenarioCount:results.length,results},null,2));console.log('Q5_SCOPE_PASS');
})().catch(e=>{console.error('Q5_SCOPE_FAIL '+String(e&&e.stack||e));process.exit(1)});
