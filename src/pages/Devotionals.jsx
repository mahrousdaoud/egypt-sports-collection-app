import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { sendAppNotification } from "../lib/notifications";
import { formatArabicDate } from "../lib/constants";
import { smartUploadFile } from "../lib/fileUtils";

const REACTIONS = ["🙏", "❤️", "✨", "👍"];

export default function Devotionals({ embedded = false }) {
  const { user, profile, isDevotionalAdmin, isSuperAdmin } = useAuth();
  const { t, lang } = useSettings();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({ title: "", verse: "", body: "", externalLink: "" });

  const canPost = isDevotionalAdmin || isSuperAdmin;

  useEffect(() => {
    const q = query(collection(db, "devotionals"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, []);

  const publish = async (e) => {
    e.preventDefault();
    if (!form.body.trim() && !form.title.trim() && !file && !form.externalLink.trim()) return;
    setSaving(true);
    try {
      let mediaUrl = form.externalLink.trim();
      let mediaName = mediaUrl ? t("فتح الرابط المرفق", "Open link") : "";
      let isImage = false;

      if (file) {
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const uploaded = await smartUploadFile(file, `devotionals/${Date.now()}_${safe}`);
        mediaUrl = uploaded.url;
        mediaName = uploaded.fileName;
        isImage = uploaded.isImage;
      }

      const titleText = form.title.trim() || t("تأمل جديد", "New Reflection");
      await addDoc(collection(db, "devotionals"), {
        title: titleText,
        verse: form.verse.trim(),
        body: form.body.trim(),
        imageUrl: isImage ? mediaUrl : "",
        fileUrl: !isImage ? mediaUrl : "",
        fileName: !isImage ? mediaName : "",
        authorId: user?.uid || "",
        authorName: profile?.name || "",
        authorPhoto: profile?.photoURL || "",
        reactions: {},
        createdAt: serverTimestamp(),
      });

      await sendAppNotification({
        title: `📖 تأمل جديد: ${titleText}`,
        body: form.verse.trim() || form.body.trim().slice(0, 100) || "تم نشر تأمل روحي جديد للجميع.",
        targetTeamId: "all",
        targetTeamName: "كل الفرق",
        type: "devotional",
        link: "/devotionals",
        createdBy: profile?.name || "فريق التأمل",
      });

      setForm({ title: "", verse: "", body: "", externalLink: "" });
      setFile(null);
      setShowForm(false);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleReaction = async (item, em) => {
    if (!user) return;
    const reactions = { ...(item.reactions || {}) };
    const set = new Set(reactions[em] || []);
    if (set.has(user.uid)) set.delete(user.uid);
    else set.add(user.uid);
    reactions[em] = Array.from(set);
    await updateDoc(doc(db, "devotionals", item.id), { reactions }).catch(() => {});
  };

  const remove = async (item) => {
    if (!confirm(t(`متأكد إنك عايز تحذف التأمل "${item.title}"؟`, `Delete "${item.title}"?`))) return;
    await deleteDoc(doc(db, "devotionals", item.id));
  };

  const filtered = items.filter((it) =>
    `${it.title} ${it.verse || ""} ${it.body || ""} ${it.authorName || ""}`.toLowerCase().includes(search.toLowerCase())
  );

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
            📖 {t("التأمل اليومي", "Daily Reflections")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t(
              "كلمة تشجيع وتأملات روحية تصل لجميع أعضاء خدمة الرياضة بمصر.",
              "Spiritual reflections shared with all Egypt Sports Coalition members."
            )}
          </p>
        </div>
        {canPost && (
          <button
            onClick={() => setShowForm(true)}
            className="bg-gold-500 hover:bg-gold-600 text-teal-950 px-4 py-2.5 rounded-xl font-body text-xs font-bold shadow whitespace-nowrap"
          >
            + {t("كتابة تأمل جديد", "Write Reflection")}
          </button>
        )}
      </div>

      {!canPost && (
        <p className="text-xs font-body opacity-60 bg-sand-50 dark:bg-white/5 border border-ink/5 dark:border-white/10 rounded-xl px-4 py-2.5">
          {t("📖 هذا القسم للقراءة والتفاعل فقط — النشر متاح للمصرح لهم من الإدارة العامة.", "📖 Read & react only — posting is restricted to authorized writers.")}
        </p>
      )}

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t("ابحث في التأملات أو الآيات...", "Search reflections or verses...")}
        className="field-input max-w-md text-xs"
      />

      {filtered.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <p className="text-3xl">📖</p>
          <p className="font-body text-sm opacity-50">{t("لا توجد تأملات منشورة بعد.", "No reflections published yet.")}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((it) => {
            const isDataUrl = (it.fileUrl || "").startsWith("data:");
            return (
              <article key={it.id} className="card p-5 sm:p-6 space-y-3 border-r-4 border-r-gold-500">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {it.authorPhoto ? (
                      <img src={it.authorPhoto} alt="" className="w-10 h-10 rounded-full object-cover border-2 border-gold-500 shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-bold shrink-0">
                        {it.authorName?.[0] || "؟"}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-base sm:text-lg text-teal-950 dark:text-gold-400">{it.title}</h3>
                      <p className="text-[11px] font-body opacity-60">
                        {it.authorName} · {formatArabicDate(it.createdAt, lang)}
                      </p>
                    </div>
                  </div>
                  {canPost && (
                    <button onClick={() => remove(it)} className="text-bad text-xs font-bold shrink-0">
                      {t("حذف", "Delete")}
                    </button>
                  )}
                </div>

                {it.verse && (
                  <blockquote className="bg-gold-500/10 border border-gold-500/30 rounded-xl px-4 py-3 font-body font-bold text-sm text-teal-950 dark:text-gold-400 leading-7">
                    « {it.verse} »
                  </blockquote>
                )}

                {it.body && (
                  <p className="font-body text-sm sm:text-base whitespace-pre-wrap leading-8 opacity-90">
                    {it.body}
                  </p>
                )}

                {it.imageUrl && (
                  <img src={it.imageUrl} alt={it.title} className="max-h-96 w-full object-contain rounded-xl bg-sand-50 dark:bg-white/5" />
                )}

                {it.fileUrl && (
                  <a
                    href={it.fileUrl}
                    download={isDataUrl ? (it.fileName || "devotional") : undefined}
                    target={isDataUrl ? undefined : "_blank"}
                    rel={isDataUrl ? undefined : "noreferrer"}
                    className="inline-flex items-center gap-2 bg-sand-50 dark:bg-white/10 border border-ink/10 dark:border-white/15 px-3.5 py-2 rounded-xl text-xs font-bold text-teal-900 dark:text-gold-400"
                  >
                    📎 {it.fileName || t("فتح المرفق", "Open attachment")}
                  </a>
                )}

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-ink/5 dark:border-white/10">
                  {REACTIONS.map((em) => {
                    const arr = it.reactions?.[em] || [];
                    const active = arr.includes(user?.uid);
                    return (
                      <button
                        key={em}
                        type="button"
                        onClick={() => toggleReaction(it, em)}
                        className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                          active
                            ? "bg-gold-500/25 border-gold-500 text-teal-950 dark:text-gold-400"
                            : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10 opacity-80 hover:opacity-100"
                        }`}
                      >
                        {em} {arr.length > 0 ? arr.length : ""}
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showForm && canPost && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <form onSubmit={publish} className="card max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              📖 {t("كتابة تأمل جديد (يصل لجميع الأعضاء)", "Write New Reflection")}
            </h3>
            <div>
              <label className="field-label">{t("عنوان التأمل", "Title")}</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required className="field-input" placeholder={t("مثال: الثبات في الخدمة", "e.g., Faithfulness in Ministry")} />
            </div>
            <div>
              <label className="field-label">{t("آية التأمل (اختياري)", "Scripture Verse (optional)")}</label>
              <input value={form.verse} onChange={(e) => setForm({ ...form, verse: e.target.value })} className="field-input" placeholder={t("مثال: أستطيع كل شيء في المسيح الذي يقويني...", "Verse...")} />
            </div>
            <div>
              <label className="field-label">{t("نص التأمل", "Reflection Text")}</label>
              <textarea rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required className="field-input resize-none" placeholder={t("اكتب كلمة التأمل والتشجيع...", "Write your reflection...")} />
            </div>
            <div>
              <label className="field-label">{t("صورة أو ملف مرفق (اختياري)", "Image or file (optional)")}</label>
              <input type="file" accept="image/*,.pdf,.doc,.docx" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs font-body w-full" />
              {file && <p className="text-xs text-teal-900 dark:text-gold-400 mt-1">📎 {file.name}</p>}
            </div>
            <div>
              <label className="field-label">{t("أو رابط خارجي (اختياري)", "Or external link (optional)")}</label>
              <input type="url" dir="ltr" value={form.externalLink} onChange={(e) => setForm({ ...form, externalLink: e.target.value })} placeholder="https://..." className="field-input text-xs" />
            </div>
            <div className="flex gap-2">
              <button disabled={saving} className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl font-body font-bold text-sm">
                {saving ? t("جاري النشر...", "Publishing...") : t("نشر للجميع وإرسال إشعار", "Publish to Everyone")}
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

  if (embedded) return content;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("التأمل — خدمة الرياضة بمصر", "Reflections — Egypt Sports Coalition")} />
      <main className="max-w-4xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}
