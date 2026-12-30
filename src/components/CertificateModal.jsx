import { useEffect, useRef, useState } from "react";
import { useSettings } from "../context/AppSettingsContext";

/**
 * مولّد شهادة شكر وتقدير جاهزة للتحميل والمشاركة (صورة PNG عالية الدقة)
 * يعمل مجاناً 100% داخل المتصفح باستخدام HTML5 Canvas
 */
export default function CertificateModal({
  open,
  onClose,
  memberName = "",
  teamName = "",
  year = new Date().getFullYear(),
  presentCount = 0,
  points = 0,
  title = "شهادة شكر وتقدير",
  customNote = "تقديراً لأمانته والتزامه ومحبته في خدمة الرياضة بمصر خلال الموسم.",
  verse = "«كل ما فعلتم فاعملوا من القلب كما للرب ليس للناس» (كولوسي ٣: ٢٣)",
  badge1 = null,
  badge2 = null,
  badge3 = null,
  filePrefix = "certificate",
}) {
  const { t } = useSettings();
  const canvasRef = useRef(null);
  const [note, setNote] = useState(customNote);
  const [readyUrl, setReadyUrl] = useState("");

  useEffect(() => {
    setNote(customNote);
  }, [customNote, open]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const W = 1200;
    const H = 850;
    canvas.width = W;
    canvas.height = H;

    const draw = (logoImg) => {
      // خلفية كريمي راقية
      ctx.fillStyle = "#FCF8F2";
      ctx.fillRect(0, 0, W, H);

      // إطار عنابي وذهبي
      ctx.strokeStyle = "#3D0B12";
      ctx.lineWidth = 24;
      ctx.strokeRect(24, 24, W - 48, H - 48);

      ctx.strokeStyle = "#D4AF37";
      ctx.lineWidth = 6;
      ctx.strokeRect(52, 52, W - 104, H - 104);

      ctx.strokeStyle = "#3D0B12";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(66, 66, W - 132, H - 132);

      // شعار الخدمة في الأعلى
      if (logoImg) {
        const size = 120;
        ctx.drawImage(logoImg, (W - size) / 2, 92, size, size);
      }

      ctx.direction = "rtl";
      ctx.textAlign = "center";

      ctx.fillStyle = "#3D0B12";
      ctx.font = "800 28px Almarai, Tajawal, sans-serif";
      ctx.fillText("خدمة الرياضة بمصر — Egypt Sports Coalition", W / 2, 255);

      ctx.fillStyle = "#B88F1D";
      ctx.font = "800 50px Almarai, Tajawal, sans-serif";
      ctx.fillText(title, W / 2, 335);

      ctx.strokeStyle = "#D4AF37";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 190, 360);
      ctx.lineTo(W / 2 + 190, 360);
      ctx.stroke();

      ctx.fillStyle = "#4A3A3D";
      ctx.font = "500 26px Tajawal, sans-serif";
      ctx.fillText("تتشرف أسرة الخدمة بتقديم هذه الشهادة إلى:", W / 2, 415);

      ctx.fillStyle = "#3D0B12";
      ctx.font = "800 48px Almarai, Tajawal, sans-serif";
      ctx.fillText(memberName || "عضو الخدمة", W / 2, 490);

      ctx.fillStyle = "#5C474B";
      ctx.font = "600 23px Tajawal, sans-serif";
      ctx.fillText(note, W / 2, 555);

      // شارات الإنجاز
      const pillY = 625;
      const drawPill = (cx, label, val) => {
        ctx.fillStyle = "#3D0B12";
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") {
          ctx.roundRect(cx - 135, pillY - 38, 270, 76, 18);
        } else {
          ctx.rect(cx - 135, pillY - 38, 270, 76);
        }
        ctx.fill();
        ctx.fillStyle = "#F5E29F";
        ctx.font = "700 18px Tajawal, sans-serif";
        ctx.fillText(label, cx, pillY - 8);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "800 24px Almarai, sans-serif";
        ctx.fillText(val, cx, pillY + 24);
      };
      const b1 = badge1 || { label: "الفريق", val: teamName || "—" };
      const b2 = badge2 || { label: "الحضور", val: `${presentCount} لقاء` };
      const b3 = badge3 || { label: `نقاط ${year}`, val: `${points} نقطة` };
      drawPill(W / 2 - 300, b1.label, b1.val);
      drawPill(W / 2, b2.label, b2.val);
      drawPill(W / 2 + 300, b3.label, b3.val);

      ctx.fillStyle = "#7D666A";
      ctx.font = "500 20px Tajawal, sans-serif";
      ctx.fillText(verse, W / 2, 735);
      ctx.fillText(`الإدارة العامة — ${year}`, W / 2, 770);

      try {
        setReadyUrl(canvas.toDataURL("image/png"));
      } catch {}
    };

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => draw(img);
    img.onerror = () => draw(null);
    img.src = "/logo.png";
  }, [open, memberName, teamName, year, presentCount, points, note, title, verse, badge1?.label, badge1?.val, badge2?.label, badge2?.val, badge3?.label, badge3?.val]);

  if (!open) return null;

  const downloadPng = () => {
    if (!readyUrl) return;
    const a = document.createElement("a");
    a.href = readyUrl;
    a.download = `${filePrefix}_${(memberName || "member").replace(/\s+/g, "_")}_${year}.png`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4" onClick={onClose}>
      <div className="card max-w-2xl w-full p-5 space-y-4 max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
            🏅 {title}
          </h3>
          <button onClick={onClose} className="text-sm font-bold opacity-70 hover:opacity-100">✕</button>
        </div>

        <canvas ref={canvasRef} className="w-full h-auto rounded-xl border border-gold-500/40 shadow" />

        <div>
          <label className="field-label">{t("نص الإهداء على الشهادة", "Dedication line")}</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} className="field-input text-xs" />
        </div>

        <div className="flex gap-2">
          <button onClick={downloadPng} className="flex-1 bg-gold-500 hover:bg-gold-600 text-teal-950 py-2.5 rounded-xl font-bold text-sm shadow">
            📥 {t("تحميل الشهادة (صورة PNG)", "Download Certificate (PNG)")}
          </button>
          <button onClick={onClose} className="px-4 border border-ink/15 dark:border-white/15 rounded-xl text-sm">
            {t("إغلاق", "Close")}
          </button>
        </div>
      </div>
    </div>
  );
}
