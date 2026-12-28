import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "./firebase";

const MAX_INLINE_DOC_BYTES = 650 * 1024; // ~650KB (يبقى بأمان تحت حد 1MB لكل مستند في Firestore)

/**
 * ضغط الصورة إلى حجم مناسب للعرض والتحميل داخل Firestore عند عدم تفعيل Firebase Storage
 */
function compressImageFile(file, maxDim = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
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
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        canvas.toBlob(
          (blob) => resolve({ blob, dataUrl }),
          "image/jpeg",
          quality
        );
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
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
  const isImage = (file.type || "").startsWith("image/");
  const safeName = file.name || "file";

  if (isImage) {
    const { blob, dataUrl } = await compressImageFile(file, 900, 0.72);
    try {
      const storageRef = ref(storage, storagePath);
      await uploadBytes(storageRef, blob, { contentType: "image/jpeg" });
      const url = await getDownloadURL(storageRef);
      return { url, fileName: safeName, isImage: true, mode: "storage" };
    } catch {
      return { url: dataUrl, fileName: safeName, isImage: true, mode: "inline" };
    }
  }

  // ملف مستند (PDF / Word / Excel / ...)
  try {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, file);
    const url = await getDownloadURL(storageRef);
    return { url, fileName: safeName, isImage: false, mode: "storage" };
  } catch {
    if (file.size <= MAX_INLINE_DOC_BYTES) {
      const dataUrl = await readAsDataUrl(file);
      return { url: dataUrl, fileName: safeName, isImage: false, mode: "inline" };
    }
    throw new Error(
      "حجم الملف أكبر من 650KB وخطة Firebase المجانية لا تحتوي على Storage. ارفع الملف على Google Drive وضع رابطه في خانة (رابط خارجي) بالأسفل."
    );
  }
}

export function detectFileType(fileName = "", mimeType = "") {
  const mime = (mimeType || "").toLowerCase();
  const name = (fileName || "").toLowerCase();
  if (mime.startsWith("image/") || name.match(/\.(png|jpe?g|webp|gif)$/)) return "image";
  if (mime.includes("pdf") || name.endsWith(".pdf")) return "pdf";
  if (name.match(/\.(xls|xlsx|csv)$/)) return "excel";
  if (name.match(/\.(doc|docx)$/)) return "word";
  return "file";
}
