import { collection, onSnapshot } from "firebase/firestore";
import { db } from "./firebase";

let cachedMap = {};
let listeners = new Set();
let unsub = null;

/**
 * اشتراك مشترك واحد فقط لكل التطبيق لجلب الأسماء والصور والفرق من publicMembers
 * (آمن 100% — بدون أي بيانات خاصة مثل التليفون أو الإيميل أو السن)
 */
export function subscribePublicMembers(cb) {
  listeners.add(cb);
  cb(cachedMap);
  if (!unsub) {
    unsub = onSnapshot(
      collection(db, "publicMembers"),
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => {
          map[d.id] = { userId: d.id, ...d.data() };
        });
        cachedMap = map;
        listeners.forEach((fn) => fn(cachedMap));
      },
      () => {}
    );
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && unsub) {
      unsub();
      unsub = null;
    }
  };
}

export function getCachedPublicMembers() {
  return cachedMap;
}
