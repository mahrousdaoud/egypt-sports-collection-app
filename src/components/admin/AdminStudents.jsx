import { useEffect, useMemo, useState } from "react";
import { collection, doc, onSnapshot, orderBy, query, updateDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { deleteMemberCompletely, syncUserPublicLists } from "../../lib/memberCleanup";
import { sendAppNotification } from "../../lib/notifications";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/AppSettingsContext";
import StudentDetailModal from "./StudentDetailModal";
import {
  COMMITTEES,
  POINTS_PER_ATTENDANCE,
  calculateAge,
  formatBirthDateArabic,
  getCommitteeLabel,
  getTelLink,
  getWhatsAppLink,
} from "../../lib/constants";

export default function AdminStudents() {
  const { isSuperAdmin, adminTeamIds, adminSchoolIds, mergedTeams, mergedSchools } = useAuth();
  const { t, lang } = useSettings();
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [schoolFilter, setSchoolFilter] = useState("");
  const [committeeFilter, setCommitteeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState(null);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [bdDrafts, setBdDrafts] = useState({});
  const [savingBdId, setSavingBdId] = useState("");
  const [editingBdId, setEditingBdId] = useState("");

  const saveQuickBirthday = async (s) => {
    const val = bdDrafts[s.id] ?? s.birthDate ?? "";
    if (!val) return;
    setSavingBdId(s.id);
    try {
      const autoAge = calculateAge(val);
      const patch = { birthDate: val, ...(autoAge !== null ? { age: autoAge } : {}) };
      await updateDoc(doc(db, "students", s.id), patch);
      await syncUserPublicLists(s.id, { ...s, ...patch });
      setBdDrafts((prev) => {
        const next = { ...prev };
        delete next[s.id];
        return next;
      });
      setEditingBdId("");
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingBdId("");
    }
  };

  const clearQuickBirthday = async (s) => {
    if (!confirm(t(`مسح تاريخ ميلاد "${s.name}"؟`, `Clear "${s.name}"'s birthday?`))) return;
    setSavingBdId(s.id);
    try {
      const patch = { birthDate: "" };
      await updateDoc(doc(db, "students", s.id), patch);
      await syncUserPublicLists(s.id, { ...s, ...patch });
      setEditingBdId("");
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingBdId("");
    }
  };

  useEffect(() => {
    if (isSuperAdmin) {
      return onSnapshot(query(collection(db, "students"), orderBy("name", "asc")), (s) =>
        setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
    }
    if (adminTeamIds.length > 0) {
      return onSnapshot(query(collection(db, "students"), where("teamId", "in", adminTeamIds.slice(0, 10))), (s) =>
        setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
    }
    if (adminSchoolIds.length > 0) {
      return onSnapshot(query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), (s) =>
        setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
    }
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => {
    const done = (s) => setAttendance(s.docs.map((d) => ({ id: d.id, ...d.data() })));
    if (isSuperAdmin) return onSnapshot(collection(db, "attendanceRecords"), done);
    if (adminTeamIds.length > 0) return onSnapshot(query(collection(db, "attendanceRecords"), where("teamId", "in", adminTeamIds.slice(0, 10))), done);
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "attendanceRecords"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  const currentYear = new Date().getFullYear();

  const statsByStudent = useMemo(() => {
    const map = {};
    attendance.forEach((r) => {
      if (!map[r.studentId]) map[r.studentId] = { present: 0, absent: 0, yearPresent: 0, events: 0 };
      const rYear = r.year || (r.meetingDate?.toDate ? r.meetingDate.toDate().getFullYear() : currentYear);
      if (r.present === true) {
        map[r.studentId].present += 1;
        if (rYear === currentYear) map[r.studentId].yearPresent += 1;
        if (r.meetingType === "event") map[r.studentId].events += 1;
      } else if (r.present === false) {
        map[r.studentId].absent += 1;
      }
    });
    return map;
  }, [attendance, currentYear]);

  const remove = async (student) => {
    if (confirm(t(`متأكد إنك عايز تحذف "${student.name}" نهائياً من التطبيق وكل أعياد الميلاد والسجلات؟`, `Permanently delete "${student.name}" from the entire app?`))) {
      await deleteMemberCompletely(student);
    }
  };

  const scoped = students.filter((s) =>
    isSuperAdmin || adminTeamIds.includes(s.teamId) || (s.schoolId && adminSchoolIds.includes(s.schoolId))
  );

  const missingBirthdayMembers = scoped.filter((s) => !s.blocked && s.approvalStatus !== "rejected" && !s.birthDate);

  const sendBirthdayReminders = async () => {
    if (!missingBirthdayMembers.length) return;
    if (!confirm(t(`إرسال تذكير خاص لـ ${missingBirthdayMembers.length} عضو لإضافة تاريخ ميلادهم؟`, `Send reminder to ${missingBirthdayMembers.length} members?`))) return;
    setSendingReminders(true);
    try {
      await Promise.all(
        missingBirthdayMembers.map((m) =>
          sendAppNotification({
            title: "🎂 سجّل تاريخ ميلادك عشان نحتفل بيك!",
            body: "افتح الصفحة الرئيسية وهتلاقي خانة تضيف فيها تاريخ ميلادك في ثانية عشان يظهر في قسم أعياد الميلاد 🎉",
            targetUserId: m.id,
            type: "birthday",
            link: "/?tab=home",
            createdBy: "إدارة خدمة الرياضة بمصر",
          }).catch(() => {})
        )
      );
      alert(t(`تم إرسال التذكير لـ ${missingBirthdayMembers.length} عضو ✓`, `Reminders sent ✓`));
    } finally {
      setSendingReminders(false);
    }
  };

  const filtered = scoped.filter((s) => {
    const q = `${s.name} ${s.teamName} ${s.schoolName || ""} ${s.region} ${s.phone} ${s.whatsapp || ""}`.toLowerCase();
    const matchStatus = !statusFilter
      ? true
      : statusFilter === "no_birthday"
        ? (!s.blocked && s.approvalStatus !== "rejected" && !s.birthDate)
        : (s.memberStatus || "new_member") === statusFilter;
    return (
      q.includes(search.toLowerCase()) &&
      (!teamFilter || s.teamId === teamFilter) &&
      (!schoolFilter || s.schoolId === schoolFilter) &&
      (!committeeFilter || (s.committees || []).includes(committeeFilter)) &&
      matchStatus
    );
  });

  const exportCSV = () => {
    const headers = [
      "الاسم", "حالة العضوية", "المدرسة", "اللجان", "أدمن فريق", "أدمن مدرسة", "مسؤول تعهد",
      "الفريق", "رقم التليفون", "رقم الواتساب", "تاريخ الميلاد", "المنطقة", "السن", "النوع",
      "عدد الحضور", "عدد الغياب", "الأحداث التي حضرها", `نقاط ${currentYear}`, "التعهد المدفوع (شهور)", "الحالة",
    ];
    const rows = filtered.map((s) => {
      const st = statsByStudent[s.id] || { present: 0, absent: 0, yearPresent: 0, events: 0 };
      const teamAdminNames = (s.adminTeamIds || []).map((id) => mergedTeams.find((tm) => tm.id === id)?.name || id).join(" - ");
      const schoolAdminNames = (s.adminSchoolIds || []).map((id) => mergedSchools.find((sc) => sc.id === id)?.name || id).join(" - ");
      const officerNames = (s.pledgeOfficerTeamIds || []).map((id) => mergedTeams.find((tm) => tm.id === id)?.name || id).join(" - ");
      const committeesStr = (s.committees || []).map((c) => getCommitteeLabel(c, "ar")).join(" - ");
      return [
        `"${(s.name || "").replace(/"/g, '""')}"`,
        s.memberStatus === "old_member" ? "عضو قديم" : "عضو جديد",
        s.schoolName || "",
        `"${committeesStr}"`,
        `"${teamAdminNames}"`,
        `"${schoolAdminNames}"`,
        `"${officerNames}"`,
        s.teamName || "",
        s.phone || "",
        s.whatsapp || s.phone || "",
        s.birthDate || "",
        `"${(s.region || "").replace(/"/g, '""')}"`,
        s.age || "",
        s.gender === "male" ? "ولد" : "بنت",
        st.present,
        st.absent,
        st.events,
        st.yearPresent * POINTS_PER_ATTENDANCE,
        (s.paidMonths || []).length,
        s.blocked ? "محظور" : "نشط",
      ];
    });
    const csvContent = "\uFEFF" + [headers, ...rows].map((row) => row.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "كشف_أعضاء_الخدمة.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {missingBirthdayMembers.length > 0 && (
        <div className="bg-gold-500/15 border border-gold-500/40 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-body">
          <span className="font-bold text-teal-950 dark:text-gold-400">
            🎂 {t(`فيه ${missingBirthdayMembers.length} عضو لسه مسجلوش تاريخ ميلادهم`, `${missingBirthdayMembers.length} members are missing birthdays`)}
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter("no_birthday")}
              className="bg-white dark:bg-[#1E1417] border border-gold-500/50 px-3 py-1.5 rounded-lg font-bold"
            >
              {t("عرضهم", "Show them")}
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                disabled={sendingReminders}
                onClick={sendBirthdayReminders}
                className="bg-teal-900 text-sand-50 px-3 py-1.5 rounded-lg font-bold disabled:opacity-50"
              >
                {sendingReminders ? "..." : t("🔔 ابعت لهم تذكير خاص", "🔔 Remind them")}
              </button>
            )}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input
          placeholder={t("دور بالاسم أو الموبايل أو الواتساب أو المنطقة...", "Search name, phone, region...")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="field-input flex-1 min-w-[200px] text-xs"
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="field-input w-auto text-xs">
          <option value="">{t("كل الأعضاء", "All")}</option>
          <option value="old_member">{t("🏅 قدامى", "🏅 Existing")}</option>
          <option value="new_member">{t("🌱 جدد", "🌱 New")}</option>
          <option value="no_birthday">{t(`🎂 بدون تاريخ ميلاد (${missingBirthdayMembers.length})`, `🎂 Missing birthday (${missingBirthdayMembers.length})`)}</option>
        </select>
        <select value={committeeFilter} onChange={(e) => setCommitteeFilter(e.target.value)} className="field-input w-auto text-xs">
          <option value="">{t("كل اللجان", "All Committees")}</option>
          {COMMITTEES.map((c) => <option key={c.id} value={c.id}>{lang === "ar" ? c.ar : c.en}</option>)}
        </select>
        {isSuperAdmin && (
          <>
            <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="field-input w-auto text-xs">
              <option value="">{t("كل الفرق", "All Teams")}</option>
              {mergedTeams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
            </select>
            <select value={schoolFilter} onChange={(e) => setSchoolFilter(e.target.value)} className="field-input w-auto text-xs">
              <option value="">{t("كل المدارس", "All Schools")}</option>
              {mergedSchools.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
            </select>
          </>
        )}
        <button onClick={exportCSV} className="bg-teal-900 text-sand-50 px-4 py-2 rounded-xl text-xs font-body font-bold whitespace-nowrap">
          📥 {t(`تصدير Excel (${filtered.length})`, `Export CSV (${filtered.length})`)}
        </button>
      </div>

      <div className="card overflow-hidden overflow-x-auto">
        <table className="w-full text-sm font-body">
          <thead className="bg-sand-100 dark:bg-white/5 text-xs">
            <tr>
              <th className="text-right px-4 py-3">{t("العضو", "Member")}</th>
              <th className="text-right px-3 py-3">{t("الفريق / المدرسة", "Team / School")}</th>
              <th className="text-right px-3 py-3">{t("الصلاحيات واللجان", "Roles & Committees")}</th>
              <th className="text-right px-3 py-3">{t("الحضور / الأحداث / النقاط", "Attendance / Events / Pts")}</th>
              <th className="text-right px-3 py-3">{t("تواصل", "Contact")}</th>
              {isSuperAdmin && <th className="px-3 py-3"></th>}
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => {
              const isTeamL = (s.adminTeamIds || []).length > 0 || !!s.adminTeamId;
              const isSchoolL = (s.adminSchoolIds || []).length > 0;
              const isOff = (s.pledgeOfficerTeamIds || []).length > 0;
              const st = statsByStudent[s.id] || { present: 0, absent: 0, yearPresent: 0, events: 0 };
              const waPhone = s.whatsapp || s.phone;
              return (
                <tr key={s.id} onClick={() => setSelected(s)} className={`border-t border-ink/5 dark:border-white/10 hover:bg-sand-50 dark:hover:bg-white/5 cursor-pointer ${s.blocked ? "opacity-60" : ""}`}>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <div className="flex items-center gap-2.5">
                      {s.photoURL ? (
                        <img src={s.photoURL} alt="" className="w-9 h-9 rounded-full object-cover border border-gold-500 shrink-0" />
                      ) : (
                        <span className="w-9 h-9 rounded-full bg-teal-900/10 text-teal-900 dark:text-gold-400 flex items-center justify-center text-xs font-bold shrink-0">
                          {s.name?.[0]}
                        </span>
                      )}
                      <div>
                        <p className="font-bold text-teal-950 dark:text-sand-50">
                          {s.name} {s.blocked && <span className="text-[10px] bg-bad text-white px-1.5 rounded">{t("بلوك", "Blocked")}</span>}
                        </p>
                        <p className="text-[11px] text-ink/50 dark:text-sand-100/50 flex items-center gap-1 flex-wrap">
                          <span>
                            {s.memberStatus === "old_member" ? t("🏅 قديم", "🏅 Existing") : t("🌱 جديد", "🌱 New")}
                            {s.birthDate ? ` · 🎂 ${formatBirthDateArabic(s.birthDate, lang)}` : ""}
                          </span>
                          {isSuperAdmin && s.birthDate && !s.blocked && editingBdId !== s.id && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBdDrafts((prev) => ({ ...prev, [s.id]: s.birthDate }));
                                setEditingBdId(s.id);
                              }}
                              title={t("تعديل تاريخ الميلاد", "Edit birthday")}
                              className="text-teal-900 dark:text-gold-400 font-bold hover:underline px-1"
                            >
                              ✏️ {t("تعديل", "Edit")}
                            </button>
                          )}
                        </p>
                        {isSuperAdmin && !s.blocked && (!s.birthDate || editingBdId === s.id) && (
                          <div className="flex items-center gap-1 mt-1" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="date"
                              value={bdDrafts[s.id] ?? s.birthDate ?? ""}
                              onChange={(e) => setBdDrafts((prev) => ({ ...prev, [s.id]: e.target.value }))}
                              className="field-input py-0.5 px-1.5 text-[11px] w-auto"
                            />
                            <button
                              type="button"
                              disabled={!(bdDrafts[s.id] ?? s.birthDate) || savingBdId === s.id}
                              onClick={() => saveQuickBirthday(s)}
                              className="bg-gold-500 text-teal-950 px-2 py-1 rounded-lg text-[10px] font-bold disabled:opacity-40"
                            >
                              {savingBdId === s.id ? "..." : t("حفظ", "Save")}
                            </button>
                            {editingBdId === s.id && (
                              <>
                                <button
                                  type="button"
                                  disabled={savingBdId === s.id}
                                  onClick={() => clearQuickBirthday(s)}
                                  className="bg-bad/15 text-bad px-1.5 py-1 rounded-lg text-[10px] font-bold"
                                  title={t("مسح التاريخ", "Clear")}
                                >
                                  🗑️
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBdId("")}
                                  className="text-[10px] opacity-60 hover:opacity-100 px-1 font-bold"
                                >
                                  ✕
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-xs">
                    <p className="font-bold">{s.teamName}</p>
                    <p className="text-ink/55 dark:text-sand-100/55">{s.schoolName || "—"}</p>
                  </td>
                  <td className="px-3 py-2.5 text-[11px]">
                    <div className="flex flex-wrap gap-1 max-w-[220px]">
                      {s.isAdmin && <span className="bg-teal-950 text-gold-400 px-2 py-0.5 rounded-full font-bold">{t("أدمن عام", "Super")}</span>}
                      {isTeamL && <span className="bg-gold-500/20 text-teal-950 dark:text-gold-400 px-2 py-0.5 rounded-full font-bold">{t("أدمن فريق", "Team Admin")}</span>}
                      {isSchoolL && <span className="bg-teal-900/15 dark:bg-white/15 px-2 py-0.5 rounded-full font-bold">{t("أدمن مدرسة", "School Admin")}</span>}
                      {isOff && <span className="bg-good/15 text-good px-2 py-0.5 rounded-full font-bold">{t("مسؤول تعهد", "Pledge Off.")}</span>}
                      {(s.committees || []).map((c) => (
                        <span key={c} className="bg-sand-100 dark:bg-white/10 px-2 py-0.5 rounded-full">{getCommitteeLabel(c, lang)}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-xs">
                    <span className="text-good font-bold">{st.present}</span> / <span className="text-bad font-bold">{st.absent}</span>
                    <span className="block text-[11px] text-teal-900 dark:text-sand-100/80">🎉 {st.events} {t("حدث", "events")}</span>
                    <span className="block text-[11px] text-gold-600 dark:text-gold-400 font-bold">🏆 {st.yearPresent * POINTS_PER_ATTENDANCE} {t("نقطة", "pts")}</span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <div className="flex gap-1.5">
                      {s.phone && <a href={getTelLink(s.phone)} className="bg-teal-900 text-sand-50 px-2 py-1.5 rounded-lg text-xs">📞</a>}
                      {waPhone && <a href={getWhatsAppLink(waPhone, `أهلاً ${s.name}`)} target="_blank" rel="noreferrer" className="bg-good text-white px-2 py-1.5 rounded-lg text-xs font-bold">💬</a>}
                    </div>
                  </td>
                  {isSuperAdmin && (
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <button onClick={(e) => { e.stopPropagation(); remove(s); }} className="text-bad text-xs font-bold">{t("حذف", "Del")}</button>
                    </td>
                  )}
                </tr>
              );
            })}
            {!filtered.length && (
              <tr><td colSpan={isSuperAdmin ? 6 : 5} className="p-6 text-center text-ink/40 text-sm">{t("لا توجد نتائج مطابقة.", "No matching members.")}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {selected && <StudentDetailModal student={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
