// 관리자 페이지의 Firestore 쓰기 (PRD 6.2). 새 사진은 저장할 때 올리고, 빠진 사진은 저장 뒤에 지운다.
import { localImages } from "../data/images";
import type { RemoteContent } from "../data/types";
import { CONTENT_PATH, getDb, IMAGES } from "../firebase/client";
import type { ProcessedImage } from "./imageProcess";

const pending = new Map<string, ProcessedImage>();

/** 아직 올리지 않은 사진. 화면에서는 바로 미리 보이고, 저장할 때 img:{id}로 바뀐다 */
export function addPending(img: ProcessedImage): string {
  const ref = `new:${crypto.randomUUID()}`;
  pending.set(ref, img);
  localImages.set(ref, { full: img.full.data, thumb: img.thumb.data });
  return ref;
}

function newId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
}

/** refs 안의 new: 사진을 올리고, 바뀐 참조를 돌려준다 */
export async function uploadPending(refs: string[]): Promise<Map<string, string>> {
  const fs = await import("firebase/firestore/lite");
  const db = await getDb();
  const map = new Map<string, string>();
  for (const ref of refs) {
    const img = pending.get(ref);
    if (!img) continue;
    const id = newId();
    await fs.setDoc(fs.doc(db, IMAGES, id), img.full);
    await fs.setDoc(fs.doc(db, IMAGES, `${id}-t`), img.thumb);
    const saved = `img:${id}`;
    localImages.set(saved, { full: img.full.data, thumb: img.thumb.data });
    pending.delete(ref);
    map.set(ref, saved);
  }
  return map;
}

/** 더 이상 쓰지 않는 Firestore 사진을 지운다. 실패해도 내용 저장에는 영향이 없다 */
export async function deleteImages(refs: string[]): Promise<void> {
  const fs = await import("firebase/firestore/lite");
  const db = await getDb();
  for (const ref of refs) {
    if (!ref.startsWith("img:")) continue;
    const id = ref.slice(4);
    await Promise.all([fs.deleteDoc(fs.doc(db, IMAGES, id)), fs.deleteDoc(fs.doc(db, IMAGES, `${id}-t`))]).catch((err: unknown) =>
      console.warn("사진 지우기 실패", ref, err),
    );
  }
}

/** site/content에 합쳐 쓴다. 맵은 합쳐지고 배열은 통째로 바뀐다 */
export async function saveContent(patch: RemoteContent): Promise<void> {
  const fs = await import("firebase/firestore/lite");
  const db = await getDb();
  await fs.setDoc(fs.doc(db, ...CONTENT_PATH), { ...patch, updatedAt: fs.serverTimestamp() }, { merge: true });
}

/** 저장 과정을 한 번에: 새 사진 올리기 → 내용 저장 → 빠진 사진 지우기 */
export async function saveWithImages<T>(
  before: string[],
  after: string[],
  build: (swap: (ref: string) => string) => T,
  write: (value: T) => Promise<void>,
): Promise<T> {
  const map = await uploadPending(after);
  const swap = (ref: string) => map.get(ref) ?? ref;
  const value = build(swap);
  await write(value);
  const kept = new Set(after.map(swap));
  await deleteImages(before.filter((r) => !kept.has(r)));
  return value;
}

export function describeError(err: unknown): string {
  const code = (err as { code?: string }).code ?? "";
  if (code.includes("permission-denied")) return "권한이 없어요. 관리자로 등록된 계정인지 확인해 주세요.";
  if (code.includes("unavailable")) return "인터넷 연결을 확인해 주세요.";
  return (err as Error).message || "알 수 없는 오류";
}
