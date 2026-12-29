import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "./firebase";
import { canvasToJpeg, loadImageFromFile } from "./fileUtils";

/**
 * ضغط الصورة الشخصية لتصبح بحجم مصغر (220x220) وخفيفة جداً (< 35KB)
 * بدون الاعتماد على FileReader ليعمل بسلاسة على الآيفون وكل المتصفحات
 */
export async function compressAvatar(file, maxSize = 220, quality = 0.72) {
  const { img, cleanup } = await loadImageFromFile(file);
  try {
    const canvas = document.createElement("canvas");
    const width = img.width;
    const height = img.height;

    // قص مربع مركزي (Square Crop) عشان الصورة تطلع مظبوطة في البروفايل
    const minSide = Math.min(width, height);
    const sx = (width - minSide) / 2;
    const sy = (height - minSide) / 2;

    canvas.width = maxSize;
    canvas.height = maxSize;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, maxSize, maxSize);

    return await canvasToJpeg(canvas, quality, 250000);
  } finally {
    cleanup();
  }
}

export async function uploadProfileAvatar(file, uid) {
  const { blob, dataUrl } = await compressAvatar(file, 220, 0.72);
  if (!blob) return dataUrl;
  try {
    const storageRef = ref(storage, `avatars/${uid}_${Date.now()}.jpg`);
    await uploadBytes(storageRef, blob, { contentType: "image/jpeg" });
    return await getDownloadURL(storageRef);
  } catch (err) {
    // في حالة عدم تفعيل Storage أو ضعف الشبكة، نستخدم النسخة المصغرة المضغوطة مباشرة
    console.warn("Storage upload fallback to compressed dataUrl:", err);
    return dataUrl;
  }
}
