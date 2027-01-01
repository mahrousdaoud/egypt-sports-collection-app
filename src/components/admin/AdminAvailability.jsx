import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/AppSettingsContext";
import { POINTS_PER_ATTENDANCE, getTelLink, getWhatsAppLink } from "../../lib/constants";

export default function AdminAvailability() {
  const { isSuperAdmin, adminTeamIds, adminSchoolIds } = useAuth();
  const { t, lang } = useSettings();
  const [meetings, setMeetings] = useState([]);
  const [meetingId, setMeetingId] = useState("");
  const [students, setStudents] = useState([]);
  const [availList, setAvailList] = useState([]);
  const [excuses, setExcuses] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all"); // all | confirmed | excused | no_reply

  useEffect(() => {
    return onSnapshot(query(collection(db, "meetings")), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((m) => isSuperAdmin || !m.teamId || adminTeamIds.includes(m.teamId) || adminSchoolIds.includes(m.schoolId));
      list.sort((a, b) => (b.date?.toMillis?.() || 0) - (a.date?.toMillis?.() || 0));
      setMeetings(list);
      setMeetingId((prev) => prev || (list.length ? list[0].id : ""));
    });
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => {
    let q;
    if (isSuperAdmin) q = query(collection(db, "students"));
    else if (adminTeamIds.length > 0) q = query(collection(db, "students"), where("teamId", "in", adminTeamIds.slice(0, 10)));
    else if (adminSchoolIds.length > 0) q = query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10)));
    else return;
    return onSnapshot(q, (snap) => setStudents(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.blocked && x.approvalStatus !== "rejected")));
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => {
    if (!meetingId) return;
    const u1 = onSnapshot(query(collection(db, "availability"), where("eventId", "==", meetingId)), (snap) =>
      setAvailList(snap.docs.map((d) => d.data()))
    );
    const u2 = onSnapshot(query(collection(db, "excuses"), where("meetingId", "==", meetingId)), (snap) =>
      setExcuses(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u3 = onSnapshot(query(collection(db, "attendanceRecords"), where("meetingId", "==", meetingId)), (snap) =>
      setAttendance(snap.docs.map((d) => d.data()))
    );
    return () => { u1(); u2(); u3(); };
  }, [meetingId]);

  const selectedMeeting = meetings.find((m) => m.id === meetingId);

  // جدول الاسكيما الكامل لكل عضو في اللقاء المختار
  const rows = useMemo(() => {
    return students
      .filter((s) => !selectedMeeting?.teamId || s.teamId === selectedMeeting.teamId || isSuperAdmin)
      .map((s) => {
        const av = availList.find((a) => a.studentId === s.id);
        const ex = excuses.find((e) => e.studentId === s.id);
        const att = attendance.find((a) => a.studentId === s.id);
        let rsvpStatus = "no_reply";
        if (ex) rsvpStatus = "excused";
        else if (av?.available) rsvpStatus = "confirmed";
        return { student: s, rsvpStatus, excuse: ex, present: att?.present };
      });
  }, [students, availList, excuses, attendance, selectedMeeting, isSuperAdmin]);

  const counts = {
    total: rows.length,
    confirmed: rows.filter((r) => r.rsvpStatus === "confirmed").length,
    excused: rows.filter((r) => r.rsvpStatus === "excused").length,
    no_reply: rows.filter((r) => r.rsvpStatus === "no_reply").length,
    present: rows.filter((r) => r.present === true).length,
  };

  const filteredRows = rows.filter((r) => statusFilter === "all" || r.rsvpStatus === statusFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[240px]">
          <label className="field-label">{t("اختر اللقاء أو الحدث لعرض جدول الردود والحضور", "Select meeting / event")}</label>
          <select value={meetingId} onChange={(e) => setMeetingId(e.target.value)} className="field-input">
            {meetings.map((m) => (
              <option key={m.id} value={m.id}>
                {m.type === "event" ? "🎉 " : "📅 "}{m.title} — {m.date?.toDate?.().toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US")}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ملخص الأرقام */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <SBox l={t("إجمالي المدعوين", "Total")} v={counts.total} />
        <SBox l={t("أكدوا الحضور", "Confirmed")} v={counts.confirmed} tone="good" />
        <SBox l={t("اعتذروا", "Excused")} v={counts.excused} tone="bad" />
        <SBox l={t("لم يردوا بعد", "No Reply")} v={counts.no_reply} tone="gold" />
        <SBox l={t("الحضور الفعلي", "Attended")} v={counts.present} tone="good" />
      </div>

      {/* فلتر الجدول */}
      <div className="flex flex-wrap gap-2">
        {[
          ["all", t(`الكل (${counts.total})`, `All (${counts.total})`)],
          ["confirmed", t(`✓ أكدوا (${counts.confirmed})`, `✓ Confirmed (${counts.confirmed})`)],
          ["excused", t(`✕ اعتذروا (${counts.excused})`, `✕ Excused (${counts.excused})`)],
          ["no_reply", t(`⏳ لم يردوا (${counts.no_reply})`, `⏳ No Reply (${counts.no_reply})`)],
        ].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setStatusFilter(k)}
            className={`px-3 py-1.5 rounded-lg text-xs font-body font-bold border ${
              statusFilter === k ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {/* جدول الاسكيما */}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm font-body">
          <thead className="bg-sand-100 dark:bg-white/5 text-xs">
            <tr>
              <th className="text-right p-3">{t("العضو", "Member")}</th>
              <th className="text-right p-3">{t("الفريق", "Team")}</th>
              <th className="text-right p-3">{t("حالة الرد (تأكيد / اعتذار)", "RSVP Status")}</th>
              <th className="text-right p-3">{t("سبب الاعتذار", "Excuse Reason")}</th>
              <th className="text-right p-3">{t("الحضور الفعلي", "Actual")}</th>
              <th className="text-right p-3">{t("تواصل", "Contact")}</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map(({ student: s, rsvpStatus, excuse, present }) => {
              const wa = s.whatsapp || s.phone;
              return (
                <tr key={s.id} className="border-t border-ink/5 dark:border-white/10">
                  <td className="p-3 font-bold whitespace-nowrap">{s.name}</td>
                  <td className="p-3 text-xs whitespace-nowrap">{s.teamName}</td>
                  <td className="p-3 whitespace-nowrap">
                    {rsvpStatus === "confirmed" && (
                      <span className="bg-good/15 text-good text-xs font-bold px-2.5 py-1 rounded-full">✓ {t("مؤكد الحضور", "Confirmed")}</span>
                    )}
                    {rsvpStatus === "excused" && (
                      <span className="bg-bad/15 text-bad text-xs font-bold px-2.5 py-1 rounded-full">✕ {t("اعتذر", "Excused")}</span>
                    )}
                    {rsvpStatus === "no_reply" && (
                      <span className="bg-gold-500/20 text-teal-950 dark:text-gold-400 text-xs font-bold px-2.5 py-1 rounded-full">⏳ {t("لم يرد", "No reply")}</span>
                    )}
                  </td>
                  <td className="p-3 text-xs text-ink/70 dark:text-sand-100/70 max-w-xs">{excuse?.reason || "—"}</td>
                  <td className="p-3 whitespace-nowrap text-xs font-bold">
                    {present === true ? (
                      <span className="text-good">{t(`حاضر (+${POINTS_PER_ATTENDANCE})`, `Present (+${POINTS_PER_ATTENDANCE})`)}</span>
                    ) : present === false ? (
                      <span className="text-bad">{t("غائب (0)", "Absent (0)")}</span>
                    ) : (
                      <span className="text-ink/40">—</span>
                    )}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <div className="flex gap-1.5">
                      {s.phone && <a href={getTelLink(s.phone)} className="bg-teal-900 text-white px-2 py-1 rounded-lg text-xs">📞</a>}
                      {wa && <a href={getWhatsAppLink(wa, `أهلاً ${s.name}، بخصوص "${selectedMeeting?.title || ""}"`)} target="_blank" rel="noreferrer" className="bg-good text-white px-2 py-1 rounded-lg text-xs font-bold">💬</a>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!filteredRows.length && (
              <tr><td colSpan={6} className="p-6 text-center text-ink/40 text-sm">{t("لا توجد بيانات مطابقة.", "No records.")}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SBox({ l, v, tone }) {
  const color = tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : tone === "gold" ? "text-gold-600 dark:text-gold-400" : "text-teal-900 dark:text-sand-50";
  return (
    <div className="card p-4 text-center">
      <p className={`font-display font-extrabold text-2xl ${color}`}>{v}</p>
      <p className="font-body text-xs text-ink/60 dark:text-sand-100/60 mt-1">{l}</p>
    </div>
  );
}
