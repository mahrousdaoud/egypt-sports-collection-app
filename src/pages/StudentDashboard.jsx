import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, where, orderBy, setDoc, updateDoc, Timestamp } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import Leaders from "./Leaders";
import Warehouse from "./Warehouse";
import Reports from "./Reports";
import Devotionals from "./Devotionals";
import Birthdays from "./Birthdays";
import PrayerWall from "./PrayerWall";
import Tournaments from "./Tournaments";
import DrillsLibrary from "./DrillsLibrary";
import Memories from "./Memories";
import WeeklyQuiz from "./WeeklyQuiz";
import Suggestions from "./Suggestions";
import MediaLibrary from "./MediaLibrary";
import CommunityGroup from "../components/CommunityGroup";
import MentionText from "../components/MentionText";
import DailyVerseCard from "../components/DailyVerseCard";
import DailyQuietTimeCard from "../components/DailyQuietTimeCard";
import OccasionBanner from "../components/OccasionBanner";
import MeetingTasks from "../components/MeetingTasks";
import CertificateModal from "../components/CertificateModal";
import { disableBiometricLock, enableBiometricLock, isBiometricEnabled, isBiometricSupported } from "../lib/biometricLock";
import { computeAttendanceStreak, getMapsUrl } from "../lib/dailyVerses";
import { sendAppNotification } from "../lib/notifications";
import { uploadProfileAvatar } from "../lib/imageUtils";
import {
  COMMITTEES,
  MONTHS_AR,
  MONTHS_EN,
  POINTS_PER_ATTENDANCE,
  computeAttendanceStats,
  daysUntilBirthday,
  formatArabicDate,
  formatBirthDateArabic,
  getAvailableYears,
  getCommitteeLabel,
  isBirthdayToday,
} from "../lib/constants";

function monthsBetween(startDate, endDate) {
  if (!startDate) return 0;
  const s = startDate.toDate ? startDate.toDate() : new Date(startDate);
  return Math.max((endDate.getFullYear() - s.getFullYear()) * 12 + endDate.getMonth() - s.getMonth(), 0);
}

export default function StudentDashboard() {
  const { user, profile, mergedTeams, mergedSchools, isTeamAdmin, isSuperAdmin, isWarehouseMember, isPendingLeader, updateProfileData } = useAuth();
  const { t, lang } = useSettings();

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTabState] = useState(searchParams.get("tab") || "home");

  useEffect(() => {
    const paramTab = searchParams.get("tab");
    if (paramTab) setActiveTabState(paramTab);
  }, [searchParams]);

  const setActiveTab = (k) => {
    setActiveTabState(k);
    setSearchParams({ tab: k });
  };
  const [allMeetings, setAllMeetings] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [attendanceFilter, setAttendanceFilter] = useState("all");
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(0); // 0 = كل الشهور، 1..12 = شهر محدد
  const [availability, setAvailability] = useState({});
  const [posts, setPosts] = useState([]);
  const [excuseOpen, setExcuseOpen] = useState(null);
  const [excuseReason, setExcuseReason] = useState("");
  const [excuses, setExcuses] = useState([]);
  const [showIdCard, setShowIdCard] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showCertModal, setShowCertModal] = useState(false);
  const [updatingAvatar, setUpdatingAvatar] = useState(false);

  // أعياد الميلاد العامة (الاسم والفريق والصورة والشهر واليوم فقط — بدون أي بيانات خاصة)
  const [publicBirthdays, setPublicBirthdays] = useState([]);
  const [myGreetings, setMyGreetings] = useState([]);
  const [wishTarget, setWishTarget] = useState(null);
  const [wishMessage, setWishMessage] = useState("");
  const [sendingWish, setSendingWish] = useState(false);

  const TABS = [
    ["home", t("الرئيسية", "Home"), "🏠"],
    ["devotionals", t("التأمل", "Reflections"), "📖"],
    ["birthdays", t("أعياد الميلاد", "Birthdays"), "🎂"],
    ["prayers", t("الصلاة", "Prayers"), "🙏"],
    ["tournaments", t("البطولات", "Leagues"), "🏆"],
    ["drills", t("الألعاب", "Drills"), "⚽"],
    ["memories", t("الذكريات", "Photos"), "📸"],
    ["quiz", t("السؤال اليومي", "Daily Q"), "🧠"],
    ["media", t("الترانيم والكورسات", "Media"), "🎵"],
    ["suggestions", t("الاقتراحات", "Feedback"), "💌"],
    ["meetings", t("اللقاءات وأحداثنا", "Events"), "📅"],
    ["attendance", t("حضوري ونقاطي", "Points"), "📊"],
    ["community", t("المجموعة", "Group"), "💬"],
    ["reports", t("التقارير", "Reports"), "📑"],
    ["leaders", t("القادة", "Leaders"), "⭐"],
    ...(isWarehouseMember ? [["warehouse", t("المخزن", "Store"), "📦"]] : []),
    ["profile", t("حسابي", "Profile"), "👤"],
  ];

  useEffect(() => {
    if (!profile?.teamId) return;
    const q = query(collection(db, "meetings"), orderBy("date", "desc"));
    return onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((m) => !m.teamId || m.teamId === profile.teamId || isSuperAdmin);
      setAllMeetings(list);
    });
  }, [profile?.teamId, isSuperAdmin]);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(query(collection(db, "attendanceRecords"), where("studentId", "==", user.uid)),
      (snap) => setAttendance(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(query(collection(db, "availability"), where("studentId", "==", user.uid)),
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => { map[d.data().eventId] = d.data().available; });
        setAvailability(map);
      });
  }, [user]);

  useEffect(() => {
    if (!user || !profile) return;
    return onSnapshot(query(collection(db, "teamPosts")), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((p) => !p.scope || p.scope === "all" || p.teamId === profile.teamId || isSuperAdmin)
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setPosts(list);
    });
  }, [user, profile?.teamId, isSuperAdmin]);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(query(collection(db, "excuses"), where("studentId", "==", user.uid)),
      (snap) => setExcuses(
        snap.docs.map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      ));
  }, [user]);

  // أعياد ميلاد اليوم (عامة بدون بيانات خاصة) + تهاني عيد ميلادي الخاصة
  useEffect(() => {
    if (!user) return;
    const now = new Date();
    const u1 = onSnapshot(
      query(collection(db, "publicBirthdays"), where("birthMonth", "==", now.getMonth() + 1)),
      (snap) => {
        const todayList = snap.docs
          .map((d) => d.data())
          .filter((b) => b.birthDay === now.getDate() && b.userId !== user.uid);
        setPublicBirthdays(todayList);
      }
    );
    const u2 = onSnapshot(
      query(collection(db, "birthdayGreetings"), where("toUserId", "==", user.uid)),
      (snap) => {
        setMyGreetings(
          snap.docs.map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        );
      }
    );
    return () => { u1(); u2(); };
  }, [user?.uid]);

  const meetingsMap = useMemo(() => {
    const map = {};
    allMeetings.forEach((m) => { map[m.id] = m; });
    return map;
  }, [allMeetings]);

  const upcomingMeetings = useMemo(() => {
    const now = new Date();
    return allMeetings
      .filter((m) => {
        const d = m.date?.toDate ? m.date.toDate() : new Date(m.date);
        return d >= now;
      })
      .sort((a, b) => (a.date?.toDate?.() || new Date(a.date)) - (b.date?.toDate?.() || new Date(b.date)));
  }, [allMeetings]);

  const pastEvents = useMemo(() => {
    const now = new Date();
    return allMeetings
      .filter((m) => {
        const d = m.date?.toDate ? m.date.toDate() : new Date(m.date);
        return m.type === "event" && d < now;
      });
  }, [allMeetings]);

  const availableYears = useMemo(() => getAvailableYears(attendance, 2025), [attendance]);
  const monthNames = lang === "ar" ? MONTHS_AR : MONTHS_EN;
  const monthFilterVal = selectedMonth > 0 ? selectedMonth : null;

  const yearStats = useMemo(
    () => computeAttendanceStats(attendance, meetingsMap, selectedYear, monthFilterVal),
    [attendance, meetingsMap, selectedYear, monthFilterVal]
  );
  const allTimeStats = useMemo(() => computeAttendanceStats(attendance, meetingsMap, null, null), [attendance, meetingsMap]);
  const attendanceStreak = useMemo(() => computeAttendanceStreak(attendance, meetingsMap), [attendance, meetingsMap]);

  const birthdayToday = isBirthdayToday(profile?.birthDate);
  const daysToBirthday = daysUntilBirthday(profile?.birthDate);

  const handleAvatarUpdate = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUpdatingAvatar(true);
    try {
      const url = await uploadProfileAvatar(file, user.uid);
      await updateDoc(doc(db, "students", user.uid), { photoURL: url });
    } catch (err) {
      alert(t("تعذر تحديث الصورة: ", "Failed to update photo: ") + err.message);
    } finally {
      setUpdatingAvatar(false);
    }
  };

  const toggleAvailability = async (meetingId) => {
    const current = !!availability[meetingId];
    try {
      await setDoc(doc(db, "availability", `${meetingId}_${user.uid}`), {
        eventId: meetingId,
        studentId: user.uid,
        teamId: profile.teamId,
        schoolId: profile.schoolId || null,
        available: !current,
        updatedAt: Timestamp.now(),
      });
    } catch (err) {
      alert(err.message);
    }
  };

  const sendExcuse = async () => {
    if (!excuseOpen || !excuseReason.trim()) return;
    try {
      await addDoc(collection(db, "excuses"), {
        meetingId: excuseOpen.id,
        meetingTitle: excuseOpen.title,
        meetingDate: excuseOpen.date,
        teamId: profile.teamId,
        schoolId: profile.schoolId || null,
        studentId: user.uid,
        studentName: profile.name,
        studentPhone: profile.phone || "",
        studentWhatsapp: profile.whatsapp || profile.phone || "",
        reason: excuseReason.trim(),
        status: "new",
        createdAt: Timestamp.now(),
      });
      await sendAppNotification({
        title: `📩 اعتذار جديد من ${profile.name} (${profile.teamName})`,
        body: `اعتذار عن: ${excuseOpen.title} — السبب: ${excuseReason.trim()}`,
        targetTeamId: profile.teamId,
        targetTeamName: profile.teamName,
        type: "excuse",
        link: "/admin?tab=excuses",
        createdBy: profile.name,
      });
      setExcuseOpen(null);
      setExcuseReason("");
    } catch (err) {
      alert(err.message);
    }
  };

  const sendPrivateWish = async (e) => {
    e.preventDefault();
    if (!wishTarget || !wishMessage.trim()) return;
    setSendingWish(true);
    try {
      await addDoc(collection(db, "birthdayGreetings"), {
        toUserId: wishTarget.userId,
        toName: wishTarget.name,
        fromUserId: user.uid,
        fromName: profile.name,
        fromTeamName: profile.teamName || "",
        message: wishMessage.trim(),
        year: new Date().getFullYear(),
        createdAt: Timestamp.now(),
      });
      setWishTarget(null);
      setWishMessage("");
      alert(t("تم إرسال التهنئة الخاصة بنجاح 🎉", "Private birthday wish sent 🎉"));
    } catch (err) {
      alert(err.message);
    } finally {
      setSendingWish(false);
    }
  };

  const copyText = (val) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    alert(t(`تم النسخ: ${val}`, `Copied: ${val}`));
  };

  const monthsSinceJoin = useMemo(() => monthsBetween(profile?.createdAt, new Date()) || 1, [profile]);
  const paidCount = profile?.paidMonths?.length || 0;
  const remainingMonths = Math.max(monthsSinceJoin - paidCount, 0);
  const teamData = mergedTeams.find((tm) => tm.id === profile?.teamId);
  const teamCash = teamData?.cashNumber || (profile?.teamName === "ديرمواس" ? "01282802083" : "");
  const teamInstapay = teamData?.instapayAddress || "";

  const meetingList = upcomingMeetings.filter((m) => m.type !== "event");
  const eventList = upcomingMeetings.filter((m) => m.type === "event");
  const filteredLog = yearStats.all.filter((r) =>
    attendanceFilter === "present" ? r.present === true : attendanceFilter === "absent" ? r.present === false : true
  );
  const isOldMember = profile?.memberStatus === "old_member";

  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-24 sm:pb-10">
      <TopBar />
      <div className="max-w-6xl mx-auto px-4 py-5 space-y-5">

        {/* بانر تهنئة المناسبات والأعياد المسيحية ورأس السنة */}
        <OccasionBanner />

        {/* بانر عيد ميلاد العضو اليوم */}
        {birthdayToday && (
          <div className="bg-gradient-to-l from-gold-500 via-gold-400 to-gold-500 text-teal-950 rounded-xl2 p-5 shadow-lg text-center space-y-1.5">
            <p className="text-3xl">🎉🎂🎈</p>
            <h2 className="font-display font-extrabold text-xl">
              {t(`كل سنة وإنت طيب يا ${profile?.name?.split(" ")[0]}!`, `Happy Birthday, ${profile?.name?.split(" ")[0]}!`)}
            </h2>
            <p className="font-body text-sm font-medium leading-6">
              {t(
                `أسرة خدمة الرياضة بمصر وفريق ${profile?.teamName} بتتمنى لك سنة جديدة مليانة فرح وبركة ونجاح 🙏`,
                `Egypt Sports Coalition & Team ${profile?.teamName} wish you a blessed and joyful year!`
              )}
            </p>
          </div>
        )}

        {/* تنبيه انتظار موافقة أدمن الفريق */}
        {isPendingLeader && (
          <div className="bg-gold-500/15 border border-gold-500/40 rounded-xl2 p-4 flex items-center gap-3">
            <span className="text-2xl">⏳</span>
            <div>
              <p className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">
                {t(`طلبك كأدمن فريق ${profile?.requestedAdminTeamName || profile?.teamName} قيد المراجعة`, `Your Team Admin request is pending approval`)}
              </p>
              <p className="font-body text-xs text-ink/70 dark:text-sand-100/70">
                {t("أول ما الأدمن العام يديك الصلاحية هتظهرلك لوحة الإدارة تلقائياً.", "Admin panel unlocks automatically once approved.")}
              </p>
            </div>
          </div>
        )}

        {/* بطاقة البروفايل */}
        <div className="bg-teal-900 text-sand-50 rounded-xl2 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
          <div className="flex items-center gap-4">
            <label className="relative cursor-pointer shrink-0">
              {profile?.photoURL ? (
                <img src={profile.photoURL} className="w-16 h-16 rounded-full object-cover border-2 border-gold-500 shadow" alt="" />
              ) : (
                <div className="w-16 h-16 rounded-full bg-teal-800 border-2 border-gold-500 flex items-center justify-center font-display font-bold text-xl">{profile?.name?.[0] || "؟"}</div>
              )}
              <span className="absolute -bottom-1 -left-1 bg-gold-500 text-teal-950 text-[10px] font-bold px-1.5 py-0.5 rounded-full shadow">
                {updatingAvatar ? "..." : "📷"}
              </span>
              <input type="file" accept="image/*" onChange={handleAvatarUpdate} className="hidden" />
            </label>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-display font-bold text-lg">{profile?.name}</p>
                {(isTeamAdmin || isSuperAdmin) && (
                  <span className="text-[11px] font-body font-bold px-2.5 py-0.5 rounded-full bg-gold-500 text-teal-950">
                    {isSuperAdmin ? t("🛡️ أدمن عام", "🛡️ Super Admin") : t("⭐ أدمن فريق", "⭐ Team Admin")}
                  </span>
                )}
                <span className="text-[11px] font-body font-bold px-2 py-0.5 rounded-full bg-white/15 text-gold-400">
                  {isOldMember ? t("🏅 عضو قديم", "🏅 Existing") : t("🌱 عضو جديد", "🌱 New")}
                </span>
              </div>
              <p className="font-body text-teal-100/80 text-xs sm:text-sm mt-0.5">
                {t("فريق", "Team")} {profile?.teamName} {profile?.schoolName ? `· 🏫 ${profile.schoolName}` : ""} {profile?.age ? `· ${profile.age} ${t("سنة", "yrs")}` : ""}
              </p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                <span className="text-xs font-body px-2.5 py-0.5 rounded-full bg-gold-500/20 text-gold-400 font-bold">
                  🏆 {yearStats.points} {t("نقطة", "pts")} ({selectedYear})
                </span>
                <span className="text-xs font-body px-2.5 py-0.5 rounded-full bg-white/15 text-sand-50 font-bold">
                  🎉 {t(`طلعت ${allTimeStats.eventsAttendedCount} حدث`, `${allTimeStats.eventsAttendedCount} Events`)}
                </span>
                {(profile?.committees || []).map((c) => (
                  <span key={c} className="text-[11px] font-body px-2 py-0.5 rounded-full bg-white/10">
                    {getCommitteeLabel(c, lang)}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button onClick={() => setShowIdCard(true)} className="bg-gold-500 hover:bg-gold-600 text-teal-950 px-3.5 py-2 rounded-xl font-body text-xs font-bold whitespace-nowrap">
              🪪 {t("بطاقة العضوية", "ID Card")}
            </button>
            <button onClick={() => setShowEditProfile(true)} className="bg-white/10 hover:bg-white/20 text-sand-50 border border-white/20 px-3.5 py-2 rounded-xl font-body text-xs font-bold whitespace-nowrap">
              ✏️ {t("تعديل بياناتي", "Edit")}
            </button>
          </div>
        </div>

        {/* تبويبات سطح المكتب */}
        <div className="hidden sm:flex gap-2 overflow-x-auto pb-1">
          {TABS.map(([key, label, icon]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`px-3.5 py-2 rounded-xl font-body font-semibold text-xs sm:text-sm whitespace-nowrap transition border ${
                activeTab === key
                  ? "bg-teal-900 text-sand-50 border-teal-900 shadow-sm"
                  : "bg-white dark:bg-[#1E1417] text-ink/70 dark:text-sand-100/70 border-teal-900/10 dark:border-white/10"
              }`}
            >
              {icon} {label}
            </button>
          ))}
        </div>

        {/* ====== TAB: HOME ====== */}
        {activeTab === "home" && (
          <div className="space-y-5">
            <DailyVerseCard streak={attendanceStreak} />

            {/* تذكير سريع فقط للأعضاء اللي لسه مسجلوش تاريخ ميلادهم */}
            {!profile?.birthDate && (
              <MissingBirthdayBanner
                onSave={(bd) => updateProfileData({ birthDate: bd })}
                t={t}
              />
            )}

            <DailyQuietTimeCard onNavigateTab={setActiveTab} />

            {/* وصول سريع لأقسام الخدمة التفاعلية */}
            <section className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {[
                ["prayers", "🙏", t("طلبات الصلاة", "Prayers")],
                ["tournaments", "🏆", t("البطولات", "Leagues")],
                ["drills", "⚽", t("الألعاب", "Drills")],
                ["memories", "📸", t("الذكريات", "Photos")],
                ["quiz", "🧠", t("السؤال اليومي", "Daily Q")],
                ["devotionals", "📖", t("التأمل", "Reflect")],
                ["birthdays", "🎂", t("أعياد الميلاد", "Birthdays")],
                ["attendance", "📊", t("حضوري", "Points")],
                ["reports", "📑", t("التقارير", "Reports")],
                ["leaders", "⭐", t("القادة", "Leaders")],
                ...(isWarehouseMember ? [["warehouse", "📦", t("المخزن", "Store")]] : []),
                ["media", "🎵", t("الترانيم", "Hymns")],
                ["suggestions", "💌", t("اقتراح سري", "Feedback")],
              ].map(([key, icon, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className="card py-3 px-2 flex flex-col items-center gap-1 hover:border-gold-500 transition text-center"
                >
                  <span className="text-xl leading-none">{icon}</span>
                  <span className="text-[11px] font-body font-bold text-teal-950 dark:text-gold-400 truncate w-full">{label}</span>
                </button>
              ))}
            </section>

            {/* أعياد ميلاد اليوم لإرسال تهنئة خاصة */}
            {publicBirthdays.length > 0 && (
              <section className="card p-5 border border-gold-500/40 bg-gold-500/5 space-y-3">
                <h2 className="font-display font-bold text-teal-950 dark:text-gold-400">
                  🎂 {t("أعياد ميلاد النهاردة — ابعت تهنئة خاصة (برايفت)", "Today's Birthdays — Send a Private Wish")}
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {publicBirthdays.map((b) => (
                    <div key={b.userId} className="bg-white dark:bg-[#1E1417] rounded-xl p-3 flex items-center justify-between gap-2 border border-gold-500/40">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {b.photoURL ? (
                          <img src={b.photoURL} alt="" className="w-10 h-10 rounded-full object-cover border border-gold-500" />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-bold">{b.name?.[0]}</div>
                        )}
                        <div className="min-w-0">
                          <p className="font-body font-bold text-xs truncate">{b.name}</p>
                          <p className="text-[11px] opacity-60 truncate">{t("فريق", "Team")} {b.teamName}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => { setWishTarget(b); setWishMessage(t(`كل سنة وإنت طيب يا ${b.name?.split(" ")[0]}! 🎉🎂`, `Happy Birthday ${b.name?.split(" ")[0]}! 🎉🎂`)); }}
                        className="bg-gold-500 text-teal-950 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap"
                      >
                        🎁 {t("تهنئة خاصة", "Wish")}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* صندوق تهاني عيد ميلادي الخاصة */}
            {myGreetings.length > 0 && (
              <section className="card p-5 border border-gold-500/50 space-y-3">
                <h2 className="font-display font-bold text-teal-950 dark:text-gold-400">
                  🎁 {t(`تهاني عيد ميلادك الخاصة (${myGreetings.length})`, `Your Private Birthday Wishes (${myGreetings.length})`)}
                </h2>
                <p className="text-xs font-body opacity-60">{t("الرسائل دي خاصة بيك إنت وبس ومحدش غيرك يشوفها.", "Only you and the sender can see these messages.")}</p>
                <div className="space-y-2">
                  {myGreetings.map((g) => (
                    <div key={g.id} className="bg-gold-500/10 rounded-xl p-3 text-sm font-body">
                      <p className="font-bold text-xs text-teal-950 dark:text-gold-400">
                        💌 {g.fromName} {g.fromTeamName ? `(${g.fromTeamName})` : ""}
                      </p>
                      <p className="mt-1 text-sm">{g.message}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* حصاد النقاط والأحداث (سنين داينامك + فلتر الشهور) */}
            <div className="card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-teal-950 dark:text-gold-400">
                    {t(
                      `حصاد نقاط ${selectedMonth ? monthNames[selectedMonth - 1] + " " : "سنة "}${selectedYear}`,
                      `Points — ${selectedMonth ? monthNames[selectedMonth - 1] + " " : ""}${selectedYear}`
                    )}
                  </h2>
                  <p className="text-xs font-body opacity-60">{t(`كل حضور = +${POINTS_PER_ATTENDANCE} نقاط · الغياب = 0 نقاط`, `Each attendance = +${POINTS_PER_ATTENDANCE} pts · Absent = 0`)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select value={selectedYear} onChange={(e) => { setSelectedYear(Number(e.target.value)); setSelectedMonth(0); }} className="field-input w-auto py-1 text-xs font-bold">
                    {availableYears.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                  <select value={selectedMonth} onChange={(e) => setSelectedMonth(Number(e.target.value))} className="field-input w-auto py-1 text-xs font-bold">
                    <option value={0}>{t("كل الشهور", "All Months")}</option>
                    {monthNames.map((m, idx) => <option key={m} value={idx + 1}>{m}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <StatCard label={selectedMonth ? t("نقاط الشهر", "Month Pts") : t("نقاط السنة", "Year Pts")} value={yearStats.points} tone="gold" />
                <StatCard label={t("مرات الحضور", "Present")} value={yearStats.presentCount} tone="good" />
                <StatCard label={t("مرات الغياب", "Absent")} value={yearStats.absentCount} tone="bad" />
                <StatCard label={selectedMonth ? t("أحداث الشهر", "Month Events") : t("أحداث السنة", "Year Events")} value={yearStats.eventsAttendedCount} tone="neutral" />
                <StatCard label={t("نسبة الالتزام", "Rate")} value={`${yearStats.rate}%`} tone="neutral" />
              </div>
              <div className="w-full bg-sand-100 dark:bg-white/10 rounded-full h-3 overflow-hidden">
                <div className="bg-gradient-to-l from-gold-500 to-good h-3 rounded-full" style={{ width: `${Math.min(100, yearStats.rate)}%` }} />
              </div>
            </div>

            {/* التعهد الشهري وطرق الدفع (كاش + إنستا باي) */}
            <section className="card p-5 space-y-3">
              <h2 className="font-display font-bold text-teal-950 dark:text-gold-400">💰 {t("التعهد الشهري وطرق الدفع", "Monthly Pledge & Payment")}</h2>
              <div className="grid sm:grid-cols-2 gap-3 text-sm font-body">
                <div className="bg-sand-50 dark:bg-white/5 rounded-xl p-3 flex justify-between"><span className="opacity-65">{t("شهور تم دفعها", "Paid months")}</span><b className="text-good">{paidCount} {t("شهر", "mo")}</b></div>
                <div className="bg-sand-50 dark:bg-white/5 rounded-xl p-3 flex justify-between"><span className="opacity-65">{t("باقي عليك", "Remaining")}</span><b className="text-bad">{remainingMonths} {t("شهر", "mo")}</b></div>
              </div>
              {(teamCash || teamInstapay) && (
                <div className="grid sm:grid-cols-2 gap-3">
                  {teamCash && (
                    <div className="bg-gold-500/10 border border-gold-500/30 rounded-xl p-3.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-body opacity-70">{t(`فودافون كاش — فريق ${profile?.teamName}`, `Cash — ${profile?.teamName}`)}</p>
                        <p className="font-mono font-bold text-sm" dir="ltr">{teamCash}</p>
                      </div>
                      <button onClick={() => copyText(teamCash)} className="bg-teal-900 text-sand-50 px-3 py-1.5 rounded-lg text-xs font-bold">{t("نسخ", "Copy")}</button>
                    </div>
                  )}
                  {teamInstapay && (
                    <div className="bg-teal-900/10 dark:bg-white/10 border border-teal-900/20 dark:border-white/20 rounded-xl p-3.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-body opacity-70">{t(`إنستا باي — فريق ${profile?.teamName}`, `InstaPay — ${profile?.teamName}`)}</p>
                        <p className="font-mono font-bold text-sm" dir="ltr">{teamInstapay}</p>
                      </div>
                      <button onClick={() => copyText(teamInstapay)} className="bg-gold-500 text-teal-950 px-3 py-1.5 rounded-lg text-xs font-bold">{t("نسخ", "Copy")}</button>
                    </div>
                  )}
                </div>
              )}
              <div className="w-full bg-sand-100 dark:bg-white/10 rounded-full h-2 overflow-hidden">
                <div className="bg-gold-500 h-2 rounded-full" style={{ width: `${Math.min(100, (paidCount / monthsSinceJoin) * 100)}%` }} />
              </div>
            </section>

            {/* أقرب اللقاءات */}
            <section className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display font-bold text-teal-950 dark:text-gold-400">{t("أقرب اللقاءات والأحداث", "Upcoming")}</h2>
                <button onClick={() => setActiveTab("meetings")} className="text-xs font-body font-bold text-teal-900 dark:text-gold-400 hover:underline">{t("عرض الكل ←", "See all →")}</button>
              </div>
              <MeetingList items={upcomingMeetings.slice(0, 2)} availability={availability} onAvailability={toggleAvailability} onExcuse={setExcuseOpen} t={t} lang={lang} />
            </section>
          </div>
        )}

        {/* ====== TAB: MEETINGS & OUR EVENTS ====== */}
        {activeTab === "meetings" && (
          <div className="space-y-5">
            <section className="card p-5">
              <h2 className="font-display font-bold text-teal-950 dark:text-gold-400 mb-4">📅 {t("اللقاءات القادمة", "Upcoming Meetings")}</h2>
              <MeetingList items={meetingList} availability={availability} onAvailability={toggleAvailability} onExcuse={setExcuseOpen} t={t} lang={lang} />
            </section>

            <section className="card p-5">
              <h2 className="font-display font-bold text-teal-950 dark:text-gold-400 mb-4">🎉 {t("الأحداث القادمة", "Upcoming Events")}</h2>
              <MeetingList items={eventList} availability={availability} onAvailability={toggleAvailability} onExcuse={setExcuseOpen} event t={t} lang={lang} />
            </section>

            <section className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display font-bold text-teal-950 dark:text-gold-400">📸 {t("أحداثنا السابقة", "Our Past Events")}</h2>
                <span className="text-xs font-body font-bold bg-gold-500/20 text-teal-950 dark:text-gold-400 px-2.5 py-1 rounded-full">
                  {t(`حضرت منها ${allTimeStats.eventsAttendedCount}`, `Attended ${allTimeStats.eventsAttendedCount}`)}
                </span>
              </div>
              {pastEvents.length > 0 ? (
                <div className="grid sm:grid-cols-2 gap-3">
                  {pastEvents.map((ev) => {
                    const attended = attendance.some((a) => a.meetingId === ev.id && a.present === true);
                    return (
                      <div key={ev.id} className="bg-sand-50 dark:bg-white/5 rounded-xl p-4 border border-ink/5 dark:border-white/10">
                        <div className="flex justify-between gap-2">
                          <p className="font-bold text-sm">{ev.title}</p>
                          {attended && <span className="text-[11px] bg-good/15 text-good font-bold px-2 py-0.5 rounded-full whitespace-nowrap">✓ {t("حضرت", "Joined")}</span>}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p className="text-xs opacity-60">📍 {ev.location || "—"} · {formatArabicDate(ev.date, lang)}</p>
                          {ev.location && (
                            <a href={getMapsUrl(ev.location)} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-teal-900 dark:text-gold-400 underline whitespace-nowrap">
                              🗺️ {t("خريطة", "Map")}
                            </a>
                          )}
                        </div>
                        {ev.notes && <p className="text-xs opacity-75 mt-1"><MentionText text={ev.notes} /></p>}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm opacity-45 font-body">{t("مفيش أحداث سابقة مسجلة حالياً.", "No past events yet.")}</p>
              )}
            </section>
          </div>
        )}

        {/* ====== TAB: ATTENDANCE & POINTS ====== */}
        {activeTab === "attendance" && (
          <div className="space-y-5">
            <div className="bg-gradient-to-l from-teal-950 to-teal-900 text-sand-50 rounded-xl2 p-5 shadow-md space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-body text-xs text-gold-400 font-bold">
                    {t(
                      `نظام النقاط (${selectedMonth ? monthNames[selectedMonth - 1] + " " : ""}${selectedYear})`,
                      `Points (${selectedMonth ? monthNames[selectedMonth - 1] + " " : ""}${selectedYear})`
                    )}
                  </p>
                  <p className="font-display font-extrabold text-3xl mt-1">{yearStats.points} {t("نقطة", "pts")}</p>
                  <p className="font-body text-xs text-teal-100/75 mt-1">
                    {t(
                      `${yearStats.presentCount} حضور × ${POINTS_PER_ATTENDANCE} · ${yearStats.absentCount} غياب · ${yearStats.eventsAttendedCount} حدث`,
                      `${yearStats.presentCount} present × ${POINTS_PER_ATTENDANCE} · ${yearStats.absentCount} absent · ${yearStats.eventsAttendedCount} events`
                    )}
                  </p>
                </div>
                <select value={selectedYear} onChange={(e) => { setSelectedYear(Number(e.target.value)); setSelectedMonth(0); }} className="bg-white/10 border border-white/25 rounded-xl px-3 py-2 text-xs font-bold text-sand-50">
                  {availableYears.map((y) => <option key={y} value={y} className="text-ink">{y}</option>)}
                </select>
              </div>
              {/* فلتر الشهور تحت كل سنة */}
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedMonth(0)}
                  className={`px-3 py-1 rounded-lg text-xs font-body font-bold whitespace-nowrap transition ${
                    selectedMonth === 0 ? "bg-gold-500 text-teal-950" : "bg-white/10 text-sand-50 hover:bg-white/20"
                  }`}
                >
                  {t("كل الشهور", "All Months")}
                </button>
                {monthNames.map((m, idx) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSelectedMonth(idx + 1)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-body font-bold whitespace-nowrap transition ${
                      selectedMonth === idx + 1 ? "bg-gold-500 text-teal-950" : "bg-white/10 text-sand-50 hover:bg-white/20"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <section className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="font-display font-bold text-teal-950 dark:text-gold-400">{t("سجل اللقاءات والأحداث بالاسم", "Sessions & Events Log")}</h2>
                <div className="flex gap-1.5">
                  {[
                    ["all", `${t("الكل", "All")} (${yearStats.totalSessions})`],
                    ["present", `${t("حضرت", "Present")} (${yearStats.presentCount})`],
                    ["absent", `${t("غبت", "Absent")} (${yearStats.absentCount})`],
                  ].map(([k, l]) => (
                    <button key={k} onClick={() => setAttendanceFilter(k)} className={`px-3 py-1 rounded-lg text-xs font-bold border ${attendanceFilter === k ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>{l}</button>
                  ))}
                </div>
              </div>
              {filteredLog.length > 0 ? (
                <ul className="divide-y divide-ink/5 dark:divide-white/10">
                  {filteredLog.map((r) => (
                    <li key={r.id || r.meetingId} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${r.present ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>{r.present ? "✓" : "✕"}</span>
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">{r.meetingType === "event" ? "🎉 " : ""}{r.meetingTitle}</p>
                          <p className="text-xs opacity-55">{formatArabicDate(r.dateObj, lang)}</p>
                        </div>
                      </div>
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full whitespace-nowrap ${r.present ? "bg-good/15 text-good" : "bg-bad/10 text-bad"}`}>
                        {r.present ? `+${POINTS_PER_ATTENDANCE}` : "0"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm opacity-45 text-center py-6">{t("مفيش لقاءات مسجلة في الفلتر ده حالياً.", "No records in this filter.")}</p>
              )}
            </section>
          </div>
        )}

        {/* ====== TAB: COMMUNITY GROUP (ALL TEAMS + REACTIONS + REPLIES) ====== */}
        {activeTab === "community" && <CommunityGroup />}

        {/* ====== TAB: DEVOTIONALS ====== */}
        {activeTab === "devotionals" && <Devotionals embedded />}

        {/* ====== TAB: BIRTHDAYS ====== */}
        {activeTab === "birthdays" && <Birthdays embedded />}

        {/* ====== TAB: PRAYER WALL ====== */}
        {activeTab === "prayers" && <PrayerWall embedded />}

        {/* ====== TAB: TOURNAMENTS ====== */}
        {activeTab === "tournaments" && <Tournaments embedded />}

        {/* ====== TAB: DRILLS LIBRARY ====== */}
        {activeTab === "drills" && <DrillsLibrary embedded />}

        {/* ====== TAB: MEMORIES ALBUM ====== */}
        {activeTab === "memories" && <Memories embedded />}

        {/* ====== TAB: WEEKLY QUIZ ====== */}
        {activeTab === "quiz" && <WeeklyQuiz embedded />}

        {/* ====== TAB: MEDIA LIBRARY ====== */}
        {activeTab === "media" && <MediaLibrary embedded />}

        {/* ====== TAB: SUGGESTIONS ====== */}
        {activeTab === "suggestions" && <Suggestions embedded />}

        {/* ====== TAB: REPORTS ====== */}
        {activeTab === "reports" && <Reports embedded />}

        {/* ====== TAB: LEADERS SHOWCASE ====== */}
        {activeTab === "leaders" && <Leaders embedded />}

        {/* ====== TAB: WAREHOUSE ====== */}
        {activeTab === "warehouse" && isWarehouseMember && <Warehouse embedded />}

        {/* ====== TAB: PROFILE & EXCUSES ====== */}
        {activeTab === "profile" && (
          <div className="space-y-5">
            <section className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="font-display font-bold text-teal-950 dark:text-gold-400">{t("بياناتي الشخصية", "My Profile")}</h2>
                <div className="flex gap-2">
                  <button onClick={() => setShowCertModal(true)} className="text-xs font-bold bg-gold-500 text-teal-950 px-3 py-1.5 rounded-lg shadow-sm">
                    🏅 {t("شهادتي", "Certificate")}
                  </button>
                  <button onClick={() => setShowEditProfile(true)} className="text-xs font-bold bg-sand-100 dark:bg-white/10 px-3 py-1.5 rounded-lg">✏️ {t("تعديل", "Edit")}</button>
                </div>
              </div>
              <div className="divide-y divide-ink/5 dark:divide-white/10 text-sm font-body">
                <ProfileRow label={t("الاسم", "Name")} value={profile?.name} />
                <ProfileRow label={t("حالة العضوية", "Status")} value={isOldMember ? t("🏅 عضو قديم", "🏅 Existing") : t("🌱 عضو جديد", "🌱 New")} />
                <ProfileRow label={t("المدرسة", "School")} value={profile?.schoolName || "—"} />
                <ProfileRow label={t("الفريق", "Team")} value={profile?.teamName || "—"} />
                <ProfileRow label={t("اللجان", "Committees")} value={(profile?.committees || []).map((c) => getCommitteeLabel(c, lang)).join("، ") || "—"} />
                <ProfileRow label={t("التليفون", "Phone")} value={profile?.phone || "—"} dir="ltr" />
                <ProfileRow label={t("الواتساب", "WhatsApp")} value={profile?.whatsapp || profile?.phone || "—"} dir="ltr" />
                <ProfileRow label={t("تاريخ الميلاد", "Birthday")} value={formatBirthDateArabic(profile?.birthDate, lang)} />
                <ProfileRow label={t("المنطقة", "Region")} value={profile?.region || "—"} />
                <ProfileRow label={t("الأحداث التي طلعتها", "Events Attended")} value={allTimeStats.eventsAttendedCount} />
                <ProfileRow label={t("إجمالي نقاط كل السنين", "All-time Points")} value={allTimeStats.points} />
              </div>
            </section>

            <BiometricLockSettingCard user={user} profile={profile} t={t} />

            <section className="card p-5">
              <h2 className="font-display font-bold text-teal-950 dark:text-gold-400 mb-3">{t("اعتذاراتي", "My Excuses")}</h2>
              <div className="space-y-2">
                {excuses.map((x) => (
                  <div key={x.id} className="bg-sand-50 dark:bg-white/5 rounded-xl p-3.5 text-sm font-body">
                    <div className="flex justify-between gap-2">
                      <b>{x.meetingTitle}</b>
                      <span className={`text-xs font-bold ${x.status === "accepted" ? "text-good" : x.status === "rejected" ? "text-bad" : "opacity-60"}`}>
                        {x.status === "new" ? t("قيد المراجعة", "Pending") : x.status === "accepted" ? t("✓ مقبول", "✓ Accepted") : t("مرفوض", "Rejected")}
                      </span>
                    </div>
                    <p className="opacity-70 mt-1 text-xs">{x.reason}</p>
                    {x.adminReply && <p className="mt-2 text-xs bg-white dark:bg-[#1E1417] rounded-lg p-2"><b>{t("رد القائد:", "Leader reply:")}</b> {x.adminReply}</p>}
                    <div className="flex justify-end mt-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(t("متأكد إنك عايز تحذف الاعتذار ده؟", "Delete this excuse?"))) return;
                          await deleteDoc(doc(db, "excuses", x.id)).catch((err) => alert(err.message));
                        }}
                        className="text-[11px] font-bold text-bad hover:underline"
                      >
                        🗑️ {t("حذف الاعتذار", "Delete")}
                      </button>
                    </div>
                  </div>
                ))}
                {!excuses.length && <p className="text-sm opacity-45">{t("مفيش اعتذارات مرسلة.", "No excuses yet.")}</p>}
              </div>
            </section>
          </div>
        )}
      </div>

      {/* شريط تنقل سفلي للموبايل */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 bg-white dark:bg-[#1E1417] border-t border-teal-900/10 dark:border-white/10 shadow-2xl z-30 flex items-center justify-around py-1.5 px-1">
        {TABS.filter(([key]) => ["home", "devotionals", "prayers", "meetings", "community", "profile"].includes(key)).map(([key, label, icon]) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-body font-bold shrink-0 ${
              activeTab === key ? "text-teal-900 dark:text-gold-400 bg-gold-500/15" : "text-ink/50 dark:text-sand-100/50"
            }`}
          >
            <span className="text-base leading-none">{icon}</span>
            <span>{label.split(" ")[0]}</span>
          </button>
        ))}
      </nav>

      {/* شهادة الشكر والتقدير القابلة للتحميل */}
      <CertificateModal
        open={showCertModal}
        onClose={() => setShowCertModal(false)}
        memberName={profile?.name || ""}
        teamName={profile?.teamName || ""}
        year={selectedYear}
        presentCount={yearStats.presentCount ?? yearStats.present?.length ?? 0}
        points={yearStats.points ?? 0}
      />

      {/* نافذة إرسال تهنئة عيد ميلاد خاصة */}
      {wishTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setWishTarget(null)}>
          <form onSubmit={sendPrivateWish} className="card max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              🎁 {t(`تهنئة خاصة لـ ${wishTarget.name}`, `Private Wish for ${wishTarget.name}`)}
            </h3>
            <p className="text-xs opacity-65">{t("الرسالة دي هتظهرله هو لوحده برايفت في حسابه.", "Only the birthday person will see this message.")}</p>
            <textarea value={wishMessage} onChange={(e) => setWishMessage(e.target.value)} rows={4} className="field-input" required />
            <div className="flex gap-2">
              <button disabled={sendingWish} className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl font-bold text-sm">
                {sendingWish ? t("جاري الإرسال...", "Sending...") : t("إرسال التهنئة", "Send Wish")}
              </button>
              <button type="button" onClick={() => setWishTarget(null)} className="px-4 border rounded-xl text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}

      {/* نافذة الاعتذار */}
      {excuseOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setExcuseOpen(null)}>
          <div className="card p-6 max-w-md w-full" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">{t("إرسال اعتذار خاص للقائد", "Send Excuse")}</h3>
            <p className="text-sm opacity-60 mt-1">{excuseOpen.title}</p>
            <textarea value={excuseReason} onChange={(e) => setExcuseReason(e.target.value)} rows={4} className="field-input mt-4" placeholder={t("اكتب سبب الاعتذار...", "Reason...")} />
            <div className="flex gap-2 mt-4">
              <button onClick={sendExcuse} className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-semibold">{t("إرسال", "Send")}</button>
              <button onClick={() => setExcuseOpen(null)} className="px-4 border rounded-xl">{t("إلغاء", "Cancel")}</button>
            </div>
          </div>
        </div>
      )}

      {showEditProfile && (
        <EditProfileModal
          profile={profile}
          mergedSchools={mergedSchools}
          onClose={() => setShowEditProfile(false)}
          onSave={async (updates) => { await updateProfileData(updates); setShowEditProfile(false); }}
          t={t}
          lang={lang}
        />
      )}

      {/* بطاقة العضوية الرقمية */}
      {showIdCard && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setShowIdCard(false)}>
          <div className="bg-gradient-to-br from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-2xl max-w-sm w-full p-6 shadow-2xl border-2 border-gold-500" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/15 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <img src="/logo.png" alt="Logo" className="w-10 h-10 object-contain bg-white rounded-lg p-0.5" />
                <div>
                  <p className="font-display font-extrabold text-sm text-gold-400">{t("خدمة الرياضة بمصر", "Egypt Sports Coalition")}</p>
                  <p className="text-[10px] text-teal-100/70">{t("بطاقة عضوية رسمية", "Membership Card")}</p>
                </div>
              </div>
              <span className="text-xs bg-gold-500 text-teal-950 font-bold px-2.5 py-0.5 rounded-full">{profile?.schoolName || t("عضو", "Member")}</span>
            </div>
            <div className="flex flex-col items-center text-center my-3">
              {profile?.photoURL ? (
                <img src={profile.photoURL} alt="" className="w-20 h-20 rounded-full object-cover border-4 border-gold-500 shadow-lg mb-2" />
              ) : (
                <div className="w-20 h-20 rounded-full bg-white/10 border-4 border-gold-500 flex items-center justify-center text-2xl font-bold mb-2">{profile?.name?.[0]}</div>
              )}
              <h3 className="font-display font-extrabold text-lg">{profile?.name}</h3>
              <p className="text-gold-400 font-bold text-xs mt-0.5">{t("فريق", "Team")} {profile?.teamName}</p>
              {user?.uid && (
                <div className="bg-white rounded-xl p-1.5 mt-3 shadow">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=130x130&data=${encodeURIComponent(`RABITA:${user.uid}`)}`}
                    alt="QR Code"
                    className="w-28 h-28 object-contain"
                  />
                </div>
              )}
            </div>
            <div className="bg-white/10 rounded-xl p-3 text-xs space-y-1.5 mb-4">
              <div className="flex justify-between"><span className="opacity-70">{t("رقم العضوية:", "ID:")}</span><span className="font-mono font-bold" dir="ltr">#{user?.uid?.slice(0, 8).toUpperCase()}</span></div>
              <div className="flex justify-between"><span className="opacity-70">{t("نقاط السنة:", "Year Points:")}</span><span className="text-gold-400 font-bold">{yearStats.points}</span></div>
              <div className="flex justify-between"><span className="opacity-70">{t("الأحداث:", "Events:")}</span><span>{allTimeStats.eventsAttendedCount}</span></div>
            </div>
            <button onClick={() => setShowIdCard(false)} className="w-full bg-gold-500 text-teal-950 font-bold py-2.5 rounded-xl">{t("إغلاق", "Close")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function EditProfileModal({ profile, mergedSchools, onClose, onSave, t, lang }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: profile?.name || "",
    phone: profile?.phone || "",
    whatsapp: profile?.whatsapp || profile?.phone || "",
    birthDate: profile?.birthDate || "",
    region: profile?.region || "",
    schoolId: profile?.schoolId || "",
    committees: profile?.committees || [],
    memberStatus: profile?.memberStatus || "new_member",
    contribution: profile?.contribution || "",
  });

  const toggleC = (id) => setForm((f) => ({
    ...f,
    // اختيار لجنة واحدة فقط — عند اختيار الجديدة تُلغى السابقة تلقائياً
    committees: f.committees[0] === id ? [] : [id],
  }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try { await onSave(form); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <form onSubmit={submit} className="card p-6 max-w-md w-full max-h-[88vh] overflow-y-auto space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">{t("تعديل بياناتي", "Edit Profile")}</h3>
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="field-input" required />
        <select value={form.schoolId} onChange={(e) => setForm({ ...form, schoolId: e.target.value })} className="field-input">
          <option value="">{t("اختر المدرسة", "Select school")}</option>
          {mergedSchools.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
        </select>
        <div className="flex flex-wrap gap-1.5">
          {COMMITTEES.map((c) => (
            <button key={c.id} type="button" onClick={() => toggleC(c.id)} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${form.committees.includes(c.id) ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
              {c.icon} {lang === "ar" ? c.ar : c.en}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input type="tel" dir="ltr" placeholder={t("التليفون", "Phone")} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="field-input" required />
          <input type="tel" dir="ltr" placeholder={t("الواتساب", "WhatsApp")} value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className="field-input" required />
        </div>
        <input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} className="field-input" />
        <input value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} placeholder={t("المنطقة", "Region")} className="field-input" required />
        <textarea rows={2} value={form.contribution} onChange={(e) => setForm({ ...form, contribution: e.target.value })} placeholder={t("هتقدم إيه للفريق؟", "Contribution")} className="field-input resize-none" />
        <div className="flex gap-2">
          <button disabled={saving} className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-bold text-sm">{saving ? t("جاري الحفظ...", "Saving...") : t("حفظ", "Save")}</button>
          <button type="button" onClick={onClose} className="px-4 border rounded-xl text-sm">{t("إلغاء", "Cancel")}</button>
        </div>
      </form>
    </div>
  );
}

function MeetingList({ items, availability, onAvailability, onExcuse, event = false, t, lang }) {
  if (!items.length) return <p className="text-sm font-body opacity-45">{event ? t("مفيش أحداث مجدولة دلوقتي", "No scheduled events") : t("مفيش لقاءات مجدولة دلوقتي", "No scheduled meetings")}</p>;
  return (
    <ul className="space-y-3">
      {items.map((m) => {
        const available = !!availability[m.id];
        return (
          <li key={m.id} className="border-b border-ink/5 dark:border-white/10 pb-3 last:border-0">
            <div className="flex justify-between gap-3">
              <div>
                <p className="font-semibold text-sm">{m.title}</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-xs opacity-60">📍 {m.location || "—"}</p>
                  {m.location && (
                    <a href={getMapsUrl(m.location)} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-teal-900 dark:text-gold-400 underline">
                      🗺️ {t("فتح الخريطة", "Maps")}
                    </a>
                  )}
                </div>
                {m.notes && <p className="text-xs opacity-60"><MentionText text={m.notes} /></p>}
                {m.attachmentURL && (
                  <a
                    href={m.attachmentURL}
                    download={m.attachmentURL.startsWith("data:") ? (m.attachmentName || "attachment") : undefined}
                    target={m.attachmentURL.startsWith("data:") ? undefined : "_blank"}
                    rel={m.attachmentURL.startsWith("data:") ? undefined : "noreferrer"}
                    className="text-xs text-teal-800 dark:text-gold-400 underline block mt-1"
                  >
                    📎 {m.attachmentName || t("الملف المرفق", "Attachment")}
                  </a>
                )}
              </div>
              <span className="text-xs text-teal-800 dark:text-gold-400 whitespace-nowrap font-semibold">
                {m.date?.toDate?.().toLocaleString(lang === "ar" ? "ar-EG" : "en-US", { dateStyle: "short", timeStyle: "short" })}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-2">
              <button onClick={() => onAvailability(m.id)} className={`py-2 rounded-lg text-xs font-bold border ${available ? "bg-good/15 text-good border-good" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
                {available ? t("✓ مؤكد — متاح", "✓ Confirmed") : t("أكد حضورك", "Confirm RSVP")}
              </button>
              <button onClick={() => onExcuse(m)} className="py-2 rounded-lg text-xs font-bold border border-bad/30 text-bad bg-bad/5">
                {t("أعتذر", "Excuse")}
              </button>
            </div>
            <MeetingTasks meetingId={m.id} meetingTitle={m.title} />
          </li>
        );
      })}
    </ul>
  );
}

function BiometricLockSettingCard({ user, profile, t }) {
  const [supported, setSupported] = useState(null);
  const [enabled, setEnabled] = useState(() => isBiometricEnabled(user?.uid));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    isBiometricSupported().then(setSupported);
    setEnabled(isBiometricEnabled(user?.uid));
  }, [user?.uid]);

  const toggle = async () => {
    if (!user) return;
    setMsg("");
    if (enabled) {
      disableBiometricLock(user.uid);
      setEnabled(false);
      setMsg(t("تم إيقاف قفل البصمة على هذا الجهاز.", "Biometric lock disabled on this device."));
      return;
    }
    setBusy(true);
    try {
      await enableBiometricLock(user.uid, profile?.name || user.displayName || "عضو");
      setEnabled(true);
      setMsg(t("✅ تم تفعيل قفل البصمة / Face ID بنجاح!", "✅ Biometric lock enabled!"));
    } catch (err) {
      setMsg(`❌ ${err.message || t("تعذر التفعيل", "Could not enable")}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card p-5 flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-0.5">
        <h3 className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">
          🔒 {t("قفل التطبيق بالبصمة / Face ID (اختياري)", "Biometric App Lock (Optional)")}
        </h3>
        <p className="text-xs font-body opacity-65">
          {supported === false
            ? t("جهازك أو متصفحك الحالي لا يدعم قفل البصمة.", "Not supported on this device/browser.")
            : t("يحمي التطبيق على موبايلك لو حد مسكه — اختياري تماماً ومخصص لكل شخص.", "Protects the app locally on your phone — completely optional.")}
        </p>
        {msg && <p className="text-xs font-bold text-teal-900 dark:text-gold-400 pt-1">{msg}</p>}
      </div>
      <button
        type="button"
        disabled={busy || supported === false}
        onClick={toggle}
        className={`px-4 py-2 rounded-xl text-xs font-body font-bold shadow-sm transition disabled:opacity-45 whitespace-nowrap ${
          enabled
            ? "bg-bad/15 text-bad border border-bad/30"
            : "bg-teal-900 text-sand-50"
        }`}
      >
        {busy ? t("جاري التفعيل...", "Enabling...") : enabled ? t("إيقاف القفل", "Turn Off") : `👆 ${t("تفعيل الآن", "Enable")}`}
      </button>
    </section>
  );
}

function ProfileRow({ label, value, dir }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <span className="opacity-55">{label}</span>
      <span className="font-semibold text-left" dir={dir}>{value}</span>
    </div>
  );
}

function MissingBirthdayBanner({ onSave, t }) {
  const [bd, setBd] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!bd) return;
    setSaving(true);
    try {
      await onSave(bd);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="card p-4 border-2 border-gold-500 bg-gold-500/10 flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-0.5 min-w-0">
        <p className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">
          🎂 {t("تاريخ ميلادك لسه مش مسجل!", "Your birthday isn't saved yet!")}
        </p>
        <p className="font-body text-xs opacity-75">
          {t("أضفه دلوقتي في ثانية عشان اسمك يظهر في قسم أعياد الميلاد ونحتفل بيك 🎉", "Add it now so you appear in the Birthdays board 🎉")}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <input
          type="date"
          required
          value={bd}
          onChange={(e) => setBd(e.target.value)}
          className="field-input py-1.5 text-xs w-auto"
        />
        <button
          type="submit"
          disabled={saving || !bd}
          className="bg-gold-500 hover:bg-gold-600 text-teal-950 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap disabled:opacity-50"
        >
          {saving ? "..." : t("حفظ", "Save")}
        </button>
      </div>
    </form>
  );
}

function StatCard({ label, value, tone = "neutral" }) {
  const color = tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : tone === "gold" ? "text-gold-600 dark:text-gold-400" : "text-teal-900 dark:text-sand-50";
  return (
    <div className="bg-sand-50 dark:bg-white/5 rounded-xl border border-teal-900/5 dark:border-white/10 p-3 text-center">
      <p className={`font-display font-extrabold text-2xl ${color}`}>{value}</p>
      <p className="font-body opacity-65 text-xs mt-0.5">{label}</p>
    </div>
  );
}
