// 교역자 탭 (PRD 4.11): 3D 박람회장의 교역자 자리마다 이름·직분·사진을 고치거나 숨긴다.
// 자리(위치) 자체를 더하거나 옮기는 일은 layout.json에서 한다.
import { clergyDefault } from "../data/remote";
import type { ClergyOverride, ExpoData } from "../data/types";
import { h } from "../ui/dom";
import type { AdminCtx, AdminTab } from "./context";
import { describeError, saveContent, saveWithImages } from "./store";
import { field, pickImages, SaveBar, textInput, thumb } from "./widgets";

interface Spot {
  id: string;
  label: string;
}

/** 자리 ID → 사람이 알아볼 이름 */
function spotsOf(data: ExpoData): Spot[] {
  const zone = (id: string) => data.zones.find((z) => z.id === id)?.name ?? id;
  const booth = (id: string) => data.booths.find((b) => b.id === id)?.name ?? id;
  return [
    { id: "entrance", label: "입구 환영 데스크" },
    ...data.layout.figures.clergy.map((s) => ({
      id: s.id,
      label: s.desk ? `${zone(s.desk)} 안내석` : s.booth ? `${booth(s.booth)} ${s.front ? "앞 스탠드" : "부스 안"}` : s.id,
    })),
  ];
}

export class ClergyTab implements AdminTab {
  readonly el = h("section", { class: "tab-body" });
  private spots: Spot[];
  private values: Record<string, ClergyOverride> = {};
  private original = "";
  private bar: SaveBar;
  private listEl = h("div", { class: "clergy-list" });

  constructor(private ctx: AdminCtx) {
    this.spots = spotsOf(ctx.seed);
    this.bar = new SaveBar(
      () => void this.save(),
      () => this.reset(),
    );
    this.el.append(
      h(
        "p",
        { class: "hint" },
        "3D 박람회장에 교역자가 서는 자리입니다. 사람이 바뀌면 사진과 이름을 바꾸고, 비워 둘 자리는 \"이 자리 비우기\"를 켜세요. 사진은 머리 위부터 허벅지까지, 배경을 지운 PNG가 가장 자연스러워요.",
      ),
      this.listEl,
      this.bar.el,
    );
    this.reset();
  }

  dirty(): boolean {
    return JSON.stringify(this.values) !== this.original;
  }

  private reset(): void {
    this.values = {};
    for (const s of this.spots) {
      const base = clergyDefault(this.ctx.seed, s.id);
      const over = this.ctx.remote.clergy?.[s.id] ?? {};
      this.values[s.id] = {
        name: over.name ?? base.name,
        title: over.title ?? base.title,
        photo: over.photo ?? "",
        // 저장소 사진도, 올린 사진도 없는 자리는 비어 있는 것으로 본다
        hidden: over.hidden ?? !this.seedPhoto(s.id),
      };
    }
    this.original = JSON.stringify(this.values);
    this.render();
    this.bar.set(false);
  }

  private seedPhoto(spot: string): string {
    const f = spot === "entrance" ? this.ctx.seed.figures.entrance : this.ctx.seed.figures.clergy[spot];
    return f?.src ?? "";
  }

  private changed = (): void => this.bar.set(this.dirty());

  private render(): void {
    this.listEl.replaceChildren(...this.spots.map((s) => this.row(s)));
  }

  private row(s: Spot): HTMLElement {
    const v = this.values[s.id];
    const ref = v.photo || this.seedPhoto(s.id);
    const redraw = () => {
      this.render();
      this.changed();
    };
    return h(
      "article",
      { class: `clergy-row${v.hidden ? " is-off" : ""}` },
      h(
        "div",
        { class: "clergy-photo" },
        ref ? thumb(ref, "portrait") : h("span", { class: "portrait ph is-empty" }, h("b", {}, "사진 없음")),
        h("button", { class: "btn btn-s", type: "button", onclick: () => this.pick(s.id) }, ref ? "사진 바꾸기" : "사진 올리기"),
        v.photo && this.seedPhoto(s.id)
          ? h("button", { class: "btn btn-s", type: "button", onclick: () => ((v.photo = ""), redraw()) }, "원래 사진으로")
          : null,
      ),
      h(
        "div",
        { class: "clergy-fields" },
        h("h3", { class: "spot-label" }, s.label),
        h(
          "div",
          { class: "row" },
          field("이름", textInput(v.name, (x) => ((v.name = x.trim()), this.changed()), { placeholder: "홍길동" })),
          field("직분", textInput(v.title, (x) => ((v.title = x.trim()), this.changed()), { list: "titles" })),
        ),
        h(
          "label",
          { class: "check" },
          h("input", {
            type: "checkbox",
            checked: v.hidden,
            onchange: (e) => {
              v.hidden = (e.target as HTMLInputElement).checked;
              redraw();
            },
          }),
          "이 자리 비우기 (3D에 아무도 서지 않아요)",
        ),
      ),
    );
  }

  private pick(spot: string): void {
    pickImages({
      multiple: false,
      kind: "portrait",
      onBusy: (b) => this.bar.busy(b, "사진을 준비하는 중…"),
      onError: (m) => this.ctx.toast.say(m, 5000),
      onAdd: ([ref]) => {
        this.values[spot].photo = ref;
        this.values[spot].hidden = false;
        this.render();
        this.changed();
      },
    });
  }

  private async save(): Promise<void> {
    const bad = this.spots.find((s) => !this.values[s.id].hidden && !this.values[s.id].name);
    if (bad) {
      this.bar.set(true, `${bad.label}: 이름을 적거나 자리를 비워 주세요.`, "err");
      return;
    }
    const refs = (m: Record<string, ClergyOverride>) => Object.values(m).map((v) => v.photo).filter(Boolean);
    const before = refs(JSON.parse(this.original) as Record<string, ClergyOverride>);
    this.bar.busy(true);
    try {
      const saved = await saveWithImages(
        before,
        refs(this.values),
        (swap) => Object.fromEntries(Object.entries(this.values).map(([id, v]) => [id, { ...v, photo: v.photo ? swap(v.photo) : "" }])),
        (clergy) => saveContent({ clergy }),
      );
      this.ctx.remote.clergy = saved;
      this.values = JSON.parse(JSON.stringify(saved)) as Record<string, ClergyOverride>;
      this.original = JSON.stringify(this.values);
      this.render();
      this.bar.set(false, "저장했어요. 3D 박람회장을 새로 고치면 보여요.", "ok");
    } catch (err) {
      this.bar.set(true, `저장하지 못했어요: ${describeError(err)}`, "err");
    }
  }
}
