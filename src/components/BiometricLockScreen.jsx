import { useEffect, useState } from "react";
import { verifyBiometricLock } from "../lib/biometricLock";
import { useSettings } from "../context/AppSettingsContext";

export default function BiometricLockScreen({ uid, name, onUnlock, onSignOut }) {
  const { t } = useSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const unlock = async () => {
    setBusy(true);
    setError("");
    try {
      await verifyBiometricLock(uid);
      onUnlock();
    } catch (err) {
      setError(t("تم إلغاء البصمة أو تعذر التحقق — اضغط للمحاولة تاني.", "Biometric cancelled or failed — tap to try again."));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    // محاولة فتح تلقائية مرة واحدة عند ظهور شاشة القفل
    const timer = setTimeout(() => { unlock(); }, 250);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-teal-950 via-teal-900 to-teal-950 text-sand-50 flex items-center justify-center p-6">
      <div className="max-w-sm w-full bg-white/10 backdrop-blur-md border border-gold-500/40 rounded-2xl p-8 text-center space-y-5 shadow-2xl">
        <img src="/logo.png" alt="Logo" className="w-20 h-20 mx-auto rounded-2xl bg-white p-1.5 shadow-lg object-contain" />
        <div className="space-y-1">
          <p className="text-4xl">🔒</p>
          <h1 className="font-display font-extrabold text-xl text-gold-400">
            {t("التطبيق مقفول بالبصمة", "App Locked")}
          </h1>
          <p className="font-body text-xs text-teal-100/80">
            {name ? t(`أهلاً ${name} — افتح ببصمتك أو Face ID`, `Welcome ${name} — unlock with biometrics`) : t("افتح ببصمتك أو Face ID", "Unlock with biometrics")}
          </p>
        </div>

        {error && (
          <p className="text-xs font-body bg-bad/25 border border-bad/40 text-sand-50 rounded-xl p-2.5">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={unlock}
          className="w-full bg-gold-500 hover:bg-gold-600 text-teal-950 font-display font-extrabold py-3 rounded-xl text-sm shadow-lg disabled:opacity-60"
        >
          {busy ? t("جاري التحقق...", "Verifying...") : `👆 ${t("فتح بالبصمة / Face ID", "Unlock with Biometrics")}`}
        </button>

        <button
          type="button"
          onClick={onSignOut}
          className="text-xs font-body text-teal-100/75 hover:text-white underline"
        >
          {t("تسجيل الخروج أو استخدام حساب آخر", "Sign out")}
        </button>
      </div>
    </div>
  );
}
