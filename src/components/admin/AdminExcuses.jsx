import { useEffect, useState } from "react";
import { collection, deleteDoc, doc, onSnapshot, query, updateDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { sendAppNotification } from "../../lib/notifications";
import { getTelLink, getWhatsAppLink } from "../../lib/constants";

export default function AdminExcuses() {
  const { profile, isSuperAdmin, adminTeamIds, adminSchoolIds, excuseOfficerTeamIds } = useAuth();
  const [excuses, setExcuses] = useState([]);
  const [studentsMap, setStudentsMap] = useState({});
  const [replies, setReplies] = useState({});

  const allowedTeamIds = Array.from(new Set([...adminTeamIds, ...excuseOfficerTeamIds]));

  useEffect(() => {
    const done = (snap) => {
      const map = {};
      snap.docs.forEach((d) => { map[d.id] = { id: d.id, ...d.data() }; });
      setStudentsMap(map);
    };
    if (isSuperAdmin) return onSnapshot(collection(db, "students"), done);
    if (allowedTeamIds.length > 0) {
      return onSnapshot(query(collection(db, "students"), where("teamId", "in", allowedTeamIds.slice(0, 10))), done);
    }
    if (adminSchoolIds.length > 0) {
      return onSnapshot(query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
    }
  }, [isSuperAdmin, allowedTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => {
    const unsubs = [];
    let combined = {};
    const flush = () => {
      const list = Object.values(combined);
      list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setExcuses(list);
    };

    if (isSuperAdmin) {
      unsubs.push(onSnapshot(collection(db, "excuses"), (snap) => {
        combined = {};
        snap.docs.forEach((d) => { combined[d.id] = { id: d.id, ...d.data() }; });
        flush();
      }));
    } else {
      allowedTeamIds.forEach((teamId) => {
        const q = query(collection(db, "excuses"), where("teamId", "==", teamId));
        unsubs.push(onSnapshot(q, (snap) => {
          snap.docs.forEach((d) => { combined[d.id] = { id: d.id, ...d.data() }; });
          flush();
        }));
      });
      adminSchoolIds.forEach((schoolId) => {
        const q = query(collection(db, "excuses"), where("schoolId", "==", schoolId));
        unsubs.push(onSnapshot(q, (snap) => {
          snap.docs.forEach((d) => { combined[d.id] = { id: d.id, ...d.data() }; });
          flush();
        }));
      });
    }

    return () => unsubs.forEach((u) => u());
  }, [isSuperAdmin, allowedTeamIds.join(","), adminSchoolIds.join(",")]);

  const decide = async (x, status) => {
    const note = (replies[x.id] || "").trim();
    const handlerName = profile?.name || "أدمن الاعتذارات";
    const handlerPhone = profile?.phone || "";
    const autoRejectMsg = `تم رفض اعتذارك عن "${x.meetingTitle}". يرجى التواصل تليفونياً مع أدمن الاعتذارات: ${handlerName}${handlerPhone ? ` (${handlerPhone})` : ""}.${note ? ` — ملاحظة: ${note}` : ""}`;
    const autoAcceptMsg = `تم قبول اعتذارك عن "${x.meetingTitle}" (بواسطة ${handlerName}).${note ? ` — ملاحظة: ${note}` : ""}`;
    const finalReply = note || (status === "rejected"
      ? `يرجى التواصل تليفونياً مع أدمن الاعتذارات: ${handlerName}${handlerPhone ? ` (${handlerPhone})` : ""}`
      : `تم قبول اعتذارك بواسطة ${handlerName}`);

    await updateDoc(doc(db, "excuses", x.id), {
      status,
      adminReply: finalReply,
      handledByName: handlerName,
      handledByPhone: handlerPhone,
    });

    // إشعار خاص للمعتزر وحده بالقبول أو الرفض مع اسم ورقم أدمن الاعتذارات
    await sendAppNotification({
      title: status === "accepted"
        ? `✓ تم قبول اعتذارك عن: ${x.meetingTitle}`
        : `✕ اعتذارك يحتاج تواصل مع: ${handlerName}`,
      body: status === "accepted" ? autoAcceptMsg : autoRejectMsg,
      targetUserId: x.studentId,
      type: "excuse_reply",
      link: "/?tab=profile",
      createdBy: handlerName,
    });
  };

  const removeExcuse = async (x) => {
    if (!confirm(`حذف اعتذار "${x.studentName}" عن "${x.meetingTitle}"؟`)) return;
    try {
      await deleteDoc(doc(db, "excuses", x.id));
    } catch (err) {
      alert("تعذر حذف الاعتذار: " + err.message);
    }
  };

  if (!isSuperAdmin && allowedTeamIds.length === 0 && adminSchoolIds.length === 0) {
    return <p className="text-sm font-body text-ink/40">الاعتذارات خاصة بأدمن الاعتذارات وقادة الفرق والأدمن العام فقط.</p>;
  }

  return (
    <div className="space-y-3">
      {excuses.map((x) => {
        const st = studentsMap[x.studentId];
        const phone = x.studentPhone || st?.phone || "";
        const waPhone = x.studentWhatsapp || st?.whatsapp || phone;
        const waMsg = `أهلاً ${x.studentName}، بخصوص اعتذارك عن "${x.meetingTitle}" في خدمة الرياضة بمصر`;

        return (
          <div key={x.id} className="card p-4 space-y-3">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <b className="font-body text-teal-900 dark:text-gold-400">{x.studentName}</b>
                  {st?.teamName && (
                    <span className="text-[10px] font-body bg-sand-100 dark:bg-white/10 px-2 py-0.5 rounded-full">
                      فريق {st.teamName}
                    </span>
                  )}
                </div>
                <p className="text-sm font-body font-semibold mt-1">{x.meetingTitle}</p>
                <p className="text-sm font-body opacity-80 mt-1">سبب الاعتذار: {x.reason}</p>
              </div>
              <span className={`text-xs font-body font-bold px-2.5 py-1 rounded-full h-fit whitespace-nowrap ${
                x.status === "new" ? "bg-gold-500/20 text-teal-950 dark:text-gold-400" : x.status === "accepted" ? "bg-good/15 text-good" : "bg-bad/15 text-bad"
              }`}>
                {x.status === "new" ? "جديد" : x.status === "accepted" ? "مقبول ✓" : "مرفوض"}
              </span>
            </div>

            {(phone || waPhone) && (
              <div className="flex flex-wrap gap-2">
                {phone && (
                  <a href={getTelLink(phone)} className="inline-flex items-center gap-1.5 bg-teal-900 text-sand-50 px-3 py-1.5 rounded-lg text-xs font-body font-bold">
                    📞 اتصال تليفون ({phone})
                  </a>
                )}
                {waPhone && (
                  <a href={getWhatsAppLink(waPhone, waMsg)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 bg-good text-white px-3 py-1.5 rounded-lg text-xs font-body font-bold">
                    💬 تواصل واتساب
                  </a>
                )}
              </div>
            )}

            {x.adminReply && (
              <p className="text-xs font-body bg-sand-50 dark:bg-white/5 rounded-lg p-2.5">
                <b>رد المسؤول:</b> {x.adminReply}
              </p>
            )}

            {x.status === "new" && (
              <div className="space-y-2 pt-2 border-t border-ink/5 dark:border-white/10">
                <input
                  value={replies[x.id] || ""}
                  onChange={(e) => setReplies((r) => ({ ...r, [x.id]: e.target.value }))}
                  placeholder="ملاحظة اختيارية تُرسل مع الإشعار للعضو..."
                  className="field-input text-xs py-2"
                />
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => decide(x, "accepted")} className="bg-good text-white px-4 py-2 rounded-lg text-xs font-body font-bold">
                    ✓ قبول الاعتذار (إرسال إشعار)
                  </button>
                  <button onClick={() => decide(x, "rejected")} className="bg-bad text-white px-4 py-2 rounded-lg text-xs font-body font-bold">
                    ✕ رفض (إشعار بالتواصل معي)
                  </button>
                  <button onClick={() => removeExcuse(x)} className="border border-bad/40 text-bad px-3 py-2 rounded-lg text-xs font-body font-bold">
                    🗑️ حذف
                  </button>
                </div>
              </div>
            )}

            {x.status !== "new" && (
              <div className="flex justify-end pt-1 border-t border-ink/5 dark:border-white/10">
                <button onClick={() => removeExcuse(x)} className="text-bad hover:underline text-xs font-body font-bold">
                  🗑️ حذف الاعتذار
                </button>
              </div>
            )}
          </div>
        );
      })}
      {excuses.length === 0 && <p className="text-sm font-body opacity-45">لا توجد اعتذارات دلوقتي.</p>}
    </div>
  );
}
