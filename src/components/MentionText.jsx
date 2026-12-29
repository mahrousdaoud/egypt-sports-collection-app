import { useEffect, useState } from "react";
import { subscribePublicMembers } from "../lib/publicMembersStore";

/**
 * عرض النص مع تلوين وتمييز المنشن (@الاسم / @الكل) والهاشتاج (#هاشتاج) بشكل أنيق
 */
export default function MentionText({ text = "", className = "" }) {
  const [members, setMembers] = useState({});
  useEffect(() => subscribePublicMembers(setMembers), []);

  if (!text) return null;

  // بناء قائمة الأسماء المعروفة لتمييز الأسماء المركبة مثل "@مينا عادل"
  const knownNames = Object.values(members)
    .map((m) => m.name)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  const escapedNames = knownNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const patterns = [
    "[@#](?:الكل|الجميع|كل|everyone|all)(?=$|[\\s.,،:;!؟?\\(\\)\\[\\]])",
    ...(escapedNames.length ? [`[@#](?:${escapedNames.join("|")})`] : []),
    "[@#][^\\s@#]+",
  ];
  const regex = new RegExp(`(${patterns.join("|")})`, "gi");
  const parts = String(text).split(regex);

  return (
    <span className={className}>
      {parts.map((part, i) => {
        if (i % 2 === 1) {
          const isAll = /^[@#](?:الكل|الجميع|كل|everyone|all)$/i.test(part);
          return (
            <span
              key={i}
              className={`inline-block px-1.5 py-0.5 rounded-md font-bold mx-0.5 ${
                isAll
                  ? "bg-gold-500/30 text-teal-950 dark:text-gold-400"
                  : "bg-teal-900/10 dark:bg-white/15 text-teal-900 dark:text-gold-400"
              }`}
            >
              {part}
            </span>
          );
        }
        return part;
      })}
    </span>
  );
}
