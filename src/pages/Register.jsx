import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import { uploadProfileAvatar } from "../lib/imageUtils";
import { readFileAsDataUrl } from "../lib/fileUtils";
import { COMMITTEES, calculateAge } from "../lib/constants";

export default function Register() {
  const { user, mergedTeams, mergedSchools, completeRegistration } = useAuth();
  const { t, lang, toggleLang, isDark, toggleTheme } = useSettings();
  const [saving, setSaving] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(user?.photoURL || "");
  const [photoError, setPhotoError] = useState("");
  const [sameWhatsapp, setSameWhatsapp] = useState(true);
  const [form, setForm] = useState({
    memberStatus: "", // "old_member" | "new_member"
    schoolId: "",
    committees: [],
    accountRole: "member", // "member" | "leader"
    requestedAdminTeamId: "",
    name: user?.displayName || "",
    phone: "",
    whatsapp: "",
    birthDate: "",
    region: "",
    teamId: "",
    gender: "",
    contribution: "",
    memberType: "", // "new" | "old"
  });

  const computedAge = calculateAge(form.birthDate);

  const update = (key) => (e) => {
    const val = e.target.value;
    setForm((f) => {
      const next = { ...f, [key]: val };
      if (key === "phone" && sameWhatsapp) next.whatsapp = val;
      if (key === "requestedAdminTeamId" && val) next.teamId = val;
      return next;
    });
  };

  const toggleCommittee = (id) => {
    // اختيار واحد فقط: بمجرد اختيار لجنة جديدة يتم إلغاء اللجنة السابقة تلقائياً
    setForm((f) => ({
      ...f,
      committees: f.committees[0] === id ? [] : [id],
    }));
  };

  const toggleSameWhatsapp = (checked) => {
    setSameWhatsapp(checked);
    if (checked) setForm((f) => ({ ...f, whatsapp: f.phone }));
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError("");
    setPhotoFile(file);
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      setPhotoPreview((prev) => {
        if (prev && prev.startsWith("blob:")) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
    } else {
      readFileAsDataUrl(file).then(setPhotoPreview).catch(() => {});
    }
  };

  const selectedTeamId = form.accountRole === "leader"
    ? (form.requestedAdminTeamId || form.teamId)
    : form.teamId;

  const canSubmit =
    !!form.memberStatus &&
    !!form.memberType &&
    !!form.gender &&
    !!selectedTeamId &&
    (!!form.schoolId || form.memberStatus === "old_member") &&
    !!form.birthDate &&
    !!form.phone.trim() &&
    (sameWhatsapp || !!form.whatsapp.trim());

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    if (!photoFile && !photoPreview) {
      setPhotoError(t("من فضلك ارفع صورتك الشخصية الأول.", "Please upload your profile photo first."));
      return;
    }
    setSaving(true);
    try {
      const team = mergedTeams.find((tm) => tm.id === selectedTeamId);
      let finalPhotoURL = (photoPreview || "").startsWith("blob:") ? "" : photoPreview;
      if (photoFile && user?.uid) {
        finalPhotoURL = await uploadProfileAvatar(photoFile, user.uid);
      }
      await completeRegistration({
        ...form,
        teamId: selectedTeamId,
        requestedAdminTeamId: form.accountRole === "leader" ? selectedTeamId : null,
        whatsapp: sameWhatsapp ? form.phone : form.whatsapp,
        age: computedAge ?? 0,
        photoURL: finalPhotoURL,
        teamName: team?.name || "",
      });
      localStorage.removeItem("rabita_intro_seen");
    } catch (err) {
      alert(t("حصل خطأ أثناء التسجيل: ", "Registration error: ") + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] py-8 px-4">
      <div className="max-w-xl mx-auto">
        <div className="flex justify-end gap-2 mb-3">
          <button type="button" onClick={toggleLang} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-[#1E1417] border border-ink/10 dark:border-white/15">
            {lang === "ar" ? "EN" : "عربي"}
          </button>
          <button type="button" onClick={toggleTheme} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-[#1E1417] border border-ink/10 dark:border-white/15">
            {isDark ? "☀️" : "🌙"}
          </button>
        </div>

        <div className="text-center mb-6">
          <img src="/logo.png" alt="Logo" className="w-24 h-24 mx-auto mb-3 object-contain bg-white rounded-2xl p-1.5 shadow-md" />
          <h1 className="font-display font-extrabold text-2xl text-teal-950 dark:text-gold-400">
            {t("استمارة بيانات خدمة الرياضة بمصر", "Egypt Sports Coalition Registration")}
          </h1>
          <p className="font-body text-sm text-ink/60 dark:text-sand-100/60 mt-1">
            {t(`مرحبًا بيك ${user?.displayName || ""} — كمّل بياناتك عشان نضمك لفريقك ومدرستك`, `Welcome ${user?.displayName || ""} — complete your profile to join`)}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="card p-6 space-y-5">
          {/* رفع الصورة الشخصية */}
          <div className="flex flex-col items-center bg-sand-50 dark:bg-white/5 rounded-xl p-4 border border-dashed border-teal-900/20 dark:border-white/20">
            {photoPreview ? (
              <img src={photoPreview} alt="" className="w-24 h-24 rounded-full object-cover border-4 border-gold-500 shadow" />
            ) : (
              <div className="w-24 h-24 rounded-full bg-teal-900/10 flex items-center justify-center text-teal-900 dark:text-gold-400 font-display font-bold text-xs text-center p-2">
                {t("صورتك الشخصية", "Your Photo")}
              </div>
            )}
            <label className="mt-3 cursor-pointer bg-teal-900 hover:bg-teal-800 text-sand-50 text-xs font-body font-semibold px-4 py-2 rounded-lg transition">
              {photoPreview ? t("تغيير الصورة الشخصية", "Change Photo") : t("📷 ارفع صورتك الشخصية (مطلوب)", "📷 Upload Photo (Required)")}
              <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
            </label>
            {photoError && <p className="text-xs text-bad font-body mt-1 font-semibold">{photoError}</p>}
          </div>

          {/* 1. عضو قديم + اختيار المدرسة (مدرسة 1، 2، 3، 4...) جنب بعض */}
          <div className="space-y-3">
            <label className="field-label">{t("حالة العضوية والمدرسة (اختر عضو قديم أو رقم المدرسة)", "Membership & School")}</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, memberStatus: "old_member" }))}
                className={`py-3 px-2 rounded-xl font-body font-bold text-xs border transition ${
                  form.memberStatus === "old_member"
                    ? "bg-gold-500 text-teal-950 border-gold-600 shadow-sm"
                    : "bg-sand-50 dark:bg-white/5 text-ink dark:text-sand-100 border-ink/10 dark:border-white/10"
                }`}
              >
                {t("🏅 عضو قديم", "🏅 Existing Member")}
              </button>
              {mergedSchools.map((sc) => (
                <button
                  type="button"
                  key={sc.id}
                  onClick={() => setForm((f) => ({
                    ...f,
                    schoolId: sc.id,
                    memberStatus: f.memberStatus || "new_member",
                  }))}
                  className={`py-3 px-2 rounded-xl font-body font-bold text-xs border transition ${
                    form.schoolId === sc.id
                      ? "bg-teal-900 text-sand-50 border-teal-900 shadow-sm"
                      : "bg-sand-50 dark:bg-white/5 text-ink dark:text-sand-100 border-ink/10 dark:border-white/10"
                  }`}
                >
                  🏫 {sc.name}
                </button>
              ))}
            </div>
            {form.memberStatus === "old_member" && !form.schoolId && (
              <p className="text-xs font-body text-teal-900 dark:text-gold-400">
                {t("اختر مدرستك كمان من الأزرار فوق عشان تتسجل في كشف المدرسة.", "Also select your school above.")}
              </p>
            )}
          </div>

          {/* 2. اختيار لجنة واحدة فقط (الاختيار الجديد يلغي السابق تلقائياً) */}
          <div>
            <label className="field-label">{t("اختر لجنتك (اختيار واحد فقط)", "Select Your Committee (choose one)")}</label>
            <div className="flex flex-wrap gap-2">
              {COMMITTEES.map((c) => {
                const active = form.committees[0] === c.id;
                return (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => toggleCommittee(c.id)}
                    className={`px-3 py-2 rounded-xl font-body font-bold text-xs border transition ${
                      active
                        ? "bg-gold-500 text-teal-950 border-gold-600 shadow-sm"
                        : "bg-sand-50 dark:bg-white/5 text-ink dark:text-sand-100 border-ink/10 dark:border-white/10"
                    }`}
                  >
                    {active ? "✓ " : ""}{c.icon} {lang === "ar" ? c.ar : c.en}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. صفة التسجيل */}
          <div>
            <label className="field-label">{t("صفة التسجيل في الفريق", "Role in Team")}</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, accountRole: "member", requestedAdminTeamId: "" }))}
                className={`py-3 px-2 rounded-xl font-body font-bold text-sm border transition ${
                  form.accountRole === "member" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"
                }`}
              >
                {t("👤 عضو في الفريق", "👤 Team Member")}
              </button>
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, accountRole: "leader", requestedAdminTeamId: f.teamId || "" }))}
                className={`py-3 px-2 rounded-xl font-body font-bold text-sm border transition ${
                  form.accountRole === "leader" ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"
                }`}
              >
                {t("🛡️ أدمن / قائد فريق", "🛡️ Team Admin")}
              </button>
            </div>
            {form.accountRole === "leader" && (
              <div className="mt-3 bg-gold-500/10 border border-gold-500/40 rounded-xl p-4 space-y-3">
                <label className="field-label">{t("اختر: إنت أدمن فريق إيه؟", "Which team are you requesting admin access for?")}</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {mergedTeams.map((tm) => (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, requestedAdminTeamId: tm.id, teamId: tm.id }))}
                      className={`py-2.5 px-2 rounded-xl font-body font-bold text-xs border transition ${
                        form.requestedAdminTeamId === tm.id
                          ? "bg-teal-950 text-gold-400 border-teal-950 shadow"
                          : "bg-white dark:bg-[#1E1417] text-teal-950 dark:text-sand-100 border-gold-500/40"
                      }`}
                    >
                      {t("أدمن فريق", "Admin:")} {tm.name}
                    </button>
                  ))}
                </div>
                <p className="text-xs font-body text-teal-900 dark:text-gold-400 leading-5">
                  {t(
                    "طلبك بيوصل للأدمن العام ويتم تفعيل صلاحيات فريقك فور الموافقة (بيانات كل عضو تفضل محمية).",
                    "Your request will be reviewed by the Super Admin before activation."
                  )}
                </p>
              </div>
            )}
          </div>

          <Choice
            label={t("إنت تبع المدرسة الجديدة ولا القديمة؟", "School track?")}
            value={form.memberType}
            options={[["new", t("مدرسة جديدة", "New Track")], ["old", t("مدرسة قديمة", "Old Track")]]}
            onChange={(v) => setForm((f) => ({ ...f, memberType: v }))}
          />

          <Choice
            label={t("النوع", "Gender")}
            value={form.gender}
            options={[["male", t("ولد", "Male")], ["female", t("بنت", "Female")]]}
            onChange={(v) => setForm((f) => ({ ...f, gender: v }))}
          />

          <Field label={t("الاسم بالكامل", "Full Name")} value={form.name} onChange={update("name")} required />

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={t("رقم التليفون", "Phone Number")} value={form.phone} onChange={update("phone")} required type="tel" dir="ltr" placeholder="012xxxxxxxx" />
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-body text-sm font-semibold">{t("رقم الواتساب", "WhatsApp")}</label>
                <label className="flex items-center gap-1.5 text-[11px] font-body cursor-pointer">
                  <input type="checkbox" checked={sameWhatsapp} onChange={(e) => toggleSameWhatsapp(e.target.checked)} className="accent-teal-900" />
                  {t("نفس الرقم", "Same")}
                </label>
              </div>
              <input type="tel" dir="ltr" value={sameWhatsapp ? form.phone : form.whatsapp} onChange={update("whatsapp")} disabled={sameWhatsapp} required placeholder="012xxxxxxxx" className="field-input disabled:opacity-60" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-body text-sm font-semibold">{t("تاريخ الميلاد 🎂", "Date of Birth 🎂")}</label>
              {computedAge !== null && (
                <span className="text-xs font-body font-bold text-teal-900 dark:text-gold-400 bg-gold-500/20 px-2.5 py-0.5 rounded-full">
                  {t(`السن: ${computedAge} سنة`, `Age: ${computedAge}`)}
                </span>
              )}
            </div>
            <input type="date" value={form.birthDate} onChange={update("birthDate")} required max={new Date().toISOString().split("T")[0]} className="field-input" />
          </div>

          <Field label={t("المنطقة / البلد", "Region / Area")} value={form.region} onChange={update("region")} required />

          {form.accountRole !== "leader" && (
            <div>
              <label className="field-label">{t("اختر الفريق التابع له", "Select Team")}</label>
              <select value={form.teamId} onChange={update("teamId")} required className="field-input">
                <option value="">{t("اختر الفريق...", "Choose team...")}</option>
                {mergedTeams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
              </select>
            </div>
          )}

          <div>
            <label className="field-label">{t("إيه اللي هتقدمه للفريق؟ (المواهب / المهارات)", "What will you contribute to the team?")}</label>
            <textarea value={form.contribution} onChange={update("contribution")} rows={3} className="field-input resize-none" />
          </div>

          <button type="submit" disabled={saving || !canSubmit} className="w-full bg-gold-500 hover:bg-gold-600 disabled:opacity-50 text-teal-950 font-body font-bold py-3.5 rounded-xl2 shadow transition">
            {saving ? t("جاري حفظ البيانات...", "Saving...") : t("تسجيل واستكمال الدخول", "Complete Registration")}
          </button>
        </form>
      </div>
    </div>
  );
}

function Choice({ label, value, options, onChange }) {
  return (
    <div>
      <label className="field-label">{label}</label>
      <div className="grid grid-cols-2 gap-3">
        {options.map(([v, l]) => (
          <button
            type="button"
            key={v}
            onClick={() => onChange(v)}
            className={`py-3 rounded-xl font-body font-semibold text-sm border transition ${
              value === v ? "bg-teal-900 text-sand-50 border-teal-900 shadow-sm" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

function Field({ label, ...props }) {
  return (
    <div>
      <label className="field-label">{label}</label>
      <input {...props} className="field-input" />
    </div>
  );
}
