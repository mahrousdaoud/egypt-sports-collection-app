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

function Gate() {
  const { user, profile, loading, isAnyAdmin, isBlocked } = useAuth();
  const { t } = useSettings();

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

  return (
    <Routes>
      <Route path="/about" element={<Welcome />} />
      <Route path="/regulations" element={<Regulations />} />
      <Route path="/leaders" element={<Leaders />} />
      <Route path="/warehouse" element={<Warehouse />} />
      <Route path="/reports" element={<Reports />} />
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
