import { sendAppNotification } from "./notifications";
import { getCachedPublicMembers } from "./publicMembersStore";

export const ALL_MENTION_TOKENS = ["@الكل", "#الكل", "@everyone", "@all"];

/**
 * استخراج كل من تم عمل منشن لهم داخل النص (@الاسم أو @الكل أو #الكل)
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
  const lower = text.toLowerCase();
  const hasAllMention = ALL_MENTION_TOKENS.some((tok) => lower.includes(tok.toLowerCase()));

  if (hasAllMention && !skipAll) {
    await sendAppNotification({
      title: `📣 ${authorName} عمل منشن للكل في: ${contextTitle}`,
      body: text.slice(0, 120),
      targetTeamId: "all",
      targetTeamName: "كل الفرق",
      type: "mention",
      link,
      createdBy: authorName,
    });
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
