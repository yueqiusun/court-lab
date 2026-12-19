/**
 * Compresses an uploaded image file on the client into a WebP (fallback JPEG) Base64 Data URL
 * strictly under 350 KB so up to 2 images per Firestore document always stay safely under 1 MB.
 */
const MAX_DATA_URL_CHARS = 360_000;
const MAX_DIMENSION = 1280;

export async function compressImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择图片文件（JPG / PNG / WebP / HEIC）');
  }

  const bitmap = await loadImage(file);
  try {
    let width = bitmap.width;
    let height = bitmap.height;
    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器不支持 Canvas 图片压缩');

    let scale = 1;
    let quality = 0.82;

    for (let attempt = 0; attempt < 7; attempt++) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      let dataUrl = canvas.toDataURL('image/webp', quality);
      if (!dataUrl.startsWith('data:image/webp;base64,')) {
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }

      if (dataUrl.length <= MAX_DATA_URL_CHARS) {
        return dataUrl;
      }

      if (quality > 0.45) {
        quality -= 0.14;
      } else {
        scale *= 0.78;
      }
    }

    throw new Error('图片体积过大，请换一张分辨率更低的截图');
  } finally {
    if ('close' in bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}

function loadImage(file: File): Promise<HTMLImageElement | ImageBitmap> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).catch(() => loadViaHtmlImage(file));
  }
  return loadViaHtmlImage(file);
}

function loadViaHtmlImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('无法读取该图片，请确认格式正确'));
    };
    img.src = objectUrl;
  });
}
