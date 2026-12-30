/**
 * تقويم المناسبات والأعياد المسيحية القبطية الأرثوذكسية ورأس السنة
 * يحسب الأعياد الثابتة والمتنقلة (أحد السعف، الجمعة العظيمة، القيامة، الصعود، العنصرة...) تلقائياً لأي سنة!
 */

// حساب تاريخ عيد القيامة القبطي الأرثوذكسي (خوارزمية Meeus Julian -> Gregorian)
export function getCopticEasterDate(year) {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31); // 3 = مارس، 4 = أبريل (تقويم يولياني)
  const day = ((d + e + 114) % 31) + 1;
  // فرق التقويم اليولياني عن الميلادي للقرون 20 و21 (1900..2099) هو 13 يوماً
  const gregorianOffset = year >= 2100 ? 14 : 13;
  return new Date(year, month - 1, day + gregorianOffset);
}

function addDays(base, days) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

// هل السنة الميلادية التالية سنة كبيسة؟ (النيروز يكون 12 سبتمبر والصليب 28 سبتمبر)
function isNextYearLeap(year) {
  const ny = year + 1;
  return (ny % 4 === 0 && ny % 100 !== 0) || ny % 400 === 0;
}

export function getOccasionsForYear(year) {
  const easter = getCopticEasterDate(year);
  const nayrouzDay = isNextYearLeap(year) ? 12 : 11;
  const crossSepDay = isNextYearLeap(year) ? 28 : 27;

  return [
    // ===== أعياد ثابتة =====
    {
      id: "new_year_eve",
      date: new Date(year, 11, 31),
      emoji: "🎆",
      titleAr: "كل سنة وأنتم طيبين — ليلة رأس السنة!",
      titleEn: "Happy New Year's Eve!",
      bodyAr: `أسرة خدمة الرياضة بمصر بتهنئكم بختام عام ${year} وتستقبل معاكم عام ${year + 1} بفرح وبركة ورجاء جديد. كل سنة وأنتم بخير!`,
      bodyEn: `Egypt Sports Coalition wishes you a blessed end to ${year} and a joyful new year ${year + 1}!`,
      verseAr: "«إكليل السنة توجتها بجودك، وآثارك تقطر دسماً» (مزمور ٦٥: ١١)",
    },
    {
      id: "new_year_day",
      date: new Date(year, 0, 1),
      emoji: "🎉",
      titleAr: `سنة جديدة سعيدة ${year}!`,
      titleEn: `Happy New Year ${year}!`,
      bodyAr: `كل سنة وأنتم طيبين وبخير بمناسبة رأس السنة الميلادية الجديدة ${year}! ربنا يبارك خدمتكم وحياتكم ويملأها سلام ونجاح.`,
      bodyEn: `Wishing every member of Egypt Sports Coalition a blessed, joyful ${year}!`,
      verseAr: "«هوذا قد صار الكل جديداً» (٢ كورنثوس ٥: ١٧)",
    },
    {
      id: "christmas_eve",
      date: new Date(year, 0, 6),
      emoji: "⭐",
      titleAr: "برمون وعشية عيد الميلاد المجيد",
      titleEn: "Christmas Eve",
      bodyAr: "نستعد بفرح لاستقبال ميلاد مخلصنا يسوع المسيح! كل سنة وأنتم بخير وسلام.",
      bodyEn: "Preparing our hearts with joy to celebrate the birth of Christ!",
      verseAr: "«المجد لله في الأعالي، وعلى الأرض السلام، وبالناس المسرة» (لوقا ٢: ١٤)",
    },
    {
      id: "christmas_day",
      date: new Date(year, 0, 7),
      emoji: "🌟",
      titleAr: "عيد الميلاد المجيد — كل سنة وأنتم طيبين!",
      titleEn: "Merry Coptic Christmas!",
      bodyAr: "أسرة خدمة الرياضة بمصر بتهنئكم بعيد الميلاد المجيد! ربنا يملأ قلوبكم وبيوتكم بفرح وسلام ميلاد المسيح.",
      bodyEn: "Wishing you and your family a blessed and joyful Christmas!",
      verseAr: "«لأنه ولد لكم اليوم في مدينة داود مخلص هو المسيح الرب» (لوقا ٢: ١١)",
    },
    {
      id: "epiphany",
      date: new Date(year, 0, 19),
      emoji: "💧",
      titleAr: "عيد الغطاس المجيد",
      titleEn: "Feast of Epiphany",
      bodyAr: "كل سنة وأنتم طيبين بمناسبة عيد الغطاس المجيد (الظهور الإلهي)! ربنا يجدد حياتنا بنعمة الروح القدس.",
      bodyEn: "Blessed Feast of the Epiphany to everyone!",
      verseAr: "«هذا هو ابني الحبيب الذي به سررت» (متى ٣: ١٧)",
    },
    {
      id: "cana_wedding",
      date: new Date(year, 0, 21),
      emoji: "🍷",
      titleAr: "عيد عرس قانا الجليل",
      titleEn: "Feast of the Wedding at Cana",
      bodyAr: "كل سنة وأنتم بخير! تذكار أول معجزة للسيد المسيح في قانا الجليل — ربنا يحوّل حياتنا لفرح دائم.",
      bodyEn: "Blessed Feast of the Wedding at Cana!",
      verseAr: "«مهما قال لكم فافعلوه» (يوحنا ٢: ٥)",
    },
    {
      id: "presentation",
      date: new Date(year, 1, 15),
      emoji: "🕯️",
      titleAr: "عيد دخول السيد المسيح الهيكل",
      titleEn: "Presentation of the Lord",
      bodyAr: "كل سنة وأنتم طيبين بمناسبة عيد دخول السيد المسيح إلى الهيكل!",
      bodyEn: "Blessed Feast of the Presentation of Christ in the Temple!",
      verseAr: "«لأن عينيّ قد أبصرتا خلاصك» (لوقا ٢: ٣٠)",
    },
    {
      id: "cross_march",
      date: new Date(year, 2, 19),
      emoji: "✝️",
      titleAr: "عيد الصليب المجيد (١٠ برمهات)",
      titleEn: "Feast of the Cross",
      bodyAr: "كل سنة وأنتم طيبين بمناسبة عيد ظهور الصليب المجيد! سلام وقوة الصليب معاكم دايماً.",
      bodyEn: "Blessed Feast of the Holy Cross!",
      verseAr: "«فإن كلمة الصليب عند الهالكين جهالة، وأما عندنا نحن المخلّصين فهي قوة الله» (١ كورنثوس ١: ١٨)",
    },
    {
      id: "mothers_day",
      date: new Date(year, 2, 21),
      emoji: "💐",
      titleAr: "عيد الأم — كل سنة وكل أمهاتنا بخير!",
      titleEn: "Happy Mother's Day!",
      bodyAr: "كل سنة وكل أم وخدامنا الأمهات بألف خير وصحة وبركة! ربنا يبارك تعبكم ومحبتكم.",
      bodyEn: "Wishing every mother health, joy, and God's richest blessings!",
      verseAr: "«أكرم أباك وأمك» (أفسس ٦: ٢)",
    },
    {
      id: "annunciation",
      date: new Date(year, 3, 7),
      emoji: "🕊️",
      titleAr: "عيد البشارة المجيد",
      titleEn: "Feast of the Annunciation",
      bodyAr: "كل سنة وأنتم طيبين بمناسبة عيد البشارة المجيد — بشارة الفرح والخلاص لجميع الناس!",
      bodyEn: "Blessed Feast of the Annunciation!",
      verseAr: "«سلام لك أيتها المنعم عليها! الرب معك» (لوقا ١: ٢٨)",
    },
    {
      id: "holy_family_egypt",
      date: new Date(year, 5, 1),
      emoji: "🇪🇬",
      titleAr: "عيد دخول السيد المسيح أرض مصر",
      titleEn: "Entry of the Holy Family into Egypt",
      bodyAr: "كل سنة وأنتم طيبين ومصر دايماً مباركة بدخول العائلة المقدسة!",
      bodyEn: "Blessed Feast of the Entry of the Holy Family into Egypt!",
      verseAr: "«مبارك شعبي مصر» (إشعياء ١٩: ٢٥)",
    },
    {
      id: "apostles_feast",
      date: new Date(year, 6, 12),
      emoji: "⛪",
      titleAr: "عيد الآباء الرسل (بطرس وبولس)",
      titleEn: "Feast of the Apostles",
      bodyAr: "كل سنة وأنتم بخير بمناسبة عيد الآباء الرسل القديسين! ربنا يثبتنا في الإيمان والخدمة.",
      bodyEn: "Blessed Feast of Saints Peter and Paul & the Apostles!",
      verseAr: "«اذهبوا إلى العالم أجمع واكرزوا بالإنجيل للخليقة كلها» (مرقس ١٦: ١٥)",
    },
    {
      id: "transfiguration",
      date: new Date(year, 7, 19),
      emoji: "✨",
      titleAr: "عيد التجلي المجيد",
      titleEn: "Feast of the Transfiguration",
      bodyAr: "كل سنة وأنتم طيبين بمناسبة عيد التجلي المجيد! نور المسيح ينوّر طريقكم دايماً.",
      bodyEn: "Blessed Feast of the Transfiguration!",
      verseAr: "«يا رب، جيد أن نكون ههنا» (متى ١٧: ٤)",
    },
    {
      id: "assumption_mary",
      date: new Date(year, 7, 22),
      emoji: "🌹",
      titleAr: "عيد صعود جسد السيدة العذراء مريم",
      titleEn: "Feast of the Assumption of St. Mary",
      bodyAr: "كل سنة وأنتم بخير! بركة وشفاعة السيدة العذراء مريم تكون مع كل أسرة الخدمة.",
      bodyEn: "Blessed Feast of the Assumption of the Virgin Mary!",
      verseAr: "«تعظم نفسي الرب، وتبتهج روحي بالله مخلصي» (لوقا ١: ٤٦-٤٧)",
    },
    {
      id: "nayrouz",
      date: new Date(year, 8, nayrouzDay),
      emoji: "🌾",
      titleAr: "عيد النيروز — كل سنة وأنتم طيبين!",
      titleEn: "Happy Coptic New Year (Nayrouz)!",
      bodyAr: "رأس السنة القبطية المباركة (عيد الشهداء)! ربنا يجعلها سنة خير وبركة وخدمة مثمرة.",
      bodyEn: "Blessed Coptic New Year (Nayrouz)!",
      verseAr: "«إكليل السنة توجتها بجودك» (مزمور ٦٥: ١١)",
    },
    {
      id: "cross_sep",
      date: new Date(year, 8, crossSepDay),
      emoji: "✝️",
      titleAr: "عيد الصليب المجيد (١٧ توت)",
      titleEn: "Feast of the Holy Cross (Tut 17)",
      bodyAr: "كل سنة وأنتم طيبين بمناسبة عيد الصليب المجيد! قوة الصليب تحفظكم وتقويكم.",
      bodyEn: "Blessed Feast of the Holy Cross!",
      verseAr: "«أما أنا فحاشا لي أن أفتخر إلا بصليب ربنا يسوع المسيح» (غلاطية ٦: ١٤)",
    },

    // ===== أعياد متنقلة حسب عيد القيامة القبطي =====
    {
      id: "palm_sunday",
      date: addDays(easter, -7),
      emoji: "🌿",
      titleAr: "أحد الشعانين المبارك (أوصنا في الأعالي!)",
      titleEn: "Blessed Palm Sunday!",
      bodyAr: "كل سنة وأنتم طيبين بمناسبة أحد السعف! أسبوع آلام مبارك ومليان بركة وسلام.",
      bodyEn: "Hosanna in the highest! Wishing everyone a blessed Palm Sunday.",
      verseAr: "«مبارك الآتي باسم الرب! أوصنا في الأعالي» (متى ٢١: ٩)",
    },
    {
      id: "covenant_thursday",
      date: addDays(easter, -3),
      emoji: "🍞",
      titleAr: "خميس العهد المبارك",
      titleEn: "Covenant Thursday",
      bodyAr: "تذكار تأسيس سر التناول وغسل الأرجل — ربنا يعلّمنا المحبة والتواضع في الخدمة.",
      bodyEn: "Remembering Christ's humility, service, and the Last Supper.",
      verseAr: "«أحبوا بعضكم بعضاً كما أحببتكم» (يوحنا ١٣: ٣٤)",
    },
    {
      id: "good_friday",
      date: addDays(easter, -2),
      emoji: "✝️",
      titleAr: "الجمعة العظيمة المباركة",
      titleEn: "Blessed Good Friday",
      bodyAr: "نتذكر اليوم محبة المسيح التي بلا حدود على الصليب من أجل خلاصنا. بركة الصليب معكم جميعاً.",
      bodyEn: "Reflecting on the boundless love of Christ on the Cross.",
      verseAr: "«ليس لأحد حب أعظم من هذا أن يضع أحد نفسه لأجل أحبائه» (يوحنا ١٥: ١٣)",
    },
    {
      id: "bright_saturday",
      date: addDays(easter, -1),
      emoji: "🕯️",
      titleAr: "سبت النور المبارك",
      titleEn: "Bright Saturday",
      bodyAr: "سبت الفرح والترقّب لنور القيامة المجيدة! كل سنة وأنتم بخير.",
      bodyEn: "Waiting in peace for the glorious light of the Resurrection!",
      verseAr: "«النور يضيء في الظلمة، والظلمة لم تدركه» (يوحنا ١: ٥)",
    },
    {
      id: "easter",
      date: easter,
      emoji: "🌅",
      titleAr: "المسيح قام! بالحقيقة قام! — عيد القيامة المجيد",
      titleEn: "Christ is Risen! Happy Easter!",
      bodyAr: "إخرستوس آنيستي — أليثوس آنيستي! أسرة خدمة الرياضة بمصر بتهنئكم بعيد القيامة المجيد وفرح الانتصار!",
      bodyEn: "Truly He is Risen! Wishing every member a joyful and victorious Easter!",
      verseAr: "«أين شوكتك يا موت؟ أين غلبتك يا هاوية؟» (١ كورنثوس ١٥: ٥٥)",
    },
    {
      id: "sham_el_nessim",
      date: addDays(easter, 1),
      emoji: "🌸",
      titleAr: "شم النسيم — كل سنة وأنتم بخير!",
      titleEn: "Happy Sham El-Nessim!",
      bodyAr: "ربنا يفرح قلوبكم ويملأ أيامكم بهجة وصحة وضحك وسط أهلكم وفريقكم!",
      bodyEn: "Wishing you a joyful spring day filled with laughter and blessings!",
      verseAr: "«هذا هو اليوم الذي صنعه الرب، نبتهج ونفرح فيه» (مزمور ١١٨: ٢٤)",
    },
    {
      id: "ascension",
      date: addDays(easter, 39),
      emoji: "☁️",
      titleAr: "عيد الصعود المجيد",
      titleEn: "Feast of the Ascension",
      bodyAr: "كل سنة وأنتم طيبين بمناسبة عيد صعود السيد المسيح إلى السماوات!",
      bodyEn: "Blessed Feast of the Ascension of our Lord!",
      verseAr: "«وها أنا معكم كل الأيام إلى انقضاء الدهر» (متى ٢٨: ٢٠)",
    },
    {
      id: "pentecost",
      date: addDays(easter, 49),
      emoji: "🔥",
      titleAr: "عيد العنصرة المبارك (حلول الروح القدس)",
      titleEn: "Blessed Pentecost!",
      bodyAr: "كل سنة وأنتم طيبين بمناسبة عيد حلول الروح القدس! ربنا يملأنا نار محبة وخدمة.",
      bodyEn: "May the Holy Spirit fill us with fire, love, and strength for ministry!",
      verseAr: "«ستنالون قوة متى حل الروح القدس عليكم» (أعمال ١: ٨)",
    },
  ];
}

export function getTodayOccasion(date = new Date()) {
  const list = getOccasionsForYear(date.getFullYear());
  return list.find((oc) => isSameDay(oc.date, date)) || null;
}

export function getUpcomingOccasions(date = new Date(), count = 3) {
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const pool = [...getOccasionsForYear(today.getFullYear()), ...getOccasionsForYear(today.getFullYear() + 1)];
  return pool
    .filter((oc) => oc.date >= today)
    .sort((a, b) => a.date - b.date)
    .slice(0, count);
}
