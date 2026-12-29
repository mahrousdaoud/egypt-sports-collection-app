import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/AppSettingsContext";
import { getTelLink, getWhatsAppLink } from "../../lib/constants";
import StudentDetailModal from "./StudentDetailModal";

/**
 * رادار الافتقاد التلقائي:
 * يرصد تلقائياً أي عضو غاب 2 أو 3+ لقاءات متتالية بدون حضور،
 * مع زرار مكالمة أو واتساب جاهز برسالة محبة لطيفة، وإمكانية فتح ملف العضو وملاحظات الافتقاد.
 */
export default function AdminFollowUpRadar() {
  const { isSuperAdmin, adminTeamIds, adminSchoolIds } = useAuth();
  const { t } = useSettings();
  const [students, setStudents] = useState([]);
  const [records, setRecords] = useState([]);
  const [meetings, setMeetings] = useState({});
  const [minMissed, setMinMissed] = useState(3);
  const [selectedStudent, setSelectedStudent] = useState(null);

  useEffect(() => {
    const uM = onSnapshot(collection(db, "meetings"), (s) => {
      const map = {};
      s.docs.forEach((d) => { map[d.id] = { id: d.id, ...d.data() }; });
      setMeetings(map);
    });
    let uS = () => {};
    let uR = () => {};
    if (isSuperAdmin) {
      uS = onSnapshot(collection(db, "students"), (s) => setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
      uR = onSnapshot(collection(db, "attendanceRecords"), (s) => setRecords(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
    } else if (adminTeamIds.length > 0) {
      uS = onSnapshot(query(collection(db, "students"), where("teamId", "in", adminTeamIds.slice(0, 10))), (s) =>
        setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
      uR = onSnapshot(query(collection(db, "attendanceRecords"), where("teamId", "in", adminTeamIds.slice(0, 10))), (s) =>
        setRecords(s.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
    } else if (adminSchoolIds.length > 0) {
      uS = onSnapshot(query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), (s) =>
        setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
      uR = onSnapshot(query(collection(db, "attendanceRecords"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), (s) =>
        setRecords(s.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
    }
    return () => { uM(); uS(); uR(); };
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  const radarList = useMemo(() => {
    const byStudent = {};
    records.forEach((r) => {
      if (!byStudent[r.studentId]) byStudent[r.studentId] = [];
      byStudent[r.studentId].push(r);
    });

    const flagged = [];
    students
      .filter((s) => !s.blocked && (s.approvalStatus || "approved") === "approved")
      .forEach((s) => {
        const list = (byStudent[s.id] || [])
          .map((r) => {
            const m = meetings[r.meetingId];
            const dt = r.meetingDate?.toDate?.() || m?.date?.toDate?.() || new Date(0);
            return { ...r, time: dt.getTime(), title: r.meetingTitle || m?.title || "لقاء" };
          })
          .sort((a, b) => b.time - a.time);

        let consecutiveAbsent = 0;
        let lastTitle = "";
        for (const row of list) {
          if (row.present === false) {
            if (!lastTitle) lastTitle = row.title;
            consecutiveAbsent += 1;
          } else if (row.present === true) {
            break;
          }
        }
        if (consecutiveAbsent >= minMissed) {
          flagged.push({ ...s, consecutiveAbsent, lastTitle });
        }
      });

    return flagged.sort((a, b) => b.consecutiveAbsent - a.consecutiveAbsent);
  }, [students, records, meetings, minMissed]);

  return (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl text-gold-400">
            🔔 {t("رادار الافتقاد والمتابعة", "Follow-Up Radar")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t("رصد تلقائي للأعضاء اللي غابوا عدة لقاءات متتالية للتواصل معاهم بالمحبة.", "Automatically flags members who missed consecutive meetings for loving follow-up.")}
          </p>
        </div>
        <div className="flex gap-1.5">
          {[2, 3, 4].map((n) => (
            <button
              key={n}
              onClick={() => setMinMissed(n)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                minMissed === n ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-white/10 text-sand-50 border-white/20"
              }`}
            >
              {n}+ {t("غياب متتالي", "missed")}
            </button>
          ))}
        </div>
      </div>

      {radarList.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <p className="text-3xl">🎉</p>
          <p className="font-display font-bold text-good">{t("ممتاز! مفيش حد غاب العدد ده متتالي.", "Great! No members flagged.")}</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {radarList.map((s) => {
            const phone = s.whatsapp || s.phone || "";
            const firstName = (s.name || "").split(" ")[0];
            const msg = `سلام يا ${firstName} ❤️ وحشتنا في خدمة الرياضة بمصر (فريق ${s.teamName || ""})! افتقدناك آخر ${s.consecutiveAbsent} لقاءات، يا رب تكون بخير وبصحة دايماً 🙏 لو في أي حاجة نقدر نصلي لك أو نساعدك فيها إحنا موجودين.`;
            return (
              <div key={s.id} className="card p-4 flex items-start justify-between gap-3 border-r-4 border-r-bad">
                <div className="flex items-start gap-3 min-w-0">
                  {s.photoURL ? (
                    <img src={s.photoURL} alt="" className="w-11 h-11 rounded-full object-cover border border-gold-500 shrink-0" />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-bad/10 text-bad flex items-center justify-center font-bold shrink-0">
                      {s.name?.[0] || "؟"}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-display font-bold text-sm truncate">{s.name}</p>
                    <p className="text-[11px] opacity-65 truncate">
                      {t("فريق", "Team")} {s.teamName || "—"} {s.schoolName ? `· ${s.schoolName}` : ""}
                    </p>
                    <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-bad/15 text-bad">
                      {t(`غاب ${s.consecutiveAbsent} لقاءات متتالية`, `${s.consecutiveAbsent} missed in a row`)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  {s.phone && (
                    <a href={getTelLink(s.phone)} className="px-2.5 py-1 rounded-lg bg-teal-900 text-sand-50 text-[11px] font-bold text-center">
                      📞 {t("اتصال", "Call")}
                    </a>
                  )}
                  {phone && (
                    <a href={getWhatsAppLink(phone, msg)} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-lg bg-[#25D366] text-white text-[11px] font-bold text-center">
                      💬 {t("واتساب", "WhatsApp")}
                    </a>
                  )}
                  <button onClick={() => setSelectedStudent(s)} className="px-2.5 py-1 rounded-lg bg-sand-100 dark:bg-white/10 text-[11px] font-bold">
                    📝 {t("ملاحظة", "Notes")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedStudent && (
        <StudentDetailModal student={selectedStudent} onClose={() => setSelectedStudent(null)} />
      )}
    </div>
  );
}
