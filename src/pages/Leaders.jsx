import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { uploadProfileAvatar } from "../lib/imageUtils";

export default function Leaders({ embedded = false }) {
  const { user, isSuperAdmin, mergedTeams } = useAuth();
  const { t } = useSettings();
  const [leaders, setLeaders] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [form, setForm] = useState({
    name: "",
    roleTitle: "",
    teamName: "",
    bio: "",
    photoURL: "",
    order: 1,
  });

  useEffect(() => {
    const q = query(collection(db, "leaderProfiles"), orderBy("order", "asc"));
    return onSnapshot(q, (snap) => setLeaders(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, []);

  const openNew = () => {
    setEditing(null);
    setPhotoFile(null);
    setForm({ name: "", roleTitle: "", teamName: "", bio: "", photoURL: "", order: leaders.length + 1 });
    setShowForm(true);
  };

  const openEdit = (l) => {
    setEditing(l);
    setPhotoFile(null);
    setForm({
      name: l.name || "",
      roleTitle: l.roleTitle || "",
      teamName: l.teamName || "",
      bio: l.bio || "",
      photoURL: l.photoURL || "",
      order: l.order || 1,
    });
    setShowForm(true);
  };

  const saveLeader = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      let photoURL = form.photoURL;
      if (photoFile) {
        photoURL = await uploadProfileAvatar(photoFile, `leader_${Date.now()}_${user?.uid || "admin"}`);
      }
      const payload = {
        name: form.name.trim(),
        roleTitle: form.roleTitle.trim(),
        teamName: form.teamName.trim(),
        bio: form.bio.trim(),
        photoURL,
        order: Number(form.order || 1),
        updatedAt: serverTimestamp(),
      };
      if (editing) await updateDoc(doc(db, "leaderProfiles", editing.id), payload);
      else await addDoc(collection(db, "leaderProfiles"), payload);
      setShowForm(false);
    } catch (err) {
      alert(t("حصل خطأ أثناء الحفظ: ", "Error saving: ") + err.message);
    } finally {
      setSaving(false);
    }
  };

  const removeLeader = async (l) => {
    if (confirm(t(`متأكد إنك عايز تحذف بيانات القائد "${l.name}"؟`, `Delete leader "${l.name}"?`))) {
      await deleteDoc(doc(db, "leaderProfiles", l.id));
    }
  };

  const body = (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-extrabold text-xl text-teal-950 dark:text-gold-400">
            ⭐ {t("قادة خدمة الرياضة بمصر", "Ministry Leaders")}
          </h2>
          <p className="font-body text-xs text-ink/60 dark:text-sand-100/60 mt-0.5">
            {t("تعرّف على قادة الخدمة ودور كل قائد في فريقه.", "Meet the leaders and learn about their roles.")}
          </p>
        </div>
        {isSuperAdmin && (
          <button onClick={openNew} className="bg-gold-500 hover:bg-gold-600 text-teal-950 px-4 py-2.5 rounded-xl font-body text-xs font-bold shadow">
            + {t("إضافة قائد", "Add Leader")}
          </button>
        )}
      </div>

      {leaders.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <p className="text-3xl">⭐</p>
          <p className="font-body text-sm text-ink/50 dark:text-sand-100/50">
            {t("لسه مفيش بيانات قادة مضافة حالياً.", "No leader profiles added yet.")}
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {leaders.map((l) => (
            <div key={l.id} className="card p-5 flex flex-col items-center text-center space-y-3">
              {l.photoURL ? (
                <img src={l.photoURL} alt={l.name} className="w-24 h-24 rounded-full object-cover border-4 border-gold-500 shadow-md" />
              ) : (
                <div className="w-24 h-24 rounded-full bg-teal-900 text-sand-50 border-4 border-gold-500 flex items-center justify-center font-display font-extrabold text-3xl">
                  {l.name?.[0]}
                </div>
              )}
              <div>
                <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">{l.name}</h3>
                {l.roleTitle && <p className="font-body text-xs font-bold text-teal-800 dark:text-sand-100/90 mt-0.5">{l.roleTitle}</p>}
                {l.teamName && (
                  <span className="inline-block mt-1.5 text-[11px] font-body bg-gold-500/20 text-teal-950 dark:text-gold-400 px-2.5 py-0.5 rounded-full font-bold">
                    {t("فريق", "Team")} {l.teamName}
                  </span>
                )}
              </div>
              {l.bio && <p className="font-body text-xs text-ink/75 dark:text-sand-100/75 leading-6">{l.bio}</p>}
              {isSuperAdmin && (
                <div className="flex gap-2 pt-2 border-t border-ink/5 dark:border-white/10 w-full justify-center">
                  <button onClick={() => openEdit(l)} className="text-xs font-body font-bold text-teal-900 dark:text-gold-400 px-3 py-1 rounded-lg bg-sand-50 dark:bg-white/5">{t("تعديل", "Edit")}</button>
                  <button onClick={() => removeLeader(l)} className="text-xs font-body font-bold text-bad px-3 py-1 rounded-lg bg-bad/5">{t("حذف", "Delete")}</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showForm && isSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <form onSubmit={saveLeader} className="card max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              {editing ? t("تعديل بيانات القائد", "Edit Leader") : t("إضافة قائد جديد", "Add Leader")}
            </h3>
            <div className="flex flex-col items-center gap-2">
              {form.photoURL || photoFile ? (
                <img src={photoFile ? URL.createObjectURL(photoFile) : form.photoURL} alt="" className="w-20 h-20 rounded-full object-cover border-2 border-gold-500" />
              ) : (
                <div className="w-20 h-20 rounded-full bg-sand-100 dark:bg-white/10 flex items-center justify-center text-xs">{t("صورة القائد", "Photo")}</div>
              )}
              <label className="cursor-pointer bg-teal-900 text-sand-50 text-xs font-body font-bold px-3 py-1.5 rounded-lg">
                📷 {t("اختر صورة", "Upload Photo")}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} />
              </label>
            </div>
            <div>
              <label className="field-label">{t("الاسم", "Name")}</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="field-input" />
            </div>
            <div>
              <label className="field-label">{t("الصفة / الدور", "Title / Role")}</label>
              <input value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} placeholder={t("مثال: قائد الرابطة / مسؤول فريق ملوي", "e.g., Coalition Leader")} className="field-input" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">{t("الفريق", "Team")}</label>
                <select value={form.teamName} onChange={(e) => setForm({ ...form, teamName: e.target.value })} className="field-input text-xs">
                  <option value="">{t("قيادة عامة", "General")}</option>
                  {mergedTeams.map((tm) => <option key={tm.id} value={tm.name}>{tm.name}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label">{t("الترتيب", "Order")}</label>
                <input type="number" min="1" value={form.order} onChange={(e) => setForm({ ...form, order: e.target.value })} className="field-input" />
              </div>
            </div>
            <div>
              <label className="field-label">{t("نبذة: هو مين وبيعمل إيه للفريق؟", "Bio & responsibilities")}</label>
              <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className="field-input resize-none" />
            </div>
            <div className="flex gap-2">
              <button disabled={saving} className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl font-body font-bold text-sm">
                {saving ? t("جاري الحفظ...", "Saving...") : t("حفظ", "Save")}
              </button>
              <button type="button" onClick={() => setShowForm(false)} className="px-4 border border-ink/15 dark:border-white/15 rounded-xl font-body text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return body;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("القادة — خدمة الرياضة بمصر", "Leaders — Egypt Sports Coalition")} />
      <main className="max-w-6xl mx-auto px-4 py-6">{body}</main>
    </div>
  );
}
