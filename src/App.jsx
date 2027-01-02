import { useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AppSettingsProvider, useSettings } from "./context/AppSettingsContext";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Welcome from "./pages/Welcome";
import StudentDashboard from "./pages/StudentDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import Regulations from "./pages/Regulations";
import Leaders from "./pages/Leaders";
import Warehouse from "./pages/Warehouse";
import Reports from "./pages/Reports";
import Devotionals from "./pages/Devotionals";
import Birthdays from "./pages/Birthdays";
import PrayerWall from "./pages/PrayerWall";
import Tournaments from "./pages/Tournaments";
import DrillsLibrary from "./pages/DrillsLibrary";
import Memories from "./pages/Memories";
import WeeklyQuiz from "./pages/WeeklyQuiz";
import Suggestions from "./pages/Suggestions";
import MediaLibrary from "./pages/MediaLibrary";
import BiometricLockScreen from "./components/BiometricLockScreen";
import { isBiometricEnabled, isSessionUnlocked } from "./lib/biometricLock";

function BlockedScreen() {
  const { signOut } = useAuth();
  const { t } = useSettings();
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] flex items-center justify-center p-6">
      <div className="card max-w-md w-full p-8 text-center space-y-4">
        <img src="/logo.png" alt="Logo" className="w-20 h-20 mx-auto rounded-2xl bg-white p-1.5 shadow" />
        <p className="text-4xl">🚫</p>
        <h1 className="font-display font-extrabold text-xl text-teal-950 dark:text-gold-400">
          {t("تم إيقاف هذا الحساب", "This account is suspended")}
        </h1>
        <p className="font-body text-sm text-ink/70 dark:text-sand-100/70 leading-7">
          {t(
            "تم تجميد دخولك للمنصة من قِبل الإدارة العامة لخدمة الرياضة بمصر. لو ده بالغلط تواصل مع أدمن الخدمة.",
            "Your access to the platform has been suspended by the administration. Please contact the ministry admin if this is a mistake."
          )}
        </p>
        <button onClick={signOut} className="w-full bg-teal-900 text-sand-50 py-3 rounded-xl font-body font-bold text-sm">
          {t("تسجيل الخروج", "Sign out")}
        </button>
      </div>
    </div>
  );
}

function PendingApprovalScreen({ rejected = false }) {
  const { signOut, profile } = useAuth();
  const { t } = useSettings();
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] flex items-center justify-center p-6">
      <div className="card max-w-md w-full p-8 text-center space-y-4">
        <img src="/logo.png" alt="Logo" className="w-24 h-24 mx-auto rounded-2xl bg-white p-1.5 shadow-lg object-contain" />
        <p className="text-4xl">{rejected ? "❌" : "⏳"}</p>
        <h1 className="font-display font-extrabold text-xl text-teal-950 dark:text-gold-400">
          {rejected
            ? t("تم رفض طلب الدخول", "Join request declined")
            : t("طلب انضمامك قيد المراجعة", "Your join request is pending")}
        </h1>
        <p className="font-body text-sm text-ink/75 dark:text-sand-100/75 leading-7">
          {rejected
            ? t(
                "نعتذر، تم رفض طلب دخولك إلى منصة خدمة الرياضة بمصر. لو في أي استفسار تواصل مع قائد فريقك أو الأدمن العام.",
                "Sorry, your request to join the platform was declined. Contact your team leader for details."
              )
            : t(
                `أهلاً ${profile?.name || ""}! تم استلام طلبك للدخول إلى فريق ${profile?.teamName || ""}. أول ما الأدمن العام يوافق على طلبك، المنصة هتفتحلك تلقائياً على طول.`,
                `Hi ${profile?.name || ""}! Your request to join Team ${profile?.teamName || ""} is under review. The app will unlock automatically once approved.`
              )}
        </p>
        {!rejected && (
          <div className="bg-gold-500/15 border border-gold-500/30 rounded-xl p-3 text-xs font-body text-teal-950 dark:text-gold-400">
            {t("🔒 التطبيق محمي ولا يُسمح بالدخول إلا بعد موافقة الإدارة.", "🔒 Access requires admin approval.")}
          </div>
        )}
        <button onClick={signOut} className="w-full bg-teal-900 text-sand-50 py-3 rounded-xl font-body font-bold text-sm">
          {t("تسجيل الخروج", "Sign out")}
        </button>
      </div>
    </div>
  );
}

function Gate() {
  const { user, profile, loading, isAnyAdmin, isWarehouseMember, isBlocked, isPendingApproval, isRejectedApproval, signOut } = useAuth();
  const { t } = useSettings();
  const [bioUnlockedUid, setBioUnlockedUid] = useState("");

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-sand-50 dark:bg-[#120B0D] font-body text-ink/50 dark:text-sand-100/50">
        {t("جاري التحميل...", "Loading...")}
      </div>
    );
  }
  if (!user) return <Login />;
  if (!profile) return <Register />;
  if (isBlocked) return <BlockedScreen />;
  if (isRejectedApproval) return <PendingApprovalScreen rejected />;
  if (isPendingApproval) return <PendingApprovalScreen />;

  // قفل اختياري بالبصمة / Face ID لكل مستخدم فعّله من صفحة (حسابي)
  const needsBio =
    isBiometricEnabled(user.uid) &&
    !isSessionUnlocked(user.uid) &&
    bioUnlockedUid !== user.uid;
  if (needsBio) {
    return (
      <BiometricLockScreen
        uid={user.uid}
        name={profile?.name || ""}
        onUnlock={() => setBioUnlockedUid(user.uid)}
        onSignOut={signOut}
      />
    );
  }

  return (
    <Routes>
      <Route path="/about" element={<Welcome />} />
      <Route path="/regulations" element={<Regulations />} />
      <Route path="/leaders" element={<Leaders />} />
      <Route path="/warehouse" element={isWarehouseMember ? <Warehouse /> : <Navigate to="/" replace />} />
      <Route path="/reports" element={<Reports />} />
      <Route path="/devotionals" element={<Devotionals />} />
      <Route path="/birthdays" element={<Birthdays />} />
      <Route path="/prayers" element={<PrayerWall />} />
      <Route path="/tournaments" element={<Tournaments />} />
      <Route path="/drills" element={<DrillsLibrary />} />
      <Route path="/memories" element={<Memories />} />
      <Route path="/quiz" element={<WeeklyQuiz />} />
      <Route path="/suggestions" element={<Suggestions />} />
      <Route path="/media" element={<MediaLibrary />} />
      <Route path="/" element={<StudentDashboard />} />
      <Route path="/admin" element={isAnyAdmin ? <AdminDashboard /> : <Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AppSettingsProvider>
      <BrowserRouter>
        <AuthProvider>
          <Gate />
        </AuthProvider>
      </BrowserRouter>
    </AppSettingsProvider>
  );
}
