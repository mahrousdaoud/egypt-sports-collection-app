import {
  arrayRemove,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "./firebase";
import { parseMonthDay } from "./constants";

export function isActiveMember(data) {
  if (!data) return false;
  if (data.blocked === true) return false;
  if (data.approvalStatus === "rejected") return false;
  if (!String(data.name || "").trim()) return false;
  return true;
}

/**
 * حذف العضو من القوائم العامة (أعياد الميلاد والمنشن والرياكتات)
 */
export async function removeUserFromPublicLists(uid) {
  if (!uid) return;
  await Promise.all([
    deleteDoc(doc(db, "publicBirthdays", uid)).catch(() => {}),
    deleteDoc(doc(db, "publicMembers", uid)).catch(() => {}),
  ]);
}

/**
 * مزامنة العضو مع القوائم العامة لو نشط، أو حذفه فوراً لو محظور أو مرفوض
 */
export async function syncUserPublicLists(uid, data) {
  if (!uid) return;
  if (!isActiveMember(data)) {
    await removeUserFromPublicLists(uid);
    return;
  }

  const jobs = [
    setDoc(doc(db, "publicMembers", uid), {
      userId: uid,
      name: data.name || "",
      teamName: data.teamName || "",
      photoURL: data.photoURL || "",
    }).catch(() => {}),
  ];

  const md = parseMonthDay(data.birthDate);
  if (md) {
    jobs.push(
      setDoc(doc(db, "publicBirthdays", uid), {
        userId: uid,
        name: data.name || "",
        teamId: data.teamId || "",
        teamName: data.teamName || "",
        photoURL: data.photoURL || "",
        birthMonth: md.month,
        birthDay: md.day,
      }).catch(() => {})
    );
  } else {
    jobs.push(deleteDoc(doc(db, "publicBirthdays", uid)).catch(() => {}));
  }

  await Promise.all(jobs);
}

async function deleteByQuery(colName, field, value) {
  if (!value) return;
  try {
    const snap = await getDocs(query(collection(db, colName), where(field, "==", value)));
    await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, colName, d.id)).catch(() => {})));
  } catch {
    // تجاهل لو المجموعة فارغة أو لا توجد صلاحية
  }
}

/**
 * حذف كامل وشامل للعضو من التطبيق وكل القوائم والسجلات المرتبطة به
 */
export async function deleteMemberCompletely(student) {
  const uid = typeof student === "string" ? student : student?.id;
  if (!uid) return;

  // 1) حذف المستند الأساسي والقوائم العامة (أعياد الميلاد + المنشن)
  await Promise.all([
    deleteDoc(doc(db, "students", uid)),
    removeUserFromPublicLists(uid),
  ]);

  // 2) تنظيف باقي السجلات والروابط في الخلفية
  await Promise.all([
    deleteByQuery("attendanceRecords", "studentId", uid),
    deleteByQuery("availability", "studentId", uid),
    deleteByQuery("excuses", "studentId", uid),
    deleteByQuery("dailyCheckIns", "userId", uid),
    deleteByQuery("quizAnswers", "userId", uid),
    deleteByQuery("birthdayGreetings", "toUserId", uid),
    deleteByQuery("birthdayGreetings", "fromUserId", uid),
    deleteByQuery("leaderNotes", "studentId", uid),
  ]);

  // 3) إزالة العضو من adminIds في الفرق والمدارس إن وُجد
  const teamIds = Array.from(
    new Set([
      ...(student?.adminTeamIds || []),
      ...(student?.adminTeamId ? [student.adminTeamId] : []),
    ])
  );
  const schoolIds = student?.adminSchoolIds || [];
  await Promise.all([
    ...teamIds.map((tid) => updateDoc(doc(db, "teams", tid), { adminIds: arrayRemove(uid) }).catch(() => {})),
    ...schoolIds.map((sid) => updateDoc(doc(db, "schools", sid), { adminIds: arrayRemove(uid) }).catch(() => {})),
  ]);
}

/**
 * حظر أو فك حظر العضو مع إزالته/إعادته فوراً من أعياد الميلاد وكل القوائم العامة
 */
export async function setMemberBlockedState(student, nextBlocked) {
  const uid = typeof student === "string" ? student : student?.id;
  if (!uid) return;
  await updateDoc(doc(db, "students", uid), { blocked: !!nextBlocked });
  if (nextBlocked) {
    await removeUserFromPublicLists(uid);
  } else {
    await syncUserPublicLists(uid, { ...(typeof student === "object" ? student : {}), blocked: false });
  }
}

/**
 * للأدمن العام فقط:
 * يفحص publicBirthdays و publicMembers ويمسح أي شخص محذوف أو محظور أو مرفوض فوراً
 * (يصلّح أي بيانات يتيمة قديمة مثل شخص اتحذف قبل هذا التحديث)، ويضيف أي عضو نشط ناقص.
 */
export async function purgeStalePublicEntries() {
  const [stSnap, bdaySnap, memSnap] = await Promise.all([
    getDocs(collection(db, "students")),
    getDocs(collection(db, "publicBirthdays")),
    getDocs(collection(db, "publicMembers")),
  ]);

  const activeIds = new Set();
  const activeBirthdaysIds = new Set();
  const syncJobs = [];

  stSnap.docs.forEach((d) => {
    const data = d.data();
    if (!isActiveMember(data)) return;
    activeIds.add(d.id);
    const md = parseMonthDay(data.birthDate);
    if (md) activeBirthdaysIds.add(d.id);
    syncJobs.push(syncUserPublicLists(d.id, data));
  });

  // حذف أي شخص لم يعد موجوداً في students أو أصبح محظوراً/مرفوضاً أو مسح تاريخ ميلاده
  const deleteJobs = [];
  bdaySnap.docs.forEach((d) => {
    if (!activeBirthdaysIds.has(d.id)) {
      deleteJobs.push(deleteDoc(doc(db, "publicBirthdays", d.id)).catch(() => {}));
    }
  });
  memSnap.docs.forEach((d) => {
    if (!activeIds.has(d.id)) {
      deleteJobs.push(deleteDoc(doc(db, "publicMembers", d.id)).catch(() => {}));
    }
  });

  await Promise.all([...deleteJobs, ...syncJobs]);
  return { removedBirthdays: bdaySnap.docs.filter((d) => !activeBirthdaysIds.has(d.id)).length };
}
