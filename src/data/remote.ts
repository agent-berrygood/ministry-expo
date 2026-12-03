// 관리자 페이지(Firestore) 내용을 저장소 데이터 위에 덮는다 (PRD 4.11).
import { fetchImage } from "../firebase/client";
import type { Booth, BoothEditable, ClergyOverride, ExpoData, FigureImage, RemoteContent } from "./types";

const TEXT_KEYS = ["tagline", "description", "audience", "schedule", "video", "joinUrl", "leaderName", "leaderPhoto"] as const;

/** 저장소 값 + Firestore 값. Firestore에 있는 필드는 빈 문자열이어도 덮어쓴다 */
export function boothEditable(b: Booth, over: Partial<BoothEditable> | undefined): BoothEditable {
  const out: BoothEditable = {
    tagline: b.tagline,
    description: b.description,
    audience: b.audience,
    schedule: b.schedule,
    video: b.video,
    joinUrl: b.joinUrl,
    leaderName: b.leaderName ?? "",
    leaderPhoto: b.leaderPhoto ?? "",
    photos: [...(b.photos ?? [])],
  };
  if (!over) return out;
  for (const k of TEXT_KEYS) if (typeof over[k] === "string") out[k] = over[k];
  if (Array.isArray(over.photos)) out.photos = over.photos.filter((p) => typeof p === "string");
  return out;
}

/** "고나현 목사" → {name: "고나현", title: "목사"} */
export function splitCaption(caption: string): { name: string; title: string } {
  const parts = caption.trim().split(/\s+/);
  if (parts.length < 2) return { name: parts[0] ?? "", title: "" };
  return { name: parts.slice(0, -1).join(" "), title: parts[parts.length - 1] };
}

/** 저장소 사진 기준의 교역자 자리 값 (관리자 페이지 초기값) */
export function clergyDefault(data: ExpoData, spot: string): ClergyOverride {
  const img = spot === "entrance" ? data.figures.entrance : data.figures.clergy[spot];
  return { ...splitCaption(img?.caption ?? ""), photo: "", hidden: false };
}

async function figureFrom(ref: string, caption: string): Promise<FigureImage | null> {
  if (!ref.startsWith("img:")) return null;
  const img = await fetchImage(ref.slice(4)).catch(() => null);
  return img ? { src: img.data, aspect: +(img.w / img.h).toFixed(4), caption } : null;
}

/** data를 그 자리에서 고친다. 사진 비율이 필요해서 인물 사진은 미리 받아 둔다 */
export async function applyRemote(data: ExpoData, remote: RemoteContent | null): Promise<void> {
  if (!remote) return;
  if (typeof remote.site?.joinUrl === "string") data.joinUrl = remote.site.joinUrl;
  const jobs: Promise<void>[] = [];

  for (const b of data.booths) {
    const over = remote.booths?.[b.id];
    if (!over) continue;
    // 부장님 얼굴사진은 부스 패널에만 보인다. 3D 데스크 뒤에는 실루엣이 그대로 선다 (PRD 4.11)
    Object.assign(b, boothEditable(b, over));
  }

  for (const [spot, over] of Object.entries(remote.clergy ?? {})) {
    const cur = spot === "entrance" ? data.figures.entrance : data.figures.clergy[spot];
    const set = (f: FigureImage | null) => {
      if (spot === "entrance") data.figures.entrance = f;
      else if (f) data.figures.clergy[spot] = f;
      else delete data.figures.clergy[spot];
    };
    if (over.hidden) {
      set(null);
      continue;
    }
    const caption = [over.name, over.title].filter(Boolean).join(" ") || cur?.caption || "";
    if (over.photo) jobs.push(
        figureFrom(over.photo, caption).then((f) => {
          if (f) set(f);
        }),
      );
    else if (cur) set({ ...cur, caption });
  }

  await Promise.all(jobs);
}

/** 화면에 쓸 사진 주소 (저장소 경로 또는 data URL) */
export function figureUrl(f: FigureImage): string {
  return f.src.startsWith("data:") ? f.src : `${import.meta.env.BASE_URL}${f.src}`;
}

/** 구글 폼 "미리 채워진 링크"에서 부서 질문에 넣어 둔 자리 표시 글자 */
export const JOIN_PLACEHOLDER = "부서명";

/**
 * 통합 지원 링크를 이 부서용으로 바꾼다. 링크 안에 "부서명"이 있으면 부서 이름으로 바꿔
 * 지원서의 부서 칸이 미리 채워지게 한다 (구글 폼 미리 채워진 링크). 없으면 그대로 쓴다.
 */
export function joinLinkFor(url: string | undefined, boothName: string): string {
  if (!url) return "";
  const encoded = encodeURIComponent(JOIN_PLACEHOLDER);
  if (url.includes(encoded)) return url.split(encoded).join(encodeURIComponent(boothName));
  if (url.includes(JOIN_PLACEHOLDER)) return url.split(JOIN_PLACEHOLDER).join(encodeURIComponent(boothName));
  return url;
}
