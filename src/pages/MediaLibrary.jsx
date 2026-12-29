import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";

export default function MediaLibrary({ embedded = false }) {
  const { user, profile, isSuperAdmin, isTeamAdmin, isSchoolAdmin } = useAuth();
  const { t } = useSettings();
  const [items, setItems] = useState([]);
  const [tab, setTab] = useState("hymn"); // "hymn" | "course"
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [form, setForm] = useState({ title: "", type: "hymn", content: "", link: "" });
  const canManage = isSuperAdmin || isTeamAdmin || isSchoolAdmin;

  useEffect(() => {
    const q = query(collection(db, "mediaLibrary"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, []);

  const addItem = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    await addDoc(collection(db, "mediaLibrary"), {
      title: form.title.trim(),
      type: form.type,
      content: form.content.trim(),
      link: form.link.trim(),
      authorId: user?.uid || "",
      authorName: profile?.name || "",
      createdAt: serverTimestamp(),
    });
    setForm({ title: "", type: tab, content: "", link: "" });
    setShowForm(false);
  };

  const filtered = items.filter((it) => {
    if (it.type !== tab) return false;
    return `${it.title} ${it.content || ""}`.toLowerCase().includes(search.toLowerCase());
  });

  const copyLyrics = (text) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    alert(t("تم نسخ الكلمات!", "Lyrics copied!"));
  };

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
            🎵 {t("مكتبة الترانيم والكورسات", "Hymns & Discipleship Library")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t("كلمات ترانيم الخدمة، ومواد التلمذة والكورسات، كلها في مكان واحد منظم.", "Worship lyrics, discipleship videos, and PDF study links in one place.")}
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => { setForm({ title: "", type: tab, content: "", link: "" }); setShowForm(true); }}
            className="bg-gold-500 text-teal-950 px-4 py-2 rounded-xl text-xs font-bold shadow"
          >
            + {tab === "hymn" ? t("إضافة ترنيمة", "Add Hymn") : t("إضافة كورس / مادة", "Add Course")}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setTab("hymn")} className={`px-4 py-2 rounded-xl text-xs font-bold border ${tab === "hymn" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"}`}>
          🎵 {t("الترانيم", "Hymns")} ({items.filter((i) => i.type === "hymn").length})
        </button>
        <button onClick={() => setTab("course")} className={`px-4 py-2 rounded-xl text-xs font-bold border ${tab === "course" ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"}`}>
          🎓 {t("كورسات وتلمذة", "Courses & Studies")} ({items.filter((i) => i.type === "course").length})
        </button>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("ابحث...", "Search...")} className="field-input max-w-xs text-xs" />
      </div>

      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm opacity-50">{t("لا توجد عناصر مضافة هنا بعد.", "Nothing added here yet.")}</div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((it) => {
            const expanded = expandedId === it.id;
            return (
              <article key={it.id} className="card p-5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display font-bold text-base text-teal-950 dark:text-gold-400">
                    {it.type === "hymn" ? "🎵 " : "🎓 "}{it.title}
                  </h3>
                  {canManage && (
                    <button onClick={() => confirm(t("حذف العنصر؟", "Delete?")) && deleteDoc(doc(db, "mediaLibrary", it.id))} className="text-bad text-xs font-bold">
                      {t("حذف", "Del")}
                    </button>
                  )}
                </div>
                {it.content && (
                  <>
                    <p className={`text-xs sm:text-sm whitespace-pre-wrap leading-7 opacity-85 ${!expanded && it.content.length > 180 ? "line-clamp-4" : ""}`}>
                      {it.content}
                    </p>
                    <div className="flex gap-3 text-xs font-bold">
                      {it.content.length > 180 && (
                        <button onClick={() => setExpandedId(expanded ? null : it.id)} className="text-teal-900 dark:text-gold-400">
                          {expanded ? t("عرض أقل", "Show less") : t("عرض الكل", "Read full")}
                        </button>
                      )}
                      {it.type === "hymn" && (
                        <button onClick={() => copyLyrics(it.content)} className="opacity-70 hover:opacity-100">
                          📋 {t("نسخ الكلمات", "Copy lyrics")}
                        </button>
                      )}
                    </div>
                  </>
                )}
                {it.link && (
                  <a href={it.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-900 dark:text-gold-400 underline">
                    🔗 {it.type === "hymn" ? t("سماع الترنيمة / YouTube", "Watch / Listen") : t("فتح الكورس / الملف", "Open Course / PDF")}
                  </a>
                )}
              </article>
            );
          })}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <form onSubmit={addItem} className="card max-w-md w-full p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              {form.type === "hymn" ? t("إضافة ترنيمة", "Add Hymn") : t("إضافة كورس / درس تلمذة", "Add Course")}
            </h3>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="field-input text-xs">
              <option value="hymn">🎵 {t("ترنيمة", "Hymn")}</option>
              <option value="course">🎓 {t("كورس / مادة تلمذة", "Course / Study")}</option>
            </select>
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required placeholder={t("العنوان", "Title")} className="field-input" />
            <textarea rows={5} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder={form.type === "hymn" ? t("كلمات الترنيمة...", "Lyrics...") : t("وصف الدرس أو النقاط الرئيسية...", "Summary / notes...")} className="field-input resize-none text-xs" />
            <input type="url" dir="ltr" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="https://youtube.com/... أو رابط PDF" className="field-input text-xs" />
            <div className="flex gap-2">
              <button className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-bold text-sm">{t("حفظ", "Save")}</button>
              <button type="button" onClick={() => setShowForm(false)} className="px-4 border rounded-xl text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return content;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("مكتبة الترانيم والكورسات — خدمة الرياضة بمصر", "Media Library — Egypt Sports Coalition")} />
      <main className="max-w-5xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}
