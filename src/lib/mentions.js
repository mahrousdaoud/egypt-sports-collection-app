import { sendAppNotification } from "./notifications";
import { getCachedPublicMembers } from "./publicMembersStore";

export const ALL_MENTION_TOKENS = [
  "@الكل", "#الكل",
  "@الجميع", "#الجميع",
  "@كل", "#كل",
  "@everyone", "#everyone",
  "@all", "#all",
];

// يطابق @الكل أو @all أو @everyone وغيرها بدون مطابقة كلمات أطول مثل @كلام أو @allow
const ALL_MENTION_REGEX = /(?:^|[\s.,،:;!؟?\(\)\[\]])[@#](?:الكل|الجميع|كل|everyone|all)(?=$|[\s.,،:;!؟?\(\)\[\]])/i;

export function hasAllMention(text = "") {
  if (!text) return false;
  return ALL_MENTION_REGEX.test(String(text));
}

/**
 * استخراج كل من تم عمل منشن لهم داخل النص (@الاسم أو @الكل أو @all أو #الكل)
 * وإرسال إشعار فوري لهم (وعند الضغط عليه يفتح مكان المنشن مباشرة).
 */
export async function notifyMentions({
  text = "",
  authorId = "",
  authorName = "",
  contextTitle = "منشور",
  link = "/",
  skipAll = false,
  excludeUserIds = [],
}) {
  if (!text) return;
  const mentionsEveryone = hasAllMention(text);

  if (mentionsEveryone && !skipAll) {
    await sendAppNotification({
      title: `📣 @الكل — ${authorName} في: ${contextTitle}`,
      body: text.slice(0, 120),
      targetTeamId: "all",
      targetTeamName: "كل الفرق",
      type: "mention",
      link,
      createdBy: authorName,
    });
    // نكمل لو فيه منشن لأشخاص محددين? لا — @الكل بتوصل للجميع بالفعل
    return;
  }

  // استخراج الأشخاص المذكورين بـ @الاسم أو #الاسم
  const excluded = new Set([authorId, ...excludeUserIds].filter(Boolean));
  const members = Object.values(getCachedPublicMembers());
  const mentionedIds = new Set();
  for (const m of members) {
    if (!m?.name || excluded.has(m.userId)) continue;
    if (text.includes(`@${m.name}`) || text.includes(`#${m.name}`)) {
      mentionedIds.add(m.userId);
    }
  }

  await Promise.all(
    Array.from(mentionedIds).map((uid) =>
      sendAppNotification({
        title: `📣 ${authorName} عملك منشن في: ${contextTitle}`,
        body: text.slice(0, 120),
        targetUserId: uid,
        type: "mention",
        link,
        createdBy: authorName,
      })
    )
  );
}
