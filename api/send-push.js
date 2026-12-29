/**
 * Vercel Serverless Function (مجانية 100% على خطة Vercel المجانية)
 * تُرسل إشعار Push حقيقي خارج التطبيق عبر OneSignal (مجاني بدون فيزا)
 * حتى لو كان الموبايل مقفول والتطبيق غير مفتوح!
 *
 * لإعدادها: أضف المتغيرين التاليين في Vercel → Settings → Environment Variables:
 *   - VITE_ONESIGNAL_APP_ID   (من OneSignal Dashboard → Keys & IDs)
 *   - ONESIGNAL_REST_API_KEY  (من OneSignal Dashboard → Keys & IDs — سري على السيرفر فقط)
 */
export default async function handler(req, res) {
  const appId = process.env.ONESIGNAL_APP_ID || process.env.VITE_ONESIGNAL_APP_ID;
  const apiKey = process.env.ONESIGNAL_REST_API_KEY;

  // فحص سريع لحالة الإعداد بدون كشف أي مفاتيح سرية
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      configured: Boolean(appId && apiKey),
      hasAppId: Boolean(appId),
      hasApiKey: Boolean(apiKey),
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  if (!appId || !apiKey) {
    return res.status(200).json({
      ok: false,
      skipped: true,
      reason: "OneSignal env vars not configured on Vercel yet",
      hasAppId: Boolean(appId),
      hasApiKey: Boolean(apiKey),
    });
  }

  try {
    const { title, body, targetTeamId = "all", targetUserId = null, link = "/", origin = "" } = req.body || {};
    if (!title) {
      return res.status(400).json({ ok: false, error: "Missing title" });
    }

    const fullUrl = link.startsWith("http")
      ? link
      : `${origin || "https://egypt-sports-collection-app.vercel.app"}${link.startsWith("/") ? link : "/" + link}`;

    const payload = {
      app_id: appId,
      target_channel: "push",
      headings: { en: title, ar: title },
      contents: { en: body || title, ar: body || title },
      url: fullUrl,
      chrome_web_icon: `${origin || "https://egypt-sports-collection-app.vercel.app"}/logo.png`,
      firefox_icon: `${origin || "https://egypt-sports-collection-app.vercel.app"}/logo.png`,
    };

    if (targetUserId) {
      payload.filters = [{ field: "tag", key: "userId", relation: "=", value: String(targetUserId) }];
    } else if (targetTeamId === "super_admin") {
      payload.filters = [{ field: "tag", key: "isSuperAdmin", relation: "=", value: "1" }];
    } else if (targetTeamId && targetTeamId !== "all") {
      payload.filters = [{ field: "tag", key: "teamId", relation: "=", value: String(targetTeamId) }];
    } else {
      payload.included_segments = ["All"];
    }

    const authHeader = apiKey.startsWith("os_v2_") || apiKey.length > 60
      ? `Key ${apiKey}`
      : `Basic ${apiKey}`;

    const response = await fetch("https://api.onesignal.com/notifications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    return res.status(response.ok ? 200 : 500).json({ ok: response.ok, result });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
