// 관리자 페이지 (PRD 5장): 구글 로그인 → admins/{uid} 확인 → 부서·사역자·첫 화면 탭
import "../styles/tokens.css";
import "../styles/admin.css";
import type { User } from "firebase/auth";
import { loadExpoData } from "../data/load";
import { fetchContent, firebaseReady, getApp, getDb, useEmulator } from "../firebase/client";
import { h } from "../ui/dom";
import { Toast } from "../ui/toast";
import { BoothTab } from "./boothTab";
import { ClergyTab } from "./clergyTab";
import type { AdminCtx, AdminTab } from "./context";

const root = document.getElementById("admin")!;
const toast = new Toast(document.body);
let tabs: AdminTab[] = [];

window.addEventListener("beforeunload", (e) => {
  if (tabs.some((t) => t.dirty())) e.preventDefault();
});

function screen(...children: (Node | string | null)[]): void {
  root.replaceChildren(h("div", { class: "admin-card" }, ...children));
}

function setupGuide(): void {
  screen(
    h("h1", {}, "Firebase 설정이 필요해요"),
    h("p", {}, "관리자 페이지는 Firebase에 내용을 저장합니다. 아래 순서로 한 번만 설정해 주세요 (자세한 내용은 docs/PRD.md 7.3)."),
    h(
      "ol",
      {},
      h("li", {}, "Firebase 콘솔에서 프로젝트를 만들고 웹 앱을 등록합니다."),
      h("li", {}, "받은 설정값을 src/firebase/config.ts에 붙여 넣고 push합니다."),
      h("li", {}, "Authentication에서 Google 로그인을 켭니다."),
      h("li", {}, "Firestore 데이터베이스를 만들고 규칙을 배포합니다 (npm run deploy:rules)."),
    ),
  );
}

async function start(): Promise<void> {
  if (!firebaseReady) return setupGuide();
  const [app, auth] = await Promise.all([getApp(), import("firebase/auth")]);
  const a = auth.getAuth(app);
  if (useEmulator) auth.connectAuthEmulator(a, `http://${location.hostname}:9099`, { disableWarnings: true });
  auth.onAuthStateChanged(a, (user) => {
    tabs = [];
    if (!user) return loginScreen(() => auth.signInWithPopup(a, new auth.GoogleAuthProvider()));
    void checkAdmin(user, () => auth.signOut(a));
  });
}

function loginScreen(signIn: () => Promise<unknown>): void {
  const btn = h("button", { class: "btn btn-primary", type: "button" }, "구글 계정으로 로그인");
  const msg = h("p", { class: "hint", role: "status" });
  btn.addEventListener("click", () => {
    btn.disabled = true;
    signIn()
      .catch((err: unknown) => {
        const code = (err as { code?: string }).code ?? "";
        msg.textContent = code.includes("popup-closed") ? "로그인 창이 닫혔어요." : `로그인하지 못했어요 (${code || (err as Error).message})`;
      })
      .finally(() => (btn.disabled = false));
  });
  screen(h("h1", {}, "사역박람회 관리"), h("p", {}, "관리자로 등록된 구글 계정으로 로그인해 주세요."), btn, msg);
}

async function checkAdmin(user: User, signOut: () => Promise<void>): Promise<void> {
  screen(h("p", {}, "권한을 확인하는 중…"));
  const fs = await import("firebase/firestore/lite");
  const db = await getDb();
  const ok = await fs
    .getDoc(fs.doc(db, "admins", user.uid))
    .then((s) => s.exists())
    .catch(() => false);
  const out = h("button", { class: "btn", type: "button", onclick: () => void signOut() }, "로그아웃");
  if (!ok) {
    const uid = h("code", { class: "uid" }, user.uid);
    screen(
      h("h1", {}, "아직 관리자로 등록되지 않았어요"),
      h("p", {}, `${user.email ?? ""} 계정으로 로그인했어요. 기존 관리자에게 아래 사용자 ID를 전달해 주세요.`),
      h("p", {}, uid, " ", h("button", { class: "btn btn-s", type: "button", onclick: () => void navigator.clipboard?.writeText(user.uid).then(() => toast.say("복사했어요")) }, "복사")),
      h("p", { class: "hint" }, "등록 방법: Firebase 콘솔 → Firestore → admins 컬렉션 → 문서 ID에 이 사용자 ID를 넣고 빈 문서로 저장."),
      out,
    );
    return;
  }
  screen(h("p", {}, "내용을 불러오는 중…"));
  const [seed, remote] = await Promise.all([loadExpoData(), fetchContent()]);
  const ctx: AdminCtx = { seed, remote: remote ?? {}, toast };
  dashboard(ctx, user, out);
}

function dashboard(ctx: AdminCtx, user: User, logout: HTMLElement): void {
  const defs: [string, () => AdminTab][] = [
    ["부서", () => new BoothTab(ctx)],
    ["교역자", () => new ClergyTab(ctx)],
  ];
  const panes = h("div", { class: "panes" });
  const tabBtns: HTMLButtonElement[] = [];
  tabs = defs.map(() => null as unknown as AdminTab);
  let active = -1;
  const show = (i: number) => {
    if (i === active) return;
    // 처음 열 때 만든다. 탭끼리 겹치는 내용이 없어서 다시 만들 필요는 없다
    if (!tabs[i]) {
      tabs[i] = defs[i][1]();
      panes.children[i]?.replaceWith(tabs[i].el);
    }
    active = i;
    tabBtns.forEach((b, j) => b.setAttribute("aria-selected", String(j === i)));
    tabs.forEach((t, j) => t && (t.el.hidden = j !== i));
  };
  defs.forEach(([label], i) => {
    tabBtns.push(h("button", { class: "tab", type: "button", role: "tab", onclick: () => show(i) }, label));
    panes.append(h("section", { hidden: true }));
  });
  root.replaceChildren(
    h(
      "header",
      { class: "admin-top" },
      h("h1", {}, "사역박람회 관리"),
      h("span", { class: "who" }, user.email ?? ""),
      h("a", { class: "btn btn-s", href: "./", target: "_blank", rel: "noopener" }, "박람회장 보기"),
      logout,
    ),
    h("nav", { class: "tabs", role: "tablist" }, ...tabBtns),
    panes,
    h("datalist", { id: "titles" }, h("option", { value: "목사" }), h("option", { value: "전도사" }), h("option", { value: "강도사" })),
  );
  show(0);
}

start().catch((err: unknown) => {
  console.error(err);
  screen(h("h1", {}, "관리자 페이지를 열지 못했어요"), h("p", {}, (err as Error).message));
});
