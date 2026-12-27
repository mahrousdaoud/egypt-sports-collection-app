import { useEffect, useState } from "react";
import { addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/AppSettingsContext";
import { DEFAULT_SCHOOLS, normalizeArabicTeamName } from "../../lib/constants";

export default function AdminSchools() {
  const { isSuperAdmin, schools, mergedSchools } = useAuth();
  const { t } = useSettings();
  const [students, setStudents] = useState([]);
  const [name, setName] = useState("");
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!isSuperAdmin) return;
    return onSnapshot(query(collection(db, "students"), orderBy("name", "asc")), (s) =>
      setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
  }, [isSuperAdmin]);

  if (!isSuperAdmin) return null;

  const missingDefaults = DEFAULT_SCHOOLS.filter(
    (d) => !schools.some((s) => normalizeArabicTeamName(s.name) === normalizeArabicTeamName(d.name))
  );

  const seedDefaults = async () => {
    setSeeding(true);
    try {
      await Promise.all(
        missingDefaults.map((d) => setDoc(doc(db, "schools", d.id), { name: d.name, order: d.order, adminIds: [] }))
      );
    } finally {
      setSeeding(false);
    }
  };

  const addSchool = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    await addDoc(collection(db, "schools"), {
      name: name.trim(),
      order: mergedSchools.length + 1,
      adminIds: [],
    });
    setName("");
  };

  const removeSchool = async (sc) => {
    if (sc.isDefaultPlaceholder) return;
    if (confirm(t(`حذف "${sc.name}"؟`, `Delete "${sc.name}"?`))) {
      await deleteDoc(doc(db, "schools", sc.id));
    }
  };

  const toggleSchoolAdmin = async (sc, student) => {
    if (sc.isDefaultPlaceholder) {
      await setDoc(doc(db, "schools", sc.id), { name: sc.name, order: sc.order || 99, adminIds: [] });
    }
    const has = (student.adminSchoolIds || []).includes(sc.id);
    await updateDoc(doc(db, "students", student.id), {
      adminSchoolIds: has ? arrayRemove(sc.id) : arrayUnion(sc.id),
    });
    await updateDoc(doc(db, "schools", sc.id), {
      adminIds: has ? arrayRemove(student.id) : arrayUnion(student.id),
    }).catch(() => {});
  };

  return (
    <div className="space-y-5">
      {missingDefaults.length > 0 && (
        <div className="bg-gold-500/15 border border-gold-500/40 rounded-xl2 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-body font-bold text-teal-950 dark:text-gold-400">
            {t("المدارس الأساسية غير المفعلة بعد:", "Default schools not saved yet:")} {missingDefaults.map((d) => d.name).join("، ")}
          </p>
          <button onClick={seedDefaults} disabled={seeding} className="bg-teal-900 text-sand-50 px-4 py-2 rounded-xl text-xs font-body font-bold">
            {seeding ? t("جاري التجهيز...", "Adding...") : t("➕ تجهيز مدرسة 1، 2، 3، 4", "➕ Seed Schools 1-4")}
          </button>
        </div>
      )}

      <form onSubmit={addSchool} className="card p-4 flex flex-wrap gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("إضافة مدرسة جديدة (مثال: مدرسة 5)", "Add new school (e.g., School 5)")}
          className="field-input flex-1 min-w-[200px]"
          required
        />
        <button className="bg-teal-900 text-sand-50 px-5 py-2.5 rounded-xl font-body text-xs font-bold">
          + {t("إضافة مدرسة", "Add School")}
        </button>
      </form>

      <div className="grid md:grid-cols-2 gap-4">
        {mergedSchools.map((sc) => {
          const members = students.filter((s) => s.schoolId === sc.id);
          const admins = students.filter((s) => (s.adminSchoolIds || []).includes(sc.id));
          return (
            <div key={sc.id} className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">🏫 {sc.name}</h3>
                  <p className="text-xs font-body text-ink/55 dark:text-sand-100/55">
                    {members.length} {t("عضو", "members")} · {admins.length} {t("أدمن", "admins")}
                  </p>
                </div>
                {!sc.isDefaultPlaceholder && (
                  <button onClick={() => removeSchool(sc)} className="text-bad text-xs font-bold">{t("حذف", "Delete")}</button>
                )}
              </div>

              <div>
                <p className="text-xs font-body font-bold text-ink/60 dark:text-sand-100/60 mb-1.5">{t("أدمن المدرسة:", "School Admins:")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {admins.map((a) => (
                    <span key={a.id} className="bg-teal-900/10 dark:bg-white/10 text-teal-950 dark:text-gold-400 text-xs font-bold px-2.5 py-1 rounded-full flex items-center gap-1.5">
                      {a.name}
                      <button onClick={() => toggleSchoolAdmin(sc, a)} className="text-bad">✕</button>
                    </span>
                  ))}
                  {admins.length === 0 && <span className="text-xs text-ink/40">{t("لا يوجد أدمن مضاف", "None yet")}</span>}
                </div>
              </div>

              <div>
                <p className="text-xs font-body font-bold text-ink/60 dark:text-sand-100/60 mb-1">{t("أعضاء المدرسة:", "School Members:")}</p>
                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                  {members.map((m) => (
                    <span key={m.id} className="text-[11px] bg-sand-50 dark:bg-white/5 px-2 py-0.5 rounded-lg">
                      {m.name} ({m.teamName})
                    </span>
                  ))}
                  {members.length === 0 && <span className="text-xs text-ink/40">{t("لا يوجد أعضاء مسجلين بعد", "No members yet")}</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
