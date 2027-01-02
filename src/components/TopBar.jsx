import { useEffect, useState } from "react";
import { arrayUnion, collection, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { Link, useNavigate } from "react-router-dom";
import { db, isAdminEmail } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import { isBirthdayToday } from "../lib/constants";
import { sendAppNotification } from "../lib/notifications";
import { getTodayOccasion } from "../lib/occasions";
import { ensureTodayBibleQuizPublished } from "../lib/autoDailyQuiz";
import {
  getNotificationPermission,
  getPushDiagnostics,
  initOneSignalIfConfigured,
  requestPhoneNotificationPermission,
  showLocalOsNotification,
  triggerBackgroundPush,
} from "../lib/pushNotifications";
import GlobalSearchModal from "./GlobalSearchModal";

const DEFAULT_NOTIF_PREFS = {
  meetings: true,
  devotionals: true,
  community: true,
  prayers: true,
  tournaments: true,
  quizzes: true,
};

function matchesNotifPref(n, prefs) {
  // الإشعارات الخاصة وطلبات الإدارة لا تُكتم أبداً
  if (n.targetUserId || n.targetTeamId === "super_admin") return true;
  if (n.type === "meeting" || n.type === "event") return prefs.meetings !== false;
  if (n.type === "devotional") return prefs.devotionals !== false;
  if (n.type === "post" || n.type === "comment" || n.type === "poll") return prefs.community !== false;
  if (n.type === "prayer") return prefs.prayers !== false;
  if (n.type === "tournament") return prefs.tournaments !== false;
  if (n.type === "quiz") return prefs.quizzes !== false;
  return true;
}

function resolveNotifLink(n) {
  if (n.link && n.link !== "/") return n.link;
  if (n.type === "meeting" || n.type === "event") return "/?tab=meetings";
  if (n.type === "post" || n.type === "comment") return "/?tab=community";
  if (n.type === "excuse") return "/admin?tab=excuses";
  if (n.type === "excuse_reply") return "/?tab=profile";
  if (n.type === "report") return "/reports";
  if (n.type === "devotional") return "/devotionals";
  if (n.type === "leader_request" || n.type === "join_request") return "/admin?tab=access";
  if (n.type === "join_approved") return "/?tab=home";
  if (n.type === "birthday") return "/birthdays";
  if (n.type === "occasion") return "/?tab=home";
  if (n.type === "spiritual_report") return "/admin?tab=spiritual";
  if (n.type === "spiritual_reminder") return "/?tab=home";
  if (n.type === "warehouse") return "/warehouse";
  if (n.type === "prayer") return "/prayers";
  if (n.type === "poll") return "/?tab=community";
  if (n.type === "tournament") return "/tournaments";
  if (n.type === "quiz") return "/quiz";
  if (n.type === "suggestion") return "/suggestions";
  if (n.type === "mention") return n.link || "/";
  return "/";
}

export default function TopBar({ title }) {
  const { user, profile, isAnyAdmin, isSuperAdmin, isPledgeOfficer, isExcuseOfficer, isTeamAdmin, isWarehouseMember, adminTeamIds, excuseOfficerTeamIds, signOut } = useAuth();
  const { t, lang, toggleLang, isDark, toggleTheme } = useSettings();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [openNotifs, setOpenNotifs] = useState(false);
  const [openSearch, setOpenSearch] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState(() => {
    try {
      const saved = localStorage.getItem("rabita_notif_prefs");
      return saved ? { ...DEFAULT_NOTIF_PREFS, ...JSON.parse(saved) } : DEFAULT_NOTIF_PREFS;
    } catch {
      return DEFAULT_NOTIF_PREFS;
    }
  });
  const togglePref = (key) => {
    setNotifPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try { localStorage.setItem("rabita_notif_prefs", JSON.stringify(next)); } catch {}
      return next;
    });
  };
  const [pushPerm, setPushPerm] = useState(() => getNotificationPermission());
  const [pushDiag, setPushDiag] = useState(null);
  const [testingPush, setTestingPush] = useState(false);

  const runPushTest = async () => {
    setTestingPush(true);
    try {
      const diag = await getPushDiagnostics();
      const sendRes = await triggerBackgroundPush({
        title: "🧪 اختبار إشعار Push",
        body: "لو وصلك الإشعار ده يبقى OneSignal شغال تمام حتى والتطبيق مقفول!",
        targetUserId: user?.uid || null,
        link: "/",
      });
      setPushDiag({ diag, sendRes });
    } finally {
      setTestingPush(false);
    }
  };

  // تهيئة OneSignal تلقائياً لو المفاتيح مضافة في Vercel
  useEffect(() => {
    if (!user || !profile) return;
    initOneSignalIfConfigured({
      userId: user.uid,
      teamId: profile.teamId,
      isSuperAdmin,
    });
  }, [user?.uid, profile?.teamId, isSuperAdmin]);

  // نشر 5 أسئلة يومية عشوائية من الكتاب المقدس تلقائياً مرة واحدة يومياً (بمعرّفات ثابتة منعاً للتكرار)
  useEffect(() => {
    if (!user || (!isSuperAdmin && !isTeamAdmin)) return;
    ensureTodayBibleQuizPublished().catch(() => {});
  }, [user?.uid, isSuperAdmin, isTeamAdmin]);

  // إشعار تلقائي في كل مناسبة مسيحية أو رأس السنة (مرة واحدة فقط للجميع بدون تكرار!)
  useEffect(() => {
    if (!user || !profile) return;
    const occ = getTodayOccasion();
    if (!occ) return;
    const year = new Date().getFullYear();
    const localKey = `rabita_occ_seen_${occ.id}_${year}_${user.uid}`;
    const docId = `occasion_${occ.id}_${year}`;

    // 1) إشعار شاشة محلي مرة واحدة على الجهاز لو الإشعارات مفعلة
    if (!localStorage.getItem(localKey)) {
      localStorage.setItem(localKey, "1");
      if (getNotificationPermission() === "granted") {
        showLocalOsNotification({
          title: `${occ.emoji} ${occ.titleAr}`,
          body: occ.bodyAr,
          link: "/?tab=home",
          tag: docId,
        });
      }
    }

    // 2) الأدمن العام ينشئ إشعاراً واحداً موحداً داخل التطبيق + Push خارجي عبر OneSignal بمعرّف ثابت منعاً للتكرار
    if (isSuperAdmin) {
      const refDoc = doc(db, "notifications", docId);
      getDoc(refDoc)
        .then(async (snap) => {
          if (snap.exists()) return;
          await setDoc(refDoc, {
            title: `${occ.emoji} ${occ.titleAr}`,
            body: occ.bodyAr,
            targetTeamId: "all",
            targetTeamName: "كل الفرق",
            targetUserId: null,
            type: "occasion",
            createdBy: "خدمة الرياضة بمصر",
            link: "/?tab=home",
            readBy: [],
            createdAt: serverTimestamp(),
          });
          triggerBackgroundPush({
            title: `${occ.emoji} ${occ.titleAr}`,
            body: occ.bodyAr,
            targetTeamId: "all",
            link: "/?tab=home",
          });
        })
        .catch(() => {});
    }
  }, [user?.uid, isSuperAdmin]);

  const enablePhonePush = async () => {
    const res = await requestPhoneNotificationPermission({
      userId: user?.uid,
      teamId: profile?.teamId,
      isSuperAdmin,
    });
    setPushPerm(res);
  };

  const displayTitle = title || t("خدمة الرياضة بمصر", "Egypt Sports Coalition");

  useEffect(() => {
    if (!user || !profile?.birthDate) return;
    if (!isBirthdayToday(profile.birthDate)) return;
    const year = new Date().getFullYear();
    const localKey = `rabita_bday_${user.uid}_${year}`;
    if (localStorage.getItem(localKey) || profile.lastBirthdayGreetingYear === year) return;

    localStorage.setItem(localKey, "1");
    updateDoc(doc(db, "students", user.uid), { lastBirthdayGreetingYear: year }).catch(() => {});
    sendAppNotification({
      title: `🎂 كل سنة وإنت طيب يا ${profile.name}!`,
      body: `أسرة خدمة الرياضة بمصر وفريق ${profile.teamName || ""} بتهنئك بعيد ميلادك 🎉 ربنا يبارك حياتك وخدمتك.`,
      targetTeamId: profile.teamId || "all",
      targetTeamName: profile.teamName || "كل الفرق",
      type: "birthday",
      link: "/?tab=home",
      createdBy: "خدمة الرياضة بمصر",
    });
  }, [user?.uid, profile?.birthDate, profile?.lastBirthdayGreetingYear]);

  useEffect(() => {
    if (!user || !profile) return;
    const q = query(collection(db, "notifications"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => {
      const myTeams = new Set([
        ...(profile.teamId ? [profile.teamId] : []),
        ...(adminTeamIds || []),
        ...(excuseOfficerTeamIds || []),
      ]);
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((n) => {
          // إشعار خاص بشخص محدد فقط (مثل قبول أو رفض اعتذار)
          if (n.targetUserId) return n.targetUserId === user.uid;
          if (n.type === "suggestion") return isAdminEmail(user.email);
          if (n.targetTeamId === "super_admin") return isSuperAdmin;
          if (!matchesNotifPref(n, notifPrefs)) return false;
          if (!n.targetTeamId || n.targetTeamId === "all") return true;
          if (isSuperAdmin) return true;
          return myTeams.has(n.targetTeamId);
        })
        .slice(0, 35);
      setNotifications(list);

      // إظهار إشعار خارج التطبيق لكل إشعار جديد غير مقروء (يدعم وصول أكتر من إشعار مع بعض)
      const shownKey = `rabita_shown_os_notifs_${user.uid}`;
      let shownIds = null;
      try {
        const raw = localStorage.getItem(shownKey);
        if (raw) shownIds = new Set(JSON.parse(raw));
      } catch {
        shownIds = null;
      }

      if (!shownIds) {
        // أول مرة يفتح التطبيق على الجهاز: نسجّل الموجود حالياً عشان ما يمطرش إشعارات قديمة
        const initialIds = list.map((n) => n.id);
        try {
          localStorage.setItem(shownKey, JSON.stringify(initialIds));
        } catch {}
      } else {
        const freshUnread = list.filter((n) => !shownIds.has(n.id) && !(n.readBy || []).includes(user.uid));
        if (freshUnread.length > 0) {
          list.forEach((n) => shownIds.add(n.id));
          try {
            localStorage.setItem(shownKey, JSON.stringify(Array.from(shownIds).slice(-80)));
          } catch {}
          if (getNotificationPermission() === "granted") {
            freshUnread.slice(0, 3).reverse().forEach((n) => {
              showLocalOsNotification({
                title: n.title,
                body: n.body,
                link: resolveNotifLink(n),
                tag: n.id,
              });
            });
          }
        }
      }
    });
  }, [user, profile?.teamId, isSuperAdmin, adminTeamIds?.join(","), excuseOfficerTeamIds?.join(","), JSON.stringify(notifPrefs)]);

  const unreadCount = notifications.filter((n) => !(n.readBy || []).includes(user?.uid)).length;

  const markAllRead = async () => {
    if (!user) return;
    const unread = notifications.filter((n) => !(n.readBy || []).includes(user.uid));
    await Promise.all(
      unread.map((n) => updateDoc(doc(db, "notifications", n.id), { readBy: arrayUnion(user.uid) }).catch(() => {}))
    );
  };

  const toggleBell = () => {
    const next = !openNotifs;
    setOpenNotifs(next);
    if (next && unreadCount > 0) markAllRead();
  };

  const handleNotifClick = (n) => {
    setOpenNotifs(false);
    if (user && !(n.readBy || []).includes(user.uid)) {
      updateDoc(doc(db, "notifications", n.id), { readBy: arrayUnion(user.uid) }).catch(() => {});
    }
    navigate(resolveNotifLink(n));
  };

  const adminBtnLabel = isSuperAdmin
    ? t("الإدارة العامة", "Super Admin")
    : isTeamAdmin
      ? t("لوحة الأدمن", "Admin")
      : isExcuseOfficer
        ? t("الاعتذارات", "Excuses")
        : isPledgeOfficer
          ? t("التعهد", "Pledges")
          : t("الإدارة", "Admin");

  return (
    <div className="bg-teal-950 text-sand-50 sticky top-0 z-40 shadow-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
        <Link to="/" className="flex items-center gap-2 min-w-0">
          <img src="/logo.png" className="w-9 h-9 sm:w-10 sm:h-10 object-contain shrink-0 bg-white rounded-xl p-0.5 shadow" alt="Logo" />
          <div className="truncate">
            <p className="font-display font-bold text-xs sm:text-sm leading-tight truncate">{displayTitle}</p>
            <p className="font-body text-[11px] text-teal-100/75 truncate">
              {profile?.teamName ? `${t("فريق", "Team")} ${profile.teamName}` : user?.email}
            </p>
          </div>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <Link to="/" className="text-xs font-body text-teal-100/85 hover:text-white hidden sm:inline">{t("الرئيسية", "Home")}</Link>
          <Link to="/leaders" className="text-xs font-body text-teal-100/85 hover:text-white hidden md:inline">{t("القادة", "Leaders")}</Link>
          {isWarehouseMember && (
            <Link to="/warehouse" className="text-xs font-body text-teal-100/85 hover:text-white hidden md:inline">{t("المخزن", "Warehouse")}</Link>
          )}
          <Link to="/reports" className="text-xs font-body text-teal-100/85 hover:text-white hidden lg:inline">{t("التقارير", "Reports")}</Link>
          <Link to="/devotionals" className="text-xs font-body text-teal-100/85 hover:text-white hidden md:inline">{t("التأمل", "Reflections")}</Link>
          <Link to="/birthdays" className="text-xs font-body text-teal-100/85 hover:text-white hidden md:inline">{t("أعياد الميلاد", "Birthdays")}</Link>
          <Link to="/regulations" className="text-xs font-body text-teal-100/85 hover:text-white hidden sm:inline">{t("اللائحة", "Rules")}</Link>

          <button onClick={() => setOpenSearch(true)} aria-label={t("بحث شامل", "Search")} title={t("بحث شامل", "Search")} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sm leading-none transition">
            🔍
          </button>

          <button onClick={toggleLang} className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-body font-bold transition">
            {lang === "ar" ? "EN" : "ع"}
          </button>

          <button onClick={toggleTheme} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sm leading-none transition">
            {isDark ? "☀️" : "🌙"}
          </button>

          <div className="relative">
            <button onClick={toggleBell} aria-label={t("الإشعارات", "Notifications")} className="relative p-1.5 sm:p-2 rounded-lg bg-white/10 hover:bg-white/20 transition">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-gold-500 text-teal-950 font-display font-extrabold text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
                  {unreadCount > 9 ? "+9" : unreadCount}
                </span>
              )}
            </button>

            {openNotifs && (
              <div className={`fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto ${lang === "ar" ? "sm:left-0" : "sm:right-0"} sm:top-11 sm:w-96 bg-white dark:bg-[#1E1417] text-ink dark:text-sand-50 rounded-xl2 shadow-2xl border border-teal-900/10 dark:border-white/10 z-50 overflow-hidden`}>
                <div className="bg-teal-900 text-sand-50 px-4 py-3 flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-sm">{t("الإشعارات", "Notifications")}</span>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setShowPrefs((s) => !s)} className="text-[11px] bg-white/15 px-2 py-0.5 rounded-lg hover:bg-white/25">
                      ⚙️ {t("تخصيص", "Filter")}
                    </button>
                    <button onClick={() => setOpenNotifs(false)} className="text-xs text-teal-100/80 hover:text-white">✕</button>
                  </div>
                </div>
                {showPrefs && (
                  <div className="p-3 bg-sand-50 dark:bg-white/5 border-b border-ink/10 dark:border-white/10 flex flex-wrap gap-1.5">
                    {[
                      ["meetings", t("اللقاءات", "Events")],
                      ["devotionals", t("التأمل", "Reflect")],
                      ["community", t("المجموعة", "Group")],
                      ["prayers", t("الصلاة", "Prayers")],
                      ["tournaments", t("البطولات", "Leagues")],
                      ["quizzes", t("السؤال اليومي", "Daily Q")],
                    ].map(([k, l]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => togglePref(k)}
                        className={`px-2 py-1 rounded-full text-[10px] font-bold border ${notifPrefs[k] ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-white dark:bg-[#1E1417] opacity-55 border-ink/10 dark:border-white/10 line-through"}`}
                      >
                        {notifPrefs[k] ? "✓ " : ""}{l}
                      </button>
                    ))}
                  </div>
                )}
                {pushPerm === "default" && (
                  <div className="p-3 bg-gold-500/15 border-b border-gold-500/30 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-body font-bold text-teal-950 dark:text-gold-400">
                      {t("📲 فعّل إشعارات شاشة الموبايل", "📲 Enable phone notifications")}
                    </span>
                    <button
                      onClick={enablePhonePush}
                      className="bg-teal-900 text-sand-50 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap"
                    >
                      {t("تفعيل الآن", "Enable")}
                    </button>
                  </div>
                )}
                {pushPerm === "denied" && (
                  <div className="p-2.5 bg-bad/10 border-b border-bad/20 text-[11px] font-body text-bad leading-5">
                    {t("⚠️ إشعارات المتصفح مقفولة — افتح إعدادات الموقع في المتصفح واسمح بالإشعارات.", "⚠️ Browser notifications are blocked. Enable them in site settings.")}
                  </div>
                )}
                {pushPerm === "unsupported" && (
                  <div className="p-2.5 bg-sand-50 dark:bg-white/5 border-b border-ink/10 dark:border-white/10 text-[11px] font-body opacity-80 leading-5">
                    {t("📱 على الآيفون: افتح الموقع في Safari ← مشاركة ← إضافة للشاشة الرئيسية لتفعيل الإشعارات.", "📱 On iPhone: open in Safari → Share → Add to Home Screen to enable notifications.")}
                  </div>
                )}
                <div className="max-h-80 overflow-y-auto divide-y divide-ink/5 dark:divide-white/5">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => handleNotifClick(n)}
                      className={`w-full text-right p-3.5 hover:bg-sand-50 dark:hover:bg-white/5 transition block ${
                        n.type === "mention"
                          ? "bg-gold-500/15"
                          : n.type === "birthday"
                            ? "bg-gold-500/10"
                            : n.type === "excuse_reply"
                              ? "bg-teal-900/5 dark:bg-white/5"
                              : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className={`text-[10px] font-body font-bold px-2 py-0.5 rounded-full ${
                          n.targetUserId
                            ? "bg-teal-900 text-sand-50"
                            : n.targetTeamId === "super_admin"
                              ? "bg-bad/15 text-bad"
                              : n.type === "birthday"
                                ? "bg-gold-500/30 text-teal-950 dark:text-gold-400"
                                : "bg-teal-900/10 dark:bg-white/10 text-teal-900 dark:text-sand-100"
                        }`}>
                          {n.type === "mention"
                            ? (n.targetUserId ? t("📣 منشن لك", "📣 Mention") : t("📣 @all", "📣 @all"))
                            : n.targetUserId
                            ? t("📩 إشعار خاص لك", "📩 Private")
                            : n.targetTeamId === "super_admin"
                              ? t("🛡️ طلب صلاحية", "🛡️ Access")
                              : n.type === "report"
                                ? t("📑 تقرير جديد", "📑 Report")
                                : n.type === "devotional"
                                  ? t("📖 تأمل جديد", "📖 Reflection")
                                  : n.type === "prayer"
                                    ? t("🙏 طلبة صلاة", "🙏 Prayer")
                                    : n.type === "poll"
                                      ? t("📊 استطلاع رأي", "📊 Poll")
                                      : n.type === "tournament"
                                        ? t("🏆 بطولة ومباراة", "🏆 Tournament")
                                        : n.type === "quiz"
                                          ? t("🧠 سؤال يومي", "🧠 Daily Q")
                                          : n.type === "suggestion"
                                            ? t("💌 اقتراح/شكوى", "💌 Feedback")
                                            : n.type === "occasion"
                                              ? t("🎉 مناسبة وعيد", "🎉 Feast")
                                              : n.type === "spiritual_report"
                                                ? t("🕊️ متابعة روحية", "🕊️ Spiritual")
                                                : n.type === "spiritual_reminder"
                                                  ? t("🕊️ تذكير يومي", "🕊️ Reminder")
                                                  : n.type === "birthday"
                                  ? t("🎂 عيد ميلاد", "🎂 Birthday")
                                  : n.targetTeamId === "all"
                                    ? t("📢 عام للجميع", "📢 All")
                                    : `⚽ ${n.targetTeamName || profile?.teamName}`}
                        </span>
                        <span className="text-[10px] font-body opacity-45">
                          {n.createdAt?.toDate?.().toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US")}
                        </span>
                      </div>
                      <p className="font-display font-bold text-xs text-teal-950 dark:text-gold-400">{n.title}</p>
                      <p className="font-body text-xs opacity-75 mt-0.5 leading-5">{n.body}</p>
                      <span className="text-[10px] font-body font-bold text-teal-800 dark:text-gold-400 mt-1 inline-block">
                        {t("اضغط للفتح ←", "Open →")}
                      </span>
                    </button>
                  ))}
                  {notifications.length === 0 && (
                    <p className="p-6 text-center text-xs font-body opacity-45">{t("لا توجد إشعارات حالياً", "No notifications yet")}</p>
                  )}
                </div>
                {isSuperAdmin && (
                  <div className="p-2.5 bg-sand-50 dark:bg-white/5 border-t border-ink/10 dark:border-white/10 space-y-2">
                    <button
                      type="button"
                      disabled={testingPush}
                      onClick={runPushTest}
                      className="w-full py-1.5 rounded-lg bg-teal-900/10 dark:bg-white/10 hover:bg-teal-900/20 text-[11px] font-body font-bold text-teal-950 dark:text-gold-400"
                    >
                      {testingPush ? t("جاري الفحص...", "Testing...") : t("🧪 فحص واختبار إشعار Push", "🧪 Test Background Push")}
                    </button>
                    {pushDiag && (
                      <div className="text-[10px] font-body leading-4 space-y-0.5 opacity-90 bg-white dark:bg-[#120B0D] rounded-lg p-2 border border-ink/10 dark:border-white/10" dir="ltr">
                        <p>Browser perm: <b>{pushDiag.diag?.permission}</b></p>
                        <p>Client App ID: <b>{pushDiag.diag?.hasClientAppId ? "✅" : "❌ (Redeploy needed)"}</b></p>
                        <p>Server keys: <b>{pushDiag.diag?.serverConfigured ? "✅" : `❌ (appId:${pushDiag.diag?.serverHasAppId}, key:${pushDiag.diag?.serverHasApiKey})`}</b></p>
                        <p>Device subscribed: <b>{pushDiag.diag?.oneSignalSubscribed ? "✅" : "❌"}</b></p>
                        <p>Send result: <b>{pushDiag.sendRes?.ok ? `✅ recipients: ${pushDiag.sendRes?.result?.recipients ?? "?"}` : JSON.stringify(pushDiag.sendRes?.result?.errors || pushDiag.sendRes?.reason || pushDiag.sendRes?.error || "failed")}</b></p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {isAnyAdmin && (
            <Link to="/admin" className="text-xs font-body bg-gold-500 text-teal-950 font-bold px-2.5 sm:px-3 py-1.5 rounded-lg shadow-sm whitespace-nowrap">
              {adminBtnLabel}
            </Link>
          )}

          {profile?.photoURL && (
            <img src={profile.photoURL} alt="" className="w-8 h-8 rounded-full object-cover border border-gold-400 hidden sm:block" />
          )}

          <button onClick={signOut} className="text-xs font-body text-teal-100/75 hover:text-sand-50 whitespace-nowrap">
            {t("خروج", "Out")}
          </button>
        </div>
      </div>
      <GlobalSearchModal open={openSearch} onClose={() => setOpenSearch(false)} />
    </div>
  );
}
