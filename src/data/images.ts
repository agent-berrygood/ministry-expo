// 사진 참조 문자열(PRD 6.3)을 화면에 쓸 주소로 바꾼다.
//   img:{id}   → Firestore images/{id} (썸네일은 images/{id}-t)
//   figures/…  → 저장소에 들어 있는 초기 사진
import { fetchImage, firebaseReady } from "../firebase/client";

const cache = new Map<string, Promise<string>>();

/** 관리자 페이지에서 아직 저장하지 않은 사진을 미리 보여 줄 때 쓴다 */
export const localImages = new Map<string, { full: string; thumb: string }>();

export function imageUrl(ref: string, thumb = false): Promise<string> {
  if (!ref) return Promise.resolve("");
  const local = localImages.get(ref);
  if (local) return Promise.resolve(thumb ? local.thumb : local.full);
  if (ref.startsWith("data:")) return Promise.resolve(ref);
  if (ref.startsWith("img:")) {
    if (!firebaseReady) return Promise.resolve("");
    const id = ref.slice(4) + (thumb ? "-t" : "");
    let p = cache.get(id);
    if (!p) {
      p = fetchImage(id)
        .then((img) => img?.data ?? "")
        .catch(() => "");
      cache.set(id, p);
    }
    return p;
  }
  return Promise.resolve(import.meta.env.BASE_URL + ref);
}

const observer =
  "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            observer?.unobserve(e.target);
            load(e.target as HTMLImageElement);
          }
        },
        { rootMargin: "200px" },
      )
    : null;

function load(img: HTMLImageElement): void {
  const ref = img.dataset.ref ?? "";
  void imageUrl(ref, img.dataset.thumb === "1").then((url) => {
    if (img.dataset.ref !== ref) return;
    if (url) img.src = url;
    else img.closest(".ph")?.classList.add("is-empty");
  });
}

/** 참조 문자열의 사진을 img에 건다. lazy면 화면에 보일 때 불러온다 */
export function setImage(img: HTMLImageElement, ref: string, opts: { thumb?: boolean; lazy?: boolean } = {}): HTMLImageElement {
  img.dataset.ref = ref;
  img.dataset.thumb = opts.thumb ? "1" : "0";
  img.decoding = "async";
  img.removeAttribute("src");
  if (opts.lazy && observer) observer.observe(img);
  else load(img);
  return img;
}
