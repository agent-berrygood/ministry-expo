// 부서 탭 (PRD 5.2): 부서를 골라 글·부장·활동 사진을 고친다
import { boothEditable } from "../data/remote";
import type { BoothEditable } from "../data/types";
import { h } from "../ui/dom";
import type { AdminCtx, AdminTab } from "./context";
import { describeError, saveContent, saveWithImages } from "./store";
import { field, pickImages, SaveBar, textArea, textInput, thumb } from "./widgets";

const EMPTY: BoothEditable = {
  tagline: "",
  description: "",
  audience: "",
  schedule: "",
  video: "",
  joinUrl: "",
  leaderName: "",
  leaderPhoto: "",
  photos: [],
};

export class BoothTab implements AdminTab {
  readonly el = h("section", { class: "tab-body" });
  private id: string;
  private form: BoothEditable = { ...EMPTY };
  private original = "";
  private bar: SaveBar;
  private picker = h("select", { class: "booth-picker", "aria-label": "고칠 부서" });
  private formEl = h("div", { class: "form" });
  private viewLink = h("a", { class: "btn", target: "_blank", rel: "noopener" }, "박람회장에서 보기");

  constructor(private ctx: AdminCtx) {
    this.id = ctx.seed.booths[0].id;
    for (const z of ctx.seed.zones) {
      const group = h("optgroup", { label: z.name });
      for (const b of ctx.seed.booths.filter((x) => x.zone === z.id)) group.append(h("option", { value: b.id }, b.name));
      this.picker.append(group);
    }
    this.picker.addEventListener("change", () => {
      if (this.dirty() && !confirm("저장하지 않은 변경이 있어요. 버리고 다른 부서로 옮길까요?")) {
        this.picker.value = this.id;
        return;
      }
      this.select(this.picker.value);
    });
    this.bar = new SaveBar(
      () => void this.save(),
      () => this.select(this.id),
      this.viewLink,
    );
    this.el.append(h("div", { class: "picker-row" }, field("고칠 부서", this.picker)), this.formEl, this.bar.el);
    this.select(this.id);
  }

  dirty(): boolean {
    return JSON.stringify(this.form) !== this.original;
  }

  private select(id: string): void {
    this.id = id;
    this.picker.value = id;
    const b = this.ctx.seed.booths.find((x) => x.id === id)!;
    this.form = boothEditable(b, this.ctx.remote.booths?.[id]);
    this.original = JSON.stringify(this.form);
    this.viewLink.setAttribute("href", `./#/booth/${id}`);
    this.render();
    this.bar.set(false);
  }

  private changed = (): void => this.bar.set(this.dirty());

  private set<K extends keyof BoothEditable>(k: K) {
    return (v: BoothEditable[K]) => {
      this.form[k] = v;
      this.changed();
    };
  }

  private render(): void {
    const f = this.form;
    // 부서마다 세 가지만 고친다 (PRD 4.11): 부장님 얼굴사진, 사역 설명, 사역 지원 링크
    this.formEl.replaceChildren(
      h(
        "fieldset",
        {},
        h("legend", {}, "① 부장님 얼굴사진"),
        h("p", { class: "hint" }, "본인 동의를 받은 경우에만 올려 주세요."),
        this.leaderPhoto(),
        field("부장님 이름", textInput(f.leaderName, this.set("leaderName"), { placeholder: "예: 홍길동 집사" }), "사진 옆에 함께 보여요. 비워 두어도 돼요."),
      ),
      h(
        "fieldset",
        {},
        h("legend", {}, "② 사역 설명"),
        field("사역 설명", textArea(f.description, this.set("description"), 8), "어떤 사역을 하는지 3~5문장으로 적어 주세요. 줄을 바꾸면 그대로 보여요."),
      ),
      h(
        "fieldset",
        {},
        h("legend", {}, "③ 사역 지원 링크"),
        field(
          "지원 링크",
          textInput(f.joinUrl, this.set("joinUrl"), { type: "url", placeholder: "https://forms.gle/…" }),
          "구글폼 등 지원서 주소를 넣으면 부스에 \"함께하고 싶어요\" 버튼이 생겨요.",
        ),
      ),
    );
  }

  private leaderPhoto(): HTMLElement {
    const box = h("div", { class: "portrait-edit" });
    const draw = () => {
      const has = !!this.form.leaderPhoto;
      box.replaceChildren(
        has ? thumb(this.form.leaderPhoto, "portrait") : h("span", { class: "portrait ph is-empty" }, h("b", {}, "사진 없음")),
        h(
          "div",
          { class: "row" },
          h("button", { class: "btn", type: "button", onclick: () => this.pick() }, has ? "사진 바꾸기" : "사진 올리기"),
          has
            ? h("button", { class: "btn", type: "button", onclick: () => ((this.form.leaderPhoto = ""), draw(), this.changed()) }, "사진 빼기")
            : null,
        ),
      );
    };
    this.drawLeader = draw;
    draw();
    return field("사진", box, "얼굴이 잘 보이는 사진이면 돼요. 부스 정보 창에 동그랗게 잘려서 보여요.");
  }

  private drawLeader: () => void = () => {};

  private pick(): void {
    pickImages({
      multiple: false,
      kind: "portrait",
      onBusy: (b) => this.bar.busy(b, "사진을 준비하는 중…"),
      onError: (m) => this.ctx.toast.say(m, 5000),
      onAdd: ([ref]) => {
        this.form.leaderPhoto = ref;
        this.drawLeader();
        this.changed();
      },
    });
  }

  private async save(): Promise<void> {
    const id = this.id;
    const before = JSON.parse(this.original) as BoothEditable;
    const refs = (f: BoothEditable) => [f.leaderPhoto, ...f.photos].filter(Boolean);
    this.bar.busy(true);
    try {
      const saved = await saveWithImages(
        refs(before),
        refs(this.form),
        (swap) => ({ ...this.form, leaderPhoto: this.form.leaderPhoto && swap(this.form.leaderPhoto), photos: this.form.photos.map(swap) }),
        (value) => saveContent({ booths: { [id]: value } }),
      );
      this.ctx.remote.booths = { ...this.ctx.remote.booths, [id]: saved };
      this.form = saved;
      this.original = JSON.stringify(saved);
      this.bar.set(false, "저장했어요. 박람회장을 새로 고치면 보여요.", "ok");
    } catch (err) {
      this.bar.set(true, `저장하지 못했어요: ${describeError(err)}`, "err");
    }
  }
}
