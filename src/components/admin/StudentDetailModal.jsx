import { useEffect, useMemo, useState } from "react";
import { addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { setMemberBlockedState, syncUserPublicLists } from "../../lib/memberCleanup";
import { calculateAge } from "../../lib/constants";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/AppSettingsContext";
import {
  POINTS_PER_ATTENDANCE,
  computeAttendanceStats,
  formatArabicDate,
  formatBirthDateArabic,
  getCommitteeLabel,
  getTelLink,
  getWhatsAppLink,
  isBirthdayToday,
} from "../../lib/constants";
import CertificateModal from "../CertificateModal";

export default function StudentDetailModal({ student, onClose }) {
  const { user, profile, isSuperAdmin, isTeamAdmin, isSchoolAdmin, mergedTeams, mergedSchools } = useAuth();
  const { t, lang } = useSettings();
  const [careNotes, setCareNotes] = useState([]);
  const [newCareNote, setNewCareNote] = useState("");
  const canSeeCareNotes = isSuperAdmin || isTeamAdmin || isSchoolAdmin;
  const [schoolId, setSchoolId] = useState(student?.schoolId || "");
  const [attendance, setAttendance] = useState([]);
  const [meetings, setMeetings] = useState({});
  const [excuses, setExcuses] = useState([]);
  const [blocked, setBlocked] = useState(!!student?.blocked);
  const [liveAdminIds, setLiveAdminIds] = useState(
    Array.from(new Set([...(student?.adminTeamIds || []), ...(student?.adminTeamId ? [student.adminTeamId] : [])]))
  );
  const [liveSchoolAdminIds, setLiveSchoolAdminIds] = useState(student?.adminSchoolIds || []);
  const [livePledgeIds, setLivePledgeIds] = useState(student?.pledgeOfficerTeamIds || []);
  const [liveExcuseIds, setLiveExcuseIds] = useState(student?.excuseOfficerTeamIds || []);
  const [liveWarehouseAdmin, setLiveWarehouseAdmin] = useState(!!student?.warehouseAdmin);
  const [liveReportsAdmin, setLiveReportsAdmin] = useState(!!student?.reportsAdmin);
  const [liveDevotionalAdmin, setLiveDevotionalAdmin] = useState(!!student?.devotionalAdmin);
  const [liveBirthdayAdmin, setLiveBirthdayAdmin] = useState(!!student?.birthdayAdmin);
  const [birthDateInput, setBirthDateInput] = useState(student?.birthDate || "");
  const [savingBd, setSavingBd] = useState(false);
  const [showCert, setShowCert] = useState(false);

  useEffect(() => {
    setBirthDateInput(student?.birthDate || "");
  }, [student?.id, student?.birthDate]);

  useEffect(() => {
    if (!student?.id) return;
    const u1 = onSnapshot(query(collection(db, "attendanceRecords"), where("studentId", "==", student.id)), (s) =>
      setAttendance(s.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u2 = onSnapshot(collection(db, "meetings"), (s) => {
      const map = {};
      s.docs.forEach((d) => { map[d.id] = { id: d.id, ...d.data() }; });
      setMeetings(map);
    });
    const u3 = onSnapshot(query(collection(db, "excuses"), where("studentId", "==", student.id)), (s) =>
      setExcuses(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)))
    );
    const u4 = canSeeCareNotes
      ? onSnapshot(query(collection(db, "leaderNotes"), where("studentId", "==", student.id)), (s) =>
          setCareNotes(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)))
        )
      : () => {};
    return () => { u1(); u2(); u3(); u4(); };
  }, [student?.id, canSeeCareNotes]);

  const addCareNote = async (e) => {
    e.preventDefault();
    if (!newCareNote.trim() || !student?.id) return;
    await addDoc(collection(db, "leaderNotes"), {
      studentId: student.id,
      teamId: student.teamId || null,
      text: newCareNote.trim(),
      authorId: user?.uid || "",
      authorName: profile?.name || "قائد",
      createdAt: serverTimestamp(),
    });
    setNewCareNote("");
  };

  const currentYear = new Date().getFullYear();
  const yearStats = useMemo(() => computeAttendanceStats(attendance, meetings, currentYear), [attendance, meetings, currentYear]);
  const allStats = useMemo(() => computeAttendanceStats(attendance, meetings, null), [attendance, meetings]);

  if (!student) return null;

  const isLeader = liveAdminIds.length > 0;
  const waPhone = student.whatsapp || student.phone || "";
  const bdayToday = isBirthdayToday(student.birthDate);

  const assignSchool = async (e) => {
    const newSchoolId = e.target.value;
    setSchoolId(newSchoolId);
    const school = mergedSchools.find((s) => s.id === newSchoolId);
    await updateDoc(doc(db, "students", student.id), {
      schoolId: newSchoolId || null,
      schoolName: school?.name || "",
    });
  };

  const toggleTeamAdmin = async (team) => {
    const has = liveAdminIds.includes(team.id);
    const next = has ? liveAdminIds.filter((id) => id !== team.id) : [...liveAdminIds, team.id];
    setLiveAdminIds(next);
    await updateDoc(doc(db, "students", student.id), {
      adminTeamIds: has ? arrayRemove(team.id) : arrayUnion(team.id),
      adminTeamId: next[0] || null,
      accountRole: next.length > 0 ? "leader" : "member",
      ...(has ? {} : { leaderApprovalStatus: "approved" }),
    });
    await updateDoc(doc(db, "teams", team.id), {
      adminIds: has ? arrayRemove(student.id) : arrayUnion(student.id),
    }).catch(() => {});
  };

  const toggleSchoolAdmin = async (sc) => {
    const has = liveSchoolAdminIds.includes(sc.id);
    const next = has ? liveSchoolAdminIds.filter((id) => id !== sc.id) : [...liveSchoolAdminIds, sc.id];
    setLiveSchoolAdminIds(next);
    await updateDoc(doc(db, "students", student.id), {
      adminSchoolIds: has ? arrayRemove(sc.id) : arrayUnion(sc.id),
    });
  };

  const togglePledgeOfficer = async (team) => {
    const has = livePledgeIds.includes(team.id);
    const next = has ? livePledgeIds.filter((id) => id !== team.id) : [...livePledgeIds, team.id];
    setLivePledgeIds(next);
    await updateDoc(doc(db, "students", student.id), {
      pledgeOfficerTeamIds: has ? arrayRemove(team.id) : arrayUnion(team.id),
    });
  };

  const toggleExcuseOfficer = async (team) => {
    const has = liveExcuseIds.includes(team.id);
    const next = has ? liveExcuseIds.filter((id) => id !== team.id) : [...liveExcuseIds, team.id];
    setLiveExcuseIds(next);
    await updateDoc(doc(db, "students", student.id), {
      excuseOfficerTeamIds: has ? arrayRemove(team.id) : arrayUnion(team.id),
    });
  };

  const toggleSimpleRole = async (field, setter, current) => {
    setter(!current);
    await updateDoc(doc(db, "students", student.id), { [field]: !current });
  };

  const toggleBlock = async () => {
    const next = !blocked;
    setBlocked(next);
    await setMemberBlockedState(student, next);
  };

  const saveBirthDate = async () => {
    if (!birthDateInput) return;
    setSavingBd(true);
    try {
      const autoAge = calculateAge(birthDateInput);
      const patch = { birthDate: birthDateInput, ...(autoAge !== null ? { age: autoAge } : {}) };
      await updateDoc(doc(db, "students", student.id), patch);
      await syncUserPublicLists(student.id, { ...student, ...patch, blocked });
      alert(t("تم حفظ تاريخ الميلاد ومزامنته في أعياد الميلاد ✓", "Birthday saved & synced ✓"));
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingBd(false);
    }
  };

  const clearBirthDate = async () => {
    if (!confirm(t(`مسح تاريخ ميلاد "${student.name}"؟`, `Clear birthday?`))) return;
    setSavingBd(true);
    try {
      await updateDoc(doc(db, "students", student.id), { birthDate: "" });
      await syncUserPublicLists(student.id, { ...student, birthDate: "", blocked });
      setBirthDateInput("");
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingBd(false);
    }
  };

  const rows = [
    [t("حالة العضوية", "Membership"), student.memberStatus === "old_member" ? t("🏅 عضو قديم", "🏅 Existing") : t("🌱 عضو جديد", "🌱 New")],
    [t("المدرسة", "School"), student.schoolName || "—"],
    [t("أدمن مدرسة؟", "School Admin?"), liveSchoolAdminIds.length ? liveSchoolAdminIds.map((id) => mergedSchools.find((s) => s.id === id)?.name || id).join("، ") : t("لا", "No")],
    [t("أدمن فريق؟", "Team Admin?"), liveAdminIds.length ? liveAdminIds.map((id) => mergedTeams.find((tm) => tm.id === id)?.name || id).join("، ") : t("لا", "No")],
    [t("مسؤول التعهد؟", "Pledge Officer?"), livePledgeIds.length ? livePledgeIds.map((id) => mergedTeams.find((tm) => tm.id === id)?.name || id).join("، ") : t("لا", "No")],
    [t("اللجان", "Committees"), (student.committees || []).length ? student.committees.map((c) => getCommitteeLabel(c, lang)).join("، ") : "—"],
    [t("الإيميل", "Email"), student.email],
    [t("رقم التليفون", "Phone"), student.phone || "—"],
    [t("رقم الواتساب", "WhatsApp"), waPhone || "—"],
    [t("تاريخ الميلاد", "Birthday"), formatBirthDateArabic(student.birthDate, lang)],
    [t("السن", "Age"), student.age ? `${student.age}` : "—"],
    [t("المنطقة", "Region"), student.region || "—"],
    [t("الفريق", "Team"), student.teamName || "—"],
    [t("النوع", "Gender"), student.gender === "male" ? t("ولد", "Male") : t("بنت", "Female")],
    [t("هيقدم إيه للفريق", "Contribution"), student.contribution || "—"],
    [t("التعهد المدفوع", "Paid Pledges"), `${(student.paidMonths || []).length} ${t("شهر", "months")}`],
  ];

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="card max-w-xl w-full p-6 max-h-[90vh] overflow-y-auto space-y-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {student.photoURL ? (
              <img src={student.photoURL} className="w-16 h-16 rounded-full object-cover border-2 border-gold-500 shadow" alt={student.name} />
            ) : (
              <div className="w-16 h-16 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-display font-bold text-xl">{student.name?.[0]}</div>
            )}
            <div>
              <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">{student.name}</h3>
              <p className="text-xs font-body text-ink/60 dark:text-sand-100/60">
                {t("فريق", "Team")} {student.teamName} · {isLeader ? t("أدمن فريق", "Team Admin") : t("عضو", "Member")}
              </p>
              {bdayToday && <span className="inline-block mt-1 text-[11px] bg-gold-500 text-teal-950 font-bold px-2 py-0.5 rounded-full">🎂 {t("عيد ميلاده النهاردة!", "Birthday today!")}</span>}
            </div>
          </div>
          <button onClick={onClose} className="text-lg">✕</button>
        </div>

        {/* تواصل سريع */}
        {(student.phone || waPhone) && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {student.phone && <a href={getTelLink(student.phone)} className="text-center bg-teal-900 text-sand-50 py-2.5 rounded-xl text-xs font-body font-bold">📞 {t("اتصال", "Call")}</a>}
            {waPhone && <a href={getWhatsAppLink(waPhone, `أهلاً ${student.name}`)} target="_blank" rel="noreferrer" className="text-center bg-good text-white py-2.5 rounded-xl text-xs font-body font-bold">💬 {t("واتساب", "WhatsApp")}</a>}
            {isSuperAdmin && (
              <button onClick={toggleBlock} className={`py-2.5 rounded-xl text-xs font-body font-bold ${blocked ? "bg-good text-white" : "bg-bad/15 text-bad"}`}>
                {blocked ? t("فك البلوك", "Unblock") : t("🚫 بلوك", "🚫 Block")}
              </button>
            )}
          </div>
        )}

        {/* ملخص الحضور والأحداث والنقاط */}
        <div className="grid grid-cols-4 gap-2 bg-sand-50 dark:bg-white/5 rounded-xl p-3 text-center">
          <div><p className="font-display font-extrabold text-xl text-good">{yearStats.presentCount}</p><p className="text-[11px] opacity-60">{t("حضر", "Present")}</p></div>
          <div><p className="font-display font-extrabold text-xl text-bad">{yearStats.absentCount}</p><p className="text-[11px] opacity-60">{t("غاب", "Absent")}</p></div>
          <div><p className="font-display font-extrabold text-xl text-teal-900 dark:text-sand-50">{allStats.eventsAttendedCount}</p><p className="text-[11px] opacity-60">{t("أحداث", "Events")}</p></div>
          <div><p className="font-display font-extrabold text-xl text-gold-600 dark:text-gold-400">{yearStats.points}</p><p className="text-[11px] opacity-60">{t("نقاط", "Points")}</p></div>
        </div>

        {/* سجل اللقاءات بالاسم */}
        {allStats.all.length > 0 && (
          <div className="space-y-1.5">
            <h4 className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">{t("سجل اللقاءات والأحداث", "Sessions Log")}</h4>
            <div className="max-h-36 overflow-y-auto divide-y divide-ink/5 dark:divide-white/10 border border-ink/10 dark:border-white/10 rounded-xl">
              {allStats.all.map((r) => (
                <div key={r.id || r.meetingId} className="px-3 py-2 flex items-center justify-between gap-2 text-xs font-body">
                  <div>
                    <p className="font-bold">{r.meetingType === "event" ? "🎉 " : ""}{r.meetingTitle}</p>
                    <p className="text-[10px] opacity-50">{formatArabicDate(r.dateObj, lang)}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full font-bold ${r.present ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>
                    {r.present ? `+${POINTS_PER_ATTENDANCE}` : "0"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ملاحظات الافتقاد السرية للقادة فقط */}
        {canSeeCareNotes && (
          <div className="space-y-2 pt-2 border-t border-ink/10 dark:border-white/10">
            <h4 className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">
              📝 {t("ملاحظات افتقاد سرية (للقادة فقط)", "Private Leader Care Notes")}
            </h4>
            <form onSubmit={addCareNote} className="flex gap-2">
              <input
                value={newCareNote}
                onChange={(e) => setNewCareNote(e.target.value)}
                placeholder={t("مثال: كلمناه الثلاثاء، عنده امتحانات...", "e.g., Called Tuesday, has exams...")}
                className="field-input text-xs py-1.5 flex-1"
              />
              <button className="bg-teal-900 text-sand-50 px-3 py-1.5 rounded-xl text-xs font-bold shrink-0">
                {t("حفظ", "Save")}
              </button>
            </form>
            <div className="max-h-32 overflow-y-auto space-y-1.5">
              {careNotes.map((cn) => (
                <div key={cn.id} className="bg-gold-500/10 rounded-xl px-3 py-2 text-xs flex items-start justify-between gap-2">
                  <div>
                    <p className="font-body leading-5">{cn.text}</p>
                    <p className="text-[10px] opacity-55">{cn.authorName} · {formatArabicDate(cn.createdAt, lang)}</p>
                  </div>
                  {(isSuperAdmin || cn.authorId === user?.uid) && (
                    <button type="button" onClick={() => deleteDoc(doc(db, "leaderNotes", cn.id))} className="text-bad text-[10px] font-bold shrink-0">
                      ✕
                    </button>
                  )}
                </div>
              ))}
              {careNotes.length === 0 && <p className="text-[11px] opacity-45">{t("لا توجد ملاحظات بعد.", "No care notes yet.")}</p>}
            </div>
          </div>
        )}

        {/* تفاصيل العضو */}
        <div className="space-y-1">
          {rows.map(([l, v]) => (
            <div key={l} className="flex justify-between gap-4 text-xs sm:text-sm font-body border-b border-ink/5 dark:border-white/10 py-1.5">
              <span className="opacity-55">{l}</span>
              <span className="font-medium text-left">{v}</span>
            </div>
          ))}
        </div>

        {isSuperAdmin && (
          <div className="space-y-3 pt-2 border-t border-ink/10 dark:border-white/10">
            <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-body bg-gold-500/10 p-2.5 rounded-xl border border-gold-500/30">
              <span className="font-bold text-teal-950 dark:text-gold-400">🎂 {t("تعديل / إضافة تاريخ الميلاد:", "Set Birthday:")}</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={birthDateInput}
                  onChange={(e) => setBirthDateInput(e.target.value)}
                  className="field-input w-auto py-1 text-xs"
                />
                <button
                  type="button"
                  disabled={savingBd || !birthDateInput}
                  onClick={saveBirthDate}
                  className="bg-gold-500 text-teal-950 px-3 py-1.5 rounded-lg font-bold disabled:opacity-45"
                >
                  {savingBd ? "..." : t("حفظ", "Save")}
                </button>
                {birthDateInput && (
                  <button
                    type="button"
                    disabled={savingBd}
                    onClick={clearBirthDate}
                    className="bg-bad/15 text-bad px-2 py-1.5 rounded-lg font-bold"
                    title={t("مسح التاريخ", "Clear")}
                  >
                    🗑️
                  </button>
                )}
              </div>
            </div>
            <div className="flex justify-between items-center gap-3 text-xs font-body">
              <span className="font-bold">{t("نقل لمدرسة:", "School:")}</span>
              <select value={schoolId} onChange={assignSchool} className="field-input w-auto py-1 text-xs">
                <option value="">{t("بدون", "None")}</option>
                {mergedSchools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <p className="text-xs font-bold mb-1.5">{t("أدمن فريق:", "Team Admin:")}</p>
              <div className="flex flex-wrap gap-1.5">
                {mergedTeams.map((tm) => (
                  <button key={tm.id} type="button" onClick={() => toggleTeamAdmin(tm)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${liveAdminIds.includes(tm.id) ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
                    {liveAdminIds.includes(tm.id) ? `✓ ${tm.name}` : `+ ${tm.name}`}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-bold mb-1.5">{t("مسؤول التعهد:", "Pledge Officer:")}</p>
              <div className="flex flex-wrap gap-1.5">
                {mergedTeams.map((tm) => (
                  <button key={tm.id} type="button" onClick={() => togglePledgeOfficer(tm)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${livePledgeIds.includes(tm.id) ? "bg-good text-white border-good" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
                    {livePledgeIds.includes(tm.id) ? `💰 ${tm.name}` : `+ ${tm.name}`}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-bold mb-1.5">{t("أدمن الاعتذارات لكل فريق:", "Excuse Admin:")}</p>
              <div className="flex flex-wrap gap-1.5">
                {mergedTeams.map((tm) => (
                  <button key={tm.id} type="button" onClick={() => toggleExcuseOfficer(tm)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${liveExcuseIds.includes(tm.id) ? "bg-teal-800 text-gold-400 border-teal-800" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
                    {liveExcuseIds.includes(tm.id) ? `📩 ${tm.name}` : `+ ${tm.name}`}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => toggleSimpleRole("warehouseAdmin", setLiveWarehouseAdmin, liveWarehouseAdmin)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${liveWarehouseAdmin ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
                {liveWarehouseAdmin ? t("📦 أدمن المخزن ✓", "📦 Warehouse Admin ✓") : t("+ أدمن المخزن", "+ Warehouse Admin")}
              </button>
              <button type="button" onClick={() => toggleSimpleRole("reportsAdmin", setLiveReportsAdmin, liveReportsAdmin)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${liveReportsAdmin ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
                {liveReportsAdmin ? t("📑 أدمن التقارير ✓", "📑 Reports Admin ✓") : t("+ أدمن التقارير", "+ Reports Admin")}
              </button>
              <button type="button" onClick={() => toggleSimpleRole("devotionalAdmin", setLiveDevotionalAdmin, liveDevotionalAdmin)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${liveDevotionalAdmin ? "bg-teal-800 text-gold-400 border-teal-800" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
                {liveDevotionalAdmin ? t("📖 أدمن التأمل ✓", "📖 Reflection Writer ✓") : t("+ أدمن التأمل", "+ Reflection Writer")}
              </button>
              <button type="button" onClick={() => toggleSimpleRole("birthdayAdmin", setLiveBirthdayAdmin, liveBirthdayAdmin)} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${liveBirthdayAdmin ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
                {liveBirthdayAdmin ? t("🎂 أدمن أعياد الميلاد ✓", "🎂 Birthday Admin ✓") : t("+ أدمن أعياد الميلاد", "+ Birthday Admin")}
              </button>
            </div>
            <div>
              <p className="text-xs font-bold mb-1.5">{t("أدمن مدرسة:", "School Admin:")}</p>
              <div className="flex flex-wrap gap-1.5">
                {mergedSchools.map((sc) => (
                  <button key={sc.id} type="button" onClick={() => toggleSchoolAdmin(sc)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${liveSchoolAdminIds.includes(sc.id) ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
                    {liveSchoolAdminIds.includes(sc.id) ? `🏫 ${sc.name}` : `+ ${sc.name}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowCert(true)}
            className="flex-1 bg-gold-500 hover:bg-gold-600 text-teal-950 font-body font-bold py-2.5 rounded-xl text-sm"
          >
            🏅 {t("شهادة تقدير", "Certificate")}
          </button>
          <button onClick={onClose} className="flex-1 bg-teal-900 text-sand-50 font-body font-semibold py-2.5 rounded-xl">{t("إغلاق", "Close")}</button>
        </div>
        <CertificateModal
          open={showCert}
          onClose={() => setShowCert(false)}
          memberName={student.name}
          teamName={student.teamName}
          year={currentYear}
          presentCount={yearStats.presentCount ?? yearStats.present?.length ?? 0}
          points={yearStats.points ?? 0}
        />
      </div>
    </div>
  );
}
