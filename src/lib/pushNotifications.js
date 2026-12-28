/**
 * إشعارات خارج التطبيق (Web / PWA + OneSignal اختياري مجاني 100%)
 * - بدون أي إعدادات إضافية: تُظهر إشعارات خارجية حقيقية على الموبايل/الكمبيوتر بأيقونة وصوت واهتزاز.
 * - مع مفاتيح OneSignal المجانية في Vercel: توصل الإشعارات حتى لو التطبيق مقفول والموبايل مقفول!
 */

const ONESIGNAL_APP_ID = import.meta.env.VITE_ONESIGNAL_APP_ID || "";
let oneSignalInitialized = false;

export function getNotificationPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission; // "default" | "granted" | "denied"
}

export function isOneSignalConfigured() {
  return !!ONESIGNAL_APP_ID;
}

export async function initOneSignalIfConfigured({ userId, teamId, isSuperAdmin } = {}) {
  if (!ONESIGNAL_APP_ID || typeof window === "undefined") return;
  try {
    if (!oneSignalInitialized) {
      oneSignalInitialized = true;
      await new Promise((resolve, reject) => {
        if (window.OneSignalDeferred) return resolve();
        const s = document.createElement("script");
        s.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
        s.defer = true;
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
      window.OneSignalDeferred = window.OneSignalDeferred || [];
      window.OneSignalDeferred.push(async function (OneSignal) {
        await OneSignal.init({
          appId: ONESIGNAL_APP_ID,
          allowLocalhostAsSecureOrigin: true,
        });
        if (userId) {
          await OneSignal.User.addTags({
            userId: String(userId),
            teamId: String(teamId || "none"),
            isSuperAdmin: isSuperAdmin ? "1" : "0",
          });
        }
      });
    } else if (userId && window.OneSignalDeferred) {
      window.OneSignalDeferred.push(async function (OneSignal) {
        await OneSignal.User.addTags({
          userId: String(userId),
          teamId: String(teamId || "none"),
          isSuperAdmin: isSuperAdmin ? "1" : "0",
        });
      });
    }
  } catch (err) {
    console.warn("OneSignal init skipped:", err);
  }
}

export async function requestPhoneNotificationPermission(userMeta = {}) {
  if (getNotificationPermission() === "unsupported") {
    return "unsupported";
  }
  const perm = await Notification.requestPermission();
  if (perm === "granted") {
    await initOneSignalIfConfigured(userMeta);
    await showLocalOsNotification({
      title: "تم تفعيل إشعارات خدمة الرياضة بمصر 🔔",
      body: "ستصلك إشعارات التأملات واللقاءات والأحداث والتقارير الجديدة فوراً.",
      link: "/",
      tag: "rabita-welcome",
    });
  }
  return perm;
}

export async function showLocalOsNotification({ title, body, link = "/", tag = "rabita-notif" }) {
  if (getNotificationPermission() !== "granted") return;
  try {
    const opts = {
      body: body || "",
      icon: "/logo.png",
      badge: "/logo.png",
      dir: "rtl",
      lang: "ar",
      vibrate: [200, 100, 200],
      tag,
      renotify: true,
      data: { url: link || "/" },
    };
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        await reg.showNotification(title || "خدمة الرياضة بمصر", opts);
        return;
      }
    }
    const n = new Notification(title || "خدمة الرياضة بمصر", opts);
    n.onclick = () => {
      window.focus();
      if (link) window.location.href = link;
    };
  } catch (err) {
    console.warn("Local notification failed:", err);
  }
}

/**
 * استدعاء دالة السيرفر المجانية على Vercel لإرسال إشعار Push حقيقي للجميع (أو لفريق/شخص محدد)
 * حتى لو التطبيق مغلق تماماً. لو OneSignal غير مُعدّ بعد تتجاهل الطلب بهدوء بدون أخطاء.
 */
export async function triggerBackgroundPush({ title, body, targetTeamId = "all", targetUserId = null, link = "/" }) {
  try {
    if (typeof window === "undefined") return;
    await fetch("/api/send-push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        body,
        targetTeamId,
        targetUserId,
        link,
        origin: window.location.origin,
      }),
    }).catch(() => {});
  } catch {
    // صامت حتى لا يعطّل نشر التأمل/اللقاء أبداً
  }
}
