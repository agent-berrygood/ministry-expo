// 관리자 페이지 사진 처리 (PRD 5.3): 캔버스로 다시 그려 메타데이터를 지우고 줄여서 data URL로 만든다.
import type { StoredImage } from "../data/types";

export interface ProcessedImage {
  full: StoredImage;
  thumb: StoredImage;
}

/** Firestore 문서 한도(1 MiB) 안쪽으로 둔다 (data URL 글자 수) */
const MAX_CHARS = 700_000;
const SIZES = { photo: [1280, 480], portrait: [800, 320] } as const;
const QUALITIES = [0.82, 0.72, 0.62, 0.5];

let webpOk: boolean | null = null;
function supportsWebp(): boolean {
  if (webpOk === null) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    webpOk = c.toDataURL("image/webp").startsWith("data:image/webp");
  }
  return webpOk;
}

function encode(src: ImageBitmap, maxSide: number): StoredImage {
  let scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const type = supportsWebp() ? "image/webp" : "image/jpeg";
  for (let attempt = 0; attempt < 4; attempt++) {
    const w = Math.max(1, Math.round(src.width * scale));
    const h = Math.max(1, Math.round(src.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    if (type === "image/jpeg") {
      // JPEG는 투명을 못 담으므로 흰 바탕을 깐다
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, 0, 0, w, h);
    for (const q of QUALITIES) {
      const data = canvas.toDataURL(type, q);
      if (data.length <= MAX_CHARS) return { data, w, h };
    }
    scale *= 0.75;
  }
  throw new Error("사진이 너무 커서 줄이지 못했어요");
}

export async function processImage(file: File, kind: "photo" | "portrait"): Promise<ProcessedImage> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`"${file.name}"은(는) 열 수 없는 형식이에요. JPG나 PNG로 바꿔서 올려 주세요 (아이폰 HEIC 등).`);
  }
  try {
    const [full, thumb] = SIZES[kind];
    return { full: encode(bmp, full), thumb: encode(bmp, thumb) };
  } finally {
    bmp.close();
  }
}
