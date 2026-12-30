import { getTodayOccasion } from "../src/lib/occasions.js";

/**
 * Vercel Cron Function مجانية (تعمل تلقائياً كل يوم الساعة 9 صباحاً بتوقيت القاهرة = 07:00 UTC)
 * لو النهارده مناسبة أو عيد مسيحي أو رأس السنة، ترسل إشعار تهنئة تلقائي عبر OneSignal لكل الأعضاء
 * حتى لو محدش فتح التطبيق خالص!
 */
export default async function handler(req, res) {
  // توقيت القاهرة (UTC+2) لتحديد اليوم الصحيح بدقة على سيرفر Vercel (UTC)
  const now = new Date();
  const cairoNow = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const cairoDate = new Date(cairoNow.getUTCFullYear(), cairoNow.getUTCMonth(), cairoNow.getUTCDate());
  const occ = getTodayOccasion(cairoDate);

  if (!occ) {
    return res.status(200).json({ ok: true, occasion: null, skipped: true });
  }

  const appId = process.env.ONESIGNAL_APP_ID || process.env.VITE_ONESIGNAL_APP_ID;
  const apiKey = process.env.ONESIGNAL_REST_API_KEY;
  if (!appId || !apiKey) {
    return res.status(200).json({ ok: true, occasion: occ.id, skipped: true, reason: "OneSignal env vars missing" });
  }

  const siteUrl = "https://egypt-sports-collection-app.vercel.app";
  const authHeader = apiKey.startsWith("os_v2_") || apiKey.length > 60 ? `Key ${apiKey}` : `Basic ${apiKey}`;

  try {
    const response = await fetch("https://api.onesignal.com/notifications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify({
        app_id: appId,
        target_channel: "push",
        included_segments: ["All"],
        headings: { en: `${occ.emoji} ${occ.titleAr}`, ar: `${occ.emoji} ${occ.titleAr}` },
        contents: { en: occ.bodyAr, ar: occ.bodyAr },
        url: `${siteUrl}/?tab=home`,
        chrome_web_icon: `${siteUrl}/logo.png`,
        firefox_icon: `${siteUrl}/logo.png`,
      }),
    });
    const result = await response.json();
    return res.status(response.ok ? 200 : 500).json({ ok: response.ok, occasion: occ.id, result });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
