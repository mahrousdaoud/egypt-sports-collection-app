import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { INVENTORY_CATEGORIES, KITCHEN_CATEGORIES, getInventoryStatus } from "../lib/constants";

const KITCHEN_STARTER_ITEMS = [
  { name: "كاتل مياه كهربائي", category: "kettle_appliances", quantity: 1, notes: "كاتل لتسخين المياه" },
  { name: "ترمس شاي / قهوة", category: "kettle_appliances", quantity: 2, notes: "" },
  { name: "شاي ونسكافيه", category: "drinks", quantity: 2, notes: "عبوات مشروبات ساخنة" },
  { name: "مياه معدنية (كراتين)", category: "drinks", quantity: 3, notes: "" },
  { name: "سكر", category: "supplies", quantity: 2, notes: "كيلو" },
  { name: "كوبايات ورق / بلاستيك", category: "tableware", quantity: 100, notes: "" },
  { name: "معالق", category: "tableware", quantity: 50, notes: "" },
  { name: "أطباق تقديم", category: "tableware", quantity: 20, notes: "" },
  { name: "صينية تقديم", category: "cookware", quantity: 2, notes: "" },
  { name: "مناديل وفوط مطبخ", category: "cleaning", quantity: 5, notes: "" },
];

function toLocalDateTimeInput(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDateTimeDisplay(val, lang = "ar") {
  if (!val) return "—";
  const d = val?.toDate ? val.toDate() : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString(lang === "ar" ? "ar-EG" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function computeReturnTiming(checkoutVal, returnVal) {
  if (!checkoutVal || !returnVal) return null;
  const cDate = checkoutVal?.toDate ? checkoutVal.toDate() : new Date(checkoutVal);
  const rDate = returnVal?.toDate ? returnVal.toDate() : new Date(returnVal);
  if (Number.isNaN(cDate.getTime()) || Number.isNaN(rDate.getTime())) return null;

  const dayStartC = new Date(cDate.getFullYear(), cDate.getMonth(), cDate.getDate()).getTime();
  const dayStartR = new Date(rDate.getFullYear(), rDate.getMonth(), rDate.getDate()).getTime();
  const diffDays = Math.round((dayStartR - dayStartC) / 86400000);
  const diffMins = Math.max(0, Math.round((rDate.getTime() - cDate.getTime()) / 60000));
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;

  return {
    sameDay: diffDays === 0,
    diffDays,
    durationLabel: hours > 0 ? `${hours} س ${mins} د` : `${mins} د`,
    durationLabelEn: hours > 0 ? `${hours}h ${mins}m` : `${mins}m`,
  };
}

export default function Warehouse({ embedded = false }) {
  const { profile, mergedTeams, isWarehouseMember, isSuperAdmin } = useAuth();
  const { t, lang } = useSettings();

  const [subTab, setSubTab] = useState("items"); // "items" | "kitchen" | "checkouts"
  const [seedingKitchen, setSeedingKitchen] = useState(false);
  const [checkoutSectionFilter, setCheckoutSectionFilter] = useState(""); // "" | "sports" | "kitchen" | "mixed"
  const [items, setItems] = useState([]);
  const [customCategories, setCustomCategories] = useState([]);
  const [checkouts, setCheckouts] = useState([]);
  const [meetings, setMeetings] = useState([]);

  // فلاتر الأدوات
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [teamFilter, setTeamFilter] = useState("");

  // نافذة إضافة / تعديل أداة
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: "",
    category: "balls",
    quantity: 1,
    availableQty: 1,
    teamId: "",
    notes: "",
  });

  // إدارة التصنيفات المخصصة
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [inlineCatName, setInlineCatName] = useState("");
  const [addingCat, setAddingCat] = useState(false);

  // سجل الاستلام والتسليم للأحداث
  const [checkoutSearch, setCheckoutSearch] = useState("");
  const [checkoutStatusFilter, setCheckoutStatusFilter] = useState("");
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [editingCheckout, setEditingCheckout] = useState(null);
  const [savingCheckout, setSavingCheckout] = useState(false);
  const [checkoutForm, setCheckoutForm] = useState({
    meetingId: "",
    eventTitle: "",
    teamId: "",
    receivedByName: "",
    deliveredByName: "",
    checkoutAt: toLocalDateTimeInput(),
    selectedItems: {}, // { [itemId]: qty }
    extraItemsNote: "",
    checkoutNotes: "",
    deductStock: true,
  });

  // نافذة تسجيل الإرجاع
  const [returnTarget, setReturnTarget] = useState(null);
  const [savingReturn, setSavingReturn] = useState(false);
  const [returnForm, setReturnForm] = useState({
    returnedAt: toLocalDateTimeInput(),
    returnStatus: "complete", // "complete" | "missing" | "damaged"
    returnedToName: "",
    missingDetails: "",
    restoreStock: true,
    returnedQtys: {}, // { [itemId]: number } — الكمية اللي رجعت سليمة فعلياً لكل أداة
  });

  // الاشتراك في البيانات فقط للمسؤولين المصرّح لهم بالمخزن
  useEffect(() => {
    if (!isWarehouseMember) return;
    const u1 = onSnapshot(query(collection(db, "inventory"), orderBy("name", "asc")), (snap) =>
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u2 = onSnapshot(query(collection(db, "warehouseCategories"), orderBy("name", "asc")), (snap) =>
      setCustomCategories(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u3 = onSnapshot(query(collection(db, "warehouseCheckouts"), orderBy("createdAt", "desc")), (snap) =>
      setCheckouts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u4 = onSnapshot(query(collection(db, "meetings"), orderBy("date", "desc")), (snap) =>
      setMeetings(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { u1(); u2(); u3(); u4(); };
  }, [isWarehouseMember]);

  // دمج التصنيفات الأساسية مع التصنيفات المخصصة حسب القسم (الرياضي / المطبخ)
  const activeSection = subTab === "kitchen" ? "kitchen" : "sports";
  const baseCategoriesForActive = activeSection === "kitchen" ? KITCHEN_CATEGORIES : INVENTORY_CATEGORIES;

  const allCategoriesEverywhere = useMemo(() => {
    const customMapped = customCategories.map((c) => ({
      id: `custom_${c.id}`,
      docId: c.id,
      ar: c.name,
      en: c.name,
      section: c.section || "sports",
      isCustom: true,
    }));
    return [...INVENTORY_CATEGORIES, ...KITCHEN_CATEGORIES, ...customMapped];
  }, [customCategories]);

  const allCategories = useMemo(() => {
    const customMapped = customCategories
      .filter((c) => (c.section || "sports") === activeSection)
      .map((c) => ({
        id: `custom_${c.id}`,
        docId: c.id,
        ar: c.name,
        en: c.name,
        section: c.section || "sports",
        isCustom: true,
      }));
    return [...baseCategoriesForActive, ...customMapped];
  }, [customCategories, activeSection, baseCategoriesForActive]);

  const getCategoryLabel = (catId) => {
    const found = allCategoriesEverywhere.find((c) => c.id === catId || c.ar === catId);
    if (found) return lang === "ar" ? found.ar : found.en;
    return catId || "—";
  };

  const addCustomCategory = async (rawName, selectInForm = false) => {
    const clean = String(rawName || "").trim();
    if (!clean) return;
    const exists = allCategories.some((c) => c.ar.toLowerCase() === clean.toLowerCase());
    if (exists) {
      alert(t("التصنيف ده موجود بالفعل.", "Category already exists."));
      return;
    }
    setAddingCat(true);
    try {
      const ref = await addDoc(collection(db, "warehouseCategories"), {
        name: clean,
        section: selectInForm ? (form.section || activeSection) : activeSection,
        createdBy: profile?.name || "",
        createdAt: serverTimestamp(),
      });
      if (selectInForm) {
        setForm((prev) => ({ ...prev, category: `custom_${ref.id}` }));
        setInlineCatName("");
      } else {
        setNewCatName("");
      }
    } catch (err) {
      alert(err.message);
    } finally {
      setAddingCat(false);
    }
  };

  const seedKitchenStarter = async () => {
    setSeedingKitchen(true);
    try {
      await Promise.all(
        KITCHEN_STARTER_ITEMS.map((k) =>
          addDoc(collection(db, "inventory"), {
            name: k.name,
            category: k.category,
            section: "kitchen",
            quantity: k.quantity,
            availableQty: k.quantity,
            teamId: "all",
            teamName: t("المطبخ العام", "Central Kitchen"),
            notes: k.notes,
            updatedBy: profile?.name || "",
            updatedAt: serverTimestamp(),
          })
        )
      );
    } catch (err) {
      alert(err.message);
    } finally {
      setSeedingKitchen(false);
    }
  };

  const removeCustomCategory = async (cat) => {
    if (!cat?.docId) return;
    if (!confirm(t(`حذف التصنيف "${cat.ar}"؟`, `Delete category "${cat.ar}"?`))) return;
    await deleteDoc(doc(db, "warehouseCategories", cat.docId)).catch((err) => alert(err.message));
    if (categoryFilter === cat.id) setCategoryFilter("");
  };

  const sportsItems = useMemo(() => items.filter((it) => (it.section || "sports") === "sports"), [items]);
  const kitchenItems = useMemo(() => items.filter((it) => it.section === "kitchen"), [items]);
  const sectionItems = activeSection === "kitchen" ? kitchenItems : sportsItems;

  const stats = useMemo(() => {
    let totalUnits = 0;
    let availableUnits = 0;
    let outCount = 0;
    let lowCount = 0;
    sectionItems.forEach((it) => {
      const q = Number(it.quantity || 0);
      const a = Number(it.availableQty ?? q);
      totalUnits += q;
      availableUnits += a;
      const st = getInventoryStatus(a, q);
      if (st.key === "out") outCount += 1;
      else if (st.key === "low") lowCount += 1;
    });
    return { totalItems: sectionItems.length, totalUnits, availableUnits, outCount, lowCount };
  }, [sectionItems]);

  const checkoutStats = useMemo(() => {
    let outNow = 0;
    let complete = 0;
    let issues = 0;
    checkouts.forEach((c) => {
      if (c.status !== "returned") outNow += 1;
      else if (c.returnStatus === "complete") complete += 1;
      else issues += 1;
    });
    return { total: checkouts.length, outNow, complete, issues };
  }, [checkouts]);

  const filtered = sectionItems.filter((it) => {
    const st = getInventoryStatus(it.availableQty ?? it.quantity, it.quantity);
    const matchSearch = `${it.name} ${it.notes || ""} ${it.teamName || ""} ${getCategoryLabel(it.category)}`
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchCat = !categoryFilter || it.category === categoryFilter;
    const matchSt = !statusFilter || st.key === statusFilter;
    const matchTeam = !teamFilter || it.teamId === teamFilter;
    return matchSearch && matchCat && matchSt && matchTeam;
  });

  const filteredCheckouts = checkouts.filter((c) => {
    const itemsText = (c.items || []).map((x) => x.name).join(" ");
    const hay = `${c.eventTitle || ""} ${c.teamName || ""} ${c.receivedByName || ""} ${c.deliveredByName || ""} ${c.returnedToName || ""} ${itemsText} ${c.extraItemsNote || ""} ${c.missingDetails || ""}`.toLowerCase();
    const matchQ = hay.includes(checkoutSearch.toLowerCase());
    const matchSec = !checkoutSectionFilter || (c.section || "sports") === checkoutSectionFilter;
    const matchSt = !checkoutStatusFilter
      ? true
      : checkoutStatusFilter === "out"
        ? c.status !== "returned"
        : checkoutStatusFilter === "complete"
          ? c.status === "returned" && c.returnStatus === "complete"
          : c.status === "returned" && c.returnStatus !== "complete";
    return matchQ && matchSec && matchSt;
  });

  // ====== إدارة الأدوات ======
  const openNew = (sectionOverride) => {
    const sec = sectionOverride || activeSection;
    setEditing(null);
    setInlineCatName("");
    setForm({
      name: "",
      section: sec,
      category: sec === "kitchen" ? "drinks" : "balls",
      quantity: 1,
      availableQty: 1,
      teamId: "",
      notes: "",
    });
    setShowForm(true);
  };

  const openEdit = (it) => {
    setEditing(it);
    setInlineCatName("");
    setForm({
      name: it.name || "",
      section: it.section || "sports",
      category: it.category || (it.section === "kitchen" ? "kitchen_other" : "other"),
      quantity: Number(it.quantity || 0),
      availableQty: Number(it.availableQty ?? it.quantity ?? 0),
      teamId: it.teamId || "",
      notes: it.notes || "",
    });
    setShowForm(true);
  };

  const saveItem = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const sec = form.section || activeSection;
    const team = mergedTeams.find((x) => x.id === form.teamId);
    const payload = {
      name: form.name.trim(),
      section: sec,
      category: form.category,
      quantity: Math.max(0, Number(form.quantity || 0)),
      availableQty: Math.max(0, Math.min(Number(form.quantity || 0), Number(form.availableQty ?? 0))),
      teamId: form.teamId || "all",
      teamName: team?.name || (sec === "kitchen" ? t("المطبخ العام", "Central Kitchen") : t("المخزن العام", "Central Warehouse")),
      notes: form.notes.trim(),
      updatedBy: profile?.name || "",
      updatedAt: serverTimestamp(),
    };
    if (editing) await updateDoc(doc(db, "inventory", editing.id), payload);
    else await addDoc(collection(db, "inventory"), payload);
    setShowForm(false);
  };

  const adjustQty = async (it, delta) => {
    const maxQ = Number(it.quantity || 0);
    const next = Math.max(0, Math.min(maxQ, Number(it.availableQty ?? maxQ) + delta));
    await updateDoc(doc(db, "inventory", it.id), {
      availableQty: next,
      updatedBy: profile?.name || "",
      updatedAt: serverTimestamp(),
    });
  };

  const removeItem = async (it) => {
    if (confirm(t(`متأكد إنك عايز تحذف "${it.name}" من المخزن؟`, `Delete "${it.name}" from warehouse?`))) {
      await deleteDoc(doc(db, "inventory", it.id));
    }
  };

  // ====== سجل الاستلام والتسليم للأحداث ======
  const openNewCheckout = () => {
    setEditingCheckout(null);
    setCheckoutForm({
      meetingId: "",
      eventTitle: "",
      teamId: "",
      receivedByName: "",
      deliveredByName: profile?.name || "",
      checkoutAt: toLocalDateTimeInput(),
      selectedItems: {},
      extraItemsNote: "",
      checkoutNotes: "",
      deductStock: true,
    });
    setShowCheckoutModal(true);
  };

  const openEditCheckout = (c) => {
    setEditingCheckout(c);
    const sel = {};
    (c.items || []).forEach((x) => {
      if (x.itemId) sel[x.itemId] = Number(x.qty || 1);
    });
    setCheckoutForm({
      meetingId: c.meetingId || "",
      eventTitle: c.eventTitle || "",
      teamId: c.teamId || "",
      receivedByName: c.receivedByName || "",
      deliveredByName: c.deliveredByName || "",
      checkoutAt: c.checkoutAt || toLocalDateTimeInput(),
      selectedItems: sel,
      extraItemsNote: c.extraItemsNote || "",
      checkoutNotes: c.checkoutNotes || "",
      deductStock: false,
    });
    setShowCheckoutModal(true);
  };

  const toggleCheckoutItem = (item) => {
    setCheckoutForm((prev) => {
      const next = { ...prev.selectedItems };
      if (next[item.id]) delete next[item.id];
      else next[item.id] = 1;
      return { ...prev, selectedItems: next };
    });
  };

  const setCheckoutItemQty = (itemId, qty) => {
    setCheckoutForm((prev) => ({
      ...prev,
      selectedItems: {
        ...prev.selectedItems,
        [itemId]: Math.max(1, Number(qty || 1)),
      },
    }));
  };

  const saveCheckout = async (e) => {
    e.preventDefault();
    const chosenItems = Object.entries(checkoutForm.selectedItems)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([itemId, qty]) => {
        const it = items.find((x) => x.id === itemId);
        return {
          itemId,
          name: it?.name || "أداة",
          section: it?.section || "sports",
          qty: Number(qty),
        };
      });

    const hasSports = chosenItems.some((x) => x.section !== "kitchen");
    const hasKitchen = chosenItems.some((x) => x.section === "kitchen");
    const checkoutSection = hasSports && hasKitchen ? "mixed" : hasKitchen ? "kitchen" : "sports";

    if (!checkoutForm.eventTitle.trim()) {
      alert(t("اكتب أو اختار اسم الحدث / اللقاء.", "Please enter or pick an event name."));
      return;
    }
    if (!checkoutForm.receivedByName.trim()) {
      alert(t("اكتب اسم الشخص اللي استلم الأدوات.", "Please enter who received the gear."));
      return;
    }
    if (chosenItems.length === 0 && !checkoutForm.extraItemsNote.trim()) {
      alert(t("اختار أداة واحدة على الأقل أو اكتب الأدوات في الملاحظة.", "Select at least one item or describe the items."));
      return;
    }

    setSavingCheckout(true);
    try {
      const team = mergedTeams.find((tm) => tm.id === checkoutForm.teamId);
      if (editingCheckout) {
        await updateDoc(doc(db, "warehouseCheckouts", editingCheckout.id), {
          meetingId: checkoutForm.meetingId || "",
          eventTitle: checkoutForm.eventTitle.trim(),
          teamId: checkoutForm.teamId || "",
          teamName: team?.name || "",
          receivedByName: checkoutForm.receivedByName.trim(),
          deliveredByName: checkoutForm.deliveredByName.trim(),
          checkoutAt: checkoutForm.checkoutAt,
          section: checkoutSection,
          items: chosenItems,
          extraItemsNote: checkoutForm.extraItemsNote.trim(),
          checkoutNotes: checkoutForm.checkoutNotes.trim(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, "warehouseCheckouts"), {
          meetingId: checkoutForm.meetingId || "",
          eventTitle: checkoutForm.eventTitle.trim(),
          teamId: checkoutForm.teamId || "",
          teamName: team?.name || "",
          receivedByName: checkoutForm.receivedByName.trim(),
          deliveredByName: checkoutForm.deliveredByName.trim() || profile?.name || "",
          checkoutAt: checkoutForm.checkoutAt,
          section: checkoutSection,
          items: chosenItems,
          extraItemsNote: checkoutForm.extraItemsNote.trim(),
          checkoutNotes: checkoutForm.checkoutNotes.trim(),
          deductedFromStock: !!checkoutForm.deductStock,
          stockRestored: false,
          status: "out", // "out" | "returned"
          returnedAt: "",
          returnStatus: "", // "complete" | "missing" | "damaged"
          returnedToName: "",
          missingDetails: "",
          createdBy: profile?.name || "",
          createdAt: serverTimestamp(),
        });

        // خصم تلقائي من المتوفر في المخزن إن اختار الأدمن
        if (checkoutForm.deductStock && chosenItems.length > 0) {
          await Promise.all(
            chosenItems.map((ci) => {
              const inv = items.find((x) => x.id === ci.itemId);
              if (!inv) return Promise.resolve();
              const av = Number(inv.availableQty ?? inv.quantity ?? 0);
              return updateDoc(doc(db, "inventory", inv.id), {
                availableQty: Math.max(0, av - ci.qty),
                updatedBy: profile?.name || "",
                updatedAt: serverTimestamp(),
              }).catch(() => {});
            })
          );
        }
      }
      setShowCheckoutModal(false);
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingCheckout(false);
    }
  };

  const openReturnModal = (c) => {
    const initialQtys = {};
    (c.items || []).forEach((ci) => {
      if (!ci.itemId) return;
      const saved = c.returnedItems?.find((ri) => ri.itemId === ci.itemId);
      initialQtys[ci.itemId] = saved ? Number(saved.returnedQty) : Number(ci.qty || 0);
    });
    setReturnTarget(c);
    setReturnForm({
      returnedAt: c.returnedAt || toLocalDateTimeInput(),
      returnStatus: c.returnStatus || "complete",
      returnedToName: c.returnedToName || profile?.name || "",
      missingDetails: c.missingDetails || "",
      restoreStock: true,
      returnedQtys: initialQtys,
    });
  };

  const saveReturn = async (e) => {
    e.preventDefault();
    if (!returnTarget) return;

    const returnedItems = (returnTarget.items || []).map((ci) => {
      const taken = Number(ci.qty || 0);
      const rawRet = returnForm.returnStatus === "complete"
        ? taken
        : Math.max(0, Math.min(taken, Number(returnForm.returnedQtys?.[ci.itemId] ?? taken)));
      return {
        itemId: ci.itemId,
        name: ci.name,
        takenQty: taken,
        returnedQty: rawRet,
        missingQty: Math.max(0, taken - rawRet),
      };
    });

    const totalMissing = returnedItems.reduce((sum, ri) => sum + ri.missingQty, 0);
    const autoMissingSummary = returnedItems
      .filter((ri) => ri.missingQty > 0)
      .map((ri) => `${ri.name}: ناقص ${ri.missingQty} من ${ri.takenQty}`)
      .join("، ");
    const finalNotes = returnForm.missingDetails.trim() || autoMissingSummary;

    if ((returnForm.returnStatus === "missing" || returnForm.returnStatus === "damaged") && totalMissing === 0 && !finalNotes) {
      alert(t("حدد الكمية اللي رجعت/المفقودة أو اكتب تفاصيل المفقودات أو التلف.", "Enter missing quantities or describe what is missing/damaged."));
      return;
    }

    setSavingReturn(true);
    try {
      const prevDeltas = returnTarget.appliedInventoryDelta || {};
      const nextDeltas = {};
      const invUpdates = [];

      if (returnForm.restoreStock && returnedItems.length > 0) {
        returnedItems.forEach((ri) => {
          const inv = items.find((x) => x.id === ri.itemId);
          if (!inv) return;

          // نحسب التأثير السابق (حتى لو كان سجل قديم من قبل التحديث ده)
          let prev = prevDeltas[ri.itemId];
          if (!prev && returnTarget.stockRestored && returnTarget.deductedFromStock) {
            prev = { availDelta: ri.takenQty, totalDelta: 0 };
          }
          if (!prev) prev = { availDelta: 0, totalDelta: 0 };

          // نحسب التأثير الجديد بدقة:
          // - لو اتخصم وقت الخروج: المتوفر يزيد باللي رجع سليم فقط، والإجمالي ينقص بالمفقود
          // - لو ما اتخصمش وقت الخروج: المتوفر والإجمالي الاتنين ينقصوا بالمفقود
          const newDelta = returnTarget.deductedFromStock
            ? { availDelta: ri.returnedQty, totalDelta: -ri.missingQty }
            : { availDelta: -ri.missingQty, totalDelta: -ri.missingQty };

          const diffTotal = newDelta.totalDelta - Number(prev.totalDelta || 0);
          const diffAvail = newDelta.availDelta - Number(prev.availDelta || 0);

          const curTotal = Number(inv.quantity || 0);
          const curAvail = Number(inv.availableQty ?? curTotal);
          const nextTotal = Math.max(0, curTotal + diffTotal);
          const nextAvail = Math.max(0, Math.min(nextTotal, curAvail + diffAvail));

          nextDeltas[ri.itemId] = newDelta;

          if (diffTotal !== 0 || diffAvail !== 0 || nextTotal !== curTotal || nextAvail !== curAvail) {
            invUpdates.push(
              updateDoc(doc(db, "inventory", inv.id), {
                quantity: nextTotal,
                availableQty: nextAvail,
                updatedBy: profile?.name || "",
                updatedAt: serverTimestamp(),
              }).catch(() => {})
            );
          }
        });
      }

      await updateDoc(doc(db, "warehouseCheckouts", returnTarget.id), {
        status: "returned",
        returnedAt: returnForm.returnedAt,
        returnStatus: returnForm.returnStatus,
        returnedToName: returnForm.returnedToName.trim() || profile?.name || "",
        missingDetails: finalNotes,
        returnedItems,
        appliedInventoryDelta: returnForm.restoreStock ? nextDeltas : prevDeltas,
        stockRestored: returnForm.restoreStock ? true : !!returnTarget.stockRestored,
        updatedAt: serverTimestamp(),
      });

      if (invUpdates.length > 0) await Promise.all(invUpdates);
      setReturnTarget(null);
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingReturn(false);
    }
  };

  const removeCheckout = async (c) => {
    if (!confirm(t(`حذف سجل تسليم حدث "${c.eventTitle}"؟`, `Delete checkout record for "${c.eventTitle}"?`))) return;
    await deleteDoc(doc(db, "warehouseCheckouts", c.id)).catch((err) => alert(err.message));
  };

  // حماية كاملة: لا يرى المخزن إلا الأدمن والمسؤولون المسموح لهم فقط
  if (!isWarehouseMember) {
    const denied = (
      <div className="card max-w-md mx-auto p-8 text-center space-y-3 my-8">
        <p className="text-4xl">🔒</p>
        <h2 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
          {t("المخزن مخصص لمسؤولي المخزن فقط", "Warehouse Access Restricted")}
        </h2>
        <p className="font-body text-xs sm:text-sm opacity-70 leading-6">
          {t(
            "عذراً، هذا القسم متاح فقط للأدمن العام وأدمن المخزن واللجنة المسموح لها.",
            "Sorry, this section is only available to authorized Warehouse Admins."
          )}
        </p>
      </div>
    );
    if (embedded) return denied;
    return (
      <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
        <TopBar title={t("المخزن — خدمة الرياضة بمصر", "Warehouse")} />
        <main className="max-w-6xl mx-auto px-4 py-6">{denied}</main>
      </div>
    );
  }

  const returnTimingPreview = returnTarget
    ? computeReturnTiming(returnTarget.checkoutAt, returnForm.returnedAt)
    : null;

  const body = (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-extrabold text-xl text-teal-950 dark:text-gold-400">
            📦 {t("مخزن الأدوات والمعدات", "Equipment Warehouse")}
          </h2>
          <p className="font-body text-xs text-ink/60 dark:text-sand-100/60 mt-0.5">
            {t(
              "متاح لمسؤولي المخزن فقط · أدوات وتصنيفات مخصصة + سجل كامل لاستلام وتسليم أدوات الأحداث.",
              "Restricted to Warehouse Admins · Custom categories + full event checkout/return log."
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowCatModal(true)}
            className="bg-sand-100 dark:bg-white/10 hover:bg-sand-200 px-3 py-2 rounded-xl font-body text-xs font-bold"
          >
            🏷️ {t("إدارة التصنيفات", "Categories")}
          </button>
          {subTab === "checkouts" ? (
            <button onClick={openNewCheckout} className="bg-gold-500 hover:bg-gold-600 text-teal-950 px-4 py-2 rounded-xl font-body text-xs font-bold shadow">
              + {t("تسجيل تسليم لحدث", "New Event Checkout")}
            </button>
          ) : (
            <button onClick={() => openNew(activeSection)} className="bg-teal-900 hover:bg-teal-800 text-sand-50 px-4 py-2 rounded-xl font-body text-xs font-bold shadow">
              + {subTab === "kitchen" ? t("إضافة للمطبخ", "Add Kitchen Item") : t("إضافة أداة جديدة", "Add Item")}
            </button>
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => { setSubTab("items"); setCategoryFilter(""); }}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-body font-bold border transition ${
            subTab === "items"
              ? "bg-teal-900 text-sand-50 border-teal-900"
              : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
          }`}
        >
          📦 {t(`المخزن الرياضي (${sportsItems.length})`, `Sports (${sportsItems.length})`)}
        </button>
        <button
          type="button"
          onClick={() => { setSubTab("kitchen"); setCategoryFilter(""); }}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-body font-bold border transition ${
            subTab === "kitchen"
              ? "bg-teal-900 text-sand-50 border-teal-900"
              : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
          }`}
        >
          🍳 {t(`قسم المطبخ (${kitchenItems.length})`, `Kitchen (${kitchenItems.length})`)}
        </button>
        <button
          type="button"
          onClick={() => setSubTab("checkouts")}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-body font-bold border transition ${
            subTab === "checkouts"
              ? "bg-gold-500 text-teal-950 border-gold-600"
              : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
          }`}
        >
          📋 {t(`سجل استلام وتسليم الأحداث (${checkouts.length})`, `Event Checkouts (${checkouts.length})`)}
          {checkoutStats.outNow > 0 && (
            <span className="mr-1.5 px-1.5 py-0.5 rounded-full bg-bad text-white text-[10px]">
              {checkoutStats.outNow}
            </span>
          )}
        </button>
      </div>

      {/* ==================== TAB 1 & 2: المخزن الرياضي / قسم المطبخ ==================== */}
      {(subTab === "items" || subTab === "kitchen") && (
        <>
          {subTab === "kitchen" && kitchenItems.length === 0 && (
            <div className="bg-gold-500/15 border border-gold-500/40 rounded-xl2 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">
                  🍳 {t("جهّز قسم المطبخ في ضغطة واحدة!", "Set up Kitchen in one click!")}
                </p>
                <p className="font-body text-xs opacity-70 mt-0.5">
                  {t("هيضيفلك كاتل مياه، ترمس، شاي ونسكافيه، مياه، سكر، كوبايات، معالق، أطباق، صينية، ومناديل — وتقدر تعدّل عليهم كلهم براحتك.", "Adds kettle, thermos, tea, coffee, water, sugar, cups, spoons, plates, tray & tissues — fully editable.")}
                </p>
              </div>
              <button
                type="button"
                disabled={seedingKitchen}
                onClick={seedKitchenStarter}
                className="bg-teal-900 text-sand-50 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap disabled:opacity-50"
              >
                {seedingKitchen ? "..." : `✨ ${t("إضافة مستلزمات مطبخ جاهزة", "Add Starter Kitchen Kit")}`}
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <WStat label={t("إجمالي الأصناف", "Total Items")} value={stats.totalItems} tone="neutral" />
            <WStat label={t("إجمالي الكمية", "Total Units")} value={stats.totalUnits} tone="neutral" />
            <WStat label={t("المتوفر الآن", "Available Units")} value={stats.availableUnits} tone="good" />
            <WStat label={t("قريب يخلص", "Low Stock")} value={stats.lowCount} tone="gold" />
            <WStat label={t("خلصان", "Out of Stock")} value={stats.outCount} tone="bad" />
          </div>

          {/* Filters */}
          <div className="card p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("ابحث باسم الأداة أو التصنيف أو المكان...", "Search item, category, location...")}
              className="field-input text-xs py-2"
            />
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="field-input text-xs py-2">
              <option value="">{t("كل التصنيفات", "All Categories")}</option>
              {allCategories.map((c) => (
                <option key={c.id} value={c.id}>{lang === "ar" ? c.ar : c.en}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="field-input text-xs py-2">
              <option value="">{t("كل الحالات", "All Statuses")}</option>
              <option value="available">{t("متوفر", "Available")}</option>
              <option value="low">{t("قريب يخلص", "Low stock")}</option>
              <option value="out">{t("خلصان", "Out of stock")}</option>
            </select>
            <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="field-input text-xs py-2">
              <option value="">{t("كل الأماكن والفرق", "All Teams")}</option>
              <option value="all">{t("المخزن العام", "Central")}</option>
              {mergedTeams.map((tm) => (
                <option key={tm.id} value={tm.id}>{tm.name}</option>
              ))}
            </select>
          </div>

          {/* Items Table */}
          <div className="card overflow-x-auto">
            <table className="w-full text-sm font-body">
              <thead className="bg-sand-100 dark:bg-white/5 text-xs">
                <tr>
                  <th className="text-right p-3">{t("الأداة", "Item")}</th>
                  <th className="text-right p-3">{t("التصنيف", "Category")}</th>
                  <th className="text-right p-3">{t("المكان / الفريق", "Team")}</th>
                  <th className="text-right p-3">{t("المتوفر / الكلي", "Avail / Total")}</th>
                  <th className="text-right p-3">{t("الحالة", "Status")}</th>
                  <th className="text-right p-3">{t("إدارة", "Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((it) => {
                  const av = Number(it.availableQty ?? it.quantity ?? 0);
                  const tot = Number(it.quantity || 0);
                  const st = getInventoryStatus(av, tot);
                  return (
                    <tr key={it.id} className="border-t border-ink/5 dark:border-white/10">
                      <td className="p-3">
                        <p className="font-bold text-teal-950 dark:text-sand-50">{it.name}</p>
                        {it.notes && <p className="text-[11px] text-ink/55 dark:text-sand-100/55">{it.notes}</p>}
                      </td>
                      <td className="p-3 text-xs whitespace-nowrap">{getCategoryLabel(it.category)}</td>
                      <td className="p-3 text-xs whitespace-nowrap">{it.teamName || t("المخزن العام", "Central")}</td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button onClick={() => adjustQty(it, -1)} className="w-6 h-6 rounded bg-sand-100 dark:bg-white/10 font-bold text-xs">−</button>
                          <span className="font-bold text-xs">{av} / {tot}</span>
                          <button onClick={() => adjustQty(it, 1)} className="w-6 h-6 rounded bg-sand-100 dark:bg-white/10 font-bold text-xs">+</button>
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${st.cls}`}>
                          {lang === "ar" ? st.ar : st.en}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="flex gap-2 text-xs font-bold">
                          <button onClick={() => openEdit(it)} className="text-teal-900 dark:text-gold-400">{t("تعديل", "Edit")}</button>
                          <button onClick={() => removeItem(it)} className="text-bad">{t("حذف", "Delete")}</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!filtered.length && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-ink/40 dark:text-sand-100/40 text-sm">
                      {t("لا توجد أدوات مسجلة مطابقة للبحث حالياً.", "No matching items found.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ==================== TAB 2: سجل استلام وتسليم أدوات الأحداث ==================== */}
      {subTab === "checkouts" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <WStat label={t("إجمالي التسليمات", "Total Checkouts")} value={checkoutStats.total} tone="neutral" />
            <WStat label={t("لسه بره المخزن", "Currently Out")} value={checkoutStats.outNow} tone="gold" />
            <WStat label={t("رجعت كاملة", "Returned Complete")} value={checkoutStats.complete} tone="good" />
            <WStat label={t("مفقودات أو تلف", "Missing / Damaged")} value={checkoutStats.issues} tone="bad" />
          </div>

          <div className="card p-4 flex flex-wrap gap-2.5">
            <input
              value={checkoutSearch}
              onChange={(e) => setCheckoutSearch(e.target.value)}
              placeholder={t("ابحث باسم الحدث أو المستلم أو المسلّم أو الأداة...", "Search event, receiver, item...")}
              className="field-input text-xs py-2 flex-1 min-w-[200px]"
            />
            <select
              value={checkoutSectionFilter}
              onChange={(e) => setCheckoutSectionFilter(e.target.value)}
              className="field-input text-xs py-2 w-auto"
            >
              <option value="">{t("كل الأقسام (رياضي + مطبخ)", "All Sections")}</option>
              <option value="sports">{t("📦 المخزن الرياضي", "📦 Sports")}</option>
              <option value="kitchen">{t("🍳 قسم المطبخ", "🍳 Kitchen")}</option>
              <option value="mixed">{t("📦🍳 مشترك (رياضي ومطبخ)", "📦🍳 Mixed")}</option>
            </select>
            <select
              value={checkoutStatusFilter}
              onChange={(e) => setCheckoutStatusFilter(e.target.value)}
              className="field-input text-xs py-2 w-auto"
            >
              <option value="">{t("كل الحالات", "All Statuses")}</option>
              <option value="out">{t("⏳ لسه مرجعتش", "⏳ Still Out")}</option>
              <option value="complete">{t("✅ رجعت كاملة", "✅ Complete")}</option>
              <option value="issues">{t("⚠️ فيها مفقودات / تلف", "⚠️ Missing / Damaged")}</option>
            </select>
          </div>

          {filteredCheckouts.length === 0 ? (
            <div className="card p-10 text-center text-sm opacity-50 space-y-2">
              <p className="text-3xl">📋</p>
              <p>{t("مفيش عمليات تسليم أدوات مسجلة لحد دلوقتي — اضغط «+ تسجيل تسليم لحدث» فوق.", "No equipment checkouts recorded yet.")}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredCheckouts.map((c) => {
                const isReturned = c.status === "returned";
                const timing = isReturned ? computeReturnTiming(c.checkoutAt, c.returnedAt) : null;
                const borderCls = !isReturned
                  ? "border-gold-500/60"
                  : c.returnStatus === "complete"
                    ? "border-good/40"
                    : "border-bad/50";
                return (
                  <article key={c.id} className={`card p-4 sm:p-5 border-2 ${borderCls} space-y-3`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display font-extrabold text-base text-teal-950 dark:text-gold-400">
                            🎉 {c.eventTitle}
                          </h3>
                          <span className="text-[11px] bg-sand-100 dark:bg-white/10 px-2 py-0.5 rounded-full font-bold">
                            {c.section === "kitchen"
                              ? t("🍳 مطبخ", "🍳 Kitchen")
                              : c.section === "mixed"
                                ? t("📦🍳 رياضي ومطبخ", "📦🍳 Mixed")
                                : t("📦 رياضي", "📦 Sports")}
                          </span>
                          {c.teamName && (
                            <span className="text-[11px] bg-teal-900/10 dark:bg-white/10 px-2 py-0.5 rounded-full font-bold">
                              {c.teamName}
                            </span>
                          )}
                          <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold ${
                            !isReturned
                              ? "bg-gold-500/20 text-teal-950 dark:text-gold-400"
                              : c.returnStatus === "complete"
                                ? "bg-good/15 text-good"
                                : "bg-bad/15 text-bad"
                          }`}>
                            {!isReturned
                              ? t("⏳ لسه مرجعتش المخزن", "⏳ Still Out")
                              : c.returnStatus === "complete"
                                ? t("✅ رجعت كاملة", "✅ Returned Complete")
                                : c.returnStatus === "missing"
                                  ? t("⚠️ في شيء مفقود / ناقص", "⚠️ Missing Items")
                                  : t("🔧 رجعت وفيها تلف", "🔧 Returned Damaged")}
                          </span>
                          {timing && (
                            <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold ${
                              timing.sameDay ? "bg-good/15 text-good" : "bg-teal-900/10 dark:bg-white/10"
                            }`}>
                              {timing.sameDay
                                ? t("✅ رجعت في نفس اليوم", "✅ Same day")
                                : t(`📅 بعد ${timing.diffDays} يوم`, `📅 After ${timing.diffDays} day(s)`)}
                              {` · ⏱️ ${lang === "ar" ? timing.durationLabel : timing.durationLabelEn}`}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-xs font-bold shrink-0">
                        <button
                          type="button"
                          onClick={() => openReturnModal(c)}
                          className={`px-3 py-1.5 rounded-lg ${isReturned ? "bg-sand-100 dark:bg-white/10" : "bg-good text-white"}`}
                        >
                          {isReturned ? t("✏️ تعديل الإرجاع", "Edit Return") : t("↩️ تسجيل الإرجاع", "Log Return")}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditCheckout(c)}
                          className="px-2.5 py-1.5 rounded-lg bg-sand-100 dark:bg-white/10 text-teal-900 dark:text-gold-400"
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCheckout(c)}
                          className="px-2.5 py-1.5 rounded-lg bg-bad/10 text-bad"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>

                    {/* تفاصيل المستلم والمسلّم والتوقيت */}
                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs font-body bg-sand-50 dark:bg-white/5 rounded-xl p-3">
                      <div>
                        <span className="opacity-55 block text-[10px]">{t("استلمها (الشخص):", "Received by:")}</span>
                        <b className="text-teal-950 dark:text-sand-50">👤 {c.receivedByName || "—"}</b>
                      </div>
                      <div>
                        <span className="opacity-55 block text-[10px]">{t("سلّمها من المخزن:", "Delivered by:")}</span>
                        <b className="text-teal-950 dark:text-sand-50">🛡️ {c.deliveredByName || "—"}</b>
                      </div>
                      <div>
                        <span className="opacity-55 block text-[10px]">{t("وقت وتاريخ الاستلام:", "Checkout time:")}</span>
                        <b dir="ltr" className="inline-block">{formatDateTimeDisplay(c.checkoutAt, lang)}</b>
                      </div>
                      <div>
                        <span className="opacity-55 block text-[10px]">{t("وقت وتاريخ الإرجاع:", "Return time:")}</span>
                        <b dir="ltr" className="inline-block">
                          {isReturned ? formatDateTimeDisplay(c.returnedAt, lang) : t("لسه مرجعتش", "Not returned yet")}
                        </b>
                      </div>
                    </div>

                    {/* قائمة الأدوات المستلمة */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold opacity-65">{t("الأدوات التي تم استلامها:", "Items taken:")}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(c.items || []).map((it, idx) => {
                          const ri = isReturned ? (c.returnedItems || []).find((x) => x.itemId === it.itemId) : null;
                          const miss = ri ? Number(ri.missingQty || 0) : 0;
                          return (
                            <span
                              key={`${c.id}_it_${idx}`}
                              className={`border px-2.5 py-1 rounded-full text-xs font-bold ${
                                miss > 0
                                  ? "bg-bad/10 border-bad/40 text-bad"
                                  : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
                              }`}
                            >
                              📦 {it.name} <span className={miss > 0 ? "" : "text-gold-600 dark:text-gold-400"}>× {it.qty}</span>
                              {miss > 0 && (
                                <span className="mr-1.5 text-[10px]">
                                  ({t(`رجع ${ri.returnedQty} · ناقص ${miss}`, `ret ${ri.returnedQty} · miss ${miss}`)})
                                </span>
                              )}
                            </span>
                          );
                        })}
                        {c.extraItemsNote && (
                          <span className="bg-sand-100 dark:bg-white/10 px-2.5 py-1 rounded-full text-xs">
                            ➕ {c.extraItemsNote}
                          </span>
                        )}
                      </div>
                    </div>

                    {c.checkoutNotes && (
                      <p className="text-xs font-body opacity-75">📝 <b>{t("ملاحظات التسليم:", "Checkout notes:")}</b> {c.checkoutNotes}</p>
                    )}

                    {isReturned && (
                      <div className={`rounded-xl p-3 text-xs font-body space-y-1 ${
                        c.returnStatus === "complete" ? "bg-good/10 text-good" : "bg-bad/10 text-bad"
                      }`}>
                        <p>
                          <b>{t("المستلم للمرتجع في المخزن:", "Returned to:")}</b> {c.returnedToName || "—"}
                        </p>
                        {c.missingDetails && (
                          <p>
                            <b>{c.returnStatus === "complete" ? t("ملاحظات الإرجاع:", "Return notes:") : t("المفقودات / التالف:", "Missing / Damaged:")}</b>{" "}
                            {c.missingDetails}
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== MODAL: إدارة التصنيفات ==================== */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowCatModal(false)}>
          <div className="card max-w-md w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-ink/10 dark:border-white/10 pb-2">
              <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
                🏷️ {t("تصنيفات المخزن", "Warehouse Categories")}
              </h3>
              <button type="button" onClick={() => setShowCatModal(false)} className="text-lg">✕</button>
            </div>

            <div className="flex gap-2">
              <input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomCategory(newCatName, false);
                  }
                }}
                placeholder={t("اكتب اسم تصنيف جديد (مثال: مستلزمات مطبخ...)", "New category name...")}
                className="field-input text-xs flex-1"
              />
              <button
                type="button"
                disabled={addingCat || !newCatName.trim()}
                onClick={() => addCustomCategory(newCatName, false)}
                className="bg-teal-900 text-sand-50 px-3.5 py-2 rounded-xl text-xs font-bold disabled:opacity-40"
              >
                + {t("إضافة", "Add")}
              </button>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-bold opacity-55">{t("التصنيفات الأساسية:", "Default categories:")}</p>
              <div className="flex flex-wrap gap-1.5">
                {baseCategoriesForActive.map((c) => (
                  <span key={c.id} className="bg-sand-100 dark:bg-white/10 px-2.5 py-1 rounded-full text-xs font-semibold">
                    {lang === "ar" ? c.ar : c.en}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-ink/10 dark:border-white/10">
              <p className="text-[11px] font-bold opacity-55">{t(`التصنيفات اللي أضفتها (${customCategories.length}):`, `Custom categories (${customCategories.length}):`)}</p>
              {customCategories.length === 0 ? (
                <p className="text-xs opacity-45">{t("لسه ما أضفتش تصنيفات إضافية.", "No custom categories yet.")}</p>
              ) : (
                <ul className="space-y-1.5">
                  {allCategories.filter((c) => c.isCustom).map((c) => (
                    <li key={c.id} className="flex items-center justify-between bg-gold-500/10 border border-gold-500/30 rounded-xl px-3 py-2 text-xs font-bold">
                      <span>🏷️ {c.ar}</span>
                      <button type="button" onClick={() => removeCustomCategory(c)} className="text-bad text-[11px]">
                        {t("حذف", "Delete")}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: إضافة / تعديل أداة ==================== */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <form onSubmit={saveItem} className="card max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              {editing ? t("تعديل أداة", "Edit Item") : t("إضافة أداة جديدة للمخزن", "Add Warehouse Item")}
            </h3>
            <div>
              <label className="field-label">{t("اسم الأداة", "Item Name")}</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder={t("مثال: كرات قدم مقاس 5", "e.g., Football Size 5")} className="field-input" />
            </div>
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="field-label">{t("التصنيف", "Category")}</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="field-input text-xs">
                    {allCategories.map((c) => <option key={c.id} value={c.id}>{lang === "ar" ? c.ar : c.en}</option>)}
                  </select>
                </div>
                <div>
                  <label className="field-label">{t("الفريق / المخزن", "Team / Location")}</label>
                  <select value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })} className="field-input text-xs">
                    <option value="">{t("المخزن العام", "Central")}</option>
                    {mergedTeams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
                  </select>
                </div>
              </div>
              {/* إضافة تصنيف جديد فوراً من نفس الخانة */}
              <div className="flex gap-1.5">
                <input
                  value={inlineCatName}
                  onChange={(e) => setInlineCatName(e.target.value)}
                  placeholder={t("أو اكتب تصنيف جديد لإضافته هنا...", "Or type a new category...")}
                  className="field-input text-xs py-1.5 flex-1"
                />
                <button
                  type="button"
                  disabled={addingCat || !inlineCatName.trim()}
                  onClick={() => addCustomCategory(inlineCatName, true)}
                  className="bg-gold-500 text-teal-950 px-3 py-1.5 rounded-xl text-xs font-bold disabled:opacity-40 whitespace-nowrap"
                >
                  + {t("تصنيف", "Add")}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">{t("إجمالي الكمية", "Total Qty")}</label>
                <input type="number" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="field-input" required />
              </div>
              <div>
                <label className="field-label">{t("المتوفر حالياً", "Available Qty")}</label>
                <input type="number" min="0" value={form.availableQty} onChange={(e) => setForm({ ...form, availableQty: e.target.value })} className="field-input" required />
              </div>
            </div>
            <div>
              <label className="field-label">{t("ملاحظات", "Notes")}</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="field-input resize-none" placeholder={t("الحالة، العهدة، مكان الحفظ...", "Condition, custody, shelf...")} />
            </div>
            <div className="flex gap-2">
              <button className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-body font-bold text-sm">{t("حفظ", "Save")}</button>
              <button type="button" onClick={() => setShowForm(false)} className="px-4 border border-ink/15 dark:border-white/15 rounded-xl font-body text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: تسجيل تسليم أدوات لحدث ==================== */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setShowCheckoutModal(false)}>
          <form onSubmit={saveCheckout} className="card max-w-lg w-full p-5 sm:p-6 max-h-[92vh] overflow-y-auto space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-ink/10 dark:border-white/10 pb-2">
              <h3 className="font-display font-bold text-base text-teal-950 dark:text-gold-400">
                {editingCheckout ? t("✏️ تعديل سجل التسليم", "Edit Checkout") : t("📋 تسجيل تسليم أدوات لحدث", "New Event Equipment Checkout")}
              </h3>
              <button type="button" onClick={() => setShowCheckoutModal(false)} className="text-lg">✕</button>
            </div>

            {meetings.length > 0 && (
              <div>
                <label className="field-label">{t("اختار من الأحداث / اللقاءات المسجلة (اختياري)", "Pick an existing event (optional)")}</label>
                <select
                  value={checkoutForm.meetingId}
                  onChange={(e) => {
                    const id = e.target.value;
                    const m = meetings.find((x) => x.id === id);
                    setCheckoutForm((prev) => ({
                      ...prev,
                      meetingId: id,
                      eventTitle: m?.title || prev.eventTitle,
                      teamId: m?.teamId || prev.teamId,
                    }));
                  }}
                  className="field-input text-xs"
                >
                  <option value="">{t("— أو اكتب اسم الحدث بالأسفل —", "— Or type event name below —")}</option>
                  {meetings.slice(0, 40).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.type === "event" ? "🎉 " : "📅 "}{m.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="field-label">{t("اسم الحدث / اللقاء *", "Event Name *")}</label>
                <input
                  required
                  value={checkoutForm.eventTitle}
                  onChange={(e) => setCheckoutForm((p) => ({ ...p, eventTitle: e.target.value }))}
                  placeholder={t("مثال: يوم رياضي ديرمواس", "e.g., Sports Day")}
                  className="field-input text-xs"
                />
              </div>
              <div>
                <label className="field-label">{t("الفريق", "Team")}</label>
                <select
                  value={checkoutForm.teamId}
                  onChange={(e) => setCheckoutForm((p) => ({ ...p, teamId: e.target.value }))}
                  className="field-input text-xs"
                >
                  <option value="">{t("كل الفرق / عام", "General")}</option>
                  {mergedTeams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="field-label">{t("مين اللي استلم الأدوات؟ *", "Received by *")}</label>
                <input
                  required
                  value={checkoutForm.receivedByName}
                  onChange={(e) => setCheckoutForm((p) => ({ ...p, receivedByName: e.target.value }))}
                  placeholder={t("اسم المستلم...", "Receiver's name...")}
                  className="field-input text-xs"
                />
              </div>
              <div>
                <label className="field-label">{t("مين اللي سلّمها من المخزن؟ *", "Delivered by *")}</label>
                <input
                  required
                  value={checkoutForm.deliveredByName}
                  onChange={(e) => setCheckoutForm((p) => ({ ...p, deliveredByName: e.target.value }))}
                  placeholder={t("اسم مسؤول المخزن...", "Warehouse admin name...")}
                  className="field-input text-xs"
                />
              </div>
            </div>

            <div>
              <label className="field-label">{t("تاريخ ووقت الاستلام *", "Checkout Date & Time *")}</label>
              <input
                type="datetime-local"
                required
                value={checkoutForm.checkoutAt}
                onChange={(e) => setCheckoutForm((p) => ({ ...p, checkoutAt: e.target.value }))}
                className="field-input text-xs"
              />
            </div>

            {/* اختيار الأدوات من المخزن */}
            <div className="space-y-2">
              <label className="field-label">{t("اختار الأدوات اللي أخدوها والكمية:", "Select items & quantities:")}</label>
              {items.length === 0 ? (
                <p className="text-xs opacity-50">{t("لا توجد أدوات مسجلة بعد — اكتبها في الخانة بالأسفل.", "No inventory items yet — list them below.")}</p>
              ) : (
                <div className="max-h-44 overflow-y-auto border border-ink/10 dark:border-white/10 rounded-xl divide-y divide-ink/5 dark:divide-white/10">
                  {items.map((it) => {
                    const checked = !!checkoutForm.selectedItems[it.id];
                    return (
                      <div key={it.id} className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${checked ? "bg-gold-500/15" : ""}`}>
                        <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCheckoutItem(it)}
                            className="accent-teal-900 w-4 h-4 shrink-0"
                          />
                          <span className="truncate font-semibold">
                            {it.section === "kitchen" ? "🍳 " : "📦 "}{it.name} <span className="opacity-55 font-normal">({t("متاح", "avail")}: {it.availableQty ?? it.quantity})</span>
                          </span>
                        </label>
                        {checked && (
                          <input
                            type="number"
                            min="1"
                            value={checkoutForm.selectedItems[it.id]}
                            onChange={(e) => setCheckoutItemQty(it.id, e.target.value)}
                            className="field-input w-16 py-0.5 px-2 text-xs text-center font-bold"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="field-label">{t("أدوات إضافية غير مسجلة في المخزن (اختياري)", "Extra unlisted items (optional)")}</label>
              <input
                value={checkoutForm.extraItemsNote}
                onChange={(e) => setCheckoutForm((p) => ({ ...p, extraItemsNote: e.target.value }))}
                placeholder={t("مثال: 2 شنطة إسعافات، منفاخ إضافي...", "e.g., extra pump, bag...")}
                className="field-input text-xs"
              />
            </div>

            <div>
              <label className="field-label">{t("ملاحظات وقت التسليم (اختياري)", "Checkout notes (optional)")}</label>
              <textarea
                rows={2}
                value={checkoutForm.checkoutNotes}
                onChange={(e) => setCheckoutForm((p) => ({ ...p, checkoutNotes: e.target.value }))}
                placeholder={t("حالة الأدوات وقت خروجها...", "Condition on pickup...")}
                className="field-input text-xs resize-none"
              />
            </div>

            {!editingCheckout && (
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer bg-sand-50 dark:bg-white/5 p-2.5 rounded-xl">
                <input
                  type="checkbox"
                  checked={checkoutForm.deductStock}
                  onChange={(e) => setCheckoutForm((p) => ({ ...p, deductStock: e.target.checked }))}
                  className="accent-teal-900 w-4 h-4"
                />
                {t("خصم الكميات تلقائياً من «المتوفر» في المخزن (وترجع عند تسجيل الإرجاع)", "Auto-deduct from available stock")}
              </label>
            )}

            <div className="flex gap-2 pt-1">
              <button disabled={savingCheckout} className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl text-sm font-bold disabled:opacity-50">
                {savingCheckout ? "..." : t("حفظ التسليم", "Save Checkout")}
              </button>
              <button type="button" onClick={() => setShowCheckoutModal(false)} className="px-4 border border-ink/15 dark:border-white/15 rounded-xl text-sm font-bold">
                {t("إلغاء", "Cancel")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: تسجيل إرجاع الأدوات ==================== */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onClick={() => setReturnTarget(null)}>
          <form onSubmit={saveReturn} className="card max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-ink/10 dark:border-white/10 pb-2">
              <h3 className="font-display font-bold text-base text-teal-950 dark:text-gold-400">
                ↩️ {t(`تسجيل إرجاع أدوات: ${returnTarget.eventTitle}`, `Log Return: ${returnTarget.eventTitle}`)}
              </h3>
              <button type="button" onClick={() => setReturnTarget(null)} className="text-lg">✕</button>
            </div>

            <div className="text-xs font-body bg-sand-50 dark:bg-white/5 p-2.5 rounded-xl">
              <p><b>{t("خرجت الساعة:", "Checked out:")}</b> <span dir="ltr">{formatDateTimeDisplay(returnTarget.checkoutAt, lang)}</span></p>
              <p><b>{t("المستلم:", "Received by:")}</b> {returnTarget.receivedByName}</p>
            </div>

            <div>
              <label className="field-label">{t("تاريخ ووقت الإرجاع *", "Return Date & Time *")}</label>
              <input
                type="datetime-local"
                required
                value={returnForm.returnedAt}
                onChange={(e) => setReturnForm((p) => ({ ...p, returnedAt: e.target.value }))}
                className="field-input text-xs"
              />
              {returnTimingPreview && (
                <p className={`text-[11px] font-bold mt-1 ${returnTimingPreview.sameDay ? "text-good" : "text-teal-900 dark:text-gold-400"}`}>
                  {returnTimingPreview.sameDay
                    ? t(`✅ رجعت في نفس اليوم (المدة: ${returnTimingPreview.durationLabel})`, `✅ Same day (${returnTimingPreview.durationLabelEn})`)
                    : t(`📅 رجعت بعد ${returnTimingPreview.diffDays} يوم (المدة: ${returnTimingPreview.durationLabel})`, `📅 After ${returnTimingPreview.diffDays} day(s) (${returnTimingPreview.durationLabelEn})`)}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="field-label">{t("حالة الأدوات عند الإرجاع:", "Return Condition:")}</label>
              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
                {[
                  ["complete", t("✅ كاملة", "✅ Complete"), "bg-good text-white border-good"],
                  ["missing", t("⚠️ مفقودات", "⚠️ Missing"), "bg-bad text-white border-bad"],
                  ["damaged", t("🔧 تلف", "🔧 Damaged"), "bg-gold-500 text-teal-950 border-gold-600"],
                ].map(([val, label, activeCls]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setReturnForm((p) => ({ ...p, returnStatus: val }))}
                    className={`py-2 px-1.5 rounded-xl border ${returnForm.returnStatus === val ? activeCls : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="field-label">{t("مين اللي استلمها في المخزن؟ *", "Returned to (Warehouse Admin) *")}</label>
              <input
                required
                value={returnForm.returnedToName}
                onChange={(e) => setReturnForm((p) => ({ ...p, returnedToName: e.target.value }))}
                className="field-input text-xs"
              />
            </div>

            {/* تحديد كمية السليم والمفقود لكل أداة حتى تسمّع تلقائياً في المخزن */}
            {(returnForm.returnStatus === "missing" || returnForm.returnStatus === "damaged") && (returnTarget.items || []).length > 0 && (
              <div className="space-y-2">
                <label className="field-label">
                  {t("حدد اللي رجع سليم من كل أداة (الباقي هيتخصم كمفقود من المخزن تلقائياً):", "Enter healthy returned qty per item:")}
                </label>
                <div className="border border-bad/30 bg-bad/5 rounded-xl divide-y divide-bad/15 max-h-44 overflow-y-auto">
                  {(returnTarget.items || []).map((ci) => {
                    const taken = Number(ci.qty || 0);
                    const retQty = Math.max(0, Math.min(taken, Number(returnForm.returnedQtys?.[ci.itemId] ?? taken)));
                    const missQty = Math.max(0, taken - retQty);
                    return (
                      <div key={ci.itemId} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold truncate">{ci.name}</p>
                          <p className="text-[10px] opacity-70">
                            {t(`خرج: ${taken}`, `Out: ${taken}`)}
                            {missQty > 0 ? (
                              <span className="text-bad font-bold"> · {t(`مفقود/ناقص: ${missQty}`, `Missing: ${missQty}`)}</span>
                            ) : (
                              <span className="text-good font-bold"> · {t("رجع كامل", "All back")}</span>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] opacity-65">{t("رجع سليم:", "Back:")}</span>
                          <input
                            type="number"
                            min="0"
                            max={taken}
                            value={retQty}
                            onChange={(e) =>
                              setReturnForm((p) => ({
                                ...p,
                                returnedQtys: {
                                  ...p.returnedQtys,
                                  [ci.itemId]: Math.max(0, Math.min(taken, Number(e.target.value || 0))),
                                },
                              }))
                            }
                            className="field-input w-16 py-1 px-2 text-xs text-center font-bold"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="field-label">
                {returnForm.returnStatus === "complete"
                  ? t("ملاحظات الإرجاع (اختياري)", "Return notes (optional)")
                  : t("تفاصيل إضافية للمفقودات أو التلف (اختياري لو حددت الأعداد فوق)", "Extra missing/damaged notes")}
              </label>
              <textarea
                rows={2}
                value={returnForm.missingDetails}
                onChange={(e) => setReturnForm((p) => ({ ...p, missingDetails: e.target.value }))}
                placeholder={returnForm.returnStatus === "complete" ? t("كل الأدوات سليمة...", "All items intact...") : t("مثال: ناقص 2 قمع وكورة...", "e.g., 2 cones missing...")}
                className="field-input text-xs resize-none"
              />
            </div>

            {(returnTarget.items || []).length > 0 && (
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer bg-sand-50 dark:bg-white/5 p-2.5 rounded-xl">
                <input
                  type="checkbox"
                  checked={returnForm.restoreStock}
                  onChange={(e) => setReturnForm((p) => ({ ...p, restoreStock: e.target.checked }))}
                  className="accent-teal-900 w-4 h-4"
                />
                {t("تحديث كمية المخزن تلقائياً (رجّع السليم للمتوفر واخصم المفقود من الإجمالي)", "Sync stock automatically (restore healthy, deduct missing from total)")}
              </label>
            )}

            <div className="flex gap-2">
              <button disabled={savingReturn} className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl text-sm font-bold disabled:opacity-50">
                {savingReturn ? "..." : t("حفظ الإرجاع", "Save Return")}
              </button>
              <button type="button" onClick={() => setReturnTarget(null)} className="px-4 border border-ink/15 dark:border-white/15 rounded-xl text-sm font-bold">
                {t("إلغاء", "Cancel")}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return body;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("المخزن — خدمة الرياضة بمصر", "Warehouse — Egypt Sports Coalition")} />
      <main className="max-w-6xl mx-auto px-4 py-6">{body}</main>
    </div>
  );
}

function WStat({ label, value, tone }) {
  const color = tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : tone === "gold" ? "text-gold-600 dark:text-gold-400" : "text-teal-900 dark:text-sand-50";
  return (
    <div className="card p-4 text-center">
      <p className={`font-display font-extrabold text-2xl ${color}`}>{value}</p>
      <p className="font-body text-ink/60 dark:text-sand-100/60 text-xs mt-1">{label}</p>
    </div>
  );
}
