import { useEffect, useState } from "react";
import { arrayRemove, arrayUnion, collection, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/AppSettingsContext";
import { DEFAULT_SCHOOLS, DEFAULT_TEAMS, normalizeArabicTeamName } from "../../lib/constants";
import { isAdminEmail } from "../../lib/firebase";
import { setMemberBlockedState } from "../../lib/memberCleanup";

export default function AdminSettings() {
  const { isSuperAdmin, teams, mergedTeams, schools, mergedSchools } = useAuth();
  const { t } = useSettings();
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [busy, setBusy] = useState("");
  const [payDraft, setPayDraft] = useState({});

  useEffect(() => {
    if (!isSuperAdmin) return;
    return onSnapshot(query(collection(db, "students"), orderBy("name", "asc")), (s) =>
      setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
  }, [isSuperAdmin]);

  useEffect(() => {
    const next = {};
    mergedTeams.forEach((tm) => {
      next[tm.id] = {
        cashNumber: tm.cashNumber || "",
        instapayAddress: tm.instapayAddress || "",
      };
    });
    setPayDraft(next);
  }, [mergedTeams.length, teams.length]);

  if (!isSuperAdmin) {
    return <p className="text-sm font-body text-ink/50">{t("هذه الصفحة مخصصة للأدمن العام فقط.", "Super Admin only.")}</p>;
  }

  const ensureTeamDoc = async (team) => {
    const existing = teams.find((x) => x.id === team.id || normalizeArabicTeamName(x.name) === normalizeArabicTeamName(team.name));
    if (existing) return existing.id;
    const def = DEFAULT_TEAMS.find((d) => d.id === team.id) || team;
    await setDoc(doc(db, "teams", def.id), { name: def.name, cashNumber: def.cashNumber || "", instapayAddress: def.instapayAddress || "", adminIds: [] });
    return def.id;
  };

  const ensureSchoolDoc = async (school) => {
    const existing = schools.find((x) => x.id === school.id || normalizeArabicTeamName(x.name) === normalizeArabicTeamName(school.name));
    if (existing) return existing.id;
    const def = DEFAULT_SCHOOLS.find((d) => d.id === school.id) || school;
    await setDoc(doc(db, "schools", def.id), { name: def.name, order: def.order || 99, adminIds: [] });
    return def.id;
  };

  const saveTeamPayment = async (team) => {
    setBusy(`pay_${team.id}`);
    try {
      const realId = await ensureTeamDoc(team);
      await updateDoc(doc(db, "teams", realId), {
        cashNumber: (payDraft[team.id]?.cashNumber || "").trim(),
        instapayAddress: (payDraft[team.id]?.instapayAddress || "").trim(),
      });
      alert(t(`تم حفظ بيانات الدفع لفريق ${team.name} ✓`, `Saved payment details for ${team.name}`));
    } finally {
      setBusy("");
    }
  };

  const toggleSuperAdmin = async (s) => {
    if (isAdminEmail(s.email)) {
      alert(t("لا يمكن إزالة الأدمن الرئيسي للنظام.", "Cannot remove primary system admin."));
      return;
    }
    setBusy(`sa_${s.id}`);
    try {
      await updateDoc(doc(db, "students", s.id), { isAdmin: !s.isAdmin });
    } finally {
      setBusy("");
    }
  };

  const toggleBooleanRole = async (s, field) => {
    setBusy(`${field}_${s.id}`);
    try {
      await updateDoc(doc(db, "students", s.id), { [field]: !s[field] });
    } finally {
      setBusy("");
    }
  };

  const toggleBlocked = async (s) => {
    if (isAdminEmail(s.email)) return;
    const next = !s.blocked;
    const msg = next
      ? t(`متأكد إنك عايز تعمل بلوك لـ "${s.name}" (خرج من الخدمة)؟ مش هيقدر يدخل التطبيق.`, `Block "${s.name}"?`)
      : t(`فك البلوك عن "${s.name}" والسماح له بالدخول تاني؟`, `Unblock "${s.name}"?`);
    if (!confirm(msg)) return;
    setBusy(`blk_${s.id}`);
    try {
      await setMemberBlockedState(s, next);
    } finally {
      setBusy("");
    }
  };

  const toggleRoleInList = async (s, field, item, ensureFn, colName) => {
    setBusy(`${field}_${s.id}_${item.id}`);
    try {
      const realId = await ensureFn(item);
      const list = s[field] || [];
      const has = list.includes(realId);
      const patch = { [field]: has ? arrayRemove(realId) : arrayUnion(realId) };
      if (field === "adminTeamIds") {
        const nextIds = has ? list.filter((x) => x !== realId) : [...list, realId];
        patch.adminTeamId = nextIds[0] || null;
        patch.accountRole = nextIds.length > 0 ? "leader" : "member";
        if (!has) patch.leaderApprovalStatus = "approved";
        await updateDoc(doc(db, "teams", realId), {
          adminIds: has ? arrayRemove(s.id) : arrayUnion(s.id),
        }).catch(() => {});
      }
      if (field === "adminSchoolIds") {
        await updateDoc(doc(db, "schools", realId), {
          adminIds: has ? arrayRemove(s.id) : arrayUnion(s.id),
        }).catch(() => {});
      }
      await updateDoc(doc(db, "students", s.id), patch);
    } finally {
      setBusy("");
    }
  };

  const filtered = students.filter((s) =>
    (!teamFilter || s.teamId === teamFilter) &&
    `${s.name} ${s.email} ${s.phone} ${s.teamName} ${s.schoolName || ""}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* أرقام الدفع (فودافون كاش + إنستا باي) لكل فريق */}
      <section className="card p-5 space-y-4">
        <div>
          <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
            💳 {t("بيانات الدفع لكل فريق (كاش + إنستا باي)", "Team Payment Details (Cash & InstaPay)")}
          </h3>
          <p className="font-body text-xs text-ink/60 dark:text-sand-100/60">
            {t("البيانات دي بتظهر فوراً لكل عضو في داشبورد فريقه عشان يدفع التعهد بسهولة.", "Shown directly on each member's dashboard for easy pledge payments.")}
          </p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
          {mergedTeams.map((tm) => (
            <div key={tm.id} className="bg-sand-50 dark:bg-white/5 rounded-xl p-4 space-y-2.5 border border-teal-900/10 dark:border-white/10">
              <p className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">{t("فريق", "Team")} {tm.name}</p>
              <div>
                <label className="text-[11px] font-body font-bold block mb-1">{t("رقم كاش / فودافون كاش", "Cash Number")}</label>
                <input
                  dir="ltr"
                  value={payDraft[tm.id]?.cashNumber || ""}
                  onChange={(e) => setPayDraft((d) => ({ ...d, [tm.id]: { ...d[tm.id], cashNumber: e.target.value } }))}
                  placeholder="01xxxxxxxxx"
                  className="field-input text-xs py-1.5"
                />
              </div>
              <div>
                <label className="text-[11px] font-body font-bold block mb-1">{t("حساب إنستا باي (InstaPay)", "InstaPay Address / Phone")}</label>
                <input
                  dir="ltr"
                  value={payDraft[tm.id]?.instapayAddress || ""}
                  onChange={(e) => setPayDraft((d) => ({ ...d, [tm.id]: { ...d[tm.id], instapayAddress: e.target.value } }))}
                  placeholder="name@instapay"
                  className="field-input text-xs py-1.5"
                />
              </div>
              <button
                onClick={() => saveTeamPayment(tm)}
                disabled={busy === `pay_${tm.id}`}
                className="w-full bg-teal-900 text-sand-50 py-1.5 rounded-lg text-xs font-body font-bold"
              >
                {busy === `pay_${tm.id}` ? t("جاري الحفظ...", "Saving...") : t("حفظ بيانات الدفع", "Save")}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* إدارة الصلاحيات والبلوك */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
              ⚙️ {t("إعدادات الصلاحيات والأكسيس والبلوك", "Access Control, Roles & Blocking")}
            </h3>
            <p className="font-body text-xs text-ink/60 dark:text-sand-100/60">
              {t("تحكم في الأدمن العام المساعد، أدمن الفرق، أدمن المدارس، مسؤولي التعهد، أو عمل بلوك لأي شخص ترك الخدمة.", "Manage co-super admins, team admins, school admins, pledge officers, and blocked accounts.")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("بحث بالاسم أو الإيميل...", "Search...")} className="field-input w-48 py-1.5 text-xs" />
            <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="field-input w-auto py-1.5 text-xs">
              <option value="">{t("كل الفرق", "All Teams")}</option>
              {mergedTeams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
            </select>
          </div>
        </div>

        <div className="space-y-3">
          {filtered.map((s) => {
            const isPrimary = isAdminEmail(s.email);
            const saActive = isPrimary || !!s.isAdmin;
            return (
              <div key={s.id} className={`rounded-xl p-4 border space-y-3 ${s.blocked ? "bg-bad/5 border-bad/40" : "bg-sand-50 dark:bg-white/5 border-teal-900/10 dark:border-white/10"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {s.photoURL ? (
                      <img src={s.photoURL} alt="" className="w-10 h-10 rounded-full object-cover border border-gold-500" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-bold">{s.name?.[0]}</div>
                    )}
                    <div>
                      <p className="font-body font-bold text-sm text-teal-950 dark:text-sand-50">
                        {s.name} {s.blocked && <span className="text-[11px] bg-bad text-white px-2 py-0.5 rounded-full mr-1">{t("محظور", "Blocked")}</span>}
                      </p>
                      <p className="text-[11px] font-body text-ink/55 dark:text-sand-100/55">
                        {t("فريق", "Team")} {s.teamName} · {s.schoolName || t("بدون مدرسة", "No school")} · <span dir="ltr">{s.email}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      disabled={isPrimary || busy === `sa_${s.id}`}
                      onClick={() => toggleSuperAdmin(s)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-body font-bold border ${
                        saActive ? "bg-teal-950 text-gold-400 border-teal-950" : "bg-white dark:bg-[#1E1417] border-ink/15 dark:border-white/15"
                      }`}
                    >
                      {saActive ? t("🛡️ أدمن عام ✓", "🛡️ Super Admin ✓") : t("+ أدمن عام مساعد", "+ Co-Super Admin")}
                    </button>
                    {!isPrimary && (
                      <button
                        disabled={busy === `blk_${s.id}`}
                        onClick={() => toggleBlocked(s)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-body font-bold border ${
                          s.blocked ? "bg-good text-white border-good" : "bg-bad/10 text-bad border-bad/30"
                        }`}
                      >
                        {s.blocked ? t("فك البلوك", "Unblock") : t("🚫 بلوك", "🚫 Block")}
                      </button>
                    )}
                  </div>
                </div>

                {/* صلاحيات أدمن الفرق */}
                <div className="text-xs font-body space-y-1">
                  <span className="font-bold text-ink/65 dark:text-sand-100/65">{t("أدمن فريق:", "Team Admin:")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {mergedTeams.map((tm) => {
                      const active = (s.adminTeamIds || []).includes(tm.id) || s.adminTeamId === tm.id;
                      return (
                        <button
                          key={tm.id}
                          onClick={() => toggleRoleInList(s, "adminTeamIds", tm, ensureTeamDoc, "teams")}
                          className={`px-2.5 py-1 rounded-lg font-bold border ${active ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-white dark:bg-[#1E1417] text-ink/60 dark:text-sand-100/60 border-ink/10 dark:border-white/10"}`}
                        >
                          {active ? `✓ ${tm.name}` : `+ ${tm.name}`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* مسؤول التعهد لكل فريق */}
                <div className="text-xs font-body space-y-1">
                  <span className="font-bold text-ink/65 dark:text-sand-100/65">{t("مسؤول التعهد (يدفع لفريقه فقط):", "Pledge Officer:")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {mergedTeams.map((tm) => {
                      const active = (s.pledgeOfficerTeamIds || []).includes(tm.id);
                      return (
                        <button
                          key={tm.id}
                          onClick={() => toggleRoleInList(s, "pledgeOfficerTeamIds", tm, ensureTeamDoc, "teams")}
                          className={`px-2.5 py-1 rounded-lg font-bold border ${active ? "bg-good text-white border-good" : "bg-white dark:bg-[#1E1417] text-ink/60 dark:text-sand-100/60 border-ink/10 dark:border-white/10"}`}
                        >
                          {active ? `💰 ${tm.name}` : `+ ${tm.name}`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* أدمن الاعتذارات لكل فريق */}
                <div className="text-xs font-body space-y-1">
                  <span className="font-bold text-ink/65 dark:text-sand-100/65">{t("أدمن الاعتذارات لكل فريق (قبول/رفض اعتذارات فريقه):", "Excuse Admin per Team:")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {mergedTeams.map((tm) => {
                      const active = (s.excuseOfficerTeamIds || []).includes(tm.id);
                      return (
                        <button
                          key={tm.id}
                          onClick={() => toggleRoleInList(s, "excuseOfficerTeamIds", tm, ensureTeamDoc, "teams")}
                          className={`px-2.5 py-1 rounded-lg font-bold border ${active ? "bg-teal-800 text-gold-400 border-teal-800" : "bg-white dark:bg-[#1E1417] text-ink/60 dark:text-sand-100/60 border-ink/10 dark:border-white/10"}`}
                        >
                          {active ? `📩 ${tm.name}` : `+ ${tm.name}`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* أدمن المخزن وأدمن التقارير */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    disabled={busy === `warehouseAdmin_${s.id}`}
                    onClick={() => toggleBooleanRole(s, "warehouseAdmin")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-body font-bold border ${
                      s.warehouseAdmin ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-white dark:bg-[#1E1417] border-ink/15 dark:border-white/15"
                    }`}
                  >
                    {s.warehouseAdmin ? t("📦 أدمن المخزن ✓", "📦 Warehouse Admin ✓") : t("+ أدمن المخزن", "+ Warehouse Admin")}
                  </button>
                  <button
                    disabled={busy === `reportsAdmin_${s.id}`}
                    onClick={() => toggleBooleanRole(s, "reportsAdmin")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-body font-bold border ${
                      s.reportsAdmin ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-white dark:bg-[#1E1417] border-ink/15 dark:border-white/15"
                    }`}
                  >
                    {s.reportsAdmin ? t("📑 أدمن التقارير ✓", "📑 Reports Admin ✓") : t("+ أدمن التقارير", "+ Reports Admin")}
                  </button>
                  <button
                    disabled={busy === `devotionalAdmin_${s.id}`}
                    onClick={() => toggleBooleanRole(s, "devotionalAdmin")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-body font-bold border ${
                      s.devotionalAdmin ? "bg-teal-800 text-gold-400 border-teal-800" : "bg-white dark:bg-[#1E1417] border-ink/15 dark:border-white/15"
                    }`}
                  >
                    {s.devotionalAdmin ? t("📖 أدمن التأمل ✓", "📖 Reflection Writer ✓") : t("+ أدمن التأمل", "+ Reflection Writer")}
                  </button>
                  <button
                    disabled={busy === `birthdayAdmin_${s.id}`}
                    onClick={() => toggleBooleanRole(s, "birthdayAdmin")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-body font-bold border ${
                      s.birthdayAdmin ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-white dark:bg-[#1E1417] border-ink/15 dark:border-white/15"
                    }`}
                  >
                    {s.birthdayAdmin ? t("🎂 أدمن أعياد الميلاد ✓", "🎂 Birthday Admin ✓") : t("+ أدمن أعياد الميلاد", "+ Birthday Admin")}
                  </button>
                </div>

                {/* أدمن المدرسة */}
                <div className="text-xs font-body space-y-1">
                  <span className="font-bold text-ink/65 dark:text-sand-100/65">{t("أدمن مدرسة:", "School Admin:")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {mergedSchools.map((sc) => {
                      const active = (s.adminSchoolIds || []).includes(sc.id);
                      return (
                        <button
                          key={sc.id}
                          onClick={() => toggleRoleInList(s, "adminSchoolIds", sc, ensureSchoolDoc, "schools")}
                          className={`px-2.5 py-1 rounded-lg font-bold border ${active ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-white dark:bg-[#1E1417] text-ink/60 dark:text-sand-100/60 border-ink/10 dark:border-white/10"}`}
                        >
                          {active ? `🏫 ${sc.name}` : `+ ${sc.name}`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
