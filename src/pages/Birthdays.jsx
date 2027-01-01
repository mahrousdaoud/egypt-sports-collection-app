import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  FieldPath,
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import ReactionBar from "../components/ReactionBar";
import MentionInput from "../components/MentionInput";
import MentionText from "../components/MentionText";
import { hasAllMention, notifyMentions } from "../lib/mentions";
import { sendAppNotification } from "../lib/notifications";
import { MONTHS_AR, MONTHS_EN, formatArabicDate } from "../lib/constants";
import { canvasToJpeg, loadImageFromFile } from "../lib/fileUtils";
import { getCachedPublicMembers, subscribePublicMembers } from "../lib/publicMembersStore";

const POST_EMOJIS = ["🎂", "🎉", "🥳", "❤️", "🙏", "🔥", "👏", "🎈"];
const COMMENT_EMOJIS = ["❤️", "🎉", "🎂", "🙏", "👏", "🔥"];
const MAX_INLINE_TOTAL_CHARS = 780000; // يبقى بأمان تحت حد 1MB في Firestore

async function compressPhotoForPost(file) {
  const { img, cleanup } = await loadImageFromFile(file);
  try {
    let { width, height } = img;
    const maxDim = 780;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, width, height);
    const { dataUrl } = await canvasToJpeg(canvas, 0.65, 230000);
    return dataUrl;
  } finally {
    cleanup();
  }
}

export default function Birthdays({ embedded = false }) {
  const { user, profile, isBirthdayAdmin, isSuperAdmin } = useAuth();
  const { t, lang } = useSettings();
  const [searchParams] = useSearchParams();
  const highlightId = searchParams.get("id") || "";

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();
  const monthNames = lang === "ar" ? MONTHS_AR : MONTHS_EN;

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [allBirthdays, setAllBirthdays] = useState([]);
  const [posts, setPosts] = useState([]);
  const [myGreetings, setMyGreetings] = useState([]);
  const [publicMembers, setPublicMembers] = useState(() => getCachedPublicMembers());

  // نافذة إضافة / تعديل بوست عيد ميلاد (لأدمن أعياد الميلاد والأدمن العام فقط)
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [formTitle, setFormTitle] = useState("");
  const [formBody, setFormBody] = useState("");
  const [formImages, setFormImages] = useState([]); // Array of dataUrl or external URL
  const [extUrlInput, setExtUrlInput] = useState("");
  const [taggedMembers, setTaggedMembers] = useState([]); // [{ userId, name, photoURL, teamName }]
  const [saving, setSaving] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  // نافذة التهنئة الخاصة (برايفت)
  const [wishTarget, setWishTarget] = useState(null);
  const [wishMessage, setWishMessage] = useState("");
  const [sendingWish, setSendingWish] = useState(false);

  // تكبير الصور
  const [lightboxImg, setLightboxImg] = useState("");

  const canManage = isBirthdayAdmin || isSuperAdmin;

  useEffect(() => subscribePublicMembers(setPublicMembers), []);

  useEffect(() => {
    const u1 = onSnapshot(collection(db, "publicBirthdays"), (snap) => {
      setAllBirthdays(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const u2 = onSnapshot(query(collection(db, "birthdayPosts"), orderBy("createdAt", "desc")), (snap) => {
      setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => { u1(); u2(); };
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    return onSnapshot(
      query(collection(db, "birthdayGreetings"), where("toUserId", "==", user.uid)),
      (snap) => {
        setMyGreetings(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        );
      }
    );
  }, [user?.uid]);

  // التمرير التلقائي عند فتح إشعار بوست عيد ميلاد محدد
  useEffect(() => {
    if (!highlightId || !posts.length) return;
    const el = document.getElementById(`birthday-post-${highlightId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightId, posts.length]);

  const monthCounts = useMemo(() => {
    const counts = {};
    allBirthdays.forEach((b) => {
      const m = Number(b.birthMonth);
      if (m >= 1 && m <= 12) counts[m] = (counts[m] || 0) + 1;
    });
    return counts;
  }, [allBirthdays]);

  // قائمة أعياد ميلاد الشهر المختار (داينامك بالكامل — اليوم أولاً ثم القادمين ثم السابقين)
  const monthBirthdays = useMemo(() => {
    return allBirthdays
      .filter((b) => Number(b.birthMonth) === Number(selectedMonth))
      .sort((a, b) => {
        const dayA = Number(a.birthDay || 0);
        const dayB = Number(b.birthDay || 0);
        if (selectedMonth === currentMonth) {
          const isTodayA = dayA === currentDay;
          const isTodayB = dayB === currentDay;
          if (isTodayA && !isTodayB) return -1;
          if (!isTodayA && isTodayB) return 1;
          const futureA = dayA > currentDay;
          const futureB = dayB > currentDay;
          if (futureA && !futureB) return -1;
          if (!futureA && futureB) return 1;
        }
        return dayA - dayB;
      });
  }, [allBirthdays, selectedMonth, currentMonth, currentDay]);

  const todayBirthdays = useMemo(
    () => allBirthdays.filter((b) => Number(b.birthMonth) === currentMonth && Number(b.birthDay) === currentDay),
    [allBirthdays, currentMonth, currentDay]
  );

  const openCreate = (preTag = null) => {
    setEditing(null);
    setFormTitle(
      preTag
        ? t(`🎉 كل سنة وإنت طيب يا ${preTag.name?.split(" ")[0]}!`, `🎉 Happy Birthday ${preTag.name?.split(" ")[0]}!`)
        : ""
    );
    setFormBody(
      preTag
        ? t(`كل سنة وإنت طيب يا @${preTag.name} 🎂🎉 سنة جديدة مليانة فرح وبركة ونجاح! @all شاركونا التهنئة 🥳`, `Happy Birthday @${preTag.name} 🎂🎉 Wishing you a blessed year! @all join us in wishing them! 🥳`)
        : ""
    );
    setFormImages([]);
    setExtUrlInput("");
    setTaggedMembers(preTag ? [{ userId: preTag.userId || preTag.id, name: preTag.name, photoURL: preTag.photoURL || "", teamName: preTag.teamName || "" }] : []);
    setShowForm(true);
  };

  const openEdit = (post) => {
    setEditing(post);
    setFormTitle(post.title || "");
    setFormBody(post.body || "");
    setFormImages(Array.isArray(post.images) ? post.images : post.imageUrl ? [post.imageUrl] : []);
    setExtUrlInput("");
    setTaggedMembers(Array.isArray(post.taggedMembers) ? post.taggedMembers : []);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setFormTitle("");
    setFormBody("");
    setFormImages([]);
    setExtUrlInput("");
    setTaggedMembers([]);
  };

  const handlePickPhotos = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setUploadingPhotos(true);
    try {
      const next = [...formImages];
      let currentInlineChars = next.filter((u) => u.startsWith("data:")).reduce((acc, u) => acc + u.length, 0);
      let skipped = 0;

      for (const f of files) {
        const isImage = (f.type || "").startsWith("image/") || /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(f.name || "");
        if (!isImage) continue;
        const compressed = await compressPhotoForPost(f);
        if (currentInlineChars + compressed.length > MAX_INLINE_TOTAL_CHARS) {
          skipped += 1;
          continue;
        }
        currentInlineChars += compressed.length;
        next.push(compressed);
      }

      setFormImages(next);
      if (skipped > 0) {
        alert(
          t(
            `تم إضافة الصور التي تسمح بها مساحة البوست، وتخطّي ${skipped} صورة إضافية (الخطة المجانية حدها ~780KB للبوست الواحد). تقدر تنزل باقي الصور في بوست تاني أو تضيف روابط خارجية.`,
            `Added photos within Firestore free limit (~780KB/post). ${skipped} photo(s) were skipped — post them in a second card or add image URLs.`
          )
        );
      }
    } catch (err) {
      alert(t("تعذر قراءة الصورة: ", "Failed to read image: ") + err.message);
    } finally {
      setUploadingPhotos(false);
    }
  };

  const addExternalUrl = () => {
    const url = extUrlInput.trim();
    if (!url) return;
    setFormImages((prev) => (prev.includes(url) ? prev : [...prev, url]));
    setExtUrlInput("");
  };

  const toggleTagMember = (m) => {
    const uid = m.userId || m.id;
    setTaggedMembers((prev) => {
      const exists = prev.some((x) => x.userId === uid);
      if (exists) return prev.filter((x) => x.userId !== uid);
      return [...prev, { userId: uid, name: m.name, photoURL: m.photoURL || "", teamName: m.teamName || "" }];
    });
  };

  const publishPost = async (e) => {
    e.preventDefault();
    if (!formBody.trim() && !formTitle.trim() && formImages.length === 0) return;
    setSaving(true);
    try {
      const titleText = formTitle.trim();
      const bodyText = formBody.trim();
      const combined = `${titleText} ${bodyText}`;

      if (editing) {
        const prevCombined = `${editing.title || ""} ${editing.body || ""}`;
        await updateDoc(doc(db, "birthdayPosts", editing.id), {
          title: titleText,
          body: bodyText,
          images: formImages,
          taggedMembers,
          updatedAt: serverTimestamp(),
          updatedBy: profile?.name || "",
        });
        if (combined !== prevCombined && (combined.includes("@") || combined.includes("#"))) {
          const addedAll = hasAllMention(combined) && !hasAllMention(prevCombined);
          const onlyNewWords = combined
            .split(/\s+/)
            .filter((w) => !prevCombined.includes(w))
            .join(" ");
          if (addedAll || onlyNewWords) {
            await notifyMentions({
              text: addedAll ? combined : onlyNewWords,
              authorId: user?.uid || "",
              authorName: profile?.name || "أعياد الميلاد",
              contextTitle: `🎂 ${titleText || t("تهنئة عيد ميلاد", "Birthday Post")}`,
              link: `/birthdays?id=${editing.id}`,
              skipAll: !addedAll,
            });
          }
        }
        closeForm();
        return;
      }

      const refDoc = await addDoc(collection(db, "birthdayPosts"), {
        title: titleText,
        body: bodyText,
        images: formImages,
        taggedMembers,
        authorId: user?.uid || "",
        authorName: profile?.name || "",
        authorPhoto: profile?.photoURL || "",
        authorTeam: profile?.teamName || "",
        reactions: {},
        reactionNames: {},
        commentsCount: 0,
        createdAt: serverTimestamp(),
      });

      const postLink = `/birthdays?id=${refDoc.id}`;
      const mentionsAll = hasAllMention(combined);
      await sendAppNotification({
        title: mentionsAll
          ? `📣 @all — 🎂 ${titleText || "تهنئة عيد ميلاد جديدة!"}`
          : `🎂 ${titleText || "تهنئة عيد ميلاد جديدة!"}`,
        body: bodyText.slice(0, 110) || "ادخل هنّئ صاحب العيد واتفاعل مع الصور 🎉",
        targetTeamId: "all",
        targetTeamName: "كل الفرق",
        type: mentionsAll ? "mention" : "birthday",
        link: postLink,
        createdBy: profile?.name || "فريق أعياد الميلاد",
      });

      if (combined.includes("@") || combined.includes("#")) {
        await notifyMentions({
          text: combined,
          authorId: user?.uid || "",
          authorName: profile?.name || "فريق أعياد الميلاد",
          contextTitle: `🎂 ${titleText || "أعياد الميلاد"}`,
          link: postLink,
          skipAll: true,
        });
      }

      closeForm();
    } catch (err) {
      alert(t("حصل خطأ أثناء النشر: ", "Failed to publish: ") + err.message);
    } finally {
      setSaving(false);
    }
  };

  const removePost = async (post) => {
    if (!confirm(t("متأكد إنك عايز تحذف البوست ده؟", "Delete this birthday post?"))) return;
    await deleteDoc(doc(db, "birthdayPosts", post.id)).catch((err) => alert(err.message));
  };

  const togglePostReaction = async (post, emoji) => {
    if (!user?.uid) return;
    const arr = Array.isArray(post.reactions?.[emoji]) ? post.reactions[emoji] : [];
    const active = arr.includes(user.uid);
    const meta = {
      name: profile?.name || user.displayName || t("عضو في الخدمة", "Member"),
      photoURL: profile?.photoURL || user.photoURL || "",
      teamName: profile?.teamName || "",
    };
    await updateDoc(
      doc(db, "birthdayPosts", post.id),
      new FieldPath("reactions", emoji),
      active ? arrayRemove(user.uid) : arrayUnion(user.uid),
      new FieldPath("reactionNames", user.uid),
      meta
    ).catch((err) => alert(err.message));
  };

  const sendPrivateWish = async (e) => {
    e.preventDefault();
    if (!wishTarget || !wishMessage.trim()) return;
    setSendingWish(true);
    try {
      const targetUid = wishTarget.userId || wishTarget.id;
      await addDoc(collection(db, "birthdayGreetings"), {
        toUserId: targetUid,
        toName: wishTarget.name,
        fromUserId: user.uid,
        fromName: profile?.name || "",
        fromTeamName: profile?.teamName || "",
        message: wishMessage.trim(),
        year: new Date().getFullYear(),
        createdAt: Timestamp.now(),
      });
      await sendAppNotification({
        title: `🎁 تهنئة عيد ميلاد خاصة من ${profile?.name || "صديق"}`,
        body: wishMessage.trim().slice(0, 100),
        targetUserId: targetUid,
        type: "birthday",
        link: "/birthdays",
        createdBy: profile?.name || "",
      }).catch(() => {});
      setWishTarget(null);
      setWishMessage("");
      alert(t("تم إرسال التهنئة الخاصة بنجاح 🎉", "Private birthday wish sent 🎉"));
    } catch (err) {
      alert(err.message);
    } finally {
      setSendingWish(false);
    }
  };

  const content = (
    <div className="space-y-5">
      {/* الهيدر */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-teal-950 dark:text-gold-400">
            🎂 {t("أعياد الميلاد والتهاني", "Birthdays & Celebrations")}
          </h1>
          <p className="font-body text-xs sm:text-sm opacity-70 mt-0.5">
            {t(
              "كل أعياد ميلاد الشهر تتحدث تلقائياً لكل الأعضاء المسجلين · صور وتهاني ومنشن وكومنتات ورياكتات مفتوحة للجميع!",
              "Live monthly birthdays list for all members — with photos, mentions, comments, and unlimited reactions!"
            )}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => openCreate(null)}
            className="bg-gold-500 hover:bg-gold-600 text-teal-950 px-4 py-2.5 rounded-xl font-body font-bold text-xs sm:text-sm shadow whitespace-nowrap"
          >
            + {t("نشر تهنئة / صور عيد ميلاد", "New Birthday Post")}
          </button>
        )}
      </div>

      {/* أعياد ميلاد النهاردة (لو موجودة) */}
      {todayBirthdays.length > 0 && (
        <section className="bg-gradient-to-l from-gold-500/25 via-gold-400/20 to-teal-900/10 border-2 border-gold-500 rounded-xl2 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-extrabold text-base sm:text-lg text-teal-950 dark:text-gold-400">
              🎉🥳 {t(`عيد ميلاد النهاردة (${todayBirthdays.length})`, `Birthdays Today (${todayBirthdays.length})`)}
            </h2>
            <span className="text-xs font-body font-bold bg-gold-500 text-teal-950 px-2.5 py-0.5 rounded-full">
              {currentDay} {monthNames[currentMonth - 1]}
            </span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {todayBirthdays.map((b) => {
              const uid = b.userId || b.id;
              return (
                <div key={uid} className="bg-white dark:bg-[#1E1417] rounded-xl p-3 flex items-center justify-between gap-2 border border-gold-500/50 shadow-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {b.photoURL ? (
                      <img src={b.photoURL} alt="" className="w-11 h-11 rounded-full object-cover border-2 border-gold-500 shrink-0" />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-bold shrink-0">{b.name?.[0] || "؟"}</div>
                    )}
                    <div className="min-w-0">
                      <p className="font-body font-bold text-xs sm:text-sm truncate">{b.name}</p>
                      <p className="text-[11px] opacity-60 truncate">{t("فريق", "Team")} {b.teamName || "—"}</p>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    {uid !== user?.uid && (
                      <button
                        type="button"
                        onClick={() => {
                          setWishTarget(b);
                          setWishMessage(t(`كل سنة وإنت طيب يا ${b.name?.split(" ")[0]}! 🎉🎂`, `Happy Birthday ${b.name?.split(" ")[0]}! 🎉🎂`));
                        }}
                        className="bg-gold-500 text-teal-950 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap"
                      >
                        🎁 {t("برايفت", "Wish")}
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openCreate(b)}
                        className="bg-teal-900 text-sand-50 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap"
                      >
                        📸 {t("بوست", "Post")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* صندوق تهاني عيد ميلادي الخاصة */}
      {myGreetings.length > 0 && (
        <section className="card p-4 sm:p-5 border border-gold-500/40 space-y-2.5">
          <h2 className="font-display font-bold text-sm sm:text-base text-teal-950 dark:text-gold-400">
            💌 {t(`تهاني عيد ميلادك الخاصة (${myGreetings.length})`, `Your Private Birthday Wishes (${myGreetings.length})`)}
          </h2>
          <p className="text-[11px] font-body opacity-60">{t("تظهر لك أنت والمرسل فقط في سرية تامة.", "Only you and the sender can see these.")}</p>
          <div className="grid sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
            {myGreetings.map((g) => (
              <div key={g.id} className="bg-gold-500/10 rounded-xl p-3 text-xs font-body space-y-1">
                <p className="font-bold text-teal-950 dark:text-gold-400">
                  {g.fromName} {g.fromTeamName ? `· ${g.fromTeamName}` : ""}
                </p>
                <p className="leading-5">{g.message}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* قائمة أعياد ميلاد الشهر (داينامك مستمرة لكل الشهور) */}
      <section className="card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-teal-950 dark:text-gold-400">
              📅 {t(`أعياد ميلاد شهر ${monthNames[selectedMonth - 1]} (${monthBirthdays.length})`, `${monthNames[selectedMonth - 1]} Birthdays (${monthBirthdays.length})`)}
            </h2>
            <p className="text-[11px] font-body opacity-60">
              {t("تتحدث تلقائياً بأي شخص يسجّل أو يغيّر تاريخ ميلاده في التطبيق.", "Updates automatically whenever members register or edit their birthdays.")}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => (m === 1 ? 12 : m - 1))}
              className="px-2.5 py-1.5 rounded-lg bg-sand-50 dark:bg-white/5 border border-ink/10 dark:border-white/10 text-xs font-bold"
            >
              {lang === "ar" ? "▶" : "◀"}
            </button>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="field-input w-auto py-1.5 text-xs font-bold"
            >
              {monthNames.map((mn, idx) => (
                <option key={mn} value={idx + 1}>
                  {mn} ({monthCounts[idx + 1] || 0})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => (m === 12 ? 1 : m + 1))}
              className="px-2.5 py-1.5 rounded-lg bg-sand-50 dark:bg-white/5 border border-ink/10 dark:border-white/10 text-xs font-bold"
            >
              {lang === "ar" ? "◀" : "▶"}
            </button>
            {selectedMonth !== currentMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonth)}
                className="px-2.5 py-1.5 rounded-lg bg-teal-900 text-sand-50 text-[11px] font-bold"
              >
                {t("الشهر الحالي", "Now")}
              </button>
            )}
          </div>
        </div>

        {monthBirthdays.length === 0 ? (
          <p className="text-sm font-body opacity-45 text-center py-6 bg-sand-50 dark:bg-white/5 rounded-xl">
            {t("لا توجد أعياد ميلاد مسجلة في هذا الشهر حتى الآن.", "No birthdays recorded in this month yet.")}
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {monthBirthdays.map((b) => {
              const uid = b.userId || b.id;
              const isToday = Number(b.birthMonth) === currentMonth && Number(b.birthDay) === currentDay;
              const isPast = Number(b.birthMonth) === currentMonth && Number(b.birthDay) < currentDay;
              return (
                <div
                  key={uid}
                  className={`rounded-xl p-3 flex items-center justify-between gap-2 border transition ${
                    isToday
                      ? "bg-gold-500/15 border-gold-500 shadow-sm"
                      : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"
                  } ${isPast ? "opacity-75" : ""}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {b.photoURL ? (
                      <img src={b.photoURL} alt="" className="w-10 h-10 rounded-full object-cover border border-gold-500 shrink-0" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-bold text-sm shrink-0">
                        {b.name?.[0] || "؟"}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-body font-bold text-xs truncate">{b.name}</p>
                      <p className="text-[11px] opacity-65 truncate">
                        {isToday ? "🎉 " : "🎂 "}
                        <b>{b.birthDay} {monthNames[Number(b.birthMonth) - 1]}</b>
                        {b.teamName ? ` · ${b.teamName}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {uid !== user?.uid && (
                      <button
                        type="button"
                        onClick={() => {
                          setWishTarget(b);
                          setWishMessage(t(`كل سنة وإنت طيب يا ${b.name?.split(" ")[0]}! 🎉🎂`, `Happy Birthday ${b.name?.split(" ")[0]}! 🎉🎂`));
                        }}
                        title={t("تهنئة خاصة", "Private wish")}
                        className="px-2 py-1 rounded-lg bg-gold-500/25 hover:bg-gold-500/40 text-teal-950 dark:text-gold-400 text-[11px] font-bold"
                      >
                        🎁
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openCreate(b)}
                        title={t("اعمل بوست ومنشنه", "Create post & tag")}
                        className="px-2 py-1 rounded-lg bg-teal-900 text-sand-50 text-[11px] font-bold"
                      >
                        📸
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* بوستات وصور أعياد الميلاد */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base sm:text-lg text-teal-950 dark:text-gold-400">
            📸 {t(`بوستات وصور التهاني (${posts.length})`, `Birthday Posts & Photos (${posts.length})`)}
          </h2>
          {!canManage && (
            <span className="text-[11px] font-body opacity-55">
              {t("النشر متاح لأدمن أعياد الميلاد · والتعليق والمنشن والرياكت متاح للجميع", "Posting by Birthday Admin · Comments, mentions & reactions open to all")}
            </span>
          )}
        </div>

        {posts.length === 0 ? (
          <div className="card p-10 text-center space-y-2">
            <p className="text-4xl">🎈</p>
            <p className="font-body text-sm opacity-60">
              {canManage
                ? t("لسه مفيش بوستات أعياد ميلاد — اضغط الزر فوق ونزّل أول تهنئة بصورها!", "No birthday posts yet — publish the first celebration!")
                : t("لسه مفيش بوستات منشورة — أول ما أدمن أعياد الميلاد ينزل صور وتهاني هتظهرلك هنا فوراً.", "No birthday posts yet. They'll appear here as soon as the Birthday Admin publishes.")}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => {
              const images = Array.isArray(post.images) ? post.images : post.imageUrl ? [post.imageUrl] : [];
              const isHighlighted = highlightId && highlightId === post.id;
              return (
                <article
                  key={post.id}
                  id={`birthday-post-${post.id}`}
                  className={`card p-4 sm:p-5 space-y-3 transition ${isHighlighted ? "ring-2 ring-gold-500 shadow-lg" : ""}`}
                >
                  {/* رأس البوست */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {post.authorPhoto || publicMembers?.[post.authorId]?.photoURL ? (
                        <img
                          src={post.authorPhoto || publicMembers?.[post.authorId]?.photoURL}
                          alt=""
                          className="w-10 h-10 rounded-full object-cover border border-gold-500 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-bold text-sm shrink-0">
                          {(post.authorName || publicMembers?.[post.authorId]?.name || "؟")[0]}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-body font-bold text-xs sm:text-sm truncate">
                          {post.authorName || publicMembers?.[post.authorId]?.name || t("أدمن أعياد الميلاد", "Birthday Admin")}
                        </p>
                        <p className="text-[11px] opacity-55">
                          {formatArabicDate(post.createdAt, lang)}
                          {post.updatedAt ? ` · ${t("(تم التعديل)", "(edited)")}` : ""}
                        </p>
                      </div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEdit(post)}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-sand-100 dark:bg-white/10 hover:opacity-80"
                        >
                          ✏️ {t("تعديل", "Edit")}
                        </button>
                        <button
                          type="button"
                          onClick={() => removePost(post)}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-bad/10 text-bad hover:bg-bad/20"
                        >
                          🗑️
                        </button>
                      </div>
                    )}
                  </div>

                  {/* الأشخاص المحتفى بهم (تاج) */}
                  {Array.isArray(post.taggedMembers) && post.taggedMembers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {post.taggedMembers.map((tm) => (
                        <span
                          key={tm.userId}
                          className="inline-flex items-center gap-1.5 bg-gold-500/20 text-teal-950 dark:text-gold-400 px-2.5 py-1 rounded-full text-xs font-bold border border-gold-500/40"
                        >
                          {tm.photoURL && <img src={tm.photoURL} alt="" className="w-4 h-4 rounded-full object-cover" />}
                          🎂 {tm.name}
                        </span>
                      ))}
                    </div>
                  )}

                  {post.title && (
                    <h3 className="font-display font-extrabold text-base sm:text-lg text-teal-950 dark:text-gold-400">
                      {post.title}
                    </h3>
                  )}

                  {post.body && (
                    <div className="font-body text-sm leading-7 whitespace-pre-wrap">
                      <MentionText text={post.body} />
                    </div>
                  )}

                  {/* معرض صور البوست */}
                  {images.length > 0 && (
                    <div className={`grid gap-2 ${images.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                      {images.map((src, i) => (
                        <button
                          key={`${post.id}_img_${i}`}
                          type="button"
                          onClick={() => setLightboxImg(src)}
                          className="overflow-hidden rounded-xl border border-ink/10 dark:border-white/10 bg-black/5 hover:opacity-95 transition"
                        >
                          <img
                            src={src}
                            alt=""
                            className={`w-full object-cover ${images.length === 1 ? "max-h-[28rem]" : "h-48 sm:h-60"}`}
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* رياكتات مفتوحة بدون قيود + إظهار أسماء وصور كل المتفاعلين */}
                  <div className="pt-2 border-t border-ink/10 dark:border-white/10">
                    <ReactionBar
                      reactions={post.reactions || {}}
                      reactionNames={post.reactionNames || {}}
                      emojis={POST_EMOJIS}
                      allowCustom
                      currentUserId={user?.uid}
                      onToggle={(em) => togglePostReaction(post, em)}
                    />
                  </div>

                  {/* التعليقات العامة + المنشن + الردود + الرياكتات المفتوحة على الكومنتات */}
                  <BirthdayComments post={post} canManage={canManage} publicMembers={publicMembers} />
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* نافذة إضافة / تعديل بوست عيد ميلاد */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={closeForm}>
          <form
            onSubmit={publishPost}
            onClick={(e) => e.stopPropagation()}
            className="card max-w-lg w-full p-5 sm:p-6 max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between border-b border-ink/10 dark:border-white/10 pb-2.5">
              <h3 className="font-display font-bold text-base text-teal-950 dark:text-gold-400">
                {editing ? t("✏️ تعديل بوست عيد الميلاد", "Edit Birthday Post") : t("🎂 نشر تهنئة / صور عيد ميلاد", "New Birthday Post")}
              </h3>
              <button type="button" onClick={closeForm} className="text-lg opacity-70 hover:opacity-100">✕</button>
            </div>

            {/* اختيار أصحاب العيد من الشهر المختار أو اليوم */}
            {monthBirthdays.length > 0 && (
              <div className="space-y-1.5">
                <label className="field-label">{t("اعمل تاج لأصحاب عيد الميلاد (اختياري)", "Tag Birthday Members (optional)")}</label>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {monthBirthdays.map((m) => {
                    const uid = m.userId || m.id;
                    const active = taggedMembers.some((x) => x.userId === uid);
                    return (
                      <button
                        key={uid}
                        type="button"
                        onClick={() => toggleTagMember(m)}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold border transition ${
                          active ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"
                        }`}
                      >
                        {active ? "✓ " : "🎂 "}{m.name} ({m.birthDay}/{m.birthMonth})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="field-label">{t("العنوان (اختياري)", "Title (optional)")}</label>
              <input
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder={t("مثال: كل سنة وإنت طيب يا مينا 🎉", "e.g., Happy Birthday Mina 🎉")}
                className="field-input"
              />
            </div>

            <div>
              <label className="field-label">{t("رسالة التهنئة (تقدر تعمل @all أو @الاسم)", "Message (@all or @name supported)")}</label>
              <MentionInput
                value={formBody}
                onChange={setFormBody}
                multiline
                rows={4}
                placeholder={t("اكتب التهنئة واعمل منشن للناس...", "Write wishes and mention people...")}
              />
            </div>

            {/* رفع صور من الجهاز (متعدد وآمن على الآيفون) أو رابط */}
            <div className="space-y-2">
              <label className="field-label">{t("الصور (اختياري — تقدر ترفع أكتر من صورة)", "Photos (optional — multiple allowed)")}</label>
              <label className="block w-full text-center cursor-pointer border-2 border-dashed border-gold-500/60 bg-gold-500/10 hover:bg-gold-500/20 rounded-xl p-3 text-xs font-body font-bold text-teal-950 dark:text-gold-400">
                {uploadingPhotos ? t("جاري تجهيز وضغط الصور...", "Compressing photos...") : t("📷 اختار صور من الموبايل أو اللاب", "📷 Choose photos from device")}
                <input type="file" accept="image/*" multiple onChange={handlePickPhotos} className="hidden" disabled={uploadingPhotos} />
              </label>

              <div className="flex gap-2">
                <input
                  value={extUrlInput}
                  onChange={(e) => setExtUrlInput(e.target.value)}
                  placeholder={t("أو الصق رابط صورة مباشر https://...", "Or paste direct image URL")}
                  className="field-input text-xs py-1.5 flex-1"
                  dir="ltr"
                />
                <button type="button" onClick={addExternalUrl} className="bg-teal-900 text-sand-50 px-3 py-1.5 rounded-xl text-xs font-bold shrink-0">
                  + {t("إضافة", "Add")}
                </button>
              </div>

              {formImages.length > 0 && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {formImages.map((src, i) => (
                    <div key={`prev_${i}`} className="relative rounded-xl overflow-hidden border border-ink/10">
                      <img src={src} alt="" className="w-full h-24 object-cover" />
                      <button
                        type="button"
                        onClick={() => setFormImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-1 left-1 w-6 h-6 rounded-full bg-black/70 text-white text-xs font-bold"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={saving || uploadingPhotos}
                className="flex-1 bg-gold-500 hover:bg-gold-600 text-teal-950 font-body font-bold py-2.5 rounded-xl text-sm disabled:opacity-50"
              >
                {saving
                  ? t("جاري الحفظ...", "Saving...")
                  : editing
                    ? t("حفظ التعديلات", "Save Changes")
                    : t("نشر للجميع وإرسال إشعار 🎉", "Publish & Notify 🎉")}
              </button>
              <button type="button" onClick={closeForm} className="px-4 py-2.5 rounded-xl bg-sand-100 dark:bg-white/10 text-sm font-bold">
                {t("إلغاء", "Cancel")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* نافذة التهنئة الخاصة */}
      {wishTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setWishTarget(null)}>
          <form onSubmit={sendPrivateWish} onClick={(e) => e.stopPropagation()} className="card max-w-md w-full p-5 space-y-4">
            <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
              🎁 {t(`تهنئة خاصة لـ ${wishTarget.name}`, `Private Wish for ${wishTarget.name}`)}
            </h3>
            <p className="text-xs font-body opacity-65">{t("الرسالة دي هتظهرله هو وبس ومحدش تاني هيشوفها.", "Only the recipient and you can see this message.")}</p>
            <textarea
              required
              rows={3}
              value={wishMessage}
              onChange={(e) => setWishMessage(e.target.value)}
              className="field-input"
            />
            <div className="flex gap-2">
              <button disabled={sendingWish} className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl text-sm font-bold">
                {sendingWish ? "..." : t("إرسال التهنئة", "Send Wish")}
              </button>
              <button type="button" onClick={() => setWishTarget(null)} className="px-4 py-2.5 rounded-xl bg-sand-100 dark:bg-white/10 text-sm font-bold">
                {t("إلغاء", "Cancel")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* تكبير الصورة */}
      {lightboxImg && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4" onClick={() => setLightboxImg("")}>
          <button
            type="button"
            onClick={() => setLightboxImg("")}
            className="absolute top-4 left-4 w-10 h-10 rounded-full bg-white/15 text-white text-xl font-bold"
          >
            ✕
          </button>
          <img src={lightboxImg} alt="" className="max-w-full max-h-[90vh] object-contain rounded-xl" />
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-14">
      <TopBar title={t("أعياد الميلاد — خدمة الرياضة بمصر", "Birthdays — Egypt Sports Coalition")} />
      <div className="max-w-4xl mx-auto px-4 py-6">{content}</div>
    </div>
  );
}

function BirthdayComments({ post, canManage, publicMembers }) {
  const { user, profile } = useAuth();
  const { t, lang } = useSettings();
  const [comments, setComments] = useState([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const q = query(collection(db, "birthdayPosts", post.id, "comments"), orderBy("createdAt", "asc"));
    return onSnapshot(q, (snap) => setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [post.id]);

  const submitComment = async (e) => {
    e.preventDefault();
    if (!text.trim() || !user) return;
    setSending(true);
    try {
      const body = text.trim();
      await addDoc(collection(db, "birthdayPosts", post.id, "comments"), {
        text: body,
        authorId: user.uid,
        authorName: profile?.name || user.displayName || "",
        authorPhoto: profile?.photoURL || user.photoURL || "",
        authorTeam: profile?.teamName || "",
        replyToId: replyTo?.id || null,
        replyToName: replyTo?.authorName || "",
        reactions: {},
        reactionNames: {},
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, "birthdayPosts", post.id), { commentsCount: increment(1) }).catch(() => {});

      const postLink = `/birthdays?id=${post.id}`;
      if (body.includes("@") || body.includes("#")) {
        await notifyMentions({
          text: body,
          authorId: user.uid,
          authorName: profile?.name || "عضو",
          contextTitle: `🎂 تعليق على ${post.title || "أعياد الميلاد"}`,
          link: postLink,
        });
      }
      if (post.authorId && post.authorId !== user.uid && !hasAllMention(body)) {
        await sendAppNotification({
          title: `💬 تعليق جديد من ${profile?.name || "عضو"} على بوست عيد الميلاد`,
          body: body.slice(0, 90),
          targetUserId: post.authorId,
          type: "comment",
          link: postLink,
          createdBy: profile?.name || "",
        }).catch(() => {});
      }

      setText("");
      setReplyTo(null);
    } catch (err) {
      alert(err.message);
    } finally {
      setSending(false);
    }
  };

  const toggleCommentReaction = async (c, emoji) => {
    if (!user?.uid) return;
    const arr = Array.isArray(c.reactions?.[emoji]) ? c.reactions[emoji] : [];
    const active = arr.includes(user.uid);
    const meta = {
      name: profile?.name || user.displayName || t("عضو في الخدمة", "Member"),
      photoURL: profile?.photoURL || user.photoURL || "",
      teamName: profile?.teamName || "",
    };
    await updateDoc(
      doc(db, "birthdayPosts", post.id, "comments", c.id),
      new FieldPath("reactions", emoji),
      active ? arrayRemove(user.uid) : arrayUnion(user.uid),
      new FieldPath("reactionNames", user.uid),
      meta
    ).catch((err) => alert(err.message));
  };

  const deleteComment = async (c) => {
    if (!confirm(t("حذف هذا التعليق؟", "Delete this comment?"))) return;
    await deleteDoc(doc(db, "birthdayPosts", post.id, "comments", c.id)).catch((err) => alert(err.message));
    await updateDoc(doc(db, "birthdayPosts", post.id), { commentsCount: increment(-1) }).catch(() => {});
  };

  return (
    <div className="space-y-3 pt-2 border-t border-ink/5 dark:border-white/5">
      {comments.length > 0 && (
        <ul className="space-y-2">
          {comments.map((c) => {
            const name = c.authorName || publicMembers?.[c.authorId]?.name || t("عضو في الخدمة", "Member");
            const photo = c.authorPhoto || publicMembers?.[c.authorId]?.photoURL || "";
            const team = c.authorTeam || publicMembers?.[c.authorId]?.teamName || "";
            const canDel = c.authorId === user?.uid || canManage;
            return (
              <li key={c.id} className="bg-sand-50 dark:bg-white/5 rounded-xl p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {photo ? (
                      <img src={photo} alt="" className="w-7 h-7 rounded-full object-cover border border-gold-500 shrink-0" />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-teal-900/15 text-teal-900 dark:text-gold-400 flex items-center justify-center font-bold text-[11px] shrink-0">
                        {name[0] || "؟"}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-body font-bold text-xs truncate">
                        {name}
                        {team && <span className="font-normal opacity-55"> · {team}</span>}
                      </p>
                      <p className="text-[10px] opacity-45">{formatArabicDate(c.createdAt, lang)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo({ id: c.id, authorName: name });
                        if (!text.includes(`@${name}`)) setText((prev) => `${prev ? prev + " " : ""}@${name} `);
                      }}
                      className="font-bold text-teal-900 dark:text-gold-400 hover:underline"
                    >
                      {t("رد", "Reply")}
                    </button>
                    {canDel && (
                      <button type="button" onClick={() => deleteComment(c)} className="text-bad font-bold">
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {c.replyToName && (
                  <p className="text-[10px] opacity-60 pr-9">↩️ {t(`رد على ${c.replyToName}`, `Replying to ${c.replyToName}`)}</p>
                )}

                <div className="font-body text-xs sm:text-sm leading-6 pr-9 whitespace-pre-wrap">
                  <MentionText text={c.text} />
                </div>

                <div className="pr-9">
                  <ReactionBar
                    reactions={c.reactions || {}}
                    reactionNames={c.reactionNames || {}}
                    emojis={COMMENT_EMOJIS}
                    allowCustom
                    compact
                    currentUserId={user?.uid}
                    onToggle={(em) => toggleCommentReaction(c, em)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {replyTo && (
        <div className="flex items-center justify-between bg-gold-500/15 px-3 py-1.5 rounded-lg text-[11px] font-bold text-teal-950 dark:text-gold-400">
          <span>↩️ {t(`الرد على ${replyTo.authorName}`, `Replying to ${replyTo.authorName}`)}</span>
          <button type="button" onClick={() => setReplyTo(null)}>✕</button>
        </div>
      )}

      <form onSubmit={submitComment} className="flex items-end gap-2">
        <div className="flex-1 min-w-0">
          <MentionInput
            value={text}
            onChange={setText}
            placeholder={t("اكتب تهنئة أو تعليق... (جرب @all أو @الاسم)", "Write a comment... (@all or @name)")}
            className="field-input text-xs py-2"
          />
        </div>
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="bg-teal-900 text-sand-50 px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 disabled:opacity-40"
        >
          {sending ? "..." : t("إرسال", "Send")}
        </button>
      </form>
    </div>
  );
}
