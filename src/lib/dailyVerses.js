/**
 * آيات يومية مختارة لخدمة الرياضة بمصر + حساب سلسلة الحضور المتتالي (Streak) + رابط الخريطة
 */
export const DAILY_VERSES = [
  { ar: "أستطيع كل شيء في المسيح الذي يقويني.", en: "I can do all this through him who gives me strength.", refAr: "فيلبي ٤: ١٣", refEn: "Philippians 4:13" },
  { ar: "لا تخف لأني معك. لا تتلفت لأني إلهك. قد أيدتك وأعنتك.", en: "So do not fear, for I am with you; do not be dismayed, for I am your God.", refAr: "إشعياء ٤١: ١٠", refEn: "Isaiah 41:10" },
  { ar: "اركضوا هكذا لكي تنالوا.", en: "Run in such a way as to get the prize.", refAr: "١ كورنثوس ٩: ٢٤", refEn: "1 Corinthians 9:24" },
  { ar: "توكل على الرب بكل قلبك، وعلى فهمك لا تعتمد.", en: "Trust in the Lord with all your heart and lean not on your own understanding.", refAr: "أمثال ٣: ٥", refEn: "Proverbs 3:5" },
  { ar: "لأن الله لم يعطنا روح الفشل، بل روح القوة والمحبة والنصح.", en: "For the Spirit God gave us does not make us timid, but gives us power, love and self-discipline.", refAr: "٢ تيموثاوس ١: ٧", refEn: "2 Timothy 1:7" },
  { ar: "تشدد وتشجع! لا ترهب ولا ترتعب لأن الرب إلهك معك حيثما تذهب.", en: "Be strong and courageous. Do not be afraid; the Lord your God will be with you wherever you go.", refAr: "يشوع ١: ٩", refEn: "Joshua 1:9" },
  { ar: "وأما منتظرو الرب فيجددون قوة. يرفعون أجنحة كالنسور.", en: "Those who hope in the Lord will renew their strength. They will soar on wings like eagles.", refAr: "إشعياء ٤٠: ٣١", refEn: "Isaiah 40:31" },
  { ar: "جاهدت الجهاد الحسن، أكملت السعي، حفظت الإيمان.", en: "I have fought the good fight, I have finished the race, I have kept the faith.", refAr: "٢ تيموثاوس ٤: ٧", refEn: "2 Timothy 4:7" },
  { ar: "الرب راعيّ فلا يعوزني شيء.", en: "The Lord is my shepherd, I lack nothing.", refAr: "مزمور ٢٣: ١", refEn: "Psalm 23:1" },
  { ar: "كل ما فعلتم فاعملوا من القلب كما للرب ليس للناس.", en: "Whatever you do, work at it with all your heart, as working for the Lord.", refAr: "كولوسي ٣: ٢٣", refEn: "Colossians 3:23" },
  { ar: "لنحاضر بالصبر في الجهاد الموضوع أمامنا ناظرين إلى رئيس الإيمان يسوع.", en: "Let us run with perseverance the race marked out for us, fixing our eyes on Jesus.", refAr: "عبرانيين ١٢: ١-٢", refEn: "Hebrews 12:1-2" },
  { ar: "الرب نوري وخلاصي ممن أخاف؟", en: "The Lord is my light and my salvation—whom shall I fear?", refAr: "مزمور ٢٧: ١", refEn: "Psalm 27:1" },
  { ar: "فرحين في الرجاء، صابرين في الضيق، مواظبين على الصلاة.", en: "Be joyful in hope, patient in affliction, faithful in prayer.", refAr: "رومية ١٢: ١٢", refEn: "Romans 12:12" },
  { ar: "لا يستهين أحد بحداثتك، بل كن قدوة للمؤمنين.", en: "Don't let anyone look down on you because you are young, but set an example.", refAr: "١ تيموثاوس ٤: ١٢", refEn: "1 Timothy 4:12" },
  { ar: "المحبة تتأنى وترفق. المحبة لا تسقط أبداً.", en: "Love is patient, love is kind. Love never fails.", refAr: "١ كورنثوس ١٣: ٤-٨", refEn: "1 Corinthians 13:4-8" },
  { ar: "هكذا أتى القوم من كل مكان... هوذا ما أحسن وما أجمل أن يسكن الإخوة معاً!", en: "How good and pleasant it is when God's people live together in unity!", refAr: "مزمور ١٣٣: ١", refEn: "Psalm 133:1" },
  { ar: "سلاماً أترك لكم. سلامي أعطيكم.", en: "Peace I leave with you; my peace I give you.", refAr: "يوحنا ١٤: ٢٧", refEn: "John 14:27" },
  { ar: "ألق على الرب همك فهو يعولك.", en: "Cast your cares on the Lord and he will sustain you.", refAr: "مزمور ٥٥: ٢٢", refEn: "Psalm 55:22" },
  { ar: "كلمة الله حية وفعالة.", en: "For the word of God is alive and active.", refAr: "عبرانيين ٤: ١٢", refEn: "Hebrews 4:12" },
  { ar: "كونوا فرحين كل حين، صلّوا بلا انقطاع.", en: "Rejoice always, pray continually.", refAr: "١ تسالونيكي ٥: ١٦-١٧", refEn: "1 Thessalonians 5:16-17" },
  { ar: "إن كان الله معنا، فمن علينا؟", en: "If God is for us, who can be against us?", refAr: "رومية ٨: ٣١", refEn: "Romans 8:31" },
];

export function getTodayVerse(date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((date - start) / 86400000);
  return DAILY_VERSES[Math.abs(dayOfYear) % DAILY_VERSES.length];
}

/**
 * حساب عدد اللقاءات المتتالية اللي حضرها العضو بدون غياب (من الأحدث للأقدم)
 */
export function computeAttendanceStreak(records = [], meetingsMap = {}) {
  if (!records.length) return 0;
  const sorted = [...records]
    .map((r) => {
      const m = meetingsMap[r.meetingId];
      const dt = r.meetingDate?.toDate?.() || m?.date?.toDate?.() || r.markedAt?.toDate?.() || new Date(0);
      const isPresent = r.present === true || r.status === "present";
      const isAbsent = r.present === false || r.status === "absent";
      return { isPresent, isAbsent, time: dt.getTime() };
    })
    .sort((a, b) => b.time - a.time);

  let streak = 0;
  for (const row of sorted) {
    if (row.isPresent) streak += 1;
    else if (row.isAbsent) break;
  }
  return streak;
}

/**
 * تحويل اسم المكان أو الرابط إلى رابط Google Maps جاهز للفتح بضغطة واحدة
 */
export function getMapsUrl(location = "") {
  const clean = String(location || "").trim();
  if (!clean) return "";
  if (/^https?:\/\//i.test(clean)) return clean;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}
