import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import {
  MONTHS_AR,
  POINTS_PER_ATTENDANCE,
  formatBirthDateArabic,
  getAvailableYears,
  getInventoryStatus,
  getTelLink,
  getWhatsAppLink,
  isBirthdayThisMonth,
  isBirthdayToday,
} from "../../lib/constants";

function formatDashDateTime(val) {
  if (!val) return "—";
  const d = val?.toDate ? val.toDate() : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" });
}

function getDashReturnTiming(checkoutVal, returnVal) {
  if (!checkoutVal || !returnVal) return null;
  const cDate = checkoutVal?.toDate ? checkoutVal.toDate() : new Date(checkoutVal);
  const rDate = returnVal?.toDate ? returnVal.toDate() : new Date(returnVal);
  if (Number.isNaN(cDate.getTime()) || Number.isNaN(rDate.getTime())) return null;
  const dc = new Date(cDate.getFullYear(), cDate.getMonth(), cDate.getDate()).getTime();
  const dr = new Date(rDate.getFullYear(), rDate.getMonth(), rDate.getDate()).getTime();
  const diffDays = Math.round((dr - dc) / 86400000);
  return { sameDay: diffDays === 0, diffDays };
}

export default function AdminTeamDashboard({ onJumpToTab }) {
  const { isSuperAdmin, isWarehouseMember, adminTeamIds, adminSchoolIds, mergedTeams } = useAuth();
  const [students, setStudents] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [availability, setAvailability] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [excuses, setExcuses] = useState([]);
  const [invItems, setInvItems] = useState([]);
  const [whCheckouts, setWhCheckouts] = useState([]);
  const [selectedTeamFilter, setSelectedTeamFilter] = useState("");
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(0); // 0 = كل الشهور

  useEffect(() => {
    const done = (s) => setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.blocked && x.approvalStatus !== "rejected"));
    if (isSuperAdmin) return onSnapshot(query(collection(db, "students"), orderBy("name", "asc")), done);
    if (adminTeamIds.length > 0) return onSnapshot(query(collection(db, "students"), where("teamId", "in", adminTeamIds.slice(0, 10))), done);
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => onSnapshot(query(collection(db, "meetings"), orderBy("date", "asc")), (s) =>
    setMeetings(
      s.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((m) => new Date(m.date?.toDate?.() || m.date) >= new Date() && (isSuperAdmin || !m.teamId || adminTeamIds.includes(m.teamId) || adminSchoolIds.includes(m.schoolId)))
    )
  ), [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => {
    const done = (s) => setAvailability(s.docs.map((d) => d.data()));
    if (isSuperAdmin) return onSnapshot(collection(db, "availability"), done);
    if (adminTeamIds.length > 0) return onSnapshot(query(collection(db, "availability"), where("teamId", "in", adminTeamIds.slice(0, 10))), done);
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "availability"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => {
    const done = (s) => setAttendance(s.docs.map((d) => d.data()));
    if (isSuperAdmin) return onSnapshot(collection(db, "attendanceRecords"), done);
    if (adminTeamIds.length > 0) return onSnapshot(query(collection(db, "attendanceRecords"), where("teamId", "in", adminTeamIds.slice(0, 10))), done);
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "attendanceRecords"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => {
    const done = (s) => setExcuses(s.docs.map((d) => ({ id: d.id, ...d.data() })));
    if (isSuperAdmin) return onSnapshot(collection(db, "excuses"), done);
    if (adminTeamIds.length > 0) return onSnapshot(query(collection(db, "excuses"), where("teamId", "in", adminTeamIds.slice(0, 10))), done);
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "excuses"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  // متابعة لحظية للمخزن الرياضي وقسم المطبخ والعُهَد والمفقودات
  useEffect(() => {
    if (!isWarehouseMember) return;
    const u1 = onSnapshot(collection(db, "inventory"), (s) => setInvItems(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
    const u2 = onSnapshot(query(collection(db, "warehouseCheckouts"), orderBy("createdAt", "desc")), (s) =>
      setWhCheckouts(s.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { u1(); u2(); };
  }, [isWarehouseMember]);

  const whAlerts = useMemo(() => {
    const outNow = whCheckouts.filter((c) => c.status !== "returned");
    const withIssues = whCheckouts.filter((c) => c.status === "returned" && c.returnStatus !== "complete");
    const lowSports = invItems.filter((it) => (it.section || "sports") === "sports" && getInventoryStatus(it.availableQty ?? it.quantity, it.quantity).key !== "available");
    const lowKitchen = invItems.filter((it) => it.section === "kitchen" && getInventoryStatus(it.availableQty ?? it.quantity, it.quantity).key !== "available");
    const recentAttention = [...outNow, ...withIssues].slice(0, 6);
    return { outNow, withIssues, lowSports, lowKitchen, recentAttention };
  }, [whCheckouts, invItems]);

  const currentYear = new Date().getFullYear();
  const availableYears = useMemo(() => getAvailableYears(attendance, 2025), [attendance]);

  const visible = students
    .filter((s) => isSuperAdmin || adminTeamIds.includes(s.teamId) || adminSchoolIds.includes(s.schoolId))
    .filter((s) => !selectedTeamFilter || s.teamId === selectedTeamFilter);

  const leaders = visible.filter((s) => (s.adminTeamIds || []).length > 0 || !!s.adminTeamId);
  const oldMembers = visible.filter((s) => s.memberStatus === "old_member");
  const newMembers = visible.filter((s) => s.memberStatus !== "old_member");
  const pendingJoins = students.filter((s) => s.approvalStatus === "pending");
  const pendingLeaders = students.filter((s) => s.leaderApprovalStatus === "pending");
  const newExcusesCount = excuses.filter((e) => e.status === "new" && visible.some((s) => s.id === e.studentId)).length;

  const birthdaysToday = visible.filter((s) => isBirthdayToday(s.birthDate));
  const birthdaysThisMonth = visible.filter((s) => isBirthdayThisMonth(s.birthDate));

  const leaderboard = useMemo(() => {
    const map = {};
    attendance.forEach((r) => {
      const rawDate = r.meetingDate;
      const d = rawDate?.toDate ? rawDate.toDate() : rawDate ? new Date(rawDate) : null;
      const valid = d && !Number.isNaN(d.getTime()) ? d : null;
      const rYear = r.year || (valid ? valid.getFullYear() : currentYear);
      const rMonth = r.month || (valid ? valid.getMonth() + 1 : null);
      if (rYear !== Number(selectedYear)) return;
      if (selectedMonth > 0 && rMonth !== Number(selectedMonth)) return;
      if (!map[r.studentId]) map[r.studentId] = { present: 0, absent: 0, events: 0 };
      if (r.present === true) {
        map[r.studentId].present += 1;
        if (r.meetingType === "event") map[r.studentId].events += 1;
      } else if (r.present === false) {
        map[r.studentId].absent += 1;
      }
    });
    return visible
      .map((s) => {
        const st = map[s.id] || { present: 0, absent: 0, events: 0 };
        return { ...s, present: st.present, absent: st.absent, events: st.events, points: st.present * POINTS_PER_ATTENDANCE };
      })
      .sort((a, b) => b.points - a.points)
      .slice(0, 8);
  }, [visible, attendance, currentYear, selectedYear, selectedMonth]);

  const totalYearPoints = leaderboard.reduce((sum, x) => sum + x.points, 0);
  const next = meetings[0];
  const av = next ? availability.filter((a) => a.eventId === next.id && a.available && visible.some((s) => s.id === a.studentId)) : [];

  return (
    <div className="space-y-5">
      {isSuperAdmin && (pendingJoins.length > 0 || pendingLeaders.length > 0) && (
        <div className="bg-bad/10 border border-bad/30 rounded-xl2 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🔐</span>
            <div>
              <p className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">
                {pendingJoins.length > 0 && `في ${pendingJoins.length} طلب انضمام جديد للتطبيق`}
                {pendingJoins.length > 0 && pendingLeaders.length > 0 && " · "}
                {pendingLeaders.length > 0 && `في ${pendingLeaders.length} طلب صلاحية أدمن فريق`}
              </p>
              <p className="font-body text-xs opacity-75">
                {[...pendingJoins, ...pendingLeaders].slice(0, 4).map((p) => `${p.name} (${p.teamName})`).join(" · ")}
              </p>
            </div>
          </div>
          {onJumpToTab && (
            <button onClick={() => onJumpToTab("access")} className="bg-teal-900 text-sand-50 px-4 py-2 rounded-xl text-xs font-body font-bold">
              مراجعة الطلبات والموافقة ←
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        {isSuperAdmin && (
          <select value={selectedTeamFilter} onChange={(e) => setSelectedTeamFilter(e.target.value)} className="field-input max-w-xs text-xs">
            <option value="">كل الفرق (ديرمواس، ملوي، الجمعية، غروب، شروق...)</option>
            {mergedTeams.map((t) => <option key={t.id} value={t.id}>فريق {t.name}</option>)}
          </select>
        )}
        <select value={selectedYear} onChange={(e) => { setSelectedYear(Number(e.target.value)); setSelectedMonth(0); }} className="field-input w-auto text-xs font-bold">
          {availableYears.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={selectedMonth} onChange={(e) => setSelectedMonth(Number(e.target.value))} className="field-input w-auto text-xs font-bold">
          <option value={0}>كل الشهور</option>
          {MONTHS_AR.map((m, idx) => <option key={m} value={idx + 1}>{m}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Box l="إجمالي الأعضاء" v={visible.length} />
        <Box l="أعضاء قدامى" v={oldMembers.length} />
        <Box l="أدمن الفريق" v={leaders.length} />
        <Box l={`نقاط ${selectedMonth ? MONTHS_AR[selectedMonth - 1] + " " : ""}${selectedYear}`} v={totalYearPoints} tone="gold" />
        <Box l="اعتذارات جديدة" v={newExcusesCount} tone={newExcusesCount > 0 ? "bad" : "neutral"} />
      </div>

      {/* أعياد ميلاد اليوم وهذا الشهر */}
      {(birthdaysToday.length > 0 || birthdaysThisMonth.length > 0) && (
        <section className="card p-5 border border-gold-500/40 bg-gold-500/5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-teal-950">🎂 أعياد ميلاد الفريق هذا الشهر ({birthdaysThisMonth.length})</h3>
            {birthdaysToday.length > 0 && (
              <span className="text-xs font-body font-bold bg-gold-500 text-teal-950 px-2.5 py-0.5 rounded-full">
                {birthdaysToday.length} النهاردة 🎉
              </span>
            )}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {birthdaysThisMonth.map((b) => {
              const today = isBirthdayToday(b.birthDate);
              const waPhone = b.whatsapp || b.phone;
              const msg = `كل سنة وإنت طيب يا ${b.name}! 🎂🎉 فريق ${b.teamName} وخدمة الرياضة بمصر بتهنئك بعيد ميلادك وبتتمنى لك سنة مليانة بركة وفرح.`;
              return (
                <div key={b.id} className={`rounded-xl p-3 flex items-center justify-between gap-2 border ${today ? "bg-gold-500/20 border-gold-500" : "bg-white border-ink/10"}`}>
                  <div className="min-w-0">
                    <p className="font-body font-bold text-xs text-teal-950 truncate">
                      {today ? "🎉 " : "🎂 "}{b.name}
                    </p>
                    <p className="text-[11px] font-body text-ink/60 truncate">{formatBirthDateArabic(b.birthDate)}</p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {b.phone && <a href={getTelLink(b.phone)} className="bg-teal-900 text-white px-2 py-1 rounded-lg text-[11px]">📞</a>}
                    {waPhone && <a href={getWhatsAppLink(waPhone, msg)} target="_blank" rel="noreferrer" className="bg-good text-white px-2 py-1 rounded-lg text-[11px] font-bold">هنّئه 💬</a>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* لوحة الشرف */}
      {/* متابعة حية للمخزن الرياضي وقسم المطبخ (المفقودات والعُهَد) */}
      {isWarehouseMember && (
        <section className="card p-5 space-y-4 border border-gold-500/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
                📦🍳 متابعة المخزن والمطبخ (العُهَد والمفقودات)
              </h3>
              <p className="font-body text-xs opacity-60">
                بتسمّع لحظياً بكل حاجة خرجت، رجعت إمتى ومين استلمها، ولو فيه أي مفقودات في الرياضي أو المطبخ.
              </p>
            </div>
            {onJumpToTab && (
              <button
                type="button"
                onClick={() => onJumpToTab("warehouse")}
                className="bg-teal-900 text-sand-50 px-3.5 py-1.5 rounded-xl text-xs font-body font-bold"
              >
                فتح المخزن والمطبخ ←
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-center">
            <div className="bg-gold-500/15 rounded-xl p-3">
              <p className="font-display font-extrabold text-2xl text-teal-950 dark:text-gold-400">{whAlerts.outNow.length}</p>
              <p className="text-[11px] font-body opacity-75">⏳ عُهدة لسه مرجعتش</p>
            </div>
            <div className="bg-bad/10 rounded-xl p-3">
              <p className="font-display font-extrabold text-2xl text-bad">{whAlerts.withIssues.length}</p>
              <p className="text-[11px] font-body text-bad/90">⚠️ أحداث فيها مفقودات / تلف</p>
            </div>
            <div className="bg-sand-50 dark:bg-white/5 rounded-xl p-3">
              <p className="font-display font-extrabold text-2xl text-teal-900 dark:text-sand-50">{whAlerts.lowSports.length}</p>
              <p className="text-[11px] font-body opacity-70">📦 نواقص المخزن الرياضي</p>
            </div>
            <div className="bg-sand-50 dark:bg-white/5 rounded-xl p-3">
              <p className="font-display font-extrabold text-2xl text-teal-900 dark:text-sand-50">{whAlerts.lowKitchen.length}</p>
              <p className="text-[11px] font-body opacity-70">🍳 نواقص قسم المطبخ</p>
            </div>
          </div>

          {whAlerts.recentAttention.length > 0 ? (
            <div className="space-y-2">
              {whAlerts.recentAttention.map((c) => {
                const isRet = c.status === "returned";
                const timing = isRet ? getDashReturnTiming(c.checkoutAt, c.returnedAt) : null;
                return (
                  <div key={c.id} className={`rounded-xl p-3.5 border text-xs font-body space-y-1.5 ${isRet ? "bg-bad/5 border-bad/40" : "bg-gold-500/10 border-gold-500/40"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <b className="text-sm text-teal-950 dark:text-gold-400">🎉 {c.eventTitle}</b>
                        <span className="bg-white dark:bg-[#1E1417] px-2 py-0.5 rounded-full text-[10px] font-bold">
                          {c.section === "kitchen" ? "🍳 مطبخ" : c.section === "mixed" ? "📦🍳 رياضي ومطبخ" : "📦 رياضي"}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isRet ? "bg-bad/15 text-bad" : "bg-gold-500 text-teal-950"}`}>
                          {!isRet ? "⏳ لسه مرجعتش" : c.returnStatus === "missing" ? "⚠️ مفقودات" : "🔧 تلف"}
                        </span>
                        {timing && (
                          <span className="bg-sand-100 dark:bg-white/10 px-2 py-0.5 rounded-full text-[10px] font-bold">
                            {timing.sameDay ? "✅ في نفس اليوم" : `📅 بعد ${timing.diffDays} يوم`}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] opacity-85">
                      <span>👤 استلمها: <b>{c.receivedByName || "—"}</b></span>
                      <span>🛡️ سلّمها: <b>{c.deliveredByName || "—"}</b></span>
                      <span>🕒 الاستلام: <b dir="ltr">{formatDashDateTime(c.checkoutAt)}</b></span>
                      {isRet && (
                        <>
                          <span>↩️ استلم المرتجع: <b>{c.returnedToName || "—"}</b></span>
                          <span>🕒 الإرجاع: <b dir="ltr">{formatDashDateTime(c.returnedAt)}</b></span>
                        </>
                      )}
                    </div>
                    {(c.returnedItems || []).some((ri) => ri.missingQty > 0) && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {c.returnedItems.filter((ri) => ri.missingQty > 0).map((ri, i) => (
                          <span key={i} className="bg-bad/15 text-bad px-2 py-0.5 rounded-full text-[10px] font-bold">
                            {ri.name}: رجع {ri.returnedQty} · ناقص {ri.missingQty}
                          </span>
                        ))}
                      </div>
                    )}
                    {c.missingDetails && <p className="text-[11px] text-bad font-semibold">⚠️ {c.missingDetails}</p>}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs font-body text-good bg-good/10 rounded-xl p-3 text-center font-bold">
              ✅ مفيش أي عُهد معلقة أو مفقودات حالياً في المخزن أو المطبخ!
            </p>
          )}
        </section>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        <section className="card p-5">
          <h3 className="font-display font-bold text-teal-950 dark:text-gold-400 mb-3">
            🏆 لوحة الشرف — أعلى التزام ({selectedMonth ? MONTHS_AR[selectedMonth - 1] + " " : ""}{selectedYear})
          </h3>
          {leaderboard.length > 0 ? (
            <div className="space-y-2">
              {leaderboard.map((m, idx) => (
                <div key={m.id} className="flex items-center justify-between gap-2 bg-sand-50 dark:bg-white/5 rounded-xl px-3 py-2 text-xs font-body">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-display font-extrabold text-teal-900 dark:text-gold-400 w-5">{idx + 1}</span>
                    <div className="min-w-0">
                      <p className="font-bold truncate">{m.name}</p>
                      <p className="text-[10px] opacity-60">فريق {m.teamName} · {m.present} حضور / {m.absent} غياب · {m.events} حدث</p>
                    </div>
                  </div>
                  <span className="font-display font-extrabold text-gold-600 dark:text-gold-400 whitespace-nowrap">{m.points} نقطة</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs font-body text-ink/40">لا توجد نقاط مسجلة بعد.</p>
          )}
        </section>

        <section className="space-y-4">
          <div className="card p-5">
            <h3 className="font-display font-bold text-teal-950 mb-3">أدمن الفريق ({leaders.length})</h3>
            <div className="flex flex-wrap gap-2">
              {leaders.map((l) => (
                <div key={l.id} className="flex items-center gap-2 bg-sand-50 border border-gold-500/40 rounded-xl px-3 py-1.5">
                  {l.photoURL && <img src={l.photoURL} alt="" className="w-7 h-7 rounded-full object-cover border border-gold-500" />}
                  <div>
                    <p className="font-body font-bold text-xs text-teal-950">{l.name}</p>
                    <p className="font-body text-[10px] text-ink/60">فريق {l.teamName}</p>
                  </div>
                </div>
              ))}
              {leaders.length === 0 && <p className="text-xs font-body text-ink/40">لا يوجد أدمن مفعّل بعد.</p>}
            </div>
          </div>

          <div className="card p-5">
            <h3 className="font-display font-bold text-teal-950 mb-2">حالة الأعضاء</h3>
            <p className="font-body text-sm">🏅 أعضاء قدامى: <b>{oldMembers.length}</b></p>
            <p className="font-body text-sm mt-1">🌱 أعضاء جدد: <b>{newMembers.length}</b></p>
          </div>

          <div className="card p-5">
            <h3 className="font-display font-bold text-teal-950 mb-2">مين متاح للقاء الجاي؟</h3>
            {next ? (
              <>
                <p className="font-body text-xs text-ink/60 mb-2">{next.title}</p>
                <div className="flex flex-wrap gap-1.5">
                  {av.map((a) => (
                    <span key={a.studentId} className="bg-good/10 text-good px-2.5 py-1 rounded-full text-xs font-body font-semibold">
                      {visible.find((s) => s.id === a.studentId)?.name}
                    </span>
                  ))}
                </div>
                {!av.length && <p className="text-xs text-ink/40 font-body">لسه محدش أكد حضوره</p>}
              </>
            ) : (
              <p className="text-xs text-ink/40 font-body">مفيش مواعيد قادمة</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function Box({ l, v, tone = "neutral" }) {
  const color = tone === "gold" ? "text-gold-600" : tone === "bad" ? "text-bad" : "text-teal-900";
  return (
    <div className="card p-4 text-center">
      <p className={`font-display font-extrabold text-2xl sm:text-3xl ${color}`}>{v}</p>
      <p className="font-body text-ink/60 text-xs mt-1">{l}</p>
    </div>
  );
}
