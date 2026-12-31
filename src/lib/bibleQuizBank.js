/**
 * بنك أسئلة الكتاب المقدس الصعبة والألغاز — ١٬٠٠٠ سؤال فريد (العهدان القديم والجديد)
 * مقسم إلى ١٠ أجزاء (١٠٠ سؤال لكل جزء) مع الشواهد الكتابية الدقيقة بترجمة فان دايك.
 *
 * نظام الاختيار اليومي بدون تكرار:
 * - في بداية كل سنة ميلادية يتم ترتيب الـ ١٬٠٠٠ سؤال عشوائياً بشكل حتمي (ثابت للجميع).
 * - كل يوم يتم أخذ ٥ أسئلة متتالية من هذا الترتيب:
 *   = ٢٠٠ يوم متواصلين (أكثر من ٦ أشهر ونصف) بدون تكرار أي سؤال واحد نهائياً!
 * - وعند دوران السنة تتغير الترتيبة تلقائياً لسنة جديدة.
 */

import { PART_01 } from "./bibleBank/part01_pentateuch1.js";
import { PART_02 } from "./bibleBank/part02_pentateuch2.js";
import { PART_03 } from "./bibleBank/part03_history1.js";
import { PART_04 } from "./bibleBank/part04_history2.js";
import { PART_05 } from "./bibleBank/part05_poetry.js";
import { PART_06 } from "./bibleBank/part06_major_prophets.js";
import { PART_07 } from "./bibleBank/part07_minor_prophets.js";
import { PART_08 } from "./bibleBank/part08_gospels.js";
import { PART_09 } from "./bibleBank/part09_acts_paul1.js";
import { PART_10 } from "./bibleBank/part10_epistles_rev.js";

const RAW_BANK = [
  ...PART_01,
  ...PART_02,
  ...PART_03,
  ...PART_04,
  ...PART_05,
  ...PART_06,
  ...PART_07,
  ...PART_08,
  ...PART_09,
  ...PART_10,
];

export const BIBLE_QUIZ_BANK = RAW_BANK.map((item) => ({
  question: item.q,
  options: item.o,
  correctIndex: item.a,
  explanation: item.e,
}));

function shuffledIndices(length, seed) {
  const indices = Array.from({ length }, (_, i) => i);
  let state = (seed >>> 0) || 1;
  for (let i = length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }
  return indices;
}

function getDayOfYear(y, m, d) {
  const start = Date.UTC(y, 0, 1);
  const current = Date.UTC(y, m - 1, d);
  return Math.max(0, Math.floor((current - start) / 86400000));
}

/**
 * اختيار `count` أسئلة يومية صعبة من البنك بدون تكرار لـ floor(1000 / count) = 200 يوم متواصلة.
 */
export function getDailyBibleQuestions(dateKey, count = 5) {
  const parts = String(dateKey || "").split("-").map(Number);
  const y = parts[0] || new Date().getFullYear();
  const m = parts[1] || 1;
  const d = parts[2] || 1;

  const total = BIBLE_QUIZ_BANK.length;
  const safeCount = Math.min(count, total);
  const dayIndex = getDayOfYear(y, m, d); // 0..365
  const cycleLength = Math.floor(total / safeCount) || 1;
  const cycleNumber = Math.floor(dayIndex / cycleLength);
  const slotInCycle = dayIndex % cycleLength;

  // نغيّر الترتيب فقط عند الانتقال لدورة جديدة أو سنة جديدة لمنع تكرار نفس اليوم
  const seed = y * 97 + cycleNumber * 7919 + 2027;
  const order = shuffledIndices(total, seed);
  const start = slotInCycle * safeCount;

  const picked = [];
  for (let i = 0; i < safeCount; i++) {
    const idx = order[(start + i) % total];
    picked.push({
      ...BIBLE_QUIZ_BANK[idx],
      category: "spiritual",
      points: 2,
    });
  }
  return picked;
}
