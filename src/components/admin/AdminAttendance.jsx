import { useEffect, useState } from "react";
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { POINTS_PER_ATTENDANCE } from "../../lib/constants";
import QrScannerModal from "./QrScannerModal";

export default function AdminAttendance() {
  const { isSuperAdmin, adminTeamIds, adminSchoolIds } = useAuth();
  const [meetings, setMeetings] = useState([]);
  const [students, setStudents] = useState([]);
  const [allRecords, setAllRecords] = useState([]);
  const [records, setRecords] = useState({});
  const [meetingId, setMeetingId] = useState("");
  const [search, setSearch] = useState("");
  const [memberCodeInput, setMemberCodeInput] = useState("");
  const [quickMsg, setQuickMsg] = useState("");
  const [showQr, setShowQr] = useState(false);

  useEffect(() => onSnapshot(query(collection(db, "meetings"), orderBy("date", "desc")), (s) => {
    const x = s.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((m) => isSuperAdmin || !m.teamId || adminTeamIds.includes(m.teamId) || adminSchoolIds.includes(m.schoolId));
    setMeetings(x);
    setMeetingId((p) => p || x[0]?.id || "");
  }), [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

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
    const done = (s) => {
      const list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      setAllRecords(list);
      const map = {};
      list.forEach((x) => {
        if (x.meetingId === meetingId) map[x.studentId] = x.present;
      });
      setRecords(map);
    };
    if (isSuperAdmin) return onSnapshot(collection(db, "attendanceRecords"), done);
    if (adminTeamIds.length > 0) {
      return onSnapshot(query(collection(db, "attendanceRecords"), where("teamId", "in", adminTeamIds.slice(0, 10))), done);
    }
    if (adminSchoolIds.length > 0) {
      return onSnapshot(query(collection(db, "attendanceRecords"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
    }
  }, [meetingId, isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  const visible = students
    .filter((s) => isSuperAdmin || adminTeamIds.includes(s.teamId) || adminSchoolIds.includes(s.schoolId))
    .filter((s) => !search || `${s.name} ${s.teamName} ${s.phone}`.toLowerCase().includes(search.toLowerCase()));

  const toggle = async (s, present) => {
    const m = meetings.find((x) => x.id === meetingId);
    if (!m) return;
    const mDate = m.date?.toDate ? m.date.toDate() : m.date ? new Date(m.date) : new Date();
    const recYear = !Number.isNaN(mDate.getTime()) ? mDate.getFullYear() : new Date().getFullYear();
    const recMonth = !Number.isNaN(mDate.getTime()) ? mDate.getMonth() + 1 : new Date().getMonth() + 1;

    await setDoc(doc(db, "attendanceRecords", `${meetingId}_${s.id}`), {
      meetingId,
      meetingType: m.type || "meeting",
      meetingTitle: m.title || "لقاء الفريق",
      meetingDate: m.date || null,
      meetingLocation: m.location || "",
      year: recYear,
      month: recMonth,
      studentId: s.id,
      teamId: s.teamId,
      schoolId: s.schoolId || null,
      meetingTeamId: m.teamId || null,
      present,
      pointsEarned: present ? POINTS_PER_ATTENDANCE : 0,
    });

    // تحديث مجموع نقاط العضو في ملفه الشخصي تلقائياً (عند التحويل لغايب تنشال الـ 5 نقاط فوراً)
    const prevPresent = allRecords.filter(
      (r) => r.studentId === s.id && r.meetingId !== meetingId && r.present === true
    ).length;
    const totalPoints = (prevPresent + (present ? 1 : 0)) * POINTS_PER_ATTENDANCE;
    updateDoc(doc(db, "students", s.id), { points: totalPoints }).catch(() => {});
  };

  // إزالة تسجيل الحضور/الغياب وسحب الـ 5 نقاط نهائياً لهذا اللقاء
  const clearRecord = async (s) => {
    if (!meetingId) return;
    await deleteDoc(doc(db, "attendanceRecords", `${meetingId}_${s.id}`)).catch(() => {});
    const prevPresent = allRecords.filter(
      (r) => r.studentId === s.id && r.meetingId !== meetingId && r.present === true
    ).length;
    updateDoc(doc(db, "students", s.id), { points: prevPresent * POINTS_PER_ATTENDANCE }).catch(() => {});
  };

  const markAllPresent = async () => {
    if (!meetingId || !visible.length) return;
    if (!confirm(`تحضير جميع الأعضاء الظاهرين (${visible.length}) وإضافة +${POINTS_PER_ATTENDANCE} نقاط لكل عضو؟`)) return;
    await Promise.all(visible.map((s) => toggle(s, true)));
    setQuickMsg(`✓ تم تحضير ${visible.length} عضو (+${POINTS_PER_ATTENDANCE} نقاط لكل واحد)`);
    setTimeout(() => setQuickMsg(""), 3500);
  };

  const markByCode = async (rawCode) => {
    const code = String(rawCode || "").replace(/^RABITA:/i, "").replace("#", "").trim().toLowerCase();
    if (!code || !meetingId) return false;
    const found = students.find((s) => s.id.toLowerCase() === code || s.id.toLowerCase().startsWith(code));
    if (!found) {
      setQuickMsg("❌ الكود غير مطابق لأي عضو في فريقك");
      return false;
    }
    await toggle(found, true);
    setQuickMsg(`✓ تم تسجيل حضور ${found.name} بنجاح (+${POINTS_PER_ATTENDANCE} نقاط)`);
    setMemberCodeInput("");
    setTimeout(() => setQuickMsg(""), 3500);
    return true;
  };

  const handleQuickCode = async (e) => {
    e.preventDefault();
    await markByCode(memberCodeInput);
  };

  const presentCount = visible.filter((s) => records[s.id] === true).length;
  const absentCount = visible.filter((s) => records[s.id] === false).length;

  return (
    <div className="space-y-4">
      <div className="card p-4 bg-gold-500/10 border-gold-500/30 flex flex-wrap items-center justify-between gap-2 text-xs font-body">
        <span className="font-bold text-teal-950">
          🏆 نظام النقاط: كل حضور = <b>+{POINTS_PER_ATTENDANCE} نقاط</b> · الغياب = <b>0 نقاط</b> (ويُضاف اللقاء بالاسم تلقائياً في داشبورد العضو)
        </span>
        <span className="font-bold text-teal-900">
          حاضر: {presentCount} · غايب: {absentCount}
        </span>
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <select value={meetingId} onChange={(e) => setMeetingId(e.target.value)} className="field-input">
          {meetings.map((m) => (
            <option key={m.id} value={m.id}>
              {m.type === "event" ? "🎉 " : "📅 "}{m.title} — {m.date?.toDate?.().toLocaleDateString("ar-EG")}
            </option>
          ))}
        </select>

        <form onSubmit={handleQuickCode} className="flex gap-2">
          <input
            value={memberCodeInput}
            onChange={(e) => setMemberCodeInput(e.target.value)}
            placeholder="تسجيل حضور سريع بكود العضوية (مثال: A1B2)"
            className="field-input text-xs"
          />
          <button type="button" onClick={() => setShowQr(true)} title="مسح QR" className="bg-teal-900 text-sand-50 font-bold px-3 rounded-xl text-xs whitespace-nowrap">
            📷 QR
          </button>
          <button className="bg-gold-500 text-teal-950 font-body font-bold px-4 rounded-xl text-xs whitespace-nowrap">
            تسجيل ✓
          </button>
        </form>
      </div>
      <QrScannerModal
        open={showQr}
        onClose={() => setShowQr(false)}
        onScan={async (raw) => {
          setShowQr(false);
          await markByCode(raw);
        }}
      />

      <div className="flex flex-wrap gap-2 items-center justify-between">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث باسم العضو..."
          className="field-input max-w-xs text-xs py-2"
        />
        <button onClick={markAllPresent} className="bg-good text-white px-4 py-2 rounded-xl text-xs font-body font-bold">
          ✓ تحضير الكل (+{POINTS_PER_ATTENDANCE} نقاط)
        </button>
      </div>

      {quickMsg && <p className="text-xs font-body font-bold text-teal-900 bg-gold-500/20 px-3 py-2 rounded-lg">{quickMsg}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm font-body">
          <thead className="bg-sand-100">
            <tr>
              <th className="text-right p-3">العضو</th>
              <th className="text-right p-3">كود العضوية</th>
              <th className="text-right p-3">الفريق</th>
              <th className="text-right p-3">الحالة والنقاط</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((s) => (
              <tr key={s.id} className="border-t">
                <td className="p-3 flex items-center gap-2 whitespace-nowrap">
                  {s.photoURL && <img src={s.photoURL} alt="" className="w-7 h-7 rounded-full object-cover border border-gold-500" />}
                  <div>
                    <span className="font-semibold">{s.name}</span>
                    {s.memberStatus === "old_member" && (
                      <span className="mr-1.5 text-[10px] bg-gold-500/20 text-teal-950 px-1.5 py-0.5 rounded-full font-bold">قديم</span>
                    )}
                  </div>
                </td>
                <td className="p-3 font-mono text-xs text-ink/60 whitespace-nowrap" dir="ltr">#{s.id.slice(0, 8).toUpperCase()}</td>
                <td className="p-3 whitespace-nowrap">{s.teamName}</td>
                <td className="p-3 whitespace-nowrap">
                  <div className="inline-flex border rounded-lg overflow-hidden">
                    <button
                      onClick={() => toggle(s, true)}
                      className={`px-3 py-1.5 text-xs font-bold transition ${records[s.id] === true ? "bg-good text-white" : "bg-white dark:bg-[#1E1417] text-good hover:bg-good/5"}`}
                    >
                      حاضر (+{POINTS_PER_ATTENDANCE})
                    </button>
                    <button
                      onClick={() => toggle(s, false)}
                      className={`px-3 py-1.5 text-xs font-bold transition ${records[s.id] === false ? "bg-bad text-white" : "bg-white dark:bg-[#1E1417] text-bad hover:bg-bad/5"}`}
                    >
                      غايب (0)
                    </button>
                    {records[s.id] !== undefined && (
                      <button
                        onClick={() => clearRecord(s)}
                        title="إزالة التحديد وسحب النقاط"
                        className="px-2.5 py-1.5 text-xs font-bold bg-sand-100 dark:bg-white/10 text-ink/70 dark:text-sand-100/70 hover:bg-bad/10 hover:text-bad transition"
                      >
                        مسح ✕
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
