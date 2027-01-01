import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { signInWithPopup, signOut as firebaseSignOut, onAuthStateChanged } from "firebase/auth";
import { collection, doc, getDoc, getDocs, onSnapshot, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { auth, googleProvider, db, isAdminEmail } from "../lib/firebase";
import { sendAppNotification } from "../lib/notifications";
import { calculateAge, mergeSchoolsWithDefaults, mergeTeamsWithDefaults, parseMonthDay } from "../lib/constants";

const AuthContext = createContext(null);

async function syncPublicBirthday(uid, data) {
  const md = parseMonthDay(data.birthDate);
  if (!md) return;
  try {
    await setDoc(doc(db, "publicBirthdays", uid), {
      userId: uid,
      name: data.name || "",
      teamId: data.teamId || "",
      teamName: data.teamName || "",
      photoURL: data.photoURL || "",
      birthMonth: md.month,
      birthDay: md.day,
    });
  } catch (e) {
    console.warn("Could not sync publicBirthday:", e);
  }
}

/**
 * مزامنة الاسم والصورة والفريق فقط (بدون أي بيانات خاصة) لعرض أسماء وصور المتفاعلين الحقيقية لكل الناس
 */
async function syncPublicMember(uid, data) {
  if (!uid || !data?.name) return;
  try {
    await setDoc(doc(db, "publicMembers", uid), {
      userId: uid,
      name: data.name || "",
      teamName: data.teamName || "",
      photoURL: data.photoURL || "",
    });
  } catch (e) {
    console.warn("Could not sync publicMember:", e);
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [teams, setTeams] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubTeams = onSnapshot(collection(db, "teams"), (snap) =>
      setTeams(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const unsubSchools = onSnapshot(collection(db, "schools"), (snap) =>
      setSchools(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { unsubTeams(); unsubSchools(); };
  }, []);

  const mergedTeams = useMemo(() => mergeTeamsWithDefaults(teams), [teams]);
  const mergedSchools = useMemo(() => mergeSchoolsWithDefaults(schools), [schools]);

  useEffect(() => {
    let unsubProfile = null;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (unsubProfile) { unsubProfile(); unsubProfile = null; }
      if (fbUser) {
        const ref = doc(db, "students", fbUser.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() };
          setProfile(data);
          if (data.birthDate && !data.blocked) syncPublicBirthday(fbUser.uid, data);
          if (!data.blocked) syncPublicMember(fbUser.uid, data);
        } else {
          setProfile(null);
        }
        unsubProfile = onSnapshot(ref, (s) => {
          if (s.exists()) setProfile({ id: s.id, ...s.data() });
        });
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return () => {
      unsub();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const refreshProfile = async () => {
    if (!user) return;
    const snap = await getDoc(doc(db, "students", user.uid));
    setProfile(snap.exists() ? { id: snap.id, ...snap.data() } : null);
  };

  const signInWithGoogle = async () => signInWithPopup(auth, googleProvider);
  const signOut = async () => firebaseSignOut(auth);

  const completeRegistration = async (formData) => {
    if (!user) return;
    const effectiveTeamId = formData.accountRole === "leader" && formData.requestedAdminTeamId
      ? formData.requestedAdminTeamId
      : formData.teamId;
    const team = mergedTeams.find((t) => t.id === effectiveTeamId);
    const reqTeam = formData.accountRole === "leader"
      ? mergedTeams.find((t) => t.id === (formData.requestedAdminTeamId || effectiveTeamId))
      : null;
    const school = mergedSchools.find((s) => s.id === formData.schoolId);
    const isLeaderRequest = formData.accountRole === "leader";
    const autoAge = calculateAge(formData.birthDate);
    const finalAge = autoAge !== null ? autoAge : Number(formData.age || 0);
    const superFlag = isAdminEmail(user.email);

    const data = {
      name: formData.name.trim(),
      email: user.email,
      photoURL: formData.photoURL || user.photoURL || "",
      phone: formData.phone.trim(),
      whatsapp: (formData.whatsapp || formData.phone).trim(),
      birthDate: formData.birthDate || "",
      region: formData.region.trim(),
      teamId: effectiveTeamId,
      teamName: team?.name || formData.teamName || "",
      schoolId: formData.schoolId || null,
      schoolName: school?.name || "",
      committees: Array.isArray(formData.committees) ? formData.committees : [],
      age: finalAge,
      gender: formData.gender,
      contribution: (formData.contribution || "").trim(),
      memberStatus: formData.memberStatus || (formData.memberType === "old" ? "old_member" : "new_member"),
      memberType: formData.memberType || (formData.memberStatus === "old_member" ? "old" : "new"),
      accountRole: isLeaderRequest ? "leader" : "member",
      isAdmin: superFlag,
      blocked: false,
      // بوابة الموافقة: أي شخص جديد يسجل يبدأ "pending" لحين موافقة الأدمن العام
      approvalStatus: superFlag ? "approved" : "pending",
      adminTeamIds: [],
      adminTeamId: null,
      adminSchoolIds: [],
      pledgeOfficerTeamIds: [],
      excuseOfficerTeamIds: [],
      warehouseAdmin: false,
      reportsAdmin: false,
      devotionalAdmin: false,
      birthdayAdmin: false,
      requestedAdminTeamId: isLeaderRequest ? (reqTeam?.id || effectiveTeamId) : null,
      requestedAdminTeamName: isLeaderRequest ? (reqTeam?.name || team?.name || "") : "",
      leaderApprovalStatus: isLeaderRequest ? "pending" : "none",
      paidMonths: [],
      points: 0,
      createdAt: serverTimestamp(),
    };

    await setDoc(doc(db, "students", user.uid), data);
    await syncPublicBirthday(user.uid, data);
    await syncPublicMember(user.uid, data);

    if (effectiveTeamId) {
      await sendAppNotification({
        title: superFlag
          ? `انضمام أدمن عام: ${data.name}`
          : `🔐 طلب انضمام جديد: ${data.name} (${team?.name || ""})`,
        body: isLeaderRequest
          ? `سجّل ${data.name} ويطلب الانضمام + صلاحية أدمن فريق ${reqTeam?.name || team?.name}. راجع تبويب الطلبات للموافقة.`
          : `سجّل ${data.name} (${data.schoolName || "عضو قديم"}) في فريق ${team?.name} وبانتظار موافقتك على دخوله التطبيق.`,
        targetTeamId: "super_admin",
        targetTeamName: "الأدمن العام",
        type: "join_request",
        link: "/admin?tab=access",
        createdBy: data.name,
      });
    }

    setProfile({ id: user.uid, ...data });
  };

  const updateProfileData = async (updates) => {
    if (!user) return;
    const payload = { ...updates };
    if (payload.birthDate) {
      const autoAge = calculateAge(payload.birthDate);
      if (autoAge !== null) payload.age = autoAge;
    }
    if (payload.schoolId) {
      const sc = mergedSchools.find((s) => s.id === payload.schoolId);
      payload.schoolName = sc?.name || "";
    }
    await updateDoc(doc(db, "students", user.uid), payload);
    await syncPublicBirthday(user.uid, { ...profile, ...payload });
    await syncPublicMember(user.uid, { ...profile, ...payload });
  };

  const isSuperAdmin = !!user && !profile?.blocked && (isAdminEmail(user.email) || !!profile?.isAdmin);

  // مزامنة تلقائية مرة واحدة للأدمن العام لملء أسماء وصور كل الأعضاء القدامى في publicMembers و publicBirthdays
  // حتى تظهر أسماء وصور كل المتفاعلين وأعياد ميلاد كل المسجلين في التطبيق فوراً!
  useEffect(() => {
    if (!isSuperAdmin) return;
    const key = "rabita_public_members_and_bdays_synced_v2";
    if (localStorage.getItem(key)) return;
    getDocs(collection(db, "students"))
      .then((snap) => {
        const jobs = [];
        snap.docs.forEach((d) => {
          const data = d.data();
          if (data.blocked || !data.name) return;
          jobs.push(syncPublicMember(d.id, data));
          if (data.birthDate) jobs.push(syncPublicBirthday(d.id, data));
        });
        return Promise.all(jobs);
      })
      .then(() => localStorage.setItem(key, "1"))
      .catch(() => {});
  }, [isSuperAdmin]);
  const adminTeamIds = Array.from(new Set([
    ...(profile?.adminTeamIds || []),
    ...(profile?.adminTeamId ? [profile.adminTeamId] : []),
  ]));
  const adminSchoolIds = profile?.adminSchoolIds || [];
  const pledgeOfficerTeamIds = profile?.pledgeOfficerTeamIds || [];
  const excuseOfficerTeamIds = profile?.excuseOfficerTeamIds || [];
  const isTeamAdmin = !profile?.blocked && adminTeamIds.length > 0;
  const isSchoolAdmin = !profile?.blocked && adminSchoolIds.length > 0;
  const isPledgeOfficer = !profile?.blocked && pledgeOfficerTeamIds.length > 0;
  const isExcuseOfficer = !profile?.blocked && excuseOfficerTeamIds.length > 0;
  const isWarehouseMember = !profile?.blocked && (
    isSuperAdmin || isTeamAdmin || !!profile?.warehouseAdmin || (profile?.committees || []).includes("warehouse")
  );
  const isReportsAdmin = !profile?.blocked && (isSuperAdmin || !!profile?.reportsAdmin);
  const isDevotionalAdmin = !profile?.blocked && (isSuperAdmin || !!profile?.devotionalAdmin);
  const isBirthdayAdmin = !profile?.blocked && (isSuperAdmin || !!profile?.birthdayAdmin);
  const isAnyAdmin = isSuperAdmin || isTeamAdmin || isSchoolAdmin || isPledgeOfficer || isExcuseOfficer || !!profile?.warehouseAdmin || !!profile?.reportsAdmin || !!profile?.devotionalAdmin || !!profile?.birthdayAdmin;
  const isPendingLeader = !isTeamAdmin && !isSuperAdmin && profile?.leaderApprovalStatus === "pending";
  const isBlocked = !!profile?.blocked && !isAdminEmail(user?.email);
  // الحسابات القديمة التي لا تحتوي على approvalStatus تُعتبر مقبولة تلقائياً حتى لا يُغلق التطبيق في وجه الأعضاء الحاليين
  const approvalStatus = isAdminEmail(user?.email) || profile?.isAdmin
    ? "approved"
    : (profile?.approvalStatus || "approved");
  const isPendingApproval = approvalStatus === "pending";
  const isRejectedApproval = approvalStatus === "rejected";

  const value = {
    user, profile, loading,
    teams, mergedTeams, schools, mergedSchools,
    isSuperAdmin, isTeamAdmin, isSchoolAdmin, isPledgeOfficer, isExcuseOfficer,
    isWarehouseMember, isReportsAdmin, isDevotionalAdmin, isBirthdayAdmin,
    isAnyAdmin, isPendingLeader, isBlocked,
    approvalStatus, isPendingApproval, isRejectedApproval,
    adminTeamIds, adminSchoolIds, pledgeOfficerTeamIds, excuseOfficerTeamIds,
    adminTeamId: adminTeamIds[0] || null,
    signInWithGoogle, signOut, completeRegistration, updateProfileData, refreshProfile,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
