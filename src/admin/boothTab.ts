// 부서 탭 (PRD 5.2): 부서를 골라 글·부장·활동 사진을 고친다
import { boothEditable } from "../data/remote";
import type { BoothEditable } from "../data/types";
import { h } from "../ui/dom";
import { MAX_PHOTOS, type AdminCtx, type AdminTab } from "./context";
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
    this.formEl.replaceChildren(
      h(
        "fieldset",
        {},
        h("legend", {}, "소개"),
        field("한 줄 소개", textInput(f.tagline, this.set("tagline"), { maxlength: "80", placeholder: "예: 찬양으로 예배를 섬겨요" }), "부스 정보 창 맨 위에 보여요."),
        field("하는 일", textArea(f.description, this.set("description"), 6), "3~5문장이면 충분해요. 줄을 바꾸면 그대로 보여요."),
        field("대상", textInput(f.audience, this.set("audience"), { placeholder: "예: 초1–3학년" })),
        field("모임 시간·장소", textArea(f.schedule, this.set("schedule"), 2)),
        field("참여 신청 링크", textInput(f.joinUrl, this.set("joinUrl"), { type: "url", placeholder: "https://forms.gle/…" }), "있으면 \"함께하고 싶어요\" 버튼이 생겨요."),
        field("영상 링크", textInput(f.video, this.set("video"), { type: "url", placeholder: "https://youtu.be/…" })),
      ),
      h(
        "fieldset",
        {},
        h("legend", {}, "부장"),
        h("p", { class: "hint" }, "본인 동의를 받은 경우에만 이름과 사진을 올려 주세요."),
        field("부장 이름", textInput(f.leaderName, this.set("leaderName"), { placeholder: "예: 홍길동 집사" })),
        this.leaderPhoto(),
      ),
      h("fieldset", {}, h("legend", {}, `활동 사진 (${f.photos.length}/${MAX_PHOTOS})`), this.photoList()),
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
          h("button", { class: "btn", type: "button", onclick: () => this.pick(false) }, has ? "사진 바꾸기" : "사진 올리기"),
          has
            ? h("button", { class: "btn", type: "button", onclick: () => ((this.form.leaderPhoto = ""), draw(), this.changed()) }, "사진 빼기")
            : null,
        ),
      );
    };
    this.drawLeader = draw;
    draw();
    return field(
      "부장 사진",
      box,
      "3D 부스 데스크 뒤에 서는 사진이에요. 머리 위부터 허리까지, 배경을 지운 PNG면 사람처럼 서고, 일반 사진은 사진판처럼 보여요.",
    );
  }

  private drawLeader: () => void = () => {};
  private drawPhotos: () => void = () => {};

  private photoList(): HTMLElement {
    const box = h("div", {});
    const draw = () => {
      const list = this.form.photos;
      const move = (i: number, d: number) => {
        const j = i + d;
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        draw();
        this.changed();
      };
      box.replaceChildren(
        h(
          "div",
          { class: "photo-grid" },
          ...list.map((ref, i) =>
            h(
              "div",
              { class: "photo-item" },
              thumb(ref),
              i === 0 ? h("span", { class: "cover-tag" }, "대표") : null,
              h(
                "div",
                { class: "photo-tools" },
                h("button", { type: "button", "aria-label": "앞으로", disabled: i === 0, onclick: () => move(i, -1) }, "◀"),
                h("button", { type: "button", "aria-label": "뒤로", disabled: i === list.length - 1, onclick: () => move(i, 1) }, "▶"),
                h("button", { type: "button", class: "danger", "aria-label": "빼기", onclick: () => (list.splice(i, 1), draw(), this.changed()) }, "✕"),
              ),
            ),
          ),
        ),
        list.length < MAX_PHOTOS
          ? h("button", { class: "btn", type: "button", onclick: () => this.pick(true) }, "사진 추가")
          : h("p", { class: "hint" }, `사진은 ${MAX_PHOTOS}장까지 올릴 수 있어요.`),
        h("p", { class: "hint" }, "첫 번째 사진이 카드의 대표 사진이 돼요. 사진 속 위치 정보는 자동으로 지워져요."),
      );
    };
    this.drawPhotos = draw;
    draw();
    return box;
  }

  private pick(multiple: boolean): void {
    pickImages({
      multiple,
      kind: multiple ? "photo" : "portrait",
      onBusy: (b) => this.bar.busy(b, "사진을 준비하는 중…"),
      onError: (m) => this.ctx.toast.say(m, 5000),
      onAdd: (refs) => {
        if (multiple) {
          this.form.photos.push(...refs.slice(0, MAX_PHOTOS - this.form.photos.length));
          this.drawPhotos();
        } else {
          this.form.leaderPhoto = refs[0];
          this.drawLeader();
        }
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
