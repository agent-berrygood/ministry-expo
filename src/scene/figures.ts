import * as THREE from "three";
import { BOOTH, COLORS, FIGURE, LEADER_FRAME } from "../config";
import { imageUrl } from "../data/images";
import type { ExpoIndex } from "../data/load";
import { figureUrl } from "../data/remote";
import type { FigureImage } from "../data/types";
import type { BoothObject } from "./boothFactory";
import { MeshBuilder, texturedPlane, vertexColorMaterial } from "./geometry";
import { signTexture, staffPlaceholderTexture, suitFigureTexture } from "./textures";

// 사진 인물 (PRD 4.8~4.10): 부스 담당자 · 입구 환영 · 교역자.
// 사진 한 장을 세운 판이 항상 방문자 쪽으로 돈다(세로축 빌보드).
// 교역자 사진은 허벅지에서 잘려 있으므로 모두 데스크·조리대·안내석 뒤에 세워 허리 아래를 가린다.

interface Billboard {
  mesh: THREE.Mesh;
}

const loader = new THREE.TextureLoader();
const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

export class FigureLayer {
  readonly pickables: THREE.Object3D[] = [];
  /** 정적 소품 (입구 데스크, 안내석·스탠드) */
  readonly props: THREE.Object3D[] = [];
  private boards: Billboard[] = [];
  private captions = new Map<string, string>();
  private placeholders = new Map<string, THREE.Texture>();

  constructor(
    private scene: THREE.Scene,
    index: ExpoIndex,
    booths: Map<string, BoothObject>,
  ) {
    const { figures: manifest, layout } = index.data;

    // 부스 담당자(부장): 데스크 뒤 오른쪽
    for (const booth of index.data.booths) {
      const obj = booths.get(booth.id);
      if (!obj) continue;
      const spot = booth.template === "stall" ? FIGURE.staffStall : FIGURE.staffStandard;
      const world = this.behindDesk(obj, booth.size, spot.x, spot.zFromFront);
      const board = this.place(world.x, FIGURE.staffBottom, world.z, FIGURE.staffTop - FIGURE.staffBottom, manifest.staff[booth.id], {
        key: `staff-${booth.zone}`,
        make: () => staffPlaceholderTexture(index.zoneOf(booth).color),
        aspect: FIGURE.staffAspect,
      });
      board.mesh.userData.boothId = booth.id;
      this.pickables.push(board.mesh);
    }

    // 부장님 얼굴사진: 일반 부스 뒷벽 액자에 건다 (PRD 4.11). 장터 부스는 정보 창에만 보인다
    for (const booth of index.data.booths) {
      const obj = booths.get(booth.id);
      if (obj && booth.leaderPhoto && booth.template === "standard") {
        this.addLeaderFrame(obj, booth.size, booth.leaderPhoto, booth.leaderName ?? "", index.zoneOf(booth).color);
      }
    }

    // 입구: 담임목사님이 환영 데스크 뒤에서 맞이한다
    const e = layout.figures.entrance;
    this.addWelcomeDesk(e.x, e.z);
    const host = this.place(e.x + 0.15, FIGURE.clergyBottom, e.z - 0.35, FIGURE.clergyTop - FIGURE.clergyBottom, manifest.entrance ?? undefined, {
      key: "suit-wave",
      make: () => suitFigureTexture(true),
      aspect: FIGURE.suitAspect,
    });
    this.tag(host, "entrance", manifest.entrance?.caption ?? "");

    // 교역자: 자리마다 사진이 있을 때만 선다
    for (const spot of layout.figures.clergy) {
      const photo = manifest.clergy[spot.id];
      if (!photo) continue;
      let x: number;
      let z: number;
      if (spot.booth && spot.front) {
        const obj = booths.get(spot.booth);
        const booth = index.boothById.get(spot.booth);
        if (!obj || !booth) continue;
        const d = BOOTH[booth.size].d;
        const zPodium = d / 2 + FIGURE.podium.fromFront;
        this.addPodium(obj, spot.offset ?? 0, zPodium, index.zoneOf(booth).color, booth.name);
        obj.group.updateMatrixWorld(true);
        const world = obj.group.localToWorld(new THREE.Vector3(spot.offset ?? 0, 0, zPodium - FIGURE.podium.behind));
        x = world.x;
        z = world.z;
      } else if (spot.booth) {
        const obj = booths.get(spot.booth);
        const booth = index.boothById.get(spot.booth);
        if (!obj || !booth) continue;
        const zFromFront = booth.template === "stall" ? FIGURE.staffStall.zFromFront : FIGURE.staffStandard.zFromFront;
        const world = this.behindDesk(obj, booth.size, spot.offset ?? 0, zFromFront);
        x = world.x;
        z = world.z;
      } else if (spot.desk) {
        const zone = index.zoneById.get(spot.desk);
        if (!zone) continue;
        this.addZoneDesk(spot.x ?? 0, spot.z ?? 0, zone.name, zone.color);
        x = spot.x ?? 0;
        z = (spot.z ?? 0) - 0.35;
      } else {
        x = spot.x ?? 0;
        z = spot.z ?? 0;
      }
      const board = this.place(x, FIGURE.clergyBottom, z, FIGURE.clergyTop - FIGURE.clergyBottom, photo, {
        key: "suit",
        make: () => suitFigureTexture(false),
        aspect: FIGURE.suitAspect,
      });
      this.tag(board, spot.id, photo.caption);
    }
  }

  /** 누르면 보여 줄 이름 ("오대식 목사"). 없으면 빈 문자열 */
  captionOf(id: string): string {
    return this.captions.get(id) ?? "";
  }

  update(camera: THREE.Vector3): void {
    for (const { mesh: m } of this.boards) m.rotation.y = Math.atan2(camera.x - m.position.x, camera.z - m.position.z);
  }

  private tag(board: Billboard, id: string, caption: string): void {
    board.mesh.userData.figureId = id;
    this.captions.set(id, caption);
    this.pickables.push(board.mesh);
  }

  /** 부스 로컬 좌표(데스크 뒤)를 월드 좌표로 */
  private behindDesk(obj: BoothObject, size: "standard" | "wide", x: number, zFromFront: number): THREE.Vector3 {
    obj.group.updateMatrixWorld(true);
    return obj.group.localToWorld(new THREE.Vector3(x, 0, BOOTH[size].d / 2 + zFromFront));
  }

  /** 입구 환영 데스크: 나무 상판 + 보라색 앞판 + "환영합니다" 간판 */
  private addWelcomeDesk(x: number, z: number): void {
    const b = new MeshBuilder();
    b.use("paint").rbox(1.5, 1.0, 0.55, x, 0.5, z, 0x7c3aed, 0.06);
    b.use("wood").rbox(1.62, 0.06, 0.66, x, 1.03, z, COLORS.wood, 0.02);
    // 꽃병은 왼쪽 끝에 (데스크 뒤에 두 분이 선다)
    b.use("paint").rbox(0.28, 0.3, 0.28, x - 0.6, 1.21, z - 0.05, 0xfffaf2, 0.04);
    b.sphere(0.2, x - 0.6, 1.5, z - 0.05, 0xf4a3b8);
    b.sphere(0.16, x - 0.47, 1.44, z + 0.02, 0xfff1c9);
    const desk = b.build(vertexColorMaterial());
    this.scene.add(desk);
    this.props.push(desk);
    const sign = texturedPlane(signTexture("환영합니다", "#7c3aed", { aspect: 1.3 / 0.34 }), 1.3, 0.34);
    sign.position.set(x, 0.62, z + 0.281);
    this.scene.add(sign);
  }

  /** 부스 앞 안내 스탠드 (부스 로컬 좌표, 앞면이 통로 쪽 +z). 부서 담당 교역자가 뒤에 선다 */
  private addPodium(obj: BoothObject, x: number, z: number, color: string, name: string): void {
    const b = new MeshBuilder();
    b.use("paint").rbox(0.62, 1.0, 0.42, x, 0.5, z, color, 0.05);
    b.use("wood").rbox(0.7, 0.05, 0.5, x, 1.025, z, COLORS.wood, 0.02);
    const podium = b.build(vertexColorMaterial());
    obj.group.add(podium);
    this.props.push(podium);
    const sign = texturedPlane(signTexture(name, color, { aspect: 0.56 / 0.2 }), 0.56, 0.2);
    sign.position.set(x, 0.72, z + 0.212);
    obj.group.add(sign);
  }

  /** 존 안내석: 카테고리 담당 교역자가 뒤에 선다. 앞면(+z)이 통로를 본다 */
  private addZoneDesk(x: number, z: number, name: string, color: string): void {
    const b = new MeshBuilder();
    b.use("paint").rbox(1.4, 1.0, 0.55, x, 0.5, z, color, 0.06);
    b.use("wood").rbox(1.52, 0.06, 0.66, x, 1.03, z, COLORS.wood, 0.02);
    const desk = b.build(vertexColorMaterial());
    this.scene.add(desk);
    this.props.push(desk);
    const sign = texturedPlane(signTexture(name, color, { aspect: 1.2 / 0.32 }), 1.2, 0.32);
    sign.position.set(x, 0.62, z + 0.281);
    this.scene.add(sign);
  }

  /** 나무 액자 + 흰 여백 + 사진(가운데를 3:4로 잘라 채움) + 위 이름표. 누르면 그 부스를 누른 것과 같다 */
  private addLeaderFrame(obj: BoothObject, size: "standard" | "wide", ref: string, name: string, color: string): void {
    const F = LEADER_FRAME;
    const z = -BOOTH[size].d / 2 + BOOTH.wallThickness;
    const outerW = F.w + F.border * 2;
    const outerH = F.h + F.border * 2;
    const b = new MeshBuilder();
    b.use("wood").rbox(outerW, outerH, 0.04, F.x, F.y, z + 0.02, COLORS.woodDark, 0.01);
    b.use("paint").box(F.w + 0.03, F.h + 0.03, 0.004, F.x, F.y, z + 0.042, COLORS.wall);
    const frame = b.build(vertexColorMaterial());
    obj.group.add(frame);
    this.props.push(frame);

    const mat = new THREE.MeshBasicMaterial({ color: 0xe9e4dc });
    mat.color.multiplyScalar(FIGURE.brightness);
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(F.w, F.h), mat);
    photo.position.set(F.x, F.y, z + 0.046);
    obj.group.add(photo);
    // world.boothPickables는 부스를 만들 때 이미 모아 두었으므로, 인물 쪽 목록으로 누를 수 있게 한다
    for (const m of [frame, photo]) m.userData.boothId = obj.id;
    this.pickables.push(frame, photo);
    void imageUrl(ref).then((url) => {
      if (!url) return;
      loader.load(url, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        // 사진 비율이 액자와 달라도 가운데를 잘라 꽉 채운다 (얼굴이 위쪽에 있으니 위를 조금 더 남긴다)
        const img = tex.image as { width: number; height: number };
        const photoAspect = img.width / img.height;
        const frameAspect = F.w / F.h;
        if (photoAspect > frameAspect) {
          tex.repeat.set(frameAspect / photoAspect, 1);
          tex.offset.set((1 - tex.repeat.x) / 2, 0);
        } else {
          tex.repeat.set(1, photoAspect / frameAspect);
          tex.offset.set(0, (1 - tex.repeat.y) * 0.8);
        }
        mat.map = tex;
        mat.color.setScalar(FIGURE.brightness);
        mat.needsUpdate = true;
        this.onLoad?.();
      });
    });

    if (name) {
      const plate = texturedPlane(signTexture(`부장 ${name}`, color, { aspect: outerW / F.plate }), outerW, F.plate);
      // 아래에 두면 담당자 실루엣 머리에 가려서 액자 위에 단다
      plate.position.set(F.x, F.y + outerH / 2 + F.plate / 2 + 0.02, z + 0.03);
      obj.group.add(plate);
      plate.userData.boothId = obj.id;
      this.pickables.push(plate);
    }
  }

  private place(
    x: number,
    y: number,
    z: number,
    height: number,
    photo: FigureImage | undefined,
    placeholder: { key: string; make: () => THREE.Texture; aspect: number },
  ): Billboard {
    const mat = new THREE.MeshBasicMaterial({ alphaTest: 0.5, side: THREE.DoubleSide });
    mat.color.setScalar(FIGURE.brightness);
    const mesh = new THREE.Mesh(quad, mat);
    mesh.position.set(x, y, z);
    const setTexture = (tex: THREE.Texture, aspect: number) => {
      mat.map = tex;
      mat.needsUpdate = true;
      mesh.scale.set(height * aspect, height, 1);
    };
    if (photo) {
      mesh.scale.set(height * photo.aspect, height, 1);
      loader.load(figureUrl(photo), (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        setTexture(tex, photo.aspect);
        this.onLoad?.();
      });
    } else {
      let tex = this.placeholders.get(placeholder.key);
      if (!tex) {
        tex = placeholder.make();
        this.placeholders.set(placeholder.key, tex);
      }
      setTexture(tex, placeholder.aspect);
    }
    this.scene.add(mesh);
    const board = { mesh };
    this.boards.push(board);
    return board;
  }

  /** 사진 텍스처가 늦게 도착했을 때 다시 그리도록 알린다 */
  onLoad?: () => void;
}
