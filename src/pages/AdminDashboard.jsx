import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import AdminTeamDashboard from "../components/admin/AdminTeamDashboard";
import AdminStudents from "../components/admin/AdminStudents";
import AdminMeetings from "../components/admin/AdminMeetings";
import AdminAttendance from "../components/admin/AdminAttendance";
import AdminPayments from "../components/admin/AdminPayments";
import AdminTeams from "../components/admin/AdminTeams";
import AdminSchools from "../components/admin/AdminSchools";
import AdminExcuses from "../components/admin/AdminExcuses";
import AdminAvailability from "../components/admin/AdminAvailability";
import AdminAccess from "../components/admin/AdminAccess";
import AdminSettings from "../components/admin/AdminSettings";
import Warehouse from "./Warehouse";
import Leaders from "./Leaders";

export default function AdminDashboard() {
  const { isSuperAdmin, isTeamAdmin, isSchoolAdmin, isPledgeOfficer, adminTeamIds } = useAuth();
  const { t } = useSettings();
  const isFullTeamOrSchool = isSuperAdmin || isTeamAdmin || isSchoolAdmin;
  const [tab, setTab] = useState(isFullTeamOrSchool ? "dashboard" : "payments");
  const [pendingLeadersCount, setPendingLeadersCount] = useState(0);
  const [newExcusesCount, setNewExcusesCount] = useState(0);

  useEffect(() => {
    if (!isSuperAdmin) return;
    return onSnapshot(query(collection(db, "students"), where("leaderApprovalStatus", "==", "pending")), (s) =>
      setPendingLeadersCount(s.size)
    );
  }, [isSuperAdmin]);

  useEffect(() => {
    if (isSuperAdmin) {
      return onSnapshot(query(collection(db, "excuses"), where("status", "==", "new")), (s) =>
        setNewExcusesCount(s.size)
      );
    }
    if (adminTeamIds.length > 0) {
      return onSnapshot(
        query(collection(db, "excuses"), where("teamId", "in", adminTeamIds.slice(0, 10))),
        (s) => setNewExcusesCount(s.docs.filter((d) => d.data().status === "new").length)
      );
    }
  }, [isSuperAdmin, adminTeamIds.join(",")]);

  const TABS = [
    ...(isFullTeamOrSchool ? [
      ["dashboard", t("📊 الداشبورد", "📊 Dashboard"), <AdminTeamDashboard onJumpToTab={setTab} />],
      ["students", t("👥 الأعضاء والمدارس", "👥 Members"), <AdminStudents />],
      ["attendance", t("✅ الحضور والنقاط", "✅ Attendance"), <AdminAttendance />],
      ["availability", t("📋 جدول التأكيد والاعتذار", "📋 RSVP Schema"), <AdminAvailability />],
      ["excuses", t(`📩 الاعتذارات${newExcusesCount ? ` (${newExcusesCount})` : ""}`, `📩 Excuses${newExcusesCount ? ` (${newExcusesCount})` : ""}`), <AdminExcuses />],
      ["meetings", t("📅 اللقاءات", "📅 Meetings"), <AdminMeetings type="meeting" />],
      ["events", t("🎉 الأحداث", "🎉 Events"), <AdminMeetings type="event" />],
    ] : []),
    ...((isFullTeamOrSchool || isPledgeOfficer) ? [
      ["payments", t("💰 التعهد والدفع", "💰 Pledges"), <AdminPayments />],
    ] : []),
    ...(isFullTeamOrSchool ? [
      ["warehouse", t("📦 المخزن", "📦 Warehouse"), <Warehouse embedded />],
      ["leaders", t("⭐ القادة", "⭐ Leaders"), <Leaders embedded />],
    ] : []),
    ...(isSuperAdmin ? [
      ["access", t(`🛡️ طلبات الأدمن${pendingLeadersCount ? ` (${pendingLeadersCount})` : ""}`, `🛡️ Requests${pendingLeadersCount ? ` (${pendingLeadersCount})` : ""}`), <AdminAccess />],
      ["settings", t("⚙️ الإعدادات والصلاحيات", "⚙️ Settings"), <AdminSettings />],
      ["teams", t("⚽ الفرق", "⚽ Teams"), <AdminTeams />],
      ["schools", t("🏫 المدارس", "🏫 Schools"), <AdminSchools />],
    ] : []),
  ];

  const active = TABS.find((x) => x[0] === tab)?.[2] || TABS[0]?.[2];

  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={isSuperAdmin ? t("الإدارة العامة — خدمة الرياضة بمصر", "Super Admin Panel") : t("لوحة الإدارة — خدمة الرياضة بمصر", "Admin Panel")} />
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
        {/* شريط وصول سريع لكل شاشات العضو (كل حاجة ظاهرة للعضو ظاهرة للأدمن مباشرة) */}
        <div className="card p-3 flex flex-wrap items-center justify-between gap-2 bg-gold-500/10 border-gold-500/30">
          <span className="text-xs font-body font-bold text-teal-950 dark:text-gold-400">
            {t("👁️ كل أقسام العضو متاحة لك أيضاً:", "👁️ All member views are also available to you:")}
          </span>
          <div className="flex flex-wrap gap-1.5">
            <Link to="/" className="px-3 py-1 rounded-lg bg-teal-900 text-sand-50 text-xs font-body font-bold">
              {t("🏠 الرئيسية / حضوري / المجموعة / أحداثنا", "🏠 Home / Points / Group / Our Events")}
            </Link>
            <Link to="/leaders" className="px-3 py-1 rounded-lg bg-white dark:bg-[#1E1417] border border-ink/10 dark:border-white/10 text-xs font-body font-bold">
              {t("⭐ القادة", "⭐ Leaders")}
            </Link>
            <Link to="/warehouse" className="px-3 py-1 rounded-lg bg-white dark:bg-[#1E1417] border border-ink/10 dark:border-white/10 text-xs font-body font-bold">
              {t("📦 المخزن", "📦 Warehouse")}
            </Link>
            <Link to="/regulations" className="px-3 py-1 rounded-lg bg-white dark:bg-[#1E1417] border border-ink/10 dark:border-white/10 text-xs font-body font-bold">
              {t("📜 اللائحة", "📜 Rules")}
            </Link>
            <Link to="/about" className="px-3 py-1 rounded-lg bg-white dark:bg-[#1E1417] border border-ink/10 dark:border-white/10 text-xs font-body font-bold">
              {t("ℹ️ من نحن", "ℹ️ About")}
            </Link>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-2">
          {TABS.map(([k, l]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3.5 py-2 rounded-xl font-body font-semibold text-xs sm:text-sm whitespace-nowrap transition border ${tab === k
                  ? "bg-teal-900 text-sand-50 border-teal-900 shadow-sm"
                  : "bg-white dark:bg-[#1E1417] text-ink/70 dark:text-sand-100/70 border-teal-900/10 dark:border-white/10 hover:bg-sand-100 dark:hover:bg-white/5"
                }`}
            >
              {l}
            </button>
          ))}
        </div>
        {active}
      </div>
    </div>
  );
}