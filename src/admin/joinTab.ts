// 지원 링크 탭 (PRD 4.11): 모든 부서가 함께 쓰는 사역 지원서 주소 하나
import { JOIN_PLACEHOLDER, joinLinkFor } from "../data/remote";
import { h } from "../ui/dom";
import type { AdminCtx, AdminTab } from "./context";
import { describeError, saveContent } from "./store";
import { field, SaveBar, textInput } from "./widgets";

export class JoinTab implements AdminTab {
  readonly el = h("section", { class: "tab-body" });
  private url = "";
  private original = "";
  private bar: SaveBar;
  private preview = h("p", { class: "hint join-preview" });
  private formEl = h("fieldset", {});

  constructor(private ctx: AdminCtx) {
    this.bar = new SaveBar(
      () => void this.save(),
      () => this.reset(),
    );
    this.el.append(this.formEl, this.bar.el);
    this.reset();
  }

  dirty(): boolean {
    return this.url !== this.original;
  }

  private reset(): void {
    this.url = this.ctx.remote.site?.joinUrl ?? "";
    this.original = this.url;
    this.formEl.replaceChildren(
      h("legend", {}, "통합 사역 지원 링크"),
      h(
        "p",
        {},
        "모든 부서의 \"함께하고 싶어요\" 버튼이 이 지원서 하나로 연결됩니다. 비워 두면 버튼이 보이지 않아요.",
      ),
      field(
        "지원서 주소",
        textInput(this.url, (v) => {
          this.url = v.trim();
          this.update();
        }, { type: "url", placeholder: "https://docs.google.com/forms/…" }),
      ),
      h(
        "details",
        { class: "help" },
        h("summary", {}, "지원서에 부서 이름이 미리 채워지게 하려면"),
        h(
          "ol",
          {},
          h("li", {}, "구글 폼에 \"지원하는 부서\" 질문(단답형)을 만듭니다."),
          h("li", {}, "폼 편집 화면 오른쪽 위 ⋮ → \"미리 채워진 링크 가져오기\"를 누릅니다."),
          h("li", {}, `부서 질문에 "${JOIN_PLACEHOLDER}"라고 그대로 적고 "링크 가져오기" → "링크 복사"를 누릅니다.`),
          h("li", {}, "복사한 링크를 위 칸에 붙여 넣으면, 부스마다 그 부서 이름이 채워진 지원서가 열립니다."),
        ),
      ),
      this.preview,
    );
    this.update(false);
  }

  private update(changed = true): void {
    if (!this.url) this.preview.textContent = "지금은 지원 버튼이 보이지 않아요.";
    else if (!/^https:\/\//.test(this.url)) this.preview.textContent = "https://로 시작하는 주소를 넣어 주세요.";
    else {
      const sample = this.ctx.seed.booths.find((b) => b.id === "high")?.name ?? this.ctx.seed.booths[0].name;
      const prefilled = joinLinkFor(this.url, sample) !== this.url;
      this.preview.textContent = prefilled
        ? `부서 이름이 미리 채워집니다. 예: ${sample} 부스 → 지원서 부서 칸에 "${sample}"`
        : "모든 부서에서 같은 지원서가 그대로 열립니다.";
    }
    if (changed) this.bar.set(this.dirty());
  }

  private async save(): Promise<void> {
    if (this.url && !/^https:\/\//.test(this.url)) {
      this.bar.set(true, "https://로 시작하는 주소를 넣어 주세요.", "err");
      return;
    }
    this.bar.busy(true);
    try {
      await saveContent({ site: { joinUrl: this.url } });
      this.ctx.remote.site = { ...this.ctx.remote.site, joinUrl: this.url };
      this.original = this.url;
      this.bar.set(false, "저장했어요. 박람회장을 새로 고치면 모든 부스에 적용돼요.", "ok");
    } catch (err) {
      this.bar.set(true, `저장하지 못했어요: ${describeError(err)}`, "err");
    }
  }
}
