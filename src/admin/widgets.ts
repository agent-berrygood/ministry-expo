// 관리자 화면 조각
import { setImage } from "../data/images";
import { h } from "../ui/dom";
import { processImage } from "./imageProcess";
import { addPending } from "./store";

export function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  return h("label", { class: "field" }, h("span", { class: "field-label" }, label), input, hint ? h("small", { class: "hint" }, hint) : null);
}

export function textInput(value: string, onChange: (v: string) => void, attrs: Record<string, string> = {}): HTMLInputElement {
  return h("input", { type: "text", value, ...attrs, oninput: (e) => onChange((e.target as HTMLInputElement).value) });
}

export function textArea(value: string, onChange: (v: string) => void, rows = 4): HTMLTextAreaElement {
  const el = h("textarea", { rows, oninput: (e) => onChange((e.target as HTMLTextAreaElement).value) });
  el.value = value;
  return el;
}

/** 파일 고르기 → 처리 → 새 사진 참조들. 실패한 파일은 onError로 알린다 */
export function pickImages(opts: {
  multiple: boolean;
  kind: "photo" | "portrait";
  onBusy: (busy: boolean) => void;
  onAdd: (refs: string[]) => void;
  onError: (msg: string) => void;
}): void {
  const input = h("input", { type: "file", accept: "image/*", multiple: opts.multiple });
  input.addEventListener("change", async () => {
    const files = [...(input.files ?? [])];
    if (!files.length) return;
    opts.onBusy(true);
    const refs: string[] = [];
    for (const f of files) {
      try {
        refs.push(addPending(await processImage(f, opts.kind)));
      } catch (err) {
        opts.onError((err as Error).message);
      }
    }
    opts.onBusy(false);
    if (refs.length) opts.onAdd(refs);
  });
  input.click();
}

export function thumb(ref: string, cls = "thumb"): HTMLElement {
  const img = h("img", { alt: "" });
  setImage(img, ref, { thumb: true });
  return h("span", { class: `${cls} ph` }, img, h("b", {}, "사진 없음"));
}

/** 아래에 붙는 저장 줄 */
export class SaveBar {
  readonly el: HTMLElement;
  private status = h("span", { class: "save-status", role: "status" });
  private saveBtn: HTMLButtonElement;
  private resetBtn: HTMLButtonElement;

  constructor(onSave: () => void, onReset: () => void, extra?: HTMLElement) {
    this.saveBtn = h("button", { class: "btn btn-primary", type: "button", onclick: onSave }, "저장");
    this.resetBtn = h("button", { class: "btn", type: "button", onclick: onReset }, "되돌리기");
    this.el = h("div", { class: "save-bar" }, this.status, extra ?? null, this.resetBtn, this.saveBtn);
    this.set(false);
  }

  set(dirty: boolean, msg?: string, tone: "ok" | "err" | "" = ""): void {
    this.saveBtn.disabled = !dirty;
    this.resetBtn.disabled = !dirty;
    this.status.textContent = msg ?? (dirty ? "저장하지 않은 변경이 있어요" : "");
    this.status.dataset.tone = tone;
  }

  busy(on: boolean, msg = "저장하는 중…"): void {
    this.saveBtn.disabled = on;
    this.resetBtn.disabled = on;
    if (on) {
      this.status.textContent = msg;
      this.status.dataset.tone = "";
    }
  }
}
