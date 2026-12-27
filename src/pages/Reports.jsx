import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { sendAppNotification } from "../lib/notifications";
import { formatArabicDate } from "../lib/constants";

export default function Reports({ embedded = false }) {
  const { user, profile, isReportsAdmin, isSuperAdmin } = useAuth();
  const { t, lang } = useSettings();
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({ title: "", text: "" });

  useEffect(() => {
    const q = query(collection(db, "reports"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => setReports(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, []);

  const canManage = isReportsAdmin || isSuperAdmin;

  const publishReport = async (e) => {
    e.preventDefault();
    if (!form.title.trim() && !file && !form.text.trim()) return;
    setSaving(true);
    try {
      let fileUrl = "";
      let fileName = "";
      let fileType = "text";
      if (file) {
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storageRef = ref(storage, `reports/${Date.now()}_${safe}`);
        await uploadBytes(storageRef, file);
        fileUrl = await getDownloadURL(storageRef);
        fileName = file.name;
        const mime = (file.type || "").toLowerCase();
        if (mime.startsWith("image/")) fileType = "image";
        else if (mime.includes("pdf") || fileName.toLowerCase().endsWith(".pdf")) fileType = "pdf";
        else if (fileName.match(/\.(xls|xlsx|csv)$/i)) fileType = "excel";
        else if (fileName.match(/\.(doc|docx)$/i)) fileType = "word";
        else fileType = "file";
      }

      await addDoc(collection(db, "reports"), {
        title: form.title.trim() || fileName || t("تقرير جديد", "New Report"),
        text: form.text.trim(),
        fileUrl,
        fileName,
        fileType,
        authorId: user?.uid || "",
        authorName: profile?.name || "",
        createdAt: serverTimestamp(),
      });

      await sendAppNotification({
        title: `📑 تقرير جديد: ${form.title.trim() || fileName}`,
        body: form.text.trim() ? form.text.trim().slice(0, 100) : `تم رفع ملف جديد (${fileName}) في قسم التقارير.`,
        targetTeamId: "all",
        targetTeamName: "كل الفرق",
        type: "report",
        link: "/reports",
        createdBy: profile?.name || "أدمن التقارير",
      });

      setForm({ title: "", text: "" });
      setFile(null);
      setShowForm(false);
    } catch (err) {
      alert(t("حصل خطأ أثناء رفع التقرير: ", "Upload error: ") + err.message);
    } finally {
      setSaving(false);
    }
  };

  const removeReport = async (r) => {
    if (!confirm(t(`متأكد إنك عايز تحذف التقرير "${r.title}"؟`, `Delete "${r.title}"?`))) return;
    await deleteDoc(doc(db, "reports", r.id));
  };

  const filtered = reports.filter((r) =>
    `${r.title} ${r.text || ""} ${r.fileName || ""} ${r.authorName || ""}`.toLowerCase().includes(search.toLowerCase())
  );

  const fileBadge = (type) => {
    if (type === "pdf") return ["📕 PDF", "bg-bad/15 text-bad"];
    if (type === "excel") return ["📗 Excel", "bg-good/15 text-good"];
    if (type === "word") return ["📘 Word", "bg-teal-900/15 text-teal-900 dark:text-sand-100"];
    if (type === "image") return ["🖼️ صورة", "bg-gold-500/20 text-teal-950 dark:text-gold-400"];
    return ["📝 تقرير", "bg-sand-100 dark:bg-white/10 text-ink dark:text-sand-100"];
  };

  const body = (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-extrabold text-xl text-teal-950 dark:text-gold-400">
            📑 {t("التقارير والملفات الرسمية", "Reports & Documents")}
          </h2>
          <p className="font-body text-xs text-ink/60 dark:text-sand-100/60 mt-0.5">
            {t("يدعم ملفات Word و PDF و Excel والصور والتقارير النصية.", "Supports Word, PDF, Excel, Images, and text reports.")}
          </p>
        </div>
        {canManage && (
          <button onClick={() => setShowForm(true)} className="bg-teal-900 hover:bg-teal-800 text-sand-50 px-4 py-2.5 rounded-xl font-body text-xs font-bold shadow">
            + {t("إضافة تقرير جديد", "Add Report")}
          </button>
        )}
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t("ابحث في التقارير...", "Search reports...")}
        className="field-input max-w-md text-xs"
      />

      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm opacity-50 font-body">
          {t("لا توجد تقارير مضافة حالياً.", "No reports yet.")}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((r) => {
            const [badgeText, badgeCls] = fileBadge(r.fileType);
            return (
              <article key={r.id} className="card p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full mb-1.5 ${badgeCls}`}>
                      {badgeText}
                    </span>
                    <h3 className="font-display font-bold text-base text-teal-950 dark:text-gold-400">{r.title}</h3>
                    <p className="text-[11px] opacity-55 font-body">
                      {r.authorName} · {formatArabicDate(r.createdAt, lang)}
                    </p>
                  </div>
                  {canManage && (
                    <button onClick={() => removeReport(r)} className="text-bad text-xs font-bold shrink-0">
                      {t("حذف", "Delete")}
                    </button>
                  )}
                </div>

                {r.text && <p className="font-body text-sm whitespace-pre-wrap leading-7 opacity-85">{r.text}</p>}

                {r.fileType === "image" && r.fileUrl && (
                  <img src={r.fileUrl} alt={r.title} className="max-h-64 w-full object-contain rounded-xl bg-sand-50 dark:bg-white/5" />
                )}

                {r.fileUrl && (
                  <a
                    href={r.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 bg-sand-50 dark:bg-white/10 border border-ink/10 dark:border-white/15 px-3.5 py-2 rounded-xl text-xs font-body font-bold text-teal-900 dark:text-gold-400 hover:opacity-80"
                  >
                    📥 {r.fileName || t("فتح / تحميل الملف", "Open / Download")}
                  </a>
                )}
              </article>
            );
          })}
        </div>
      )}

      {showForm && canManage && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <form onSubmit={publishReport} className="card max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              {t("إضافة تقرير جديد", "Add New Report")}
            </h3>
            <div>
              <label className="field-label">{t("عنوان التقرير", "Title")}</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required className="field-input" placeholder={t("مثال: تقرير الربع الأول", "e.g., Q1 Report")} />
            </div>
            <div>
              <label className="field-label">{t("نص / تفاصيل التقرير (اختياري)", "Notes / Text")}</label>
              <textarea rows={4} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} className="field-input resize-none" />
            </div>
            <div>
              <label className="field-label">{t("إرفاق ملف (Word / PDF / Excel / صورة)", "Attach File")}</label>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,image/*"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="text-xs font-body w-full"
              />
              {file && <p className="text-xs text-teal-900 dark:text-gold-400 mt-1">📎 {file.name}</p>}
            </div>
            <div className="flex gap-2">
              <button disabled={saving} className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-body font-bold text-sm">
                {saving ? t("جاري الرفع...", "Uploading...") : t("نشر التقرير", "Publish")}
              </button>
              <button type="button" onClick={() => setShowForm(false)} className="px-4 border border-ink/15 dark:border-white/15 rounded-xl font-body text-sm">
                {t("إلغاء", "Cancel")}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return body;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("التقارير — خدمة الرياضة بمصر", "Reports — Egypt Sports Coalition")} />
      <main className="max-w-6xl mx-auto px-4 py-6">{body}</main>
    </div>
  );
}
