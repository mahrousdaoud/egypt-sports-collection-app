import { useEffect, useMemo, useState } from "react";
import { collection, deleteDoc, doc, getDocs, onSnapshot, updateDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/AppSettingsContext";

const BACKUP_COLLECTIONS = [
  "students",
  "teams",
  "schools",
  "meetings",
  "attendanceRecords",
  "excuses",
  "availability",
  "inventory",
  "leaderProfiles",
  "leaderNotes",
  "prayerRequests",
  "polls",
  "tournaments",
  "matches",
  "drills",
  "quizzes",
  "quizAnswers",
  "suggestions",
  "mediaLibrary",
];

export default function AdminBackupSummary() {
  const { isSuperAdmin, mergedTeams } = useAuth();
  const { t } = useSettings();
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [excuses, setExcuses] = useState([]);
  const [backingUp, setBackingUp] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [alsoClearMeetings, setAlsoClearMeetings] = useState(true);
  const [lastMsg, setLastMsg] = useState("");
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);

  useEffect(() => {
    const u1 = onSnapshot(collection(db, "students"), (s) => setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
    const u2 = onSnapshot(collection(db, "attendanceRecords"), (s) => setAttendance(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
    const u3 = onSnapshot(collection(db, "excuses"), (s) => setExcuses(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return () => { u1(); u2(); u3(); };
  }, []);

  const teamStats = useMemo(() => {
    const yearRecs = attendance.filter((r) => {
      const y = r.year || r.meetingDate?.toDate?.().getFullYear?.() || currentYear;
      return y === Number(year);
    });
    return mergedTeams.map((tm) => {
      const mems = students.filter((s) => s.teamId === tm.id && !s.blocked && (s.approvalStatus || "approved") === "approved");
      const recs = yearRecs.filter((r) => r.teamId === tm.id);
      const present = recs.filter((r) => r.present === true).length;
      const pct = recs.length ? Math.round((present / recs.length) * 100) : 0;
      const paidTotal = mems.reduce((sum, s) => sum + (s.paidMonths?.length || 0), 0);
      const excCount = excuses.filter((e) => e.teamId === tm.id).length;
      return { id: tm.id, name: tm.name, members: mems.length, present, totalRecs: recs.length, pct, paidTotal, excCount };
    });
  }, [students, attendance, excuses, mergedTeams, year, currentYear]);

  const topTen = useMemo(() => {
    const map = {};
    attendance.forEach((r) => {
      const y = r.year || r.meetingDate?.toDate?.().getFullYear?.() || currentYear;
      if (y !== Number(year) || r.present !== true) return;
      map[r.studentId] = (map[r.studentId] || 0) + 1;
    });
    return students
      .map((s) => ({ id: s.id, name: s.name, teamName: s.teamName, count: map[s.id] || 0, points: (map[s.id] || 0) * 5 }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [students, attendance, year, currentYear]);

  const exportFullBackup = async () => {
    if (!isSuperAdmin) return;
    setBackingUp(true);
    setLastMsg("");
    try {
      const dump = { exportedAt: new Date().toISOString(), collections: {} };
      for (const colName of BACKUP_COLLECTIONS) {
        try {
          const snap = await getDocs(collection(db, colName));
          dump.collections[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        } catch {
          dump.collections[colName] = [];
        }
      }
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `rabita_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setLastMsg(`✅ ${t("تم تحميل النسخة الاحتياطية الكاملة بنجاح!", "Full backup downloaded!")}`);
    } catch (err) {
      setLastMsg(`❌ ${err.message}`);
    } finally {
      setBackingUp(false);
    }
  };

  // تصفير آمن لبداية موسم جديد: يرجع كل الناس 0 حضور/غياب/نقاط/أحداث/لقاءات دون المساس بحسابات الأعضاء أو التعهد أو باقي الأقسام
  const resetSeasonStats = async () => {
    if (!isSuperAdmin) return;
    if (resetConfirmText.trim() !== "تصفير") {
      alert(t('اكتب كلمة "تصفير" أولاً للتأكيد.', 'Type "تصفير" first to confirm.'));
      return;
    }
    if (!confirm(t("هل أنت متأكد تماماً؟ يُفضّل تحميل Backup أولاً قبل التصفير.", "Are you sure? Please download a backup first."))) return;
    setResetting(true);
    setLastMsg("");
    try {
      // 1) مسح سجلات الحضور والغياب
      const attSnap = await getDocs(collection(db, "attendanceRecords"));
      await Promise.all(attSnap.docs.map((d) => deleteDoc(d.ref)));

      // 2) تصفير نقاط كل الأعضاء إلى 0
      const stSnap = await getDocs(collection(db, "students"));
      await Promise.all(stSnap.docs.map((d) => updateDoc(doc(db, "students", d.id), { points: 0 })));

      // 3) اختياري: مسح اللقاءات والأحداث وتأكيدات الحضور والاعتذارات والمهام القديمة
      if (alsoClearMeetings) {
        const extraCols = ["meetings", "availability", "excuses", "meetingTasks"];
        for (const colName of extraCols) {
          const snap = await getDocs(collection(db, colName));
          await Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
        }
      }

      setResetConfirmText("");
      setLastMsg(`✅ ${t("تم التصفير بنجاح! كل الناس رجعت 0 وهيبدأ العد تلقائي من أول لقاء أو حدث جديد.", "Reset complete! All stats are now 0 and will count from your next meeting/event.")}`);
    } catch (err) {
      setLastMsg(`❌ ${err.message}`);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-extrabold text-xl text-teal-950 dark:text-gold-400">
            💾 {t("الملخص السنوي والنسخة الاحتياطية", "Annual Summary & Backup")}
          </h2>
          <p className="text-xs opacity-65 font-body">
            {t("ملخص جاهز للطباعة/PDF لكل الفرق + تصدير نسخة احتياطية كاملة على جهازك.", "Printable summary report + full local JSON backup.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="field-input text-xs py-2 w-auto">
            {[currentYear + 1, currentYear, currentYear - 1, 2025].filter((v, i, a) => a.indexOf(v) === i).map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <button onClick={() => window.print()} className="bg-teal-900 text-sand-50 px-3.5 py-2 rounded-xl text-xs font-bold">
            🖨️ {t("طباعة / PDF", "Print / PDF")}
          </button>
          {isSuperAdmin && (
            <button disabled={backingUp} onClick={exportFullBackup} className="bg-gold-500 text-teal-950 px-3.5 py-2 rounded-xl text-xs font-bold shadow">
              {backingUp ? t("جاري التجهيز...", "Exporting...") : `💾 ${t("تحميل Backup كامل", "Download Backup")}`}
            </button>
          )}
        </div>
      </div>

      {lastMsg && <p className="text-xs font-bold text-center">{lastMsg}</p>}

      {isSuperAdmin && (
        <section className="card p-5 border-2 border-bad/30 bg-bad/5 space-y-3 print:hidden">
          <div>
            <h3 className="font-display font-bold text-base text-bad">
              🔄 {t("بدء موسم جديد (تصفير الحضور والغياب واللقاءات والأحداث إلى 0)", "Start Fresh Season (Reset to 0)")}
            </h3>
            <p className="text-xs font-body opacity-80 mt-1 leading-6">
              {t(
                "يمسح سجلات الحضور والغياب ويُرجع نقاط كل الأعضاء إلى 0، ويبدأ العد تلقائياً من أول لقاء أو حدث جديد. بيانات الأعضاء والفرق والمدارس والتعهد والتأملات والمخزن والقادة والألبومات مش هتتلمس أبداً.",
                "Clears attendance & sets every member's points to 0 so counting starts fresh. Members, teams, pledges, devotionals, warehouse, leaders, and albums remain untouched."
              )}
            </p>
          </div>

          <label className="flex items-center gap-2 text-xs font-body font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={alsoClearMeetings}
              onChange={(e) => setAlsoClearMeetings(e.target.checked)}
              className="accent-bad w-4 h-4"
            />
            {t("مسح اللقاءات والأحداث والاعتذارات وتأكيدات الحضور القديمة أيضاً (ليرجع كل شيء 0 فعلياً)", "Also delete old meetings, events, RSVPs & excuses")}
          </label>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              placeholder={t('اكتب كلمة "تصفير" للتأكيد', 'Type "تصفير" to confirm')}
              className="field-input max-w-xs text-xs py-2 border-bad/40"
            />
            <button
              type="button"
              disabled={resetting || resetConfirmText.trim() !== "تصفير"}
              onClick={resetSeasonStats}
              className="bg-bad text-white px-4 py-2 rounded-xl text-xs font-body font-bold disabled:opacity-40"
            >
              {resetting ? t("جاري التصفير...", "Resetting...") : `🔄 ${t("تصفير الآن", "Reset Now")}`}
            </button>
          </div>
          <p className="text-[11px] opacity-65">
            {t("💡 نصيحة: اضغط «💾 تحميل Backup كامل» فوق الأول قبل التصفير احتياطياً.", "💡 Tip: Click Download Backup above first just in case.")}
          </p>
        </section>
      )}

      <section className="card p-5 overflow-x-auto">
        <h3 className="font-display font-bold text-teal-950 dark:text-gold-400 mb-3">
          📊 {t(`ملخص الفرق لعام ${year}`, `Teams Summary — ${year}`)}
        </h3>
        <table className="w-full text-xs font-body">
          <thead>
            <tr className="border-b border-ink/10 dark:border-white/10 opacity-70">
              <th className="py-2 px-2 text-start">{t("الفريق", "Team")}</th>
              <th className="py-2 px-2 text-center">{t("الأعضاء", "Members")}</th>
              <th className="py-2 px-2 text-center">{t("مرات حضور", "Present")}</th>
              <th className="py-2 px-2 text-center">{t("نسبة الالتزام", "Rate")}</th>
              <th className="py-2 px-2 text-center">{t("شهور تعهد مدفوعة", "Paid Months")}</th>
              <th className="py-2 px-2 text-center">{t("الاعتذارات", "Excuses")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/5 dark:divide-white/5">
            {teamStats.map((tm) => (
              <tr key={tm.id}>
                <td className="py-2 px-2 font-bold">{tm.name}</td>
                <td className="py-2 px-2 text-center">{tm.members}</td>
                <td className="py-2 px-2 text-center text-good font-bold">{tm.present}</td>
                <td className="py-2 px-2 text-center font-bold">{tm.pct}%</td>
                <td className="py-2 px-2 text-center">{tm.paidTotal}</td>
                <td className="py-2 px-2 text-center">{tm.excCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card p-5 space-y-2.5">
        <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
          🏆 {t(`أنشط 10 أعضاء في ${year}`, `Top 10 Active Members — ${year}`)}
        </h3>
        <div className="grid sm:grid-cols-2 gap-2">
          {topTen.map((row, idx) => (
            <div key={row.id} className="bg-sand-50 dark:bg-white/5 rounded-xl px-3 py-2 flex items-center justify-between text-xs border border-ink/5 dark:border-white/10">
              <span><b>{idx + 1}.</b> {row.name} <span className="opacity-55">({row.teamName || "—"})</span></span>
              <span className="font-bold text-teal-900 dark:text-gold-400">{row.points} {t("نقطة", "pts")} · {row.count} {t("حضور", "x")}</span>
            </div>
          ))}
          {topTen.length === 0 && <p className="text-xs opacity-45">{t("لا توجد بيانات حضور لهذه السنة.", "No attendance data yet.")}</p>}
        </div>
      </section>
    </div>
  );
}
