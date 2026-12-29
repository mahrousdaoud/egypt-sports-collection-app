import { useEffect, useRef, useState } from "react";
import { useSettings } from "../../context/AppSettingsContext";

/**
 * ماسح QR Code مجاني باستخدام BarcodeDetector المدمج في المتصفح (Android Chrome / Edge)
 * بدون أي مكتبات خارجية، مع بديل سلس عند عدم دعمه (مثل iOS Safari).
 */
export default function QrScannerModal({ open, onClose, onScan }) {
  const { t } = useSettings();
  const videoRef = useRef(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!open) return;
    let stream = null;
    let rafId = null;
    let active = true;

    const start = async () => {
      setError("");
      if (typeof window === "undefined" || !("BarcodeDetector" in window)) {
        setError(t("متصفحك الحالي لا يدعم مسح QR المباشر — استخدم كاميرا الموبايل العادية لنسخ الكود وضعه في خانة التحضير السريع، أو افتح التطبيق من Chrome على Android.", "Live QR scanning is supported on Android Chrome/Edge. On iPhone, scan with the Camera app or type the short code."));
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(t("الكاميرا غير متاحة في هذا المتصفح.", "Camera not available."));
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!active) { stream.getTracks().forEach((tr) => tr.stop()); return; }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        setStatus(t("وجّه الكاميرا نحو QR بطاقة العضوية...", "Point camera at the member's QR code..."));

        const loop = async () => {
          if (!active || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              const raw = String(codes[0].rawValue).trim();
              onScan(raw);
              return;
            }
          } catch {}
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch (err) {
        setError(t("تعذر فتح الكاميرا: ", "Camera error: ") + err.message);
      }
    };

    start();
    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
    };
  }, [open, onScan, t]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={onClose}>
      <div className="card max-w-sm w-full p-5 space-y-3 text-center" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-display font-bold text-base text-teal-950 dark:text-gold-400">
          📷 {t("مسح QR بطاقة العضوية", "Scan Member QR Code")}
        </h3>
        {error ? (
          <div className="bg-bad/10 text-bad text-xs rounded-xl p-3 leading-6">{error}</div>
        ) : (
          <div className="relative rounded-xl overflow-hidden bg-black aspect-square">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div className="absolute inset-8 border-2 border-gold-400 rounded-2xl pointer-events-none" />
          </div>
        )}
        {status && !error && <p className="text-xs opacity-70">{status}</p>}
        <button onClick={onClose} className="w-full bg-teal-900 text-sand-50 py-2.5 rounded-xl text-sm font-bold">
          {t("إغلاق", "Close")}
        </button>
      </div>
    </div>
  );
}
