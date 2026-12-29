import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { sendAppNotification } from "../lib/notifications";
import { formatArabicDate } from "../lib/constants";

const PRAYER_CATEGORIES = [
  { id: "general", ar: "🙏 عام", en: "🙏 General" },
  { id: "ministry", ar: "⚽ الخدمة", en: "⚽ Ministry" },
  { id: "healing", ar: "💚 شفاء", en: "💚 Healing" },
  { id: "study", ar: "📚 دراسة / شغل", en: "📚 Study / Work" },
  { id: "family", ar: "🏠 أسرة", en: "🏠 Family" },
  { id: "thanks", ar: "✨ شكر واستجابة", en: "✨ Thanksgiving" },
];

export default function PrayerWall({ embedded = false }) {
  const { user, profile, isSuperAdmin } = useAuth();
  const { t, lang } = useSettings();
  const [items, setItems] = useState([]);
  const [filterCat, setFilterCat] = useState("all");
  const [text, setText] = useState("");
  const [category, setCategory] = useState("general");
  const [anonymous, setAnonymous] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const q = query(collection(db, "prayerRequests"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, []);

  const submitPrayer = async (e) => {
    e.preventDefault();
    if (!text.trim() || !user) return;
    setSaving(true);
    try {
      await addDoc(collection(db, "prayerRequests"), {
        text: text.trim(),
        category,
        anonymous,
        authorId: user.uid,
        authorName: anonymous ? "" : (profile?.name || user.displayName || "عضو"),
        authorPhoto: anonymous ? "" : (profile?.photoURL || ""),
        teamName: anonymous ? "" : (profile?.teamName || ""),
        prayedBy: [],
        answered: false,
        createdAt: serverTimestamp(),
      });
      await sendAppNotification({
        title: anonymous ? "🙏 طلبة صلاة سرية جديدة" : `🙏 طلبة صلاة من ${profile?.name || "عضو"}`,
        body: text.trim().slice(0, 95),
        targetTeamId: "all",
        targetTeamName: "كل الفرق",
        type: "prayer",
        link: "/prayers",
        createdBy: anonymous ? "طلبة صلاة" : (profile?.name || ""),
      });
      setText("");
      setAnonymous(false);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleAnswered = async (it) => {
    await updateDoc(doc(db, "prayerRequests", it.id), { answered: !it.answered }).catch(() => {});
  };

  const removeItem = async (it) => {
    if (!confirm(t("متأكد من حذف طلبة الصلاة دي؟", "Delete this prayer request?"))) return;
    await deleteDoc(doc(db, "prayerRequests", it.id));
  };

  const filtered = filterCat === "all"
    ? items
    : filterCat === "answered"
      ? items.filter((it) => it.answered)
      : items.filter((it) => it.category === filterCat);

  const catLabel = (id) => {
    const found = PRAYER_CATEGORIES.find((c) => c.id === id);
    return found ? (lang === "ar" ? found.ar : found.en) : id;
  };

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 shadow-md">
        <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
          🙏 {t("حائط طلبات الصلاة", "Prayer Wall")}
        </h2>
        <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
          {t("«احملوا بعضكم أثقال بعض» — شارك طلبة صلاتك باسمك أو بسرية تامة، والكل هيصليلك.", "Share your prayer request publicly or anonymously — let the team pray for you.")}
        </p>
      </div>

      <form onSubmit={submitPrayer} className="card p-5 space-y-3">
        <textarea
          rows={3}
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("اكتب طلبة صلاتك أو شكر للرب...", "Write your prayer request or thanksgiving...")}
          className="field-input resize-none"
        />
        <div className="flex flex-wrap gap-1.5">
          {PRAYER_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-3 py-1 rounded-full text-xs font-body font-bold border transition ${
                category === c.id
                  ? "bg-teal-900 text-sand-50 border-teal-900"
                  : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"
              }`}
            >
              {lang === "ar" ? c.ar : c.en}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs font-body font-bold cursor-pointer select-none">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
              className="accent-teal-900 w-4 h-4"
            />
            🔒 {t("إرسال بدون اسم (سرية)", "Post anonymously")}
          </label>
          <button
            disabled={saving}
            className="bg-gold-500 hover:bg-gold-600 text-teal-950 px-5 py-2 rounded-xl text-xs font-body font-bold shadow disabled:opacity-50"
          >
            {saving ? t("جاري النشر...", "Posting...") : t("🙏 نشر طلبة الصلاة", "🙏 Post Request")}
          </button>
        </div>
      </form>

      <div className="flex flex-wrap gap-1.5">
        <button onClick={() => setFilterCat("all")} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${filterCat === "all" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>{t("الكل", "All")} ({items.length})</button>
        <button onClick={() => setFilterCat("answered")} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${filterCat === "answered" ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>✨ {t("تمت الاستجابة", "Answered")}</button>
        {PRAYER_CATEGORIES.map((c) => (
          <button key={c.id} onClick={() => setFilterCat(c.id)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${filterCat === c.id ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
            {lang === "ar" ? c.ar : c.en}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm opacity-50 font-body">
          {t("لا توجد طلبات صلاة في هذا القسم حالياً.", "No prayer requests here yet.")}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((it) => {
            const isOwner = it.authorId === user?.uid;
            const canDelete = isOwner || isSuperAdmin;
            return (
              <article key={it.id} className={`card p-5 space-y-3 border-r-4 ${it.answered ? "border-r-good" : "border-r-teal-900 dark:border-r-gold-500"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {!it.anonymous && it.authorPhoto ? (
                      <img src={it.authorPhoto} alt="" className="w-9 h-9 rounded-full object-cover border border-gold-500 shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-teal-900/10 text-teal-900 dark:text-gold-400 flex items-center justify-center text-sm shrink-0">
                        {it.anonymous ? "🔒" : (it.authorName?.[0] || "؟")}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-xs sm:text-sm truncate">
                        {it.anonymous ? t("طلبة صلاة سرية", "Anonymous Request") : it.authorName}
                      </p>
                      <p className="text-[10px] opacity-55">
                        {!it.anonymous && it.teamName ? `${it.teamName} · ` : ""}{formatArabicDate(it.createdAt, lang)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-sand-100 dark:bg-white/10 font-bold">
                      {catLabel(it.category)}
                    </span>
                    {it.answered && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-good/15 text-good font-bold">
                        ✨ {t("الرب استجاب", "Answered")}
                      </span>
                    )}
                  </div>
                </div>

                <p className="font-body text-sm leading-7 whitespace-pre-wrap">{it.text}</p>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {(isOwner || isSuperAdmin) && (
                    <button onClick={() => toggleAnswered(it)} className="text-[11px] font-bold text-good hover:underline">
                      {it.answered ? t("إلغاء الاستجابة", "Reopen") : `✨ ${t("استجاب!", "Answered!")}`}
                    </button>
                  )}
                  {canDelete && (
                    <button onClick={() => removeItem(it)} className="text-[11px] font-bold text-bad hover:underline">
                      {t("حذف الطلبة", "Delete")}
                    </button>
                  )}
                </div>

                {/* الصلوات المكتوبة بأيدي الأعضاء (اسم وصورة اللي صلى ظاهرة دائماً) */}
                <WrittenPrayers
                  request={it}
                  user={user}
                  profile={profile}
                  isSuperAdmin={isSuperAdmin}
                  t={t}
                  lang={lang}
                />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );

  if (embedded) return content;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("طلبات الصلاة — خدمة الرياضة بمصر", "Prayer Wall — Egypt Sports Coalition")} />
      <main className="max-w-5xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}

/**
 * قسم الصلوات المكتوبة بأيدي الأعضاء تحت كل طلبة صلاة
 * (الطلبة تفضل سرية لو صاحبها اختار كده، واللي بيصلي اسمه وصورته وصلاته ظاهرين)
 */
function WrittenPrayers({ request, user, profile, isSuperAdmin, t, lang }) {
  const [prayers, setPrayers] = useState([]);
  const [open, setOpen] = useState(false);
  const [prayerText, setPrayerText] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const q = query(collection(db, "prayerRequests", request.id, "prayers"), orderBy("createdAt", "asc"));
    return onSnapshot(q, (snap) => setPrayers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [request.id]);

  const sendPrayer = async (e) => {
    e.preventDefault();
    if (!prayerText.trim() || !user) return;
    setSending(true);
    try {
      await addDoc(collection(db, "prayerRequests", request.id, "prayers"), {
        text: prayerText.trim(),
        authorId: user.uid,
        authorName: profile?.name || user.displayName || "عضو",
        authorPhoto: profile?.photoURL || "",
        authorTeam: profile?.teamName || "",
        createdAt: serverTimestamp(),
      });

      // إشعار تشجيعي خاص لصاحب الطلبة (حتى لو طلبته سرية، هويته تظل مخفية)
      if (request.authorId && request.authorId !== user.uid) {
        await sendAppNotification({
          title: `🙏 ${profile?.name || "عضو"} كتبلك صلاة من قلبه!`,
          body: prayerText.trim().slice(0, 100),
          targetUserId: request.authorId,
          type: "prayer",
          link: "/prayers",
          createdBy: profile?.name || "",
        });
      }

      setPrayerText("");
      setOpen(true);
    } catch (err) {
      alert(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-sand-50 dark:bg-white/5 rounded-xl p-3 space-y-2.5 border border-ink/5 dark:border-white/10">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="text-xs font-body font-bold text-teal-900 dark:text-gold-400"
      >
        🙏 {open
          ? t(`إخفاء الصلوات (${prayers.length})`, `Hide prayers (${prayers.length})`)
          : t(`الصلوات المكتوبة (${prayers.length})`, `Written prayers (${prayers.length})`)}
      </button>

      {open && (
        <div className="space-y-2">
          {prayers.map((p) => {
            const canDel = p.authorId === user?.uid || isSuperAdmin;
            return (
              <div key={p.id} className="bg-white dark:bg-[#1E1417] rounded-xl p-2.5 text-xs space-y-1.5 border border-gold-500/20">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {p.authorPhoto ? (
                      <img src={p.authorPhoto} alt="" className="w-6 h-6 rounded-full object-cover border border-gold-500 shrink-0" />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-teal-900/10 text-teal-900 dark:text-gold-400 flex items-center justify-center font-bold text-[10px] shrink-0">
                        {p.authorName?.[0] || "؟"}
                      </div>
                    )}
                    <div className="truncate">
                      <span className="font-bold text-teal-950 dark:text-gold-400">{p.authorName}</span>
                      {p.authorTeam && <span className="opacity-55 text-[10px] mr-1"> · {p.authorTeam}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[9px] opacity-45">{formatArabicDate(p.createdAt, lang)}</span>
                    {canDel && (
                      <button
                        type="button"
                        onClick={() => deleteDoc(doc(db, "prayerRequests", request.id, "prayers", p.id))}
                        className="text-bad text-[10px] font-bold"
                      >
                        {t("حذف", "Del")}
                      </button>
                    )}
                  </div>
                </div>
                <p className="font-body leading-6 whitespace-pre-wrap">{p.text}</p>
              </div>
            );
          })}
          {prayers.length === 0 && (
            <p className="text-[11px] opacity-50">{t("كن أول من يكتب صلاة من أجل هذه الطلبة 🙏", "Be the first to write a prayer 🙏")}</p>
          )}
        </div>
      )}

      <form onSubmit={sendPrayer} className="space-y-2">
        <textarea
          rows={2}
          value={prayerText}
          onChange={(e) => setPrayerText(e.target.value)}
          placeholder={t("اكتب صلاتك بكلماتك من أجل هذه الطلبة... (سيظهر اسمك وصورتك)", "Write a prayer in your own words... (your name & photo will appear)")}
          className="field-input text-xs resize-none"
        />
        <button
          disabled={sending || !prayerText.trim()}
          className="bg-gold-500 hover:bg-gold-600 disabled:opacity-50 text-teal-950 px-4 py-1.5 rounded-xl text-xs font-body font-bold shadow-sm"
        >
          {sending ? t("جاري الإرسال...", "Sending...") : `🙏 ${t("إرسال الصلاة", "Send Prayer")}`}
        </button>
      </form>
    </div>
  );
}
