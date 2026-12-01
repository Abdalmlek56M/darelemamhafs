using Dar.Common.Permissions;

var failures = 0;
void Check(string name, bool ok)
{
    if (ok) Console.WriteLine($"PASS: {name}");
    else { failures++; Console.Error.WriteLine($"FAIL: {name}"); }
}

string[] owner = ["users.manage", "finance.read", "finance.edit", "audit.read"];
string[] supervisor = ["users.manage", "attendance.read"];
string[] teacher = ["teacher.portal", "account.password.self"];
var me = Guid.NewGuid();
var other = Guid.NewGuid();

Check("a lower account cannot manage a higher one", !AccountAuthority.CanManage(supervisor, owner));
Check("a higher account can manage a lower one", AccountAuthority.CanManage(owner, ["users.manage", "audit.read"]));
Check("equal permissions are allowed", AccountAuthority.CanManage(owner, owner));
Check("an account with no permissions can be managed by anyone with users.manage", AccountAuthority.CanManage(supervisor, []));
Check("holding only part of the target is not enough", !AccountAuthority.CanManage(["users.manage", "finance.read"], owner));
Check("missing codes are listed", AccountAuthority.NotHeld(supervisor, owner).SequenceEqual(["audit.read", "finance.edit", "finance.read"]));
Check("a manager without teacher codes cannot grant the teacher bundle", AccountAuthority.NotHeld(supervisor, teacher).Count == 2);
Check("a manager holding the bundle can grant it", AccountAuthority.NotHeld([.. supervisor, .. teacher], teacher).Count == 0);
Check("own account is always allowed", AccountAuthority.CanManage(me, supervisor, me, owner));
Check("another account is checked", !AccountAuthority.CanManage(me, supervisor, other, owner));
Check("codes are case sensitive (no loose match)", !AccountAuthority.CanManage(["USERS.MANAGE"], ["users.manage"]));
Check("the message is Arabic", AccountAuthority.DeniedMessage.Any(c => c >= '؀' && c <= 'ۿ'));

Console.WriteLine($"Account authority regression: FAIL={failures}");
Console.WriteLine(failures == 0 ? "DAR_TEST_RESULT=PASS" : "DAR_TEST_RESULT=FAIL");
return failures == 0 ? 0 : 1;
