import { useEffect, useMemo, useState } from "react";
import { collection, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import { getNotificationPermission, showLocalOsNotification } from "../lib/pushNotifications";

export function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * كارت المتابعة الروحية اليومية للعضو (السؤال اليومي + قراءة التأمل + الخلوة اليومية)
 * مع تذكير تلقائي لطيف مرة واحدة يومياً على الجهاز لو فيه حاجة لسه ما اتعملتش.
 */
export default function DailyQuietTimeCard({ onNavigateTab }) {
  const { user, profile } = useAuth();
  const { t } = useSettings();
  const todayKey = getTodayKey();
  const [quizzes, setQuizzes] = useState([]);
  const [myQuizAnswers, setMyQuizAnswers] = useState([]);
  const [latestDevotional, setLatestDevotional] = useState(null);
  const [khalwaDone, setKhalwaDone] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshot(query(collection(db, "quizzes"), orderBy("createdAt", "desc")), (snap) => {
      setQuizzes(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const u2 = onSnapshot(query(collection(db, "quizAnswers"), where("userId", "==", user.uid)), (snap) => {
      setMyQuizAnswers(snap.docs.map((d) => d.data()));
    });
    const u3 = onSnapshot(query(collection(db, "devotionals"), orderBy("createdAt", "desc")), (snap) => {
      setLatestDevotional(snap.docs[0] ? { id: snap.docs[0].id, ...snap.docs[0].data() } : null);
    });
    const u4 = onSnapshot(doc(db, "dailyCheckIns", `${todayKey}_${user.uid}`), (snap) => {
      setKhalwaDone(Boolean(snap.exists() && snap.data()?.khalwaDone));
    });
    return () => { u1(); u2(); u3(); u4(); };
  }, [user?.uid, todayKey]);

  const quizDone = useMemo(() => {
    if (!quizzes.length) return true; // لا يوجد سؤال حالياً
    const answeredIds = new Set(myQuizAnswers.map((a) => a.quizId));
    return quizzes.some((q) => !q.closed && answeredIds.has(q.id)) || quizzes.every((q) => q.closed || answeredIds.has(q.id));
  }, [quizzes, myQuizAnswers]);

  const hasOpenQuiz = quizzes.some((q) => !q.closed);
  const answeredOpenCount = useMemo(() => {
    const answeredIds = new Set(myQuizAnswers.map((a) => a.quizId));
    return quizzes.filter((q) => !q.closed && answeredIds.has(q.id)).length;
  }, [quizzes, myQuizAnswers]);
  const openQuizCount = quizzes.filter((q) => !q.closed).length;
  const allOpenQuizDone = !hasOpenQuiz || answeredOpenCount === openQuizCount;

  const devotionalRead = useMemo(() => {
    if (!latestDevotional) return true;
    return (latestDevotional.readBy || []).includes(user?.uid);
  }, [latestDevotional, user?.uid]);

  // تذكير تلقائي لطيف مرة واحدة يومياً على الموبايل/المتصفح لو لسه ما خلصش التلاتة
  useEffect(() => {
    if (!user || !profile) return;
    const missing = [];
    if (hasOpenQuiz && !allOpenQuizDone) missing.push("السؤال اليومي 🧠");
    if (latestDevotional && !devotionalRead) missing.push("التأمل اليومي 📖");
    if (!khalwaDone) missing.push("خلوتك اليومية 🙏");
    if (!missing.length) return;

    const remKey = `rabita_daily_rem_${todayKey}_${user.uid}`;
    if (localStorage.getItem(remKey)) return;
    const timer = setTimeout(() => {
      if (localStorage.getItem(remKey)) return;
      localStorage.setItem(remKey, "1");
      if (getNotificationPermission() === "granted") {
        showLocalOsNotification({
          title: "🕊️ تذكيرك اليومي — خدمة الرياضة بمصر",
          body: `لسه باقي لك النهاردة: ${missing.join(" · ")}`,
          link: "/?tab=home",
          tag: `daily-rem-${todayKey}`,
        });
      }
    }, 3500);
    return () => clearTimeout(timer);
  }, [user?.uid, profile, hasOpenQuiz, allOpenQuizDone, latestDevotional?.id, devotionalRead, khalwaDone, todayKey]);

  const toggleKhalwa = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await setDoc(
        doc(db, "dailyCheckIns", `${todayKey}_${user.uid}`),
        {
          dateKey: todayKey,
          userId: user.uid,
          userName: profile?.name || user.displayName || "عضو",
          teamId: profile?.teamId || null,
          teamName: profile?.teamName || "",
          schoolId: profile?.schoolId || null,
          khalwaDone: !khalwaDone,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } finally {
      setSaving(false);
    }
  };

  const completedCount = (allOpenQuizDone ? 1 : 0) + (devotionalRead ? 1 : 0) + (khalwaDone ? 1 : 0);

  return (
    <section className="card p-4 sm:p-5 space-y-3 border border-teal-900/15 dark:border-gold-500/25">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display font-bold text-sm sm:text-base text-teal-900 dark:text-gold-400">
            🕊️ {t("متابعتك الروحية النهاردة", "Your Daily Spiritual Check-in")}
          </h3>
          <p className="text-[11px] font-body opacity-65">
            {completedCount === 3
              ? t("✨ يوم مبارك! خلّصت التلاتة النهاردة.", "✨ Blessed day! All 3 completed today.")
              : t(`خلصت ${completedCount} من 3 — خُد وقتك مع الرب النهاردة.`, `${completedCount}/3 completed today.`)}
          </p>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${completedCount === 3 ? "bg-good/15 text-good" : "bg-gold-500/20 text-teal-950 dark:text-gold-400"}`}>
          {completedCount}/3
        </span>
      </div>

      <div className="grid sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigateTab?.("quiz")}
          className={`rounded-xl p-3 border text-start transition flex items-center justify-between gap-2 ${
            allOpenQuizDone ? "bg-good/10 border-good/40" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10 hover:border-gold-500"
          }`}
        >
          <div className="min-w-0">
            <p className="font-bold text-xs">🧠 {t("السؤال اليومي", "Daily Question")}</p>
            <p className="text-[10px] opacity-65 truncate">
              {!hasOpenQuiz
                ? t("لا يوجد سؤال مفتوح", "No open question")
                : allOpenQuizDone
                  ? t("✓ تم الحل بالكامل", "✓ Completed")
                  : t(`باقي ${openQuizCount - answeredOpenCount} سؤال`, `${openQuizCount - answeredOpenCount} left`)}
            </p>
          </div>
          <span className="text-base shrink-0">{allOpenQuizDone ? "✅" : "⏳"}</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.("devotionals")}
          className={`rounded-xl p-3 border text-start transition flex items-center justify-between gap-2 ${
            devotionalRead ? "bg-good/10 border-good/40" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10 hover:border-gold-500"
          }`}
        >
          <div className="min-w-0">
            <p className="font-bold text-xs">📖 {t("قراءة التأمل", "Read Reflection")}</p>
            <p className="text-[10px] opacity-65 truncate">
              {!latestDevotional
                ? t("لا يوجد تأمل بعد", "No reflection yet")
                : devotionalRead
                  ? t("✓ قرأت آخر تأمل", "✓ Read latest")
                  : t("اضغط للقراءة", "Tap to read")}
            </p>
          </div>
          <span className="text-base shrink-0">{devotionalRead ? "✅" : "⏳"}</span>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={toggleKhalwa}
          className={`rounded-xl p-3 border text-start transition flex items-center justify-between gap-2 ${
            khalwaDone ? "bg-good/10 border-good/40" : "bg-gold-500/10 border-gold-500/40 hover:bg-gold-500/20"
          }`}
        >
          <div className="min-w-0">
            <p className="font-bold text-xs">🙏 {t("خلوتي النهاردة", "Daily Quiet Time")}</p>
            <p className="text-[10px] opacity-65 truncate">
              {khalwaDone ? t("✓ خدت خلوتي النهاردة", "✓ Completed today") : t("اضغط لما تاخد خلوتك", "Tap when done")}
            </p>
          </div>
          <span className="text-base shrink-0">{khalwaDone ? "✅" : "🤍"}</span>
        </button>
      </div>
    </section>
  );
}
