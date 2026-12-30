import { useSettings } from "../context/AppSettingsContext";
import { getTodayOccasion } from "../lib/occasions";

export default function OccasionBanner() {
  const { lang, t } = useSettings();
  const occ = getTodayOccasion();
  if (!occ) return null;

  const title = lang === "ar" ? occ.titleAr : occ.titleEn;
  const body = lang === "ar" ? occ.bodyAr : occ.bodyEn;
  const shareText = `${occ.emoji} ${title}\n\n${body}\n\n${occ.verseAr}\n— خدمة الرياضة بمصر`;
  const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;

  return (
    <section className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 shadow-lg border-2 border-gold-500 text-center space-y-2">
      <p className="text-4xl leading-none">{occ.emoji}</p>
      <h2 className="font-display font-extrabold text-lg sm:text-xl text-gold-400">
        {title}
      </h2>
      <p className="font-body text-xs sm:text-sm text-teal-100/90 leading-6 max-w-2xl mx-auto">
        {body}
      </p>
      {occ.verseAr && (
        <p className="text-xs font-body font-bold text-gold-400/95 pt-0.5">
          {occ.verseAr}
        </p>
      )}
      <div className="pt-2">
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 bg-[#25D366] text-white px-4 py-1.5 rounded-full text-xs font-body font-bold shadow hover:opacity-90"
        >
          💬 {t("شارك التهنئة على واتساب", "Share Greeting on WhatsApp")}
        </a>
      </div>
    </section>
  );
}
