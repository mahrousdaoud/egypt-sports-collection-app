import { useEffect, useMemo, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import CertificateModal from "../components/CertificateModal";
import { sendAppNotification } from "../lib/notifications";
import { ensureTodayBibleQuizPublished, getTodayDateKey } from "../lib/autoDailyQuiz";

const makeEmptyQuestion = () => ({
  question: "",
  options: ["", "", "", ""],
  correctIndex: 0,
  explanation: "",
  category: "spiritual",
  points: 2,
});

export default function WeeklyQuiz({ embedded = false }) {
  const { user, profile, isSuperAdmin, isTeamAdmin } = useAuth();
  const { t } = useSettings();
  const [quizzes, setQuizzes] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [showCert, setShowCert] = useState(false);
  const [openAnswersFor, setOpenAnswersFor] = useState({});
  const [answerFilter, setAnswerFilter] = useState("all"); // "all" | "correct" | "wrong"
  const [scopeView, setScopeView] = useState("today"); // "today" | "all"
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoMsg, setAutoMsg] = useState("");
  const [drafts, setDrafts] = useState([makeEmptyQuestion()]);
  const todayKey = getTodayDateKey();

  const canManage = isSuperAdmin || isTeamAdmin;

  // نشر 5 أسئلة النهاردة تلقائياً لأول أدمن يفتح الصفحة اليوم (معرّفات ثابتة = صفر تكرار)
  useEffect(() => {
    if (!user || !canManage) return;
    ensureTodayBibleQuizPublished({ dateKey: todayKey }).catch(() => {});
  }, [user?.uid, canManage, todayKey]);

  const triggerAutoToday = async () => {
    setAutoBusy(true);
    setAutoMsg("");
    try {
      const res = await ensureTodayBibleQuizPublished({ dateKey: todayKey });
      setAutoMsg(
        res.created
          ? `✅ ${t("تم نشر 5 أسئلة من الكتاب المقدس لليوم وإرسال الإشعار للجميع!", "5 daily Bible questions published!")}`
          : `ℹ️ ${t("أسئلة اليوم الـ 5 منشورة بالفعل.", "Today's 5 questions are already published.")}`
      );
      setScopeView("today");
      setTimeout(() => setAutoMsg(""), 4000);
    } catch (err) {
      setAutoMsg(`❌ ${err.message}`);
    } finally {
      setAutoBusy(false);
    }
  };

  useEffect(() => {
    if (!user?.uid) return;
    const u1 = onSnapshot(query(collection(db, "quizzes"), orderBy("createdAt", "desc")), (snap) => {
      setQuizzes(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const ansQuery = canManage
      ? collection(db, "quizAnswers")
      : query(collection(db, "quizAnswers"), where("userId", "==", user.uid));
    const u2 = onSnapshot(ansQuery, (snap) => {
      setAnswers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => { u1(); u2(); };
  }, [user?.uid, canManage]);

  const myAnswers = useMemo(() => {
    const map = {};
    answers.filter((a) => a.userId === user?.uid).forEach((a) => { map[a.quizId] = a; });
    return map;
  }, [answers, user?.uid]);

  const todayQuizzes = useMemo(() => {
    return quizzes.filter((q) => {
      if (q.dateKey === todayKey) return true;
      const dt = q.createdAt?.toDate?.();
      if (!dt) return false;
      return getTodayDateKey(dt) === todayKey;
    });
  }, [quizzes, todayKey]);

  const visibleQuizzes = scopeView === "today" && todayQuizzes.length > 0 ? todayQuizzes : quizzes;

  // إجمالي النقاط الصحيحة للمستخدم وهل قفّل كل الأسئلة الظاهرة (5/5 النهاردة!) صح؟
  const activeQuizIds = useMemo(() => new Set(visibleQuizzes.map((q) => q.id)), [visibleQuizzes]);
  const myCorrectCount = useMemo(
    () => visibleQuizzes.filter((q) => myAnswers[q.id]?.isCorrect === true).length,
    [visibleQuizzes, myAnswers]
  );
  const myQuizPoints = useMemo(
    () => visibleQuizzes.reduce((sum, q) => sum + (myAnswers[q.id]?.isCorrect ? Number(myAnswers[q.id]?.pointsEarned || q.points || 2) : 0), 0),
    [visibleQuizzes, myAnswers]
  );
  const isQuizMaster = visibleQuizzes.length > 0 && myCorrectCount === visibleQuizzes.length;

  // لوحة المشاركين: تعرض كل من حل (صح وغلط!) وليس الصح فقط
  const leaderboard = useMemo(() => {
    const map = {};
    answers.forEach((a) => {
      if (visibleQuizzes.length > 0 && !activeQuizIds.has(a.quizId)) return;
      if (!map[a.userId]) {
        map[a.userId] = {
          userId: a.userId,
          name: a.userName || "عضو",
          teamName: a.teamName || "",
          score: 0,
          correct: 0,
          wrong: 0,
          total: 0,
        };
      }
      map[a.userId].total += 1;
      if (a.isCorrect) {
        map[a.userId].score += Number(a.pointsEarned || 0);
        map[a.userId].correct += 1;
      } else {
        map[a.userId].wrong += 1;
      }
    });
    return Object.values(map).sort(
      (x, y) => y.score - x.score || y.correct - x.correct || y.total - x.total
    );
  }, [answers, visibleQuizzes.length, activeQuizIds]);

  const updateDraft = (dIdx, patch) => {
    setDrafts((prev) => prev.map((d, i) => (i === dIdx ? { ...d, ...patch } : d)));
  };

  const addDraftCard = () => {
    if (drafts.length >= 15) return;
    setDrafts((prev) => [...prev, makeEmptyQuestion()]);
  };

  const removeDraftCard = (dIdx) => {
    setDrafts((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== dIdx) : prev));
  };

  const createQuiz = async (e) => {
    e.preventDefault();
    const valid = drafts
      .map((d) => {
        const cleanOpts = d.options.map((o) => o.trim()).filter(Boolean);
        return {
          ...d,
          question: d.question.trim(),
          cleanOpts,
        };
      })
      .filter((d) => d.question && d.cleanOpts.length >= 2);

    if (valid.length === 0) {
      alert(t("اكتب سؤال واحد على الأقل مع اختيارين على الأقل.", "Enter at least 1 question with 2 options."));
      return;
    }

    setSavingBatch(true);
    try {
      await Promise.all(
        valid.map((d) =>
          addDoc(collection(db, "quizzes"), {
            question: d.question,
            options: d.cleanOpts,
            correctIndex: Math.min(Number(d.correctIndex), d.cleanOpts.length - 1),
            explanation: (d.explanation || "").trim(),
            category: d.category,
            points: Number(d.points) || 2,
            closed: false,
            createdBy: profile?.name || "",
            createdAt: serverTimestamp(),
          })
        )
      );

      await sendAppNotification({
        title:
          valid.length === 1
            ? "🧠 سؤال يومي جديد!"
            : `🧠 نزل ${valid.length} أسئلة جديدة في السؤال اليومي!`,
        body: valid.length === 1 ? valid[0].question.slice(0, 95) : `${valid[0].question.slice(0, 75)}...`,
        targetTeamId: "all",
        targetTeamName: "كل الفرق",
        type: "quiz",
        link: "/quiz",
        createdBy: profile?.name || "",
      });

      setDrafts([makeEmptyQuestion()]);
      setShowForm(false);
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingBatch(false);
    }
  };

  const submitAnswer = async (quiz, idx) => {
    if (!user || quiz.closed || myAnswers[quiz.id]) return;
    const isCorrect = idx === quiz.correctIndex;
    await setDoc(doc(db, "quizAnswers", `${quiz.id}_${user.uid}`), {
      quizId: quiz.id,
      userId: user.uid,
      userName: profile?.name || user.displayName || "عضو",
      teamName: profile?.teamName || "",
      selectedIndex: idx,
      isCorrect,
      pointsEarned: isCorrect ? (quiz.points || 2) : 0,
      createdAt: serverTimestamp(),
    });

    // أول ما العضو يحل آخر سؤال ويكون قفّل كل الأسئلة الظاهرة صح -> تظهرله شهادة التقدير فوراً تلقائياً!
    if (isCorrect && visibleQuizzes.length > 0) {
      const nextCorrect = visibleQuizzes.filter((q) =>
        q.id === quiz.id ? true : myAnswers[q.id]?.isCorrect === true
      ).length;
      if (nextCorrect === visibleQuizzes.length) {
        setTimeout(() => setShowCert(true), 450);
      }
    }
  };

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
            🧠 {t("السؤال اليومي", "Daily Question")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t("حل كل الأسئلة صح وهتطلعلك شهادة تقفيل المسابقة باسمك فوراً!", "Answer all questions correctly to unlock your instant completion certificate!")}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={autoBusy}
              onClick={triggerAutoToday}
              className="bg-white/15 hover:bg-white/25 text-sand-50 px-3.5 py-2 rounded-xl text-xs font-bold"
            >
              {autoBusy ? t("جاري النشر...", "Publishing...") : `✨ ${t("أسئلة الكتاب اليومية (5)", "Publish Today's 5")}`}
            </button>
            <button
              onClick={() => { setDrafts([makeEmptyQuestion()]); setShowForm(true); }}
              className="bg-gold-500 text-teal-950 px-4 py-2 rounded-xl text-xs font-bold shadow"
            >
              + {t("إضافة سؤال / أسئلة", "Add Questions")}
            </button>
          </div>
        )}
      </div>

      {autoMsg && <p className="text-xs font-bold text-center text-teal-900 dark:text-gold-400">{autoMsg}</p>}

      {/* التبديل بين أسئلة اليوم الـ 5 التلقائية وكل الأسئلة */}
      <div className="flex flex-wrap gap-2 items-center">
        <button
          type="button"
          onClick={() => setScopeView("today")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
            scopeView === "today" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
          }`}
        >
          📅 {t(`أسئلة النهاردة (${todayQuizzes.length})`, `Today (${todayQuizzes.length})`)}
        </button>
        <button
          type="button"
          onClick={() => setScopeView("all")}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
            scopeView === "all" ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
          }`}
        >
          📚 {t(`كل الأسئلة (${quizzes.length})`, `All Questions (${quizzes.length})`)}
        </button>
      </div>

      {/* بانر التهنئة والشهادة التلقائية لكل من قفّل المسابقة كلها صح */}
      {isQuizMaster && (
        <section className="bg-gradient-to-l from-gold-500 via-gold-400 to-gold-500 text-teal-950 rounded-xl2 p-5 shadow-lg flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-display font-extrabold text-lg">
              🎉 {t(`مبروك يا ${profile?.name?.split(" ")[0] || "بطل"}! قفّلت المسابقة كلها صح!`, "Congrats! You aced the entire quiz!")}
            </p>
            <p className="text-xs font-body font-semibold mt-0.5">
              {t(`جاوبت ${myCorrectCount} من ${visibleQuizzes.length} صح · إجمالي ${myQuizPoints} نقطة`, `${myCorrectCount}/${visibleQuizzes.length} correct · ${myQuizPoints} pts`)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCert(true)}
            className="bg-teal-950 text-gold-400 px-4 py-2.5 rounded-xl text-xs font-body font-bold shadow whitespace-nowrap"
          >
            🏅 {t("عرض وتحميل شهادتي", "View My Certificate")}
          </button>
        </section>
      )}

      {/* لوحة المشاركين كاملة (للأدمن فقط — الصح والغلط بالاسم) */}
      {canManage && leaderboard.length > 0 && (
        <section className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
              🏅 {t(`كل المشاركين في المسابقة (${leaderboard.length})`, `All Participants (${leaderboard.length})`)}
            </h3>
            <div className="flex gap-1.5 text-[11px] font-bold">
              <button type="button" onClick={() => setAnswerFilter("all")} className={`px-2.5 py-1 rounded-full border ${answerFilter === "all" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>{t("الكل", "All")}</button>
              <button type="button" onClick={() => setAnswerFilter("correct")} className={`px-2.5 py-1 rounded-full border ${answerFilter === "correct" ? "bg-good text-white border-good" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>✅ {t("حلّوا صح", "Has Correct")}</button>
              <button type="button" onClick={() => setAnswerFilter("wrong")} className={`px-2.5 py-1 rounded-full border ${answerFilter === "wrong" ? "bg-bad text-white border-bad" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>❌ {t("عندهم غلط", "Has Wrong")}</button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            {leaderboard
              .filter((r) => answerFilter === "all" ? true : answerFilter === "correct" ? r.correct > 0 : r.wrong > 0)
              .map((row, idx) => {
                const mastered = visibleQuizzes.length > 0 && row.correct === visibleQuizzes.length;
                return (
                  <div key={row.userId} className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 border ${mastered ? "bg-gold-500/15 border-gold-500/50" : "bg-sand-50 dark:bg-white/5 border-ink/5 dark:border-white/10"}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0">{idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}</span>
                      <div className="min-w-0">
                        <p className="font-bold truncate">
                          {row.name} {mastered && <span className="text-[10px] bg-gold-500 text-teal-950 px-1.5 py-0.5 rounded-full mr-1">🏆 قفّلها</span>}
                        </p>
                        {row.teamName && <p className="text-[10px] opacity-55 truncate">{t("فريق", "Team")} {row.teamName}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-bold text-[10px]">
                      <span className="bg-good/15 text-good px-2 py-0.5 rounded-full">✅ {row.correct}</span>
                      <span className="bg-bad/15 text-bad px-2 py-0.5 rounded-full">❌ {row.wrong}</span>
                      <span className="bg-teal-900/10 dark:bg-white/10 px-2 py-0.5 rounded-full">{row.score} {t("ن", "pt")}</span>
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      <div className="space-y-4">
        {visibleQuizzes.map((q) => {
          const mine = myAnswers[q.id];
          const qAnswers = answers
            .filter((a) => a.quizId === q.id)
            .sort((a, b) => Number(b.isCorrect) - Number(a.isCorrect));
          const listOpen = !!openAnswersFor[q.id];
          return (
            <article key={q.id} className="card p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-gold-500/20 text-teal-950 dark:text-gold-400 font-bold">
                    {q.category === "sports" ? `⚽ ${t("رياضي", "Sports")}` : `📖 ${t("روحي", "Spiritual")}`} · +{q.points || 2} {t("نقطة", "pts")}
                  </span>
                  <h3 className="font-display font-bold text-base mt-1.5">{q.question}</h3>
                  <p className="text-[10px] opacity-55">
                    {canManage
                      ? `${qAnswers.length} ${t("مشاركة", "answers")} (${qAnswers.filter((a) => a.isCorrect).length} ✅ · ${qAnswers.filter((a) => !a.isCorrect).length} ❌)`
                      : mine
                        ? (mine.isCorrect ? `✅ ${t("إجابتك صحيحة", "Your answer is correct")}` : `❌ ${t("إجابتك غير صحيحة", "Your answer is wrong")}`)
                        : t("اختر الإجابة الصحيحة", "Choose the correct answer")}
                    {q.closed ? ` · 🔒 ${t("مغلق", "Closed")}` : ""}
                  </p>
                </div>
                {canManage && (
                  <div className="flex gap-2 text-xs font-bold shrink-0">
                    <button onClick={() => updateDoc(doc(db, "quizzes", q.id), { closed: !q.closed })} className="text-teal-900 dark:text-gold-400">
                      {q.closed ? t("فتح", "Open") : t("إغلاق", "Close")}
                    </button>
                    <button onClick={() => confirm(t("حذف السؤال؟", "Delete?")) && deleteDoc(doc(db, "quizzes", q.id))} className="text-bad">
                      {t("حذف", "Del")}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-2">
                {(q.options || []).map((opt, idx) => {
                  const isRight = idx === q.correctIndex;
                  const isMine = mine?.selectedIndex === idx;
                  let cls = "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10 hover:border-gold-500";
                  if (mine || q.closed) {
                    if (isRight) cls = "bg-good/15 border-good text-good font-bold";
                    else if (isMine && !isRight) cls = "bg-bad/15 border-bad text-bad font-bold";
                  }
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={!!mine || q.closed}
                      onClick={() => submitAnswer(q, idx)}
                      className={`text-start px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-body transition ${cls}`}
                    >
                      {(mine || q.closed) && isRight ? "✓ " : isMine && !isRight ? "✕ " : ""}{opt}
                    </button>
                  );
                })}
              </div>

              {mine && (
                <div className={`text-xs rounded-xl p-3 font-body ${mine.isCorrect ? "bg-good/10 text-good" : "bg-bad/10 text-bad"}`}>
                  <b>{mine.isCorrect ? `🎉 ${t(`إجابة صحيحة! كسبت +${q.points || 2} نقطة`, `Correct! +${q.points || 2} pts`)}` : `💡 ${t("حاول المرة الجاية!", "Good try!")}`}</b>
                  {q.explanation && <p className="mt-1 opacity-90">{q.explanation}</p>}
                </div>
              )}

              {/* عرض كل من جاوب على هذا السؤال (للأدمن فقط) */}
              {canManage && qAnswers.length > 0 && (
                <div className="pt-2 border-t border-ink/5 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setOpenAnswersFor((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                    className="text-[11px] font-body font-bold text-teal-900 dark:text-gold-400"
                  >
                    👥 {listOpen ? t("إخفاء قائمة المشاركين", "Hide answers") : t(`عرض كل من حل السؤال (${qAnswers.length})`, `View all answers (${qAnswers.length})`)}
                  </button>
                  {listOpen && (
                    <div className="mt-2 grid sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto">
                      {qAnswers.map((a) => (
                        <div key={a.id} className={`rounded-lg px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 border ${a.isCorrect ? "bg-good/5 border-good/30" : "bg-bad/5 border-bad/30"}`}>
                          <div className="min-w-0">
                            <p className="font-bold truncate">{a.userName || "عضو"}</p>
                            <p className="text-[10px] opacity-65 truncate">
                              {q.options?.[a.selectedIndex] || "—"}
                            </p>
                          </div>
                          <span className={`font-bold shrink-0 ${a.isCorrect ? "text-good" : "text-bad"}`}>
                            {a.isCorrect ? "✅ صح" : "❌ غلط"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {quizzes.length === 0 && (
          <div className="card p-10 text-center text-sm opacity-50">{t("لا توجد أسئلة حالياً.", "No quizzes yet.")}</div>
        )}
      </div>

      {/* شهادة تقدير تلقائية فورية لكل من يقفل كل أسئلة المسابقة صح */}
      <CertificateModal
        open={showCert}
        onClose={() => setShowCert(false)}
        memberName={profile?.name || user?.displayName || "بطل المسابقة"}
        teamName={profile?.teamName || ""}
        year={new Date().getFullYear()}
        title="شهادة تفوّق — السؤال اليومي"
        customNote={`تقديراً لتفوقه وإجابته الصحيحة على جميع أسئلة السؤال اليومي (${visibleQuizzes.length}/${visibleQuizzes.length}) في خدمة الرياضة بمصر!`}
        verse="«تعلّموا... وتشددوا وتشجعوا في كلمة الرب»"
        badge1={{ label: "الفريق", val: profile?.teamName || "—" }}
        badge2={{ label: "النتيجة", val: `${myCorrectCount} / ${visibleQuizzes.length} صح` }}
        badge3={{ label: "نقاط اليوم", val: `${myQuizPoints} نقطة` }}
        filePrefix="quiz_certificate"
      />

      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <form onSubmit={createQuiz} className="card max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 border-b border-ink/10 dark:border-white/10 pb-2.5">
              <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
                🧠 {t(`إضافة أسئلة السؤال اليومي (${drafts.length})`, `Add Daily Questions (${drafts.length})`)}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="text-sm font-bold opacity-70 hover:opacity-100">✕</button>
            </div>

            <div className="space-y-4">
              {drafts.map((d, dIdx) => (
                <div key={dIdx} className="bg-sand-50 dark:bg-white/5 border border-ink/10 dark:border-white/10 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-display font-bold text-teal-900 dark:text-gold-400">
                      {t(`السؤال رقم ${dIdx + 1}`, `Question #${dIdx + 1}`)}
                    </span>
                    {drafts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeDraftCard(dIdx)}
                        className="text-bad text-xs font-bold hover:underline"
                      >
                        🗑️ {t("حذف السؤال", "Remove")}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={d.category}
                      onChange={(e) => updateDraft(dIdx, { category: e.target.value })}
                      className="field-input text-xs"
                    >
                      <option value="spiritual">📖 {t("روحي / كتاب مقدس", "Spiritual")}</option>
                      <option value="sports">⚽ {t("رياضي", "Sports")}</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={d.points}
                      onChange={(e) => updateDraft(dIdx, { points: e.target.value })}
                      className="field-input text-xs"
                      placeholder={t("النقاط", "Points")}
                    />
                  </div>

                  <textarea
                    rows={2}
                    value={d.question}
                    onChange={(e) => updateDraft(dIdx, { question: e.target.value })}
                    required
                    placeholder={t("اكتب نص السؤال...", "Question text...")}
                    className="field-input resize-none text-sm"
                  />

                  <div className="space-y-1.5">
                    {d.options.map((opt, oIdx) => (
                      <div key={oIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correctIdx_${dIdx}`}
                          checked={Number(d.correctIndex) === oIdx}
                          onChange={() => updateDraft(dIdx, { correctIndex: oIdx })}
                          className="accent-good"
                          title={t("الإجابة الصحيحة", "Correct answer")}
                        />
                        <input
                          value={opt}
                          onChange={(e) =>
                            updateDraft(dIdx, {
                              options: d.options.map((o, i) => (i === oIdx ? e.target.value : o)),
                            })
                          }
                          required={oIdx < 2}
                          placeholder={t(`اختيار ${oIdx + 1}`, `Option ${oIdx + 1}`)}
                          className="field-input text-xs py-1.5 flex-1"
                        />
                      </div>
                    ))}
                    <p className="text-[10px] opacity-60">{t("حدد الدائرة بجانب الإجابة الصحيحة.", "Select the radio next to the correct answer.")}</p>
                  </div>

                  <input
                    value={d.explanation}
                    onChange={(e) => updateDraft(dIdx, { explanation: e.target.value })}
                    placeholder={t("توضيح أو شاهد كتابي يظهر بعد الإجابة (اختياري)", "Explanation / verse (optional)")}
                    className="field-input text-xs"
                  />
                </div>
              ))}
            </div>

            {drafts.length < 15 && (
              <button
                type="button"
                onClick={addDraftCard}
                className="w-full py-2.5 rounded-xl border-2 border-dashed border-teal-900/30 dark:border-gold-500/40 text-teal-900 dark:text-gold-400 font-body font-bold text-xs hover:bg-gold-500/10 transition"
              >
                + {t("إضافة سؤال آخر تحته", "Add Another Question Below")}
              </button>
            )}

            <div className="flex gap-2 pt-1">
              <button disabled={savingBatch} className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50">
                {savingBatch
                  ? t("جاري النشر...", "Publishing...")
                  : drafts.length === 1
                    ? t("نشر السؤال وإرسال إشعار", "Publish Question")
                    : t(`نشر كل الأسئلة (${drafts.length}) وإرسال إشعار`, `Publish All (${drafts.length})`)}
              </button>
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
      <TopBar title={t("السؤال اليومي — خدمة الرياضة بمصر", "Daily Question — Egypt Sports Coalition")} />
      <main className="max-w-4xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}
