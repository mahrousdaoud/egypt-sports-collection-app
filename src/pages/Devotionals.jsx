import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { sendAppNotification } from "../lib/notifications";
import { formatArabicDate } from "../lib/constants";
import { smartUploadFile } from "../lib/fileUtils";
import ReactionBar from "../components/ReactionBar";
import MentionInput from "../components/MentionInput";
import MentionText from "../components/MentionText";
import { hasAllMention, notifyMentions } from "../lib/mentions";

const REACTIONS = ["🙏", "❤️", "✨", "👍"];

export default function Devotionals({ embedded = false }) {
  const { user, profile, isDevotionalAdmin, isSuperAdmin } = useAuth();
  const { t, lang } = useSettings();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [removeAttachment, setRemoveAttachment] = useState(false);
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({ title: "", verse: "", body: "", externalLink: "" });

  const canPost = isDevotionalAdmin || isSuperAdmin;

  const openCreate = () => {
    setEditing(null);
    setRemoveAttachment(false);
    setFile(null);
    setForm({ title: "", verse: "", body: "", externalLink: "" });
    setShowForm(true);
  };

  const openEdit = (it) => {
    setEditing(it);
    setRemoveAttachment(false);
    setFile(null);
    setForm({
      title: it.title || "",
      verse: it.verse || "",
      body: it.body || "",
      externalLink: it.fileUrl && !it.fileUrl.startsWith("data:") ? it.fileUrl : "",
    });
    setShowForm(true);
  };

  const closeModal = () => {
    setShowForm(false);
    setEditing(null);
    setRemoveAttachment(false);
    setFile(null);
    setForm({ title: "", verse: "", body: "", externalLink: "" });
  };

  useEffect(() => {
    const q = query(collection(db, "devotionals"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, []);

  const publish = async (e) => {
    e.preventDefault();
    if (!form.body.trim() && !form.title.trim() && !file && !form.externalLink.trim() && !(editing && !removeAttachment && (editing.imageUrl || editing.fileUrl))) return;
    setSaving(true);
    try {
      const titleText = form.title.trim() || t("تأمل جديد", "New Reflection");
      const extLink = form.externalLink.trim();

      if (editing) {
        let imageUrl = removeAttachment ? "" : (editing.imageUrl || "");
        let fileUrl = removeAttachment ? "" : (editing.fileUrl || "");
        let fileName = removeAttachment ? "" : (editing.fileName || "");

        if (file) {
          const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const uploaded = await smartUploadFile(file, `devotionals/${Date.now()}_${safe}`);
          imageUrl = uploaded.isImage ? uploaded.url : "";
          fileUrl = !uploaded.isImage ? uploaded.url : "";
          fileName = !uploaded.isImage ? uploaded.fileName : "";
        } else if (extLink && extLink !== (editing.fileUrl || "")) {
          imageUrl = "";
          fileUrl = extLink;
          fileName = t("فتح الرابط المرفق", "Open link");
        } else if (!extLink && editing.fileUrl && !editing.fileUrl.startsWith("data:") && !removeAttachment) {
          // المستخدم مسح الرابط الخارجي أثناء التعديل
          fileUrl = "";
          fileName = "";
        }

        const prevCombined = `${editing.title || ""} ${editing.verse || ""} ${editing.body || ""}`;
        const nextCombined = `${titleText} ${form.verse} ${form.body}`;

        await updateDoc(doc(db, "devotionals", editing.id), {
          title: titleText,
          verse: form.verse.trim(),
          body: form.body.trim(),
          imageUrl,
          fileUrl,
          fileName,
          updatedAt: serverTimestamp(),
          updatedBy: profile?.name || user?.displayName || "",
        });

        // إشعار فقط لو تمت إضافة منشن جديد أثناء التعديل
        if (nextCombined !== prevCombined && (nextCombined.includes("@") || nextCombined.includes("#"))) {
          const addedAll = hasAllMention(nextCombined) && !hasAllMention(prevCombined);
          const onlyNewWords = nextCombined
            .split(/\s+/)
            .filter((w) => !prevCombined.includes(w))
            .join(" ");
          if (addedAll || onlyNewWords) {
            await notifyMentions({
              text: addedAll ? nextCombined : onlyNewWords,
              authorId: user?.uid || "",
              authorName: profile?.name || user?.displayName || "فريق التأمل",
              contextTitle: `تأمل (معدّل): ${titleText}`,
              link: "/devotionals",
              skipAll: !addedAll,
            });
          }
        }

        closeModal();
        return;
      }

      let mediaUrl = extLink;
      let mediaName = mediaUrl ? t("فتح الرابط المرفق", "Open link") : "";
      let isImage = false;

      if (file) {
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const uploaded = await smartUploadFile(file, `devotionals/${Date.now()}_${safe}`);
        mediaUrl = uploaded.url;
        mediaName = uploaded.fileName;
        isImage = uploaded.isImage;
      }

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

      const fullText = `${titleText} ${form.verse} ${form.body}`;
      const mentionsAll = hasAllMention(fullText);

      await sendAppNotification({
        title: mentionsAll ? `📣 @all — 📖 تأمل جديد: ${titleText}` : `📖 تأمل جديد: ${titleText}`,
        body: form.verse.trim() || form.body.trim().slice(0, 100) || "تم نشر تأمل روحي جديد للجميع.",
        targetTeamId: "all",
        targetTeamName: "كل الفرق",
        type: mentionsAll ? "mention" : "devotional",
        link: "/devotionals",
        createdBy: profile?.name || "فريق التأمل",
      });

      await notifyMentions({
        text: fullText,
        authorId: user?.uid || "",
        authorName: profile?.name || user?.displayName || "فريق التأمل",
        contextTitle: `تأمل: ${titleText}`,
        link: "/devotionals",
        skipAll: true,
      });

      closeModal();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleReaction = async (item, em) => {
    if (!user) return;
    const reactions = { ...(item.reactions || {}) };
    const reactionNames = { ...(item.reactionNames || {}) };
    const set = new Set(reactions[em] || []);
    if (set.has(user.uid)) set.delete(user.uid);
    else set.add(user.uid);
    reactions[em] = Array.from(set);
    reactionNames[user.uid] = {
      name: profile?.name || user.displayName || "عضو",
      photoURL: profile?.photoURL || "",
      teamName: profile?.teamName || "",
    };
    await updateDoc(doc(db, "devotionals", item.id), { reactions, reactionNames }).catch(() => {});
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
            onClick={openCreate}
            className="bg-gold-500 hover:bg-gold-600 text-teal-950 px-4 py-2.5 rounded-xl font-body text-xs font-bold shadow whitespace-nowrap"
          >
            + {t("كتابة تأمل جديد", "Write Reflection")}
          </button>
        )}
      </div>

      {!canPost && (
        <p className="text-xs font-body opacity-60 bg-sand-50 dark:bg-white/5 border border-ink/5 dark:border-white/10 rounded-xl px-4 py-2.5">
          {t("📖 هذا القسم للقراءة والتعليق والتفاعل — نشر التأملات متاح للمصرح لهم من الإدارة العامة.", "📖 Everyone can read, comment, and react — publishing reflections is restricted to authorized writers.")}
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
                        {it.updatedAt && <span className="mr-1 opacity-80"> · {t("(تم التعديل)", "(edited)")}</span>}
                      </p>
                    </div>
                  </div>
                  {canPost && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => openEdit(it)}
                        className="text-teal-900 dark:text-gold-400 text-xs font-bold bg-teal-900/10 dark:bg-white/10 px-2.5 py-1 rounded-lg hover:opacity-80"
                      >
                        ✏️ {t("تعديل", "Edit")}
                      </button>
                      <button onClick={() => remove(it)} className="text-bad text-xs font-bold">
                        {t("حذف", "Delete")}
                      </button>
                    </div>
                  )}
                </div>

                {it.verse && (
                  <blockquote className="bg-gold-500/10 border border-gold-500/30 rounded-xl px-4 py-3 font-body font-bold text-sm text-teal-950 dark:text-gold-400 leading-7">
                    « <MentionText text={it.verse} /> »
                  </blockquote>
                )}

                {it.body && (
                  <p className="font-body text-sm sm:text-base whitespace-pre-wrap leading-8 opacity-90">
                    <MentionText text={it.body} />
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

                <div className="pt-2 border-t border-ink/5 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <ReactionBar
                    reactions={it.reactions}
                    reactionNames={it.reactionNames}
                    emojis={REACTIONS}
                    currentUserId={user?.uid}
                    onToggle={(em) => toggleReaction(it, em)}
                  />
                  <DevotionalShareBar item={it} t={t} />
                </div>

                {/* التعليقات والردود والرياكت متاحة لجميع الأعضاء تحت كل تأمل */}
                <DevotionalComments
                  devotional={it}
                  user={user}
                  profile={profile}
                  canModerate={canPost}
                  t={t}
                  lang={lang}
                />
              </article>
            );
          })}
        </div>
      )}

      {showForm && canPost && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={closeModal}>
          <form onSubmit={publish} className="card max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              {editing ? `✏️ ${t("تعديل التأمل", "Edit Reflection")}` : `📖 ${t("كتابة تأمل جديد (يصل لجميع الأعضاء)", "Write New Reflection")}`}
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
              <MentionInput
                multiline
                rows={5}
                value={form.body}
                onChange={(val) => setForm({ ...form, body: val })}
                required
                className="field-input"
                placeholder={t("اكتب كلمة التأمل والتشجيع... (استخدم @ أو # للمنشن مثل @all)", "Write your reflection... (use @ or # to mention, e.g. @all)")}
              />
            </div>
            <div>
              <label className="field-label">
                {editing ? t("تغيير الصورة أو الملف المرفق (اختياري)", "Replace image or file (optional)") : t("صورة أو ملف مرفق (اختياري)", "Image or file (optional)")}
              </label>
              {editing && (editing.imageUrl || editing.fileUrl) && !file && (
                <div className="mb-2 flex items-center justify-between gap-2 bg-sand-50 dark:bg-white/5 border border-ink/10 dark:border-white/10 rounded-xl px-3 py-2 text-xs">
                  <span className="truncate opacity-80">
                    {removeAttachment
                      ? t("سيتم حذف المرفق عند الحفظ", "Attachment will be removed on save")
                      : editing.imageUrl
                        ? t("🖼️ توجد صورة مرفقة حالياً", "🖼️ Current image attached")
                        : `📎 ${editing.fileName || t("يوجد ملف مرفق حالياً", "Current file attached")}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRemoveAttachment((r) => !r)}
                    className={`font-bold shrink-0 ${removeAttachment ? "text-teal-900 dark:text-gold-400" : "text-bad"}`}
                  >
                    {removeAttachment ? t("تراجع", "Keep") : t("إزالة", "Remove")}
                  </button>
                </div>
              )}
              <input type="file" accept="image/*,.pdf,.doc,.docx" onChange={(e) => { setFile(e.target.files?.[0] || null); setRemoveAttachment(false); }} className="text-xs font-body w-full" />
              {file && <p className="text-xs text-teal-900 dark:text-gold-400 mt-1">📎 {file.name}</p>}
            </div>
            <div>
              <label className="field-label">{t("أو رابط خارجي (اختياري)", "Or external link (optional)")}</label>
              <input type="url" dir="ltr" value={form.externalLink} onChange={(e) => setForm({ ...form, externalLink: e.target.value })} placeholder="https://..." className="field-input text-xs" />
            </div>
            <div className="flex gap-2">
              <button disabled={saving} className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl font-body font-bold text-sm">
                {saving
                  ? t("جاري الحفظ...", "Saving...")
                  : editing
                    ? t("حفظ التعديلات", "Save Changes")
                    : t("نشر للجميع وإرسال إشعار", "Publish to Everyone")}
              </button>
              <button type="button" onClick={closeModal} className="px-4 border border-ink/15 dark:border-white/15 rounded-xl font-body text-sm">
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

function DevotionalShareBar({ item, t }) {
  const [copied, setCopied] = useState(false);

  const shareUrl = `${typeof window !== "undefined" ? window.location.origin : "https://egypt-sports-collection-app.vercel.app"}/devotionals`;
  const parts = [
    `📖 *${item.title || "تأمل يومي"}*`,
    item.verse ? `« ${item.verse} »` : "",
    item.body || "",
    item.authorName ? `✍️ ${item.authorName} — خدمة الرياضة بمصر` : "خدمة الرياضة بمصر",
    `🔗 ${shareUrl}`,
  ].filter(Boolean);
  const fullText = parts.join("\n\n");
  const plainText = fullText.replace(/\*/g, "");

  const waUrl = `https://wa.me/?text=${encodeURIComponent(fullText)}`;
  const fbUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(plainText.slice(0, 500))}`;

  const copyText = async (silent = false) => {
    try {
      await navigator.clipboard.writeText(plainText);
      if (!silent) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    } catch {}
  };

  const nativeShare = async () => {
    try {
      await navigator.share({
        title: item.title || "تأمل يومي — خدمة الرياضة بمصر",
        text: plainText,
        url: shareUrl,
      });
    } catch {}
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <a
        href={waUrl}
        target="_blank"
        rel="noreferrer"
        className="px-2.5 py-1 rounded-full text-[11px] font-body font-bold bg-[#25D366]/15 text-[#128C7E] dark:text-[#4ade80] border border-[#25D366]/35 hover:opacity-85 transition whitespace-nowrap"
      >
        💬 {t("واتساب", "WhatsApp")}
      </a>
      <a
        href={fbUrl}
        target="_blank"
        rel="noreferrer"
        onClick={() => copyText(true)}
        title={t("يفتح فيسبوك وينسخ نص التأمل تلقائياً لو حبيت تلصقه في البوست", "Opens Facebook and copies the reflection text")}
        className="px-2.5 py-1 rounded-full text-[11px] font-body font-bold bg-[#1877F2]/15 text-[#1877F2] dark:text-[#60a5fa] border border-[#1877F2]/35 hover:opacity-85 transition whitespace-nowrap"
      >
        f {t("فيسبوك", "Facebook")}
      </a>
      <button
        type="button"
        onClick={() => copyText(false)}
        className="px-2.5 py-1 rounded-full text-[11px] font-body font-bold bg-sand-100 dark:bg-white/10 border border-ink/10 dark:border-white/15 hover:opacity-85 transition whitespace-nowrap"
      >
        {copied ? `✅ ${t("تم النسخ", "Copied")}` : `📋 ${t("نسخ", "Copy")}`}
      </button>
      {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
        <button
          type="button"
          onClick={nativeShare}
          className="px-2.5 py-1 rounded-full text-[11px] font-body font-bold bg-teal-900/10 dark:bg-white/10 text-teal-900 dark:text-gold-400 border border-teal-900/15 dark:border-white/15 hover:opacity-85 transition whitespace-nowrap"
        >
          ↗ {t("مشاركة", "Share")}
        </button>
      )}
    </div>
  );
}

function DevotionalComments({ devotional, user, profile, canModerate, t, lang }) {
  const [comments, setComments] = useState([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null);

  useEffect(() => {
    const q = query(collection(db, "devotionals", devotional.id, "comments"), orderBy("createdAt", "asc"));
    return onSnapshot(q, (snap) => setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [devotional.id]);

  const sendComment = async (e) => {
    e.preventDefault();
    if (!text.trim() || !user) return;
    const isReply = !!replyTo;
    await addDoc(collection(db, "devotionals", devotional.id, "comments"), {
      authorId: user.uid,
      authorName: profile?.name || user.displayName || "عضو",
      authorPhoto: profile?.photoURL || "",
      authorTeam: profile?.teamName || "",
      text: text.trim(),
      parentId: replyTo ? (replyTo.parentId || replyTo.id) : null,
      replyToName: replyTo ? replyTo.authorName : "",
      reactions: {},
      reactionNames: {},
      createdAt: Timestamp.now(),
    });
    if (devotional.authorId && devotional.authorId !== user.uid) {
      await sendAppNotification({
        title: isReply ? `↩️ رد على تعليق في تأمل: ${devotional.title}` : `💬 تعليق جديد على تأمل: ${devotional.title}`,
        body: `${profile?.name || "عضو"}: ${text.trim().slice(0, 90)}`,
        targetUserId: devotional.authorId,
        type: "devotional",
        link: "/devotionals",
        createdBy: profile?.name || "",
      });
    }
    await notifyMentions({
      text: text.trim(),
      authorId: user.uid,
      authorName: profile?.name || user.displayName || "عضو",
      contextTitle: `تعليق في تأمل: ${devotional.title}`,
      link: "/devotionals",
      excludeUserIds: devotional.authorId ? [devotional.authorId] : [],
    });
    setText("");
    setReplyTo(null);
    setOpen(true);
  };

  const toggleCommentReaction = async (c, emoji) => {
    if (!user) return;
    const reactions = { ...(c.reactions || {}) };
    const reactionNames = { ...(c.reactionNames || {}) };
    const set = new Set(reactions[emoji] || []);
    if (set.has(user.uid)) set.delete(user.uid);
    else set.add(user.uid);
    reactions[emoji] = Array.from(set);
    reactionNames[user.uid] = {
      name: profile?.name || user.displayName || "عضو",
      photoURL: profile?.photoURL || "",
      teamName: profile?.teamName || "",
    };
    await updateDoc(doc(db, "devotionals", devotional.id, "comments", c.id), { reactions, reactionNames }).catch(() => {});
  };

  const deleteComment = async (c) => {
    await deleteDoc(doc(db, "devotionals", devotional.id, "comments", c.id));
  };

  const roots = comments.filter((c) => !c.parentId);
  const repliesOf = (id) => comments.filter((c) => c.parentId === id);

  return (
    <div className="bg-sand-50 dark:bg-white/5 rounded-xl p-3 space-y-2.5">
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs font-body font-bold text-teal-900 dark:text-gold-400">
        💬 {open ? t("إخفاء التعليقات", "Hide comments") : t(`التعليقات (${comments.length})`, `Comments (${comments.length})`)}
      </button>

      {open && (
        <div className="space-y-2.5">
          {roots.map((c) => (
            <div key={c.id} className="space-y-1.5">
              <DevotionalCommentItem
                c={c}
                user={user}
                canModerate={canModerate}
                onReact={toggleCommentReaction}
                onReply={() => setReplyTo(c)}
                onDelete={() => deleteComment(c)}
                t={t}
                lang={lang}
              />
              <div className="mr-6 ml-2 space-y-1.5 border-r-2 border-gold-500/30 pr-3">
                {repliesOf(c.id).map((r) => (
                  <DevotionalCommentItem
                    key={r.id}
                    c={r}
                    user={user}
                    canModerate={canModerate}
                    onReact={toggleCommentReaction}
                    onReply={() => setReplyTo(c)}
                    onDelete={() => deleteComment(r)}
                    t={t}
                    lang={lang}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {replyTo && (
        <div className="flex items-center justify-between text-[11px] bg-gold-500/15 px-2.5 py-1 rounded-lg">
          <span>↩️ {t(`رد على ${replyTo.authorName}`, `Replying to ${replyTo.authorName}`)}</span>
          <button type="button" onClick={() => setReplyTo(null)} className="text-bad font-bold">✕</button>
        </div>
      )}

      <form onSubmit={sendComment} className="flex gap-2 items-center">
        <MentionInput
          value={text}
          onChange={setText}
          placeholder={replyTo ? t("اكتب ردك... (@ للمنشن)", "Write a reply... (@ to mention)") : t("اكتب تعليقك أو @all أو #هاشتاج...", "Write a comment, @all, or #hashtag...")}
          className="field-input text-xs py-1.5"
        />
        <button className="bg-teal-900 text-sand-50 px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0">
          {t("إرسال", "Send")}
        </button>
      </form>
    </div>
  );
}

function DevotionalCommentItem({ c, user, canModerate, onReact, onReply, onDelete, t, lang }) {
  const canDel = c.authorId === user?.uid || canModerate;
  return (
    <div className="bg-white dark:bg-[#1E1417] rounded-xl p-2.5 text-xs space-y-1.5 border border-ink/5 dark:border-white/10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {c.authorPhoto ? (
            <img src={c.authorPhoto} alt="" className="w-6 h-6 rounded-full object-cover border border-gold-500 shrink-0" />
          ) : (
            <div className="w-6 h-6 rounded-full bg-teal-900/10 text-teal-900 dark:text-gold-400 flex items-center justify-center font-bold text-[10px] shrink-0">
              {c.authorName?.[0] || "؟"}
            </div>
          )}
          <div className="truncate">
            <span className="font-bold text-teal-950 dark:text-gold-400">
              {c.authorName}
              {c.replyToName && <span className="opacity-55 font-normal"> ↩ {c.replyToName}</span>}
            </span>
            {c.authorTeam && <span className="opacity-50 text-[10px] mr-1"> · {c.authorTeam}</span>}
          </div>
        </div>
        {canDel && (
          <button type="button" onClick={onDelete} className="text-bad text-[10px] font-bold shrink-0">
            {t("حذف", "Del")}
          </button>
        )}
      </div>
      <p className="leading-5 whitespace-pre-wrap"><MentionText text={c.text} /></p>
      <div className="flex flex-wrap items-center gap-2">
        <ReactionBar
          reactions={c.reactions}
          reactionNames={c.reactionNames}
          emojis={["❤️", "🙏", "👍"]}
          currentUserId={user?.uid}
          onToggle={(em) => onReact(c, em)}
          compact
        />
        <button type="button" onClick={onReply} className="text-[11px] font-bold text-teal-900 dark:text-gold-400 hover:underline px-1">
          ↩ {t("رد", "Reply")}
        </button>
      </div>
    </div>
  );
}
