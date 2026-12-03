// 관리자 페이지 (PRD 4.11): 공용 비밀번호 → 부서·교역자 탭
import "../styles/tokens.css";
import "../styles/admin.css";
import { loadExpoData } from "../data/load";
import { fetchContent, firebaseReady, getApp, useEmulator } from "../firebase/client";
import { ADMIN_ACCOUNT } from "../firebase/config";
import { h } from "../ui/dom";
import { Toast } from "../ui/toast";
import { BoothTab } from "./boothTab";
import { ClergyTab } from "./clergyTab";
import { JoinTab } from "./joinTab";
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
    h("p", {}, "src/firebase/config.ts에 Firebase 웹 앱 설정값을 넣어 주세요 (docs/PRD.md 4.11)."),
  );
}

async function start(): Promise<void> {
  if (!firebaseReady) return setupGuide();
  const [app, auth] = await Promise.all([getApp(), import("firebase/auth")]);
  const a = auth.getAuth(app);
  if (useEmulator) auth.connectAuthEmulator(a, `http://${location.hostname}:9099`, { disableWarnings: true });
  auth.onAuthStateChanged(a, (user) => {
    tabs = [];
    if (!user) return passwordScreen((pw) => auth.signInWithEmailAndPassword(a, ADMIN_ACCOUNT.email, pw));
    // 공용 관리자 계정이 아니면 (예전 로그인 흔적 등) 내보낸다
    if (user.uid !== ADMIN_ACCOUNT.uid) return void auth.signOut(a);
    void openDashboard(() => auth.signOut(a));
  });
}

/** 교회 안에서 나눠 쓰는 관리자 비밀번호 하나만 묻는다 (PRD 4.11) */
function passwordScreen(signIn: (pw: string) => Promise<unknown>): void {
  const input = h("input", { type: "password", autocomplete: "current-password", "aria-label": "관리자 비밀번호", placeholder: "관리자 비밀번호", required: true });
  const btn = h("button", { class: "btn btn-primary", type: "submit" }, "들어가기");
  const msg = h("p", { class: "hint", role: "status" });
  const form = h("form", { class: "pw-form" }, input, btn);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!input.value) return;
    btn.disabled = true;
    msg.textContent = "";
    signIn(input.value)
      .catch((err: unknown) => {
        const code = (err as { code?: string }).code ?? "";
        msg.textContent = code.includes("too-many-requests")
          ? "여러 번 틀려서 잠시 막혔어요. 몇 분 뒤에 다시 해 주세요."
          : code.includes("network")
            ? "인터넷 연결을 확인해 주세요."
            : "비밀번호가 맞지 않아요.";
        input.select();
      })
      .finally(() => (btn.disabled = false));
  });
  screen(h("h1", {}, "사역박람회 관리"), h("p", {}, "교회에서 안내받은 관리자 비밀번호를 넣어 주세요."), form, msg);
  input.focus();
}

async function openDashboard(signOut: () => Promise<void>): Promise<void> {
  screen(h("p", {}, "내용을 불러오는 중…"));
  const out = h("button", { class: "btn btn-s", type: "button", onclick: () => void signOut() }, "나가기");
  const [seed, remote] = await Promise.all([loadExpoData(), fetchContent()]);
  const ctx: AdminCtx = { seed, remote: remote ?? {}, toast };
  dashboard(ctx, out);
}

function dashboard(ctx: AdminCtx, logout: HTMLElement): void {
  const defs: [string, () => AdminTab][] = [
    ["부서", () => new BoothTab(ctx)],
    ["교역자", () => new ClergyTab(ctx)],
    ["지원 링크", () => new JoinTab(ctx)],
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
