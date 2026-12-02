import type { ExpoData, RemoteContent } from "../data/types";
import type { Toast } from "../ui/toast";

/** 탭들이 함께 쓰는 상태. seed는 저장소 데이터, remote는 Firestore 내용(저장할 때마다 갱신) */
export interface AdminCtx {
  seed: ExpoData;
  remote: RemoteContent;
  toast: Toast;
}

/** 탭 공통: 저장 안 한 변경이 있는지 */
export interface AdminTab {
  readonly el: HTMLElement;
  dirty(): boolean;
}

export const MAX_PHOTOS = 12;
