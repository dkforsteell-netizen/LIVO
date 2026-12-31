/* LIVO starter auth UI. Only the publishable key belongs in this browser file. */
const SUPABASE_URL = "https://nhtwdmmegnfagsfsylng.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_JKqugNrjYqqBeKCgkrXMcw_wAyPmOuo";
const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const $ = (id) => document.getElementById(id);
const authPanel = $("authPanel"), confirmPanel = $("confirmPanel"), dashboard = $("dashboard");
let view = "login";

function showOnly(which) {
  authPanel.classList.toggle("hidden", which !== "auth");
  confirmPanel.classList.toggle("hidden", which !== "confirm");
  dashboard.classList.toggle("hidden", which !== "dashboard");
}
function setNotice(message, target = "notice", error = false) {
  const el = $(target); el.textContent = message; el.style.color = error ? "#ff9cac" : "#8de8f6";
}
function setView(next) {
  view = next;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.view === next));
  $("formTitle").textContent = next === "signup" ? "إنشاء حساب جديد" : next === "reset" ? "استعادة كلمة المرور" : "تسجيل الدخول";
  $("formHint").textContent = next === "signup" ? "أنشئ حسابك وابدأ رحلتك في LIVO." : next === "reset" ? "سنرسل رابط إعادة التعيين إلى بريدك." : "ادخل إلى حسابك لمتابعة مجتمعك.";
  $("nameLabel").classList.toggle("hidden", next !== "signup");
  $("fullName").classList.toggle("hidden", next !== "signup");
  $("passwordLabel").classList.toggle("hidden", next === "reset");
  $("password").classList.toggle("hidden", next === "reset");
  $("password").required = next !== "reset";
  $("password").autocomplete = next === "signup" ? "new-password" : "current-password";
  $("submitBtn").textContent = next === "signup" ? "إنشاء الحساب" : next === "reset" ? "إرسال رابط الاستعادة" : "دخول إلى LIVO";
  setNotice("");
}
async function renderSession() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) { showOnly("auth"); setNotice(error.message, "notice", true); return; }
  if (session?.user) {
    showOnly("dashboard");
    $("userEmail").textContent = session.user.email || "—";
  } else showOnly("auth");
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));

$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("email").value.trim();
  const password = $("password").value;
  const submit = $("submitBtn");
  submit.disabled = true; setNotice("جارٍ تنفيذ الطلب…");
  try {
    if (view === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { data: { full_name: $("fullName").value.trim() } }
      });
      if (error) throw error;
      if (data.session) await renderSession();
      else { showOnly("confirm"); setNotice("راجع بريدك واضغط رابط التأكيد.", "confirmNotice"); }
    } else if (view === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await renderSession();
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + window.location.pathname + "?reset=1" });
      if (error) throw error;
      setNotice("تم إرسال رابط استعادة كلمة المرور إلى بريدك.");
    }
  } catch (err) { setNotice(err.message || "حدث خطأ، حاول مرة أخرى.", "notice", true); }
  finally { submit.disabled = false; }
});

$("checkConfirm").addEventListener("click", renderSession);
$("backToLogin").addEventListener("click", () => { showOnly("auth"); setView("login"); });
$("logoutBtn").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) setNotice(error.message, "notice", true);
  else { showOnly("auth"); setView("login"); setNotice("تم تسجيل الخروج بأمان."); }
});

supabase.auth.onAuthStateChange(async (event, session) => {
  if (event === "PASSWORD_RECOVERY") {
    const newPassword = prompt("أدخل كلمة المرور الجديدة (8 أحرف على الأقل):");
    if (newPassword && newPassword.length >= 8) {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) alert(error.message); else alert("تم تحديث كلمة المرور. سجّل الدخول من جديد.");
    }
  }
  if (event === "SIGNED_IN" && session) await renderSession();
  if (event === "SIGNED_OUT") showOnly("auth");
});

// Minimal protected-route guard for this static single-page starter.
(async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (window.location.search.includes("reset=1")) {
    showOnly("auth"); setView("login");
    setNotice("افتح رابط البريد لإعادة التعيين، ثم أدخل كلمة المرور الجديدة عند ظهور الطلب.");
  } else if (session) await renderSession();
  else showOnly("auth");
})();