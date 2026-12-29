import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "./firebase";

const MAX_INLINE_DOC_BYTES = 650 * 1024; // ~650KB (يبقى بأمان تحت حد 1MB لكل مستند في Firestore)

/**
 * تحويل ArrayBuffer إلى base64 بأمان (بدون FileReader — يعمل على الآيفون وكل المتصفحات)
 */
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(""));
}

/**
 * قراءة أي ملف كـ data URL بدون الاعتماد الحصري على FileReader
 * (يحل مشكلة الآيفون: Can't find variable: FileReader)
 */
export async function readFileAsDataUrl(file) {
  const mime = file.type || "application/octet-stream";

  // 1) الطريقة الأسرع والأكثر توافقاً على iOS / Android / Desktop
  if (typeof file.arrayBuffer === "function") {
    try {
      const buf = await file.arrayBuffer();
      return `data:${mime};base64,${arrayBufferToBase64(buf)}`;
    } catch {
      // نكمل للطريقة البديلة بالأسفل
    }
  }

  // 2) بديل عبر FileReader لو كان متاحاً في المتصفح فقط
  const FR = typeof globalThis !== "undefined" ? globalThis.FileReader : undefined;
  if (typeof FR === "function") {
    return new Promise((resolve, reject) => {
      const reader = new FR();
      reader.onerror = () => reject(reader.error || new Error("تعذر قراءة الملف"));
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
  }

  throw new Error("المتصفح الحالي لا يدعم قراءة الملفات. افتح التطبيق من Safari أو Chrome وجرب تاني.");
}

/**
 * تحميل صورة من File داخل عنصر <img> باستخدام createObjectURL (بدون FileReader وأخف على ذاكرة الآيفون)
 */
export async function loadImageFromFile(file) {
  const hasObjectUrl = typeof URL !== "undefined" && typeof URL.createObjectURL === "function";
  if (hasObjectUrl) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("تعذر تحميل الصورة"));
        el.src = objectUrl;
      });
      return { img, cleanup: () => URL.revokeObjectURL(objectUrl) };
    } catch {
      URL.revokeObjectURL(objectUrl);
      // نكمل للبديل عبر dataUrl
    }
  }

  const dataUrl = await readFileAsDataUrl(file);
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("تعذر تحميل الصورة"));
    el.src = dataUrl;
  });
  return { img, cleanup: () => {} };
}

/**
 * تصدير canvas كصورة JPEG (dataUrl مضغوط + blob اختياري عند توفر toBlob)
 */
export function canvasToJpeg(canvas, quality = 0.72, maxDataUrlLength = 750000) {
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  if (maxDataUrlLength && dataUrl.length > maxDataUrlLength && quality > 0.5) {
    dataUrl = canvas.toDataURL("image/jpeg", 0.52);
  }
  if (maxDataUrlLength && dataUrl.length > maxDataUrlLength && quality > 0.4) {
    dataUrl = canvas.toDataURL("image/jpeg", 0.4);
  }
  return new Promise((resolve) => {
    if (typeof canvas.toBlob === "function") {
      try {
        canvas.toBlob((blob) => resolve({ blob, dataUrl }), "image/jpeg", quality);
        return;
      } catch {
        // نكمل بالـ dataUrl فقط
      }
    }
    resolve({ blob: null, dataUrl });
  });
}

/**
 * ضغط الصورة إلى حجم مناسب للعرض والتحميل داخل Firestore عند عدم تفعيل Firebase Storage
 */
async function compressImageFile(file, maxDim = 900, quality = 0.72) {
  const { img, cleanup } = await loadImageFromFile(file);
  try {
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, width, height);
    return await canvasToJpeg(canvas, quality);
  } finally {
    cleanup();
  }
}

/**
 * رفع ذكي يعمل على الخطة المجانية (Spark) بدون Firebase Storage:
 * 1) يحاول الرفع إلى Firebase Storage أولاً.
 * 2) لو Storage غير مفعّل:
 *    - الصور -> تُضغط تلقائياً وتُحفظ مباشرة في Firestore.
 *    - الملفات (PDF/Word/Excel...) <= 650KB -> تُحفظ مباشرة وتُحمَّل بضغطة واحدة.
 *    - الملفات الأكبر -> يُظهر رسالة واضحة بإمكانية وضع رابط Google Drive مجاناً.
 */
export async function smartUploadFile(file, storagePath) {
  const isImage =
    (file.type || "").startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(file.name || "");
  const isVideo =
    (file.type || "").startsWith("video/") ||
    /\.(mp4|mov|webm|m4v|avi|mkv|3gp)$/i.test(file.name || "");
  const safeName = file.name || "file";

  if (isImage) {
    const { blob, dataUrl } = await compressImageFile(file, 900, 0.72);
    if (blob) {
      try {
        const storageRef = ref(storage, storagePath);
        await uploadBytes(storageRef, blob, { contentType: "image/jpeg" });
        const url = await getDownloadURL(storageRef);
        return { url, fileName: safeName, isImage: true, isVideo: false, mode: "storage" };
      } catch {
        return { url: dataUrl, fileName: safeName, isImage: true, isVideo: false, mode: "inline" };
      }
    }
    return { url: dataUrl, fileName: safeName, isImage: true, isVideo: false, mode: "inline" };
  }

  // ملف فيديو أو مستند (PDF / Word / Excel / MP4 / MOV / ...)
  try {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, file, file.type ? { contentType: file.type } : undefined);
    const url = await getDownloadURL(storageRef);
    return { url, fileName: safeName, isImage: false, isVideo, mode: "storage" };
  } catch {
    if (file.size <= MAX_INLINE_DOC_BYTES) {
      const dataUrl = await readFileAsDataUrl(file);
      return { url: dataUrl, fileName: safeName, isImage: false, isVideo, mode: "inline" };
    }
    if (isVideo) {
      throw new Error(
        `حجم الفيديو (${(file.size / (1024 * 1024)).toFixed(1)}MB) أكبر من الحد المجاني (650KB) لأن Firebase Storage غير مفعّل على الخطة المجانية. ارفعه على Google Drive أو YouTube (غير مدرج) وضع رابطه في خانة الرابط بالأسفل وهيتعرض جوه الألبوم مباشرة!`
      );
    }
    throw new Error(
      "حجم الملف أكبر من 650KB وخطة Firebase المجانية لا تحتوي على Storage. ارفع الملف على Google Drive وضع رابطه في خانة (رابط خارجي) بالأسفل."
    );
  }
}

export function detectFileType(fileName = "", mimeType = "") {
  const mime = (mimeType || "").toLowerCase();
  const name = (fileName || "").toLowerCase();
  if (mime.startsWith("image/") || name.match(/\.(png|jpe?g|webp|gif|heic|heif)$/)) return "image";
  if (mime.startsWith("video/") || name.match(/\.(mp4|mov|webm|m4v|avi|mkv|3gp)$/)) return "video";
  if (mime.includes("pdf") || name.endsWith(".pdf")) return "pdf";
  if (name.match(/\.(xls|xlsx|csv)$/)) return "excel";
  if (name.match(/\.(doc|docx)$/)) return "word";
  return "file";
}
