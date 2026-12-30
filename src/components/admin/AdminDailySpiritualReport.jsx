import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/AppSettingsContext";
import { sendAppNotification } from "../../lib/notifications";
import { getWhatsAppLink } from "../../lib/constants";
import { getTodayKey } from "../DailyQuietTimeCard";

/**
 * لوحة متابعة الروحيات اليومية لأدمن كل فريق والأدمن العام:
 * مين حل السؤال اليومي، مين قرأ آخر تأمل، مين أخد خلوته النهاردة
 * مع إشعار تذكير خاص أو واتساب بضغطة واحدة.
 */
export default function AdminDailySpiritualReport() {
  const { profile, isSuperAdmin, adminTeamIds, adminSchoolIds } = useAuth();
  const { t } = useSettings();
  const [dateKey, setDateKey] = useState(() => getTodayKey());
  const [students, setStudents] = useState([]);
  const [quizzes, setQuizzes] = useState([]);
  const [quizAnswers, setQuizAnswers] = useState([]);
  const [latestDevotional, setLatestDevotional] = useState(null);
  const [checkIns, setCheckIns] = useState({});
  const [sendingBulk, setSendingBulk] = useState(false);
  const [bulkMsg, setBulkMsg] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // "all" | "missing" | "done"

  useEffect(() => {
    const uQ = onSnapshot(query(collection(db, "quizzes"), orderBy("createdAt", "desc")), (s) =>
      setQuizzes(s.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const uA = onSnapshot(collection(db, "quizAnswers"), (s) =>
      setQuizAnswers(s.docs.map((d) => d.data()))
    );
    const uD = onSnapshot(query(collection(db, "devotionals"), orderBy("createdAt", "desc")), (s) =>
      setLatestDevotional(s.docs[0] ? { id: s.docs[0].id, ...s.docs[0].data() } : null)
    );
    const uC = onSnapshot(query(collection(db, "dailyCheckIns"), where("dateKey", "==", dateKey)), (s) => {
      const map = {};
      s.docs.forEach((d) => {
        const data = d.data();
        if (data.userId) map[data.userId] = data;
      });
      setCheckIns(map);
    });
    let uS = () => {};
    if (isSuperAdmin) {
      uS = onSnapshot(collection(db, "students"), (s) => setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
    } else if (adminTeamIds.length > 0) {
      uS = onSnapshot(query(collection(db, "students"), where("teamId", "in", adminTeamIds.slice(0, 10))), (s) =>
        setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
    } else if (adminSchoolIds.length > 0) {
      uS = onSnapshot(query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), (s) =>
        setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
    }
    return () => { uQ(); uA(); uD(); uC(); uS(); };
  }, [dateKey, isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  const rows = useMemo(() => {
    const openQuizIds = quizzes.filter((q) => !q.closed).map((q) => q.id);
    const readSet = new Set(latestDevotional?.readBy || []);

    return students
      .filter((s) => !s.blocked && (s.approvalStatus || "approved") === "approved")
      .map((s) => {
        const answeredCount = openQuizIds.filter((qid) =>
          quizAnswers.some((a) => a.quizId === qid && a.userId === s.id)
        ).length;
        const quizDone = openQuizIds.length === 0 || answeredCount === openQuizIds.length;
        const devDone = !latestDevotional || readSet.has(s.id);
        const khalwaDone = Boolean(checkIns[s.id]?.khalwaDone);
        const missing = [];
        if (!quizDone) missing.push("السؤال اليومي 🧠");
        if (!devDone) missing.push("التأمل اليومي 📖");
        if (!khalwaDone) missing.push("الخلوة اليومية 🙏");
        return { ...s, quizDone, devDone, khalwaDone, missing, allDone: missing.length === 0 };
      })
      .sort((a, b) => b.missing.length - a.missing.length);
  }, [students, quizzes, quizAnswers, latestDevotional, checkIns]);

  const summary = useMemo(() => ({
    total: rows.length,
    quizMissing: rows.filter((r) => !r.quizDone).length,
    devMissing: rows.filter((r) => !r.devDone).length,
    khalwaMissing: rows.filter((r) => !r.khalwaDone).length,
    allDone: rows.filter((r) => r.allDone).length,
  }), [rows]);

  // إشعار ملخص يومي واحد فقط لأدمن الفريق والأدمن العام بمعرّف ثابت منعاً للتكرار
  useEffect(() => {
    if (!rows.length || dateKey !== getTodayKey()) return;
    if (summary.quizMissing === 0 && summary.devMissing === 0 && summary.khalwaMissing === 0) return;
    const scopeKey = isSuperAdmin ? "all" : (adminTeamIds[0] || adminSchoolIds[0] || "scope");
    const docId = `spiritual_summary_${scopeKey}_${dateKey}`;
    const refDoc = doc(db, "notifications", docId);
    getDoc(refDoc)
      .then(async (snap) => {
        if (snap.exists()) return;
        await setDoc(refDoc, {
          title: `🕊️ متابعة الخلوة والتأمل والسؤال (${dateKey})`,
          body: `${summary.khalwaMissing} لسه ما خدوش الخلوة · ${summary.devMissing} ما قروش التأمل · ${summary.quizMissing} محلّوش السؤال اليومي.`,
          targetTeamId: isSuperAdmin ? "super_admin" : scopeKey,
          targetTeamName: isSuperAdmin ? "الإدارة العامة" : (profile?.teamName || ""),
          type: "spiritual_report",
          link: "/admin?tab=spiritual",
          createdBy: "النظام",
          readBy: [],
          createdAt: serverTimestamp(),
        });
      })
      .catch(() => {});
  }, [rows.length, summary.khalwaMissing, summary.devMissing, summary.quizMissing, dateKey, isSuperAdmin]);

  const sendReminderToMember = async (r) => {
    if (!r.missing.length) return;
    await sendAppNotification({
      title: `🕊️ تذكير لطيف يا ${(r.name || "").split(" ")[0]}!`,
      body: `متنساش النهاردة: ${r.missing.join(" · ")} — ربنا يبارك يومك!`,
      targetUserId: r.id,
      type: "spiritual_reminder",
      link: "/?tab=home",
      createdBy: profile?.name || "قائد الفريق",
    });
    setBulkMsg(`✓ تم إرسال تذكير خاص إلى ${r.name}`);
    setTimeout(() => setBulkMsg(""), 3000);
  };

  const sendBulkReminders = async () => {
    const targets = rows.filter((r) => r.missing.length > 0);
    if (!targets.length) return;
    if (!confirm(t(`إرسال إشعار تذكير خاص لكل اللي لسه ما خلصوش النهاردة (${targets.length} عضو)؟`, `Send reminders to ${targets.length} members?`))) return;
    setSendingBulk(true);
    try {
      await Promise.all(
        targets.map((r) =>
          sendAppNotification({
            title: `🕊️ تذكير يومي لطيف يا ${(r.name || "").split(" ")[0]}!`,
            body: `لسه باقي لك النهاردة: ${r.missing.join(" · ")} — خُد وقتك مع الرب.`,
            targetUserId: r.id,
            type: "spiritual_reminder",
            link: "/?tab=home",
            createdBy: profile?.name || "قائد الفريق",
          })
        )
      );
      setBulkMsg(`✅ تم إرسال تذكير لكل ${targets.length} عضو بنجاح!`);
      setTimeout(() => setBulkMsg(""), 4000);
    } finally {
      setSendingBulk(false);
    }
  };

  const visible = rows.filter((r) =>
    filterMode === "all" ? true : filterMode === "missing" ? !r.allDone : r.allDone
  );

  return (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl text-gold-400">
            🕊️ {t("متابعة الخلوة والتأمل والسؤال اليومي", "Daily Spiritual Follow-Up")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t("اعرف مين حل السؤال اليومي ومين قرأ التأمل ومين أخد خلوته، وابعتلهم تذكير لطيف بضغطة.", "See who completed today's question, reflection, and quiet time — send loving reminders.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <input type="date" value={dateKey} onChange={(e) => setDateKey(e.target.value)} className="field-input text-xs py-2 w-auto text-ink" />
          <button
            disabled={sendingBulk || summary.total === summary.allDone}
            onClick={sendBulkReminders}
            className="bg-gold-500 text-teal-950 px-4 py-2 rounded-xl text-xs font-bold shadow disabled:opacity-50"
          >
            {sendingBulk ? t("جاري الإرسال...", "Sending...") : `📣 ${t("تذكير كل الباقيين", "Remind All Pending")}`}
          </button>
        </div>
      </div>

      {bulkMsg && <p className="text-xs font-bold text-good text-center">{bulkMsg}</p>}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="card p-4 text-center">
          <p className="font-display font-extrabold text-2xl text-good">{summary.allDone}/{summary.total}</p>
          <p className="text-xs opacity-65">{t("خلّصوا التلاتة", "Completed all 3")}</p>
        </div>
        <div className="card p-4 text-center">
          <p className="font-display font-extrabold text-2xl text-bad">{summary.quizMissing}</p>
          <p className="text-xs opacity-65">🧠 {t("محلّوش السؤال", "Missed Quiz")}</p>
        </div>
        <div className="card p-4 text-center">
          <p className="font-display font-extrabold text-2xl text-bad">{summary.devMissing}</p>
          <p className="text-xs opacity-65">📖 {t("ما قروش التأمل", "Missed Reflection")}</p>
        </div>
        <div className="card p-4 text-center">
          <p className="font-display font-extrabold text-2xl text-bad">{summary.khalwaMissing}</p>
          <p className="text-xs opacity-65">🙏 {t("ما خدوش الخلوة", "Missed Quiet Time")}</p>
        </div>
      </div>

      <div className="flex gap-1.5 text-xs font-bold">
        <button onClick={() => setFilterMode("all")} className={`px-3 py-1.5 rounded-xl border ${filterMode === "all" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"}`}>{t("الكل", "All")} ({rows.length})</button>
        <button onClick={() => setFilterMode("missing")} className={`px-3 py-1.5 rounded-xl border ${filterMode === "missing" ? "bg-bad text-white border-bad" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"}`}>⏳ {t("لسه ناقصهم", "Pending")} ({rows.filter((r) => !r.allDone).length})</button>
        <button onClick={() => setFilterMode("done")} className={`px-3 py-1.5 rounded-xl border ${filterMode === "done" ? "bg-good text-white border-good" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"}`}>✅ {t("مكتملين", "Done")} ({summary.allDone})</button>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-xs font-body">
          <thead>
            <tr className="border-b border-ink/10 dark:border-white/10 bg-sand-50 dark:bg-white/5 opacity-80">
              <th className="py-2.5 px-3 text-start">{t("العضو", "Member")}</th>
              <th className="py-2.5 px-2 text-center">🧠 {t("السؤال", "Quiz")}</th>
              <th className="py-2.5 px-2 text-center">📖 {t("التأمل", "Reflect")}</th>
              <th className="py-2.5 px-2 text-center">🙏 {t("الخلوة", "Khalwa")}</th>
              <th className="py-2.5 px-3 text-center">{t("تذكير", "Remind")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/5 dark:divide-white/5">
            {visible.map((r) => {
              const firstName = (r.name || "").split(" ")[0];
              const phone = r.whatsapp || r.phone || "";
              const waMsg = `سلام يا ${firstName} ❤️ تذكير محبة من خدمة الرياضة بمصر — متنساش النهاردة: ${r.missing.join(" · ")} 🙏`;
              return (
                <tr key={r.id}>
                  <td className="py-2.5 px-3">
                    <p className="font-bold">{r.name}</p>
                    <p className="text-[10px] opacity-55">{r.teamName || "—"}</p>
                  </td>
                  <td className="py-2.5 px-2 text-center text-base">{r.quizDone ? "✅" : "⏳"}</td>
                  <td className="py-2.5 px-2 text-center text-base">{r.devDone ? "✅" : "⏳"}</td>
                  <td className="py-2.5 px-2 text-center text-base">{r.khalwaDone ? "✅" : "⏳"}</td>
                  <td className="py-2.5 px-3 text-center">
                    {r.allDone ? (
                      <span className="text-[10px] text-good font-bold">✨ {t("تمام", "Done")}</span>
                    ) : (
                      <div className="flex items-center justify-center gap-1.5">
                        <button onClick={() => sendReminderToMember(r)} className="px-2 py-1 rounded-lg bg-teal-900 text-sand-50 text-[10px] font-bold">
                          🔔 {t("إشعار", "Ping")}
                        </button>
                        {phone && (
                          <a href={getWhatsAppLink(phone, waMsg)} target="_blank" rel="noreferrer" className="px-2 py-1 rounded-lg bg-[#25D366] text-white text-[10px] font-bold">
                            💬
                          </a>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
