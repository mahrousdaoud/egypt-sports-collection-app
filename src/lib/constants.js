export const POINTS_PER_ATTENDANCE = 5;

export const MONTHS_AR = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];
export const MONTHS_EN = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * توليد قائمة السنين ديناميكياً من سنة البداية (2025) حتى السنة الحالية (مثلاً 2026، 2027...)
 * بالإضافة لأي سنة موجودة داخل السجلات تلقائياً بدون أي تعديل يدوي في الكود
 */
export function getAvailableYears(records = [], startYear = 2025) {
  const currentYear = new Date().getFullYear();
  const years = new Set();
  for (let y = startYear; y <= Math.max(startYear, currentYear); y++) {
    years.add(y);
  }
  records.forEach((r) => {
    const rawDate = r?.meetingDate || r?.date || null;
    const d = rawDate?.toDate ? rawDate.toDate() : rawDate ? new Date(rawDate) : null;
    const y = r?.year || (d && !Number.isNaN(d.getTime()) ? d.getFullYear() : null);
    if (y && y >= 2020 && y <= 2100) years.add(Number(y));
  });
  return Array.from(years).sort((a, b) => b - a);
}

export const DEFAULT_TEAMS = [
  { id: "deir_mawas", name: "ديرمواس", cashNumber: "01282802083", instapayAddress: "" },
  { id: "mallawi", name: "ملوي", cashNumber: "", instapayAddress: "" },
  { id: "el_gam3eya", name: "الجمعية", cashNumber: "", instapayAddress: "" },
  { id: "ghoroub", name: "غروب", cashNumber: "", instapayAddress: "" },
  { id: "shorouk", name: "شروق", cashNumber: "", instapayAddress: "" },
];

export const DEFAULT_SCHOOLS = [
  { id: "school_1", name: "مدرسة 1", order: 1 },
  { id: "school_2", name: "مدرسة 2", order: 2 },
  { id: "school_3", name: "مدرسة 3", order: 3 },
  { id: "school_4", name: "مدرسة 4", order: 4 },
];

export const COMMITTEES = [
  { id: "prayer", ar: "لجنة الصلاة", en: "Prayer Committee", icon: "🙏" },
  { id: "organization", ar: "لجنة التنظيم", en: "Organization Committee", icon: "📋" },
  { id: "refereeing", ar: "لجنة التحكيم", en: "Refereeing Committee", icon: "🏁" },
  { id: "warehouse", ar: "لجنة المخزن", en: "Warehouse Committee", icon: "📦" },
  { id: "admin", ar: "لجنة الإدارة", en: "Administration Committee", icon: "🛡️" },
];

export const INVENTORY_CATEGORIES = [
  { id: "balls", ar: "كرات", en: "Balls" },
  { id: "jerseys", ar: "تيشيرتات وزي رياضي", en: "Jerseys & Kits" },
  { id: "cones", ar: "أقماع وأدوات تدريب", en: "Cones & Training" },
  { id: "nets", ar: "شبك ومعدات ملعب", en: "Nets & Field Gear" },
  { id: "whistles", ar: "صافرات وتحكيم", en: "Whistles & Ref Gear" },
  { id: "first_aid", ar: "إسعافات أولية", en: "First Aid" },
  { id: "audio", ar: "صوتيات وتنظيم", en: "Audio & Events" },
  { id: "other", ar: "أدوات أخرى", en: "Other" },
];

export const KITCHEN_CATEGORIES = [
  { id: "drinks", ar: "مشروبات (شاي/نسكافيه/عصائر/مياه)", en: "Drinks" },
  { id: "kettle_appliances", ar: "كاتل وأجهزة مطبخ", en: "Kettle & Appliances" },
  { id: "tableware", ar: "أطباق وكوبايات ومعالق", en: "Tableware" },
  { id: "cookware", ar: "حلل وأدوات طبخ", en: "Cookware" },
  { id: "supplies", ar: "سكر وضيافة ومستلزمات", en: "Supplies & Hospitality" },
  { id: "cleaning", ar: "مناديل ومناشف ومنظفات", en: "Cleaning & Towels" },
  { id: "kitchen_other", ar: "أخرى للمطبخ", en: "Other Kitchen" },
];

export function getCommitteeLabel(id, lang = "ar") {
  const c = COMMITTEES.find((x) => x.id === id);
  if (!c) return id;
  return lang === "ar" ? c.ar : c.en;
}

export function getInventoryStatus(available, total) {
  const av = Number(available || 0);
  const tot = Number(total || 0);
  if (av <= 0) return { key: "out", ar: "خلصان", en: "Out of stock", cls: "bg-bad/15 text-bad" };
  if (tot > 0 && av <= Math.max(1, Math.floor(tot * 0.25))) {
    return { key: "low", ar: "قريب يخلص", en: "Low stock", cls: "bg-gold-500/20 text-teal-950 dark:text-gold-400" };
  }
  return { key: "available", ar: "متوفر", en: "Available", cls: "bg-good/15 text-good" };
}

export function normalizeArabicTeamName(name = "") {
  const cleaned = name
    .trim()
    .replace(/^فريق\s+/, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
  // توحيد فريق "الجمعية" و"جمعية خلاص النفوس" كفريق واحد ومنع التكرار
  if (cleaned === "الجمعيه" || cleaned.includes("جمعيه خلاص النفوس") || cleaned.includes("خلاص النفوس")) {
    return "الجمعيه";
  }
  return cleaned;
}

export function mergeTeamsWithDefaults(firestoreTeams = []) {
  const result = [];
  const existingKeys = new Set();
  for (const tm of firestoreTeams) {
    const key = normalizeArabicTeamName(tm.name);
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    result.push(tm);
  }
  for (const def of DEFAULT_TEAMS) {
    const key = normalizeArabicTeamName(def.name);
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      result.push({ ...def, isDefaultPlaceholder: true });
    }
  }
  return result;
}

export function mergeSchoolsWithDefaults(firestoreSchools = []) {
  const result = [...firestoreSchools];
  const existingKeys = new Set(result.map((s) => normalizeArabicTeamName(s.name)));
  for (const def of DEFAULT_SCHOOLS) {
    if (!existingKeys.has(normalizeArabicTeamName(def.name))) {
      result.push({ ...def, isDefaultPlaceholder: true });
    }
  }
  return result.sort((a, b) => (a.order || 999) - (b.order || 999) || (a.name || "").localeCompare(b.name || "", "ar"));
}

export function cleanDigits(phone = "") {
  return String(phone || "").replace(/[^0-9]/g, "");
}

export function getTelLink(phone = "") {
  const digits = cleanDigits(phone);
  return digits ? `tel:${digits}` : "";
}

export function getWhatsAppLink(phone = "", message = "") {
  let digits = cleanDigits(phone);
  if (!digits) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 11) digits = "2" + digits;
  else if (digits.length === 10 && digits.startsWith("1")) digits = "20" + digits;
  const encoded = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${digits}${encoded}`;
}

export function calculateAge(birthDateStr) {
  if (!birthDateStr) return null;
  const dob = new Date(birthDateStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age -= 1;
  return age >= 0 && age <= 120 ? age : null;
}

export function parseMonthDay(birthDateStr) {
  if (!birthDateStr) return null;
  const parts = String(birthDateStr).split("-");
  if (parts.length !== 3) return null;
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!month || !day) return null;
  return { month, day };
}

export function isBirthdayToday(birthDateStr) {
  const md = parseMonthDay(birthDateStr);
  if (!md) return false;
  const now = new Date();
  return md.month === now.getMonth() + 1 && md.day === now.getDate();
}

export function isBirthdayThisMonth(birthDateStr) {
  const md = parseMonthDay(birthDateStr);
  if (!md) return false;
  const now = new Date();
  return md.month === now.getMonth() + 1;
}

export function daysUntilBirthday(birthDateStr) {
  const md = parseMonthDay(birthDateStr);
  if (!md) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), md.month - 1, md.day);
  if (next < today) next = new Date(now.getFullYear() + 1, md.month - 1, md.day);
  return Math.round((next - today) / (1000 * 60 * 60 * 24));
}

export function formatArabicDate(dateVal, lang = "ar") {
  if (!dateVal) return "—";
  const d = dateVal?.toDate ? dateVal.toDate() : new Date(dateVal);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", { year: "numeric", month: "short", day: "numeric" });
}

export function formatBirthDateArabic(birthDateStr, lang = "ar") {
  const md = parseMonthDay(birthDateStr);
  if (!md) return lang === "ar" ? "غير مسجل" : "Not set";
  const full = new Date(birthDateStr);
  if (Number.isNaN(full.getTime())) return birthDateStr;
  return full.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", { year: "numeric", month: "long", day: "numeric" });
}

/**
 * حساب إحصائيات الحضور والغياب وعدد الأحداث ونقاط السنة
 * - كل حضور = 5 نقاط
 * - كل غياب = 0 نقاط
 */
export function computeAttendanceStats(records = [], meetingsMap = {}, year = null, month = null) {
  const enriched = records
    .map((r) => {
      const m = meetingsMap[r.meetingId];
      const rawDate = r.meetingDate || m?.date || null;
      const dateObj = rawDate?.toDate ? rawDate.toDate() : rawDate ? new Date(rawDate) : null;
      const validDate = dateObj && !Number.isNaN(dateObj.getTime()) ? dateObj : null;
      const recYear = r.year || (validDate ? validDate.getFullYear() : new Date().getFullYear());
      const recMonth = r.month || (validDate ? validDate.getMonth() + 1 : null);
      const meetingType = r.meetingType || m?.type || "meeting";
      return {
        ...r,
        meetingType,
        meetingTitle: r.meetingTitle || m?.title || "لقاء الفريق",
        meetingLocation: m?.location || r.meetingLocation || "",
        dateObj: validDate,
        year: recYear,
        month: recMonth,
        pointsEarned: r.present === true ? POINTS_PER_ATTENDANCE : 0,
      };
    })
    .filter((r) => (!year || r.year === Number(year)) && (!month || r.month === Number(month)))
    .sort((a, b) => (b.dateObj?.getTime() || 0) - (a.dateObj?.getTime() || 0));

  const attended = enriched.filter((r) => r.present === true);
  const missed = enriched.filter((r) => r.present === false);
  const eventsAttended = attended.filter((r) => r.meetingType === "event");
  const totalSessions = attended.length + missed.length;
  const points = attended.length * POINTS_PER_ATTENDANCE;
  const rate = totalSessions > 0 ? Math.round((attended.length / totalSessions) * 100) : 0;

  return {
    all: enriched,
    attended,
    missed,
    eventsAttended,
    eventsAttendedCount: eventsAttended.length,
    presentCount: attended.length,
    absentCount: missed.length,
    totalSessions,
    points,
    rate,
  };
}
