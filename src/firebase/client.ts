// Firebase 연결. 공개 페이지가 Firebase 코드를 처음부터 받지 않도록 필요할 때 불러온다.
import type { FirebaseApp } from "firebase/app";
import type { Firestore } from "firebase/firestore/lite";
import type { RemoteContent, StoredImage } from "../data/types";
import { FIREBASE_CONFIG } from "./config";

/** 개발 전용: `npm run dev:emu`로 켜면 이 컴퓨터의 Firebase 에뮬레이터에 붙는다 (실제 프로젝트를 건드리지 않음) */
export const useEmulator = import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATOR === "1";
const config = useEmulator ? { apiKey: "demo-key", authDomain: "localhost", projectId: "demo-ministry-expo" } : FIREBASE_CONFIG;

export const firebaseReady = Boolean(config.projectId && config.apiKey);

let appPromise: Promise<FirebaseApp> | null = null;
let dbPromise: Promise<Firestore> | null = null;

export function getApp(): Promise<FirebaseApp> {
  if (!firebaseReady) return Promise.reject(new Error("Firebase 설정이 비어 있습니다 (src/firebase/config.ts)"));
  appPromise ??= import("firebase/app").then(({ initializeApp }) => initializeApp(config));
  return appPromise;
}

export function getDb(): Promise<Firestore> {
  dbPromise ??= Promise.all([getApp(), import("firebase/firestore/lite")]).then(([app, fs]) => {
    const db = fs.getFirestore(app);
    if (useEmulator) fs.connectFirestoreEmulator(db, location.hostname, 8080);
    return db;
  });
  return dbPromise;
}

export const CONTENT_PATH = ["site", "content"] as const;
export const IMAGES = "images";

export async function fetchContent(): Promise<RemoteContent | null> {
  const [db, fs] = await Promise.all([getDb(), import("firebase/firestore/lite")]);
  const snap = await fs.getDoc(fs.doc(db, ...CONTENT_PATH));
  return snap.exists() ? (snap.data() as RemoteContent) : null;
}

export async function fetchImage(id: string): Promise<StoredImage | null> {
  const [db, fs] = await Promise.all([getDb(), import("firebase/firestore/lite")]);
  const snap = await fs.getDoc(fs.doc(db, IMAGES, id));
  return snap.exists() ? (snap.data() as StoredImage) : null;
}
