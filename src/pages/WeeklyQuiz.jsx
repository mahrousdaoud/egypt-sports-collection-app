import { useEffect, useMemo, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import CertificateModal from "../components/CertificateModal";
import { sendAppNotification } from "../lib/notifications";

export default function WeeklyQuiz({ embedded = false }) {
  const { user, profile, isSuperAdmin, isTeamAdmin } = useAuth();
  const { t } = useSettings();
  const [quizzes, setQuizzes] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [showCert, setShowCert] = useState(false);
  const [openAnswersFor, setOpenAnswersFor] = useState({});
  const [answerFilter, setAnswerFilter] = useState("all"); // "all" | "correct" | "wrong"
  const [form, setForm] = useState({
    question: "",
    options: ["", "", "", ""],
    correctIndex: 0,
    explanation: "",
    category: "spiritual",
    points: 2,
  });

  const canManage = isSuperAdmin || isTeamAdmin;

  useEffect(() => {
    const u1 = onSnapshot(query(collection(db, "quizzes"), orderBy("createdAt", "desc")), (snap) => {
      setQuizzes(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const u2 = onSnapshot(collection(db, "quizAnswers"), (snap) => {
      setAnswers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => { u1(); u2(); };
  }, []);

  const myAnswers = useMemo(() => {
    const map = {};
    answers.filter((a) => a.userId === user?.uid).forEach((a) => { map[a.quizId] = a; });
    return map;
  }, [answers, user?.uid]);

  // إجمالي النقاط الصحيحة للمستخدم وهل قفّل كل أسئلة المسابقة صح؟
  const activeQuizIds = useMemo(() => new Set(quizzes.map((q) => q.id)), [quizzes]);
  const myCorrectCount = useMemo(
    () => quizzes.filter((q) => myAnswers[q.id]?.isCorrect === true).length,
    [quizzes, myAnswers]
  );
  const myQuizPoints = useMemo(
    () => quizzes.reduce((sum, q) => sum + (myAnswers[q.id]?.isCorrect ? Number(myAnswers[q.id]?.pointsEarned || q.points || 2) : 0), 0),
    [quizzes, myAnswers]
  );
  const isQuizMaster = quizzes.length > 0 && myCorrectCount === quizzes.length;

  // لوحة المشاركين: تعرض كل من حل (صح وغلط!) وليس الصح فقط
  const leaderboard = useMemo(() => {
    const map = {};
    answers.forEach((a) => {
      if (quizzes.length > 0 && !activeQuizIds.has(a.quizId)) return;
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
  }, [answers, quizzes.length, activeQuizIds]);

  const createQuiz = async (e) => {
    e.preventDefault();
    const cleanOpts = form.options.map((o) => o.trim()).filter(Boolean);
    if (!form.question.trim() || cleanOpts.length < 2) return;
    await addDoc(collection(db, "quizzes"), {
      question: form.question.trim(),
      options: cleanOpts,
      correctIndex: Math.min(Number(form.correctIndex), cleanOpts.length - 1),
      explanation: form.explanation.trim(),
      category: form.category,
      points: Number(form.points) || 2,
      closed: false,
      createdBy: profile?.name || "",
      createdAt: serverTimestamp(),
    });
    await sendAppNotification({
      title: "🧠 سؤال أسبوعي جديد في المسابقة!",
      body: form.question.trim().slice(0, 95),
      targetTeamId: "all",
      targetTeamName: "كل الفرق",
      type: "quiz",
      link: "/quiz",
      createdBy: profile?.name || "",
    });
    setForm({ question: "", options: ["", "", "", ""], correctIndex: 0, explanation: "", category: "spiritual", points: 2 });
    setShowForm(false);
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

    // أول ما العضو يحل آخر سؤال ويكون قفّل كل الأسئلة صح -> تظهرله شهادة التقدير فوراً تلقائياً!
    if (isCorrect && quizzes.length > 0) {
      const nextCorrect = quizzes.filter((q) =>
        q.id === quiz.id ? true : myAnswers[q.id]?.isCorrect === true
      ).length;
      if (nextCorrect === quizzes.length) {
        setTimeout(() => setShowCert(true), 450);
      }
    }
  };

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
            🧠 {t("المسابقة الأسبوعية", "Weekly Quiz")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t("حل كل الأسئلة صح وهتطلعلك شهادة تقفيل المسابقة باسمك فوراً!", "Answer all questions correctly to unlock your instant completion certificate!")}
          </p>
        </div>
        {canManage && (
          <button onClick={() => setShowForm(true)} className="bg-gold-500 text-teal-950 px-4 py-2 rounded-xl text-xs font-bold shadow">
            + {t("سؤال جديد", "New Question")}
          </button>
        )}
      </div>

      {/* بانر التهنئة والشهادة التلقائية لكل من قفّل المسابقة كلها صح */}
      {isQuizMaster && (
        <section className="bg-gradient-to-l from-gold-500 via-gold-400 to-gold-500 text-teal-950 rounded-xl2 p-5 shadow-lg flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-display font-extrabold text-lg">
              🎉 {t(`مبروك يا ${profile?.name?.split(" ")[0] || "بطل"}! قفّلت المسابقة كلها صح!`, "Congrats! You aced the entire quiz!")}
            </p>
            <p className="text-xs font-body font-semibold mt-0.5">
              {t(`جاوبت ${myCorrectCount} من ${quizzes.length} صح · إجمالي ${myQuizPoints} نقطة`, `${myCorrectCount}/${quizzes.length} correct · ${myQuizPoints} pts`)}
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

      {/* لوحة المشاركين كاملة (الصح والغلط) */}
      {leaderboard.length > 0 && (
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
                const mastered = quizzes.length > 0 && row.correct === quizzes.length;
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
        {quizzes.map((q) => {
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
                    {qAnswers.length} {t("مشاركة", "answers")} ({qAnswers.filter((a) => a.isCorrect).length} ✅ · {qAnswers.filter((a) => !a.isCorrect).length} ❌){q.closed ? ` · 🔒 ${t("مغلق", "Closed")}` : ""}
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

              {/* عرض كل من جاوب على هذا السؤال (الصح والغلط بالاسم والإجابة المختارة) */}
              {qAnswers.length > 0 && (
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
        title="شهادة تفوّق — تقفيل المسابقة"
        customNote={`تقديراً لتفوقه وإجابته الصحيحة على جميع أسئلة المسابقة الأسبوعية (${quizzes.length}/${quizzes.length}) في خدمة الرياضة بمصر!`}
        verse="«تعلّموا... وتشددوا وتشجعوا في كلمة الرب»"
        badge1={{ label: "الفريق", val: profile?.teamName || "—" }}
        badge2={{ label: "النتيجة", val: `${myCorrectCount} / ${quizzes.length} صح` }}
        badge3={{ label: "نقاط المسابقة", val: `${myQuizPoints} نقطة` }}
        filePrefix="quiz_certificate"
      />

      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <form onSubmit={createQuiz} className="card max-w-md w-full p-6 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">{t("إضافة سؤال أسبوعي", "Add Quiz Question")}</h3>
            <div className="grid grid-cols-2 gap-2">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="field-input text-xs">
                <option value="spiritual">📖 {t("روحي / كتاب مقدس", "Spiritual")}</option>
                <option value="sports">⚽ {t("رياضي", "Sports")}</option>
              </select>
              <input type="number" min="1" max="10" value={form.points} onChange={(e) => setForm({ ...form, points: e.target.value })} className="field-input text-xs" placeholder={t("النقاط", "Points")} />
            </div>
            <textarea rows={2} value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} required placeholder={t("اكتب السؤال...", "Question...")} className="field-input resize-none text-sm" />
            <div className="space-y-2">
              {form.options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correctIdx"
                    checked={Number(form.correctIndex) === idx}
                    onChange={() => setForm({ ...form, correctIndex: idx })}
                    className="accent-good"
                    title={t("الإجابة الصحيحة", "Correct answer")}
                  />
                  <input
                    value={opt}
                    onChange={(e) => setForm({ ...form, options: form.options.map((o, i) => (i === idx ? e.target.value : o)) })}
                    required={idx < 2}
                    placeholder={t(`اختيار ${idx + 1}`, `Option ${idx + 1}`)}
                    className="field-input text-xs py-1.5 flex-1"
                  />
                </div>
              ))}
              <p className="text-[10px] opacity-60">{t("حدد الدائرة بجانب الإجابة الصحيحة.", "Select the radio next to the correct answer.")}</p>
            </div>
            <input value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} placeholder={t("توضيح أو شاهد كتابي يظهر بعد الإجابة (اختياري)", "Explanation / verse (optional)")} className="field-input text-xs" />
            <div className="flex gap-2 pt-1">
              <button className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl font-bold text-sm">{t("نشر وإرسال إشعار", "Publish")}</button>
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
      <TopBar title={t("المسابقة الأسبوعية — خدمة الرياضة بمصر", "Weekly Quiz — Egypt Sports Coalition")} />
      <main className="max-w-4xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}
