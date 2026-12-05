/**
 * Scene behaviour from the prototype: exterior ↔ inside (roof lift + wall cutaway), camera flights,
 * room selection/highlight, tap picking, evening mode, idle drift, labels and animated indicators.
 * Framework-agnostic: the R3F component calls `update()` every frame.
 */
import * as THREE from "three";
import type { OrbitControls } from "three-stdlib";
import { CUT, P, ROOM_IDS, ROOMS, type RoomId } from "../config";
import type { HouseModel } from "../build";
import { EMPTY_INDICATORS, type IndicatorState } from "../indicators";
import { applyEvening, lampIntensity } from "../lighting";
import { choreSideFor, choreView, ease, roomView, views, type ChoreSide, type View } from "./views";
import type { ChoreKey } from "@/lib/chores";

type Mode = "outside" | "inside";

interface Tween {
  t0: number;
  ms: number;
  fn: (k: number) => void;
  done?: () => void;
}

const IDLE_DRIFT_AFTER_MS = 5000;
const LANTERN_ON = new THREE.Color(0xffc25a);
const LANTERN_OFF = new THREE.Color(0x5a4630);

export class HouseController {
  mode: Mode = "outside";
  selected: RoomId | null = null;
  hovered: RoomId | null = null;
  evening = false;
  private eveK = 0;
  private tweens: Tween[] = [];
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private proj = new THREE.Vector3();
  private lastInteraction = 0;
  private ind: IndicatorState = EMPTY_INDICATORS;
  private lanternWas: boolean | null = null;
  private lanternColor = new THREE.Color();
  private shadowsDirty = true;
  private frame = 0;
  /** Something that casts a shadow changed: redraw the shadows next frame. */
  private dirtyShadows() {
    this.shadowsDirty = true;
  }
  private lanternLitAt = -100;
  private labelEls: Partial<Record<RoomId, HTMLElement>> = {};
  /** Rooms this device may open (the fridge tablet sees only some); others can't be tapped */
  private allowed: ReadonlySet<RoomId> = new Set(ROOM_IDS);
  setAllowedRooms(ids: readonly RoomId[]) {
    this.allowed = new Set(ids);
    if (this.hovered && !this.allowed.has(this.hovered)) this.setHighlight(this.hovered, false);
    if (this.selected && !this.allowed.has(this.selected)) this.clearSelection();
  }
  private labelAnchors = Object.fromEntries(
    ROOM_IDS.map((id) => {
      const [x0, x1, z0, z1] = ROOMS[id].bounds;
      const [lx, lz] = ROOMS[id].labelAt ?? [(x0 + x1) / 2, (z0 + z1) / 2];
      return [id, new THREE.Vector3(lx, id === "backyard" ? 1.8 : P + 1.5, lz)];
    }),
  ) as Record<RoomId, THREE.Vector3>;
  /** Called when the user taps the house from outside, or taps a room. */
  onTapRoom?: (id: RoomId) => void;
  onTapOutside?: () => void;
  /** A framed photo on the living-room wall was tapped (0–2). */
  onTapPhoto?: (i: number) => void;
  /** Lets the page hide its hint etc. */
  onModeChange?: (mode: Mode) => void;

  constructor(
    public model: HouseModel,
    public camera: THREE.PerspectiveCamera,
    public controls: OrbitControls,
    public renderer: THREE.WebGLRenderer,
    public scene: THREE.Scene,
    private reducedMotion = false,
  ) {
    controls.addEventListener("start", this.markInteraction);
    // The sun's shadows only change when something in the house moves, so they're redrawn on demand
    // (see update) instead of every frame: about a quarter of each frame's draw calls.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    this.setFreedom("outside");
    applyEvening(0, false, model.lighting, model.lamps, renderer, scene, model.T);
  }

  /**
   * Outside you can move around the compound freely: drag to turn, two fingers (or right-drag) to
   * slide along the ground, pinch to come close (to read the nameplate, say). Inside, the camera is
   * fixed on the house and only turns and zooms.
   */
  private setFreedom(mode: Mode) {
    const c = this.controls;
    const free = mode === "outside";
    c.enablePan = free;
    c.screenSpacePanning = false; // slide along the ground, not up into the sky
    // pinch / scroll towards the middle of the screen (slide something there first); zoom-to-cursor
    // swings the view oddly on this tilted camera
    c.zoomToCursor = false;
    c.panSpeed = 1;
    c.rotateSpeed = free ? 0.8 : 1;
    c.zoomSpeed = 0.9;
    // a little more glide after you let go
    c.dampingFactor = free ? 0.06 : 0.08;
    c.minDistance = free ? 1.4 : 4;
  }

  /** Whether the camera has been moved away from the house's usual view (outside). */
  moved = false;
  onMovedChange?: (moved: boolean) => void;

  /* ---------- the intro: down through the clouds to the house (every time the app opens) ---------- */
  private intro: {
    t0: number;
    ms: number;
    from: View;
    via: THREE.Vector3;
    to: View;
    elapsed: number;
    last: number;
  } | null = null;
  private ignoreTap = false;
  private skipIntro = () => {
    if (!this.intro) return;
    this.ignoreTap = true; // the tap that skips shouldn't also step inside
    setTimeout(() => (this.ignoreTap = false), 700);
    this.endIntro();
  };
  get introPlaying() {
    return !!this.intro;
  }
  playIntro(ms = 3000) {
    if (this.reducedMotion || this.mode !== "outside") return;
    const { w, h } = this.size();
    const to = views(w, h).ext;
    // start high over the sea side, dive through the cloud deck, settle on the usual view
    const from: View = {
      p: to.p
        .clone()
        .multiplyScalar(2.2)
        .add(new THREE.Vector3(30, 120, 60)),
      t: new THREE.Vector3(0, 28, 0),
    };
    const via = to.p
      .clone()
      .multiplyScalar(1.8)
      .add(new THREE.Vector3(10, 40, 20));
    this.intro = { t0: performance.now(), ms, from, via, to, elapsed: 0, last: performance.now() };
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.model.coast.clouds.visible = true;
    this.camera.position.copy(from.p);
    this.controls.target.copy(from.t);
    this.camera.lookAt(from.t);
    // a tap, a key or a scroll skips it
    this.renderer.domElement.addEventListener("pointerdown", this.skipIntro);
    window.addEventListener("keydown", this.skipIntro);
    this.renderer.domElement.addEventListener("wheel", this.skipIntro, { passive: true });
  }
  private endIntro() {
    if (!this.intro) return;
    const { to } = this.intro;
    this.intro = null;
    this.camera.position.copy(to.p);
    this.controls.target.copy(to.t);
    this.camera.lookAt(to.t);
    this.controls.enabled = true;
    this.controls.update();
    this.model.coast.clouds.visible = false;
    this.lastInteraction = performance.now();
    this.renderer.domElement.removeEventListener("pointerdown", this.skipIntro);
    window.removeEventListener("keydown", this.skipIntro);
    this.renderer.domElement.removeEventListener("wheel", this.skipIntro);
  }
  private stepIntro(now: number) {
    const it = this.intro!;
    // peach clouds at dusk, white by day
    this.model.coast.setCloudLook(this.evening);
    // time only moves on frames that are actually drawn (at most 50 ms a frame), so a slow first frame
    // (shaders warming up on the first open) can't skip the clouds
    it.elapsed += Math.min(50, Math.max(0, now - it.last));
    it.last = now;
    const k = Math.min(1, it.elapsed / it.ms);
    // ease out: fast through the clouds, gentle as it arrives
    const e = 1 - Math.pow(1 - k, 3);
    const a = (1 - e) * (1 - e),
      b = 2 * (1 - e) * e,
      c = e * e;
    this.camera.position.set(
      a * it.from.p.x + b * it.via.x + c * it.to.p.x,
      a * it.from.p.y + b * it.via.y + c * it.to.p.y,
      a * it.from.p.z + b * it.via.z + c * it.to.p.z,
    );
    this.controls.target.lerpVectors(it.from.t, it.to.t, Math.min(1, e * 1.15));
    this.camera.lookAt(this.controls.target);
    if (k >= 1) this.endIntro();
  }

  /** Back to the usual view of the whole house. */
  recentre() {
    this.setCloseUp(null);
    const { w, h } = this.size();
    this.fly(views(w, h).ext, 900);
    this.lastInteraction = performance.now();
  }

  setHandlers(h: {
    onTapRoom?: (id: RoomId) => void;
    onTapOutside?: () => void;
    onTapPhoto?: (i: number) => void;
    onModeChange?: (mode: Mode) => void;
    onMovedChange?: (moved: boolean) => void;
    onCloseUpChange?: (kind: "jasmine" | "wall" | null) => void;
    onChoreSideChange?: (side: ChoreSide) => void;
  }) {
    Object.assign(this, h);
  }

  dispose() {
    this.endIntro();
    this.controls.removeEventListener("start", this.markInteraction);
  }

  private markInteraction = () => {
    this.lastInteraction = performance.now();
    this.controls.autoRotate = false;
  };

  private size() {
    const el = this.renderer.domElement;
    return { w: el.clientWidth || window.innerWidth, h: el.clientHeight || window.innerHeight };
  }

  /* ---------- tweens & camera ---------- */
  private tween(ms: number, fn: (k: number) => void, done?: () => void) {
    if (this.reducedMotion) ms = 1;
    this.tweens.push({ t0: performance.now(), ms, fn, done });
  }

  /**
   * Fly the camera to a view. Instead of moving in a straight line (which cuts across the house
   * when the camera has drifted round the back), the camera orbits: the target glides to its new
   * point while the camera's angle round it and distance from it are interpolated the short way.
   */
  private fly(v: View, ms = 1000) {
    const t0 = this.controls.target.clone();
    const s0 = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(t0));
    const s1 = new THREE.Spherical().setFromVector3(v.p.clone().sub(v.t));
    let dTheta = s1.theta - s0.theta;
    if (dTheta > Math.PI) dTheta -= Math.PI * 2;
    if (dTheta < -Math.PI) dTheta += Math.PI * 2;
    const s = new THREE.Spherical();
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.tween(
      ms,
      (k) => {
        this.controls.target.lerpVectors(t0, v.t, k);
        s.set(
          s0.radius + (s1.radius - s0.radius) * k,
          s0.phi + (s1.phi - s0.phi) * k,
          s0.theta + dTheta * k,
        );
        this.camera.position.setFromSpherical(s).add(this.controls.target);
        // OrbitControls is disabled during the flight, so it won't aim the camera for us.
        this.camera.lookAt(this.controls.target);
      },
      () => {
        this.controls.enabled = true;
      },
    );
  }

  private jump(v: View) {
    this.camera.position.copy(v.p);
    this.controls.target.copy(v.t);
    this.camera.lookAt(v.t);
    this.controls.update();
  }

  /** Put the camera in place without animation (first load / deep link). */
  init(room: RoomId | null) {
    const { w, h } = this.size();
    if (room) {
      this.mode = "inside";
      this.setFreedom("inside");
      this.setRoofWalls(true, true);
      this.selected = room;
      this.setHighlight(room, true, 1);
      this.jump(room === "wash" ? this.choreFrame(w, h) : roomView(room, w, h));
    } else {
      this.jump(views(w, h).ext);
    }
    this.lastInteraction = performance.now();
  }

  private setRoofWalls(inside: boolean, instant = false) {
    const { roof, roofMats, walls } = this.model;
    const y0 = roof.position.y,
      y1 = inside ? 9 : 0,
      o0 = roofMats[0].opacity,
      o1 = inside ? 0 : 1,
      s0 = walls.scale.y,
      s1 = inside ? CUT : 1;
    roof.visible = true;
    const apply = (k: number) => {
      roof.position.y = y0 + (y1 - y0) * k;
      roofMats.forEach((m) => (m.opacity = o0 + (o1 - o0) * k));
      walls.scale.y = s0 + (s1 - s0) * k;
    };
    const done = () => {
      roof.visible = !inside;
      roofMats.forEach((m) => (m.depthWrite = !inside));
    };
    if (instant) {
      apply(1);
      done();
    } else this.tween(1100, apply, done);
  }

  goInside() {
    this.endIntro();
    this.setCloseUp(null);
    if (this.mode === "inside") return;
    this.mode = "inside";
    this.setFreedom("inside");
    this.setRoofWalls(true);
    const { w, h } = this.size();
    this.fly(views(w, h).ins, 1300);
    this.onModeChange?.("inside");
  }

  goOutside() {
    this.clearSelection(true);
    if (this.mode === "outside") return;
    this.mode = "outside";
    this.setFreedom("outside");
    this.setRoofWalls(false);
    const { w, h } = this.size();
    this.fly(views(w, h).ext, 1300);
    this.lastInteraction = performance.now();
    this.onModeChange?.("outside");
  }

  select(id: RoomId) {
    this.endIntro();
    if (this.mode !== "inside") {
      this.mode = "inside";
      this.setFreedom("inside");
      this.setRoofWalls(true);
      this.onModeChange?.("inside");
    }
    if (this.selected === id) return;
    if (this.selected) this.setHighlight(this.selected, false);
    this.selected = id;
    this.setHighlight(id, true, 1);
    const { w, h } = this.size();
    // the wash area has no panel: the camera takes in the room and its chores
    this.fly(id === "wash" ? this.choreFrame(w, h) : roomView(id, w, h), 950);
  }

  clearSelection(silent = false) {
    if (!this.selected) return;
    this.setHighlight(this.selected, false);
    this.selected = null;
    if (!silent && this.mode === "inside") {
      const { w, h } = this.size();
      this.fly(views(w, h).ins, 950);
    }
  }

  /** Re-aim the camera after a resize/rotation (keeps the room beside the panel). */
  reframe() {
    const { w, h } = this.size();
    if (this.selected)
      this.fly(
        this.selected === "wash" ? this.choreFrame(w, h) : roomView(this.selected, w, h),
        400,
      );
    else this.fly(this.mode === "inside" ? views(w, h).ins : views(w, h).ext, 400);
  }

  setHighlight(id: RoomId | null, on: boolean, strength = 1) {
    if (!id) return;
    this.model.roomMats[id].forEach((m) =>
      m.emissive.setHex(on ? (strength > 0.5 ? 0x1c0f03 : 0x120902) : 0),
    );
    if (id === "backyard" && this.model.backyardOverlay)
      this.model.backyardOverlay.opacity = on ? (strength > 0.5 ? 0.2 : 0.1) : 0;
  }

  setEvening(on: boolean) {
    this.dirtyShadows();
    if (on === this.evening) return;
    this.evening = on;
    const from = this.eveK,
      to = on ? 1 : 0;
    this.tween(900, (k) => {
      this.eveK = from + (to - from) * k;
    });
  }

  setIndicators(s: IndicatorState) {
    this.dirtyShadows();
    this.ind = s;
    const { indicators } = this.model;
    indicators.fridgeBadge.draw(s.shoppingOpen);
    indicators.choreBadge.draw(s.choresDue);
    indicators.bell.visible = s.renewalSoon;
  }

  /** Nameplate, chappals, wall photos, festivals and the jasmine (see src/lib/homey.ts). */
  setHomey(h: import("@/lib/homey").HomeyState) {
    this.dirtyShadows();
    const hm = this.model.homey;
    hm.setNameplate(h.nameplate);
    hm.setChappals(h.chappals);
    h.photos.forEach((u, i) => hm.setPhoto(i, u));
    hm.setDecor(h.decor);
    hm.setJasmine(h.jasmine.growth, h.jasmine.bloom);
  }

  /* ---------- picking ---------- */
  pick(clientX: number, clientY: number): RoomId | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hit = this.ray.intersectObjects(this.model.pickables, false)[0];
    const id = hit?.object.userData.room as RoomId | undefined;
    return id && this.allowed.has(id) ? id : null;
  }

  private lastYardTap: { t: number; x: number; y: number } | null = null;

  /** Glide to look at a point from about `dist` metres, keeping the current direction. */
  focusOn(point: THREE.Vector3, dist: number, from?: THREE.Vector3) {
    const dir = from
      ? from.clone().sub(point).normalize()
      : this.camera.position.clone().sub(this.controls.target).normalize();
    if (dir.y < 0.25) dir.y = 0.25;
    dir.normalize();
    this.fly({ t: point.clone(), p: point.clone().addScaledVector(dir, dist) }, 900);
    this.lastInteraction = performance.now();
  }

  private houseBox = new THREE.Box3(
    new THREE.Vector3(-7.6, 0, -6.6),
    new THREE.Vector3(7.6, 6.5, 7.1),
  );
  private hitsHouse(clientX: number, clientY: number) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    return this.ray.ray.intersectsBox(this.houseBox);
  }

  /** A tap (pointer moved < 7 px). */
  tap(clientX: number, clientY: number) {
    if (this.ignoreTap) {
      this.ignoreTap = false;
      return;
    }
    this.markInteraction();
    if (this.mode === "outside") {
      // only a tap on the house itself steps inside (taps on the yard, gate or sky do nothing,
      // so looking around never throws you indoors)
      if (this.hitsHouse(clientX, clientY)) {
        this.onTapOutside?.();
        return;
      }
      // a double-tap on the yard glides over to look at that spot
      const now = performance.now();
      const last = this.lastYardTap;
      this.lastYardTap = { t: now, x: clientX, y: clientY };
      if (last && now - last.t < 350 && Math.hypot(clientX - last.x, clientY - last.y) < 30) {
        this.lastYardTap = null;
        const spot = this.ray.ray.intersectPlane(
          new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3),
          new THREE.Vector3(),
        );
        if (spot)
          this.focusOn(
            spot.clamp(new THREE.Vector3(-14, 0.3, -18), new THREE.Vector3(14, 0.3, 14)),
            6,
          );
      }
      return;
    }
    // a framed photo in the living room opens it
    this.pick(clientX, clientY); // aims the ray
    const photo = this.ray.intersectObjects(this.model.homey.frames, false)[0];
    const floor = this.ray.intersectObjects(this.model.pickables, false)[0];
    if (photo && (!floor || photo.distance <= floor.distance) && this.onTapPhoto) {
      this.onTapPhoto(photo.object.userData.photo as number);
      return;
    }
    const id = this.pick(clientX, clientY);
    if (id) this.onTapRoom?.(id);
  }

  hover(clientX: number, clientY: number): RoomId | null {
    if (this.mode !== "inside") return null;
    const id = this.pick(clientX, clientY);
    if (id === this.hovered) return id;
    if (this.hovered && this.hovered !== this.selected) this.setHighlight(this.hovered, false);
    this.hovered = id;
    if (id && id !== this.selected) this.setHighlight(id, true, 0.3);
    return id;
  }

  /* ---------- close looks: the jasmine (outside) and the photo wall (living room) ---------- */
  private jasmineEl: HTMLElement | null = null;
  private jasmineAnchor = new THREE.Vector3(1.15, 1.95, 6.15);
  private wallEl: HTMLElement | null = null;
  private wallAnchor = new THREE.Vector3();
  /** What the camera is close in on (the page shows its card), if anything. */
  closeUp: "jasmine" | "wall" | null = null;
  onCloseUpChange?: (kind: "jasmine" | "wall" | null) => void;
  registerJasmineLabel(el: HTMLElement | null) {
    this.jasmineEl = el;
  }
  registerWallLabel(el: HTMLElement | null) {
    this.wallEl = el;
  }
  viewJasmine() {
    if (this.mode !== "outside") this.goOutside();
    this.setCloseUp("jasmine");
    this.fly({ t: new THREE.Vector3(1.3, 1.55, 6.0), p: new THREE.Vector3(2.15, 2.0, 9.3) }, 1200);
    this.lastInteraction = performance.now();
  }
  /** Into the living room, facing the photo wall (the back wall, the one facing the backyard). */
  viewWall() {
    this.endIntro();
    this.clearSelection(true);
    if (this.mode !== "inside") {
      this.mode = "inside";
      this.setRoofWalls(true);
      this.onModeChange?.("inside");
    }
    this.setFreedom("inside");
    this.controls.minDistance = 1; // let it come close to the wall
    this.setCloseUp("wall");
    // the walls are cut down inside; the frames hang at about 1.3 m
    const y = P + 1.6 * CUT + 0.22;
    this.fly(
      { t: new THREE.Vector3(-5.97, y - 0.05, -1.88), p: new THREE.Vector3(-5.55, y + 0.5, 0.95) },
      1300,
    );
    this.lastInteraction = performance.now();
  }
  /** Hide the card but stay where you are. */
  endCloseUp() {
    this.setCloseUp(null);
  }
  /** Leave the close look: the jasmine goes back to the whole house, the wall back to the rooms. */
  backFromCloseUp() {
    const kind = this.closeUp;
    this.setCloseUp(null);
    if (kind === "wall") {
      this.setFreedom("inside");
      const { w, h } = this.size();
      this.fly(views(w, h).ins, 1000);
    } else this.recentre();
  }
  private setCloseUp(kind: "jasmine" | "wall" | null) {
    if (kind === this.closeUp) return;
    this.closeUp = kind;
    this.onCloseUpChange?.(kind);
  }
  /**
   * Position an HTML overlay (room label, marker, chore capsule) over the scene. Runs every frame, so it
   * only touches the element when something actually changed (style writes cost layout work on phones).
   */
  private overlayState = new WeakMap<HTMLElement, string>();
  private setOverlay(
    el: HTMLElement,
    x: number,
    y: number,
    vis: boolean,
    opts: { hide?: boolean; tab?: boolean } = {},
  ) {
    const key = `${vis ? 1 : 0}|${Math.round(x * 2) / 2}|${Math.round(y * 2) / 2}`;
    if (this.overlayState.get(el) === key) return;
    const was = this.overlayState.get(el)?.[0];
    this.overlayState.set(el, key);
    if (was !== (vis ? "1" : "0")) {
      el.style.opacity = vis ? "1" : "0";
      el.style.pointerEvents = vis ? "auto" : "none";
      // hidden ones can't be tabbed to (or, with hide, reached at all)
      if (opts.tab !== false) el.tabIndex = vis ? 0 : -1;
      if (opts.hide) el.style.visibility = vis ? "visible" : "hidden";
    }
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  }

  private placeMarker(el: HTMLElement | null, anchor: THREE.Vector3, show: boolean) {
    if (!el) return;
    const { w, h } = this.size();
    this.proj.copy(anchor).project(this.camera);
    const vis =
      show &&
      !this.closeUp &&
      !this.intro &&
      !this.tweens.length &&
      this.proj.z < 1 &&
      Math.abs(this.proj.x) < 0.95 &&
      Math.abs(this.proj.y) < 0.9;
    this.setOverlay(el, ((this.proj.x + 1) / 2) * w, ((1 - this.proj.y) / 2) * h, vis);
  }

  /* ---------- chore gauges (in the wash-area view) ---------- */
  private gaugeEls: Partial<Record<ChoreKey, HTMLElement>> = {};
  registerChoreGauge(key: ChoreKey, el: HTMLElement | null) {
    if (el) this.gaugeEls[key] = el;
    else delete this.gaugeEls[key];
  }
  /** Which part of the chores view is framed (phones: the wash area or the kitchen; wider screens: both). */
  choreSide: ChoreSide = "all";
  private sideListeners = new Set<(side: ChoreSide) => void>();
  onChoreSideChange?: (side: ChoreSide) => void;
  /** Be told when the framed side changes (returns an unsubscribe). */
  watchChoreSide(fn: (side: ChoreSide) => void) {
    this.sideListeners.add(fn);
    return () => {
      this.sideListeners.delete(fn);
    };
  }
  private emitSide() {
    this.onChoreSideChange?.(this.choreSide);
    this.sideListeners.forEach((f) => f(this.choreSide));
  }
  private choreFrame(w: number, h: number) {
    const auto = choreSideFor(w, h);
    // a wide screen always shows both; on a phone keep the side you picked
    if (auto === "all") this.choreSide = "all";
    else if (this.choreSide === "all") this.choreSide = "wash";
    this.emitSide();
    return choreView(w, h, this.choreSide);
  }
  showChoreSide(side: Exclude<ChoreSide, "all">) {
    if (this.selected !== "wash") return;
    this.choreSide = side;
    this.emitSide();
    const { w, h } = this.size();
    this.fly(choreView(w, h, side), 800);
  }
  setChoreLevels(levels: Partial<Record<ChoreKey, number>>) {
    this.dirtyShadows();
    this.model.chores.set(levels);
  }
  private gaugePos: { key: ChoreKey; x: number; y: number; vis: boolean }[] = [];
  private placeGauges() {
    const show = this.selected === "wash" && !this.tweens.length && !this.intro;
    // the room's own badges would sit on top of the gauges here
    const badges = this.model.indicators;
    badges.choreBadge.sprite.visible = badges.choreBadge.count() > 0 && this.selected !== "wash";
    badges.fridgeBadge.sprite.visible = badges.fridgeBadge.count() > 0 && this.selected !== "wash";
    const { w, h } = this.size();
    const pos = this.gaugePos;
    pos.length = 0;
    // each gauge stays pinned to its object (no shuffling them apart)
    for (const key of Object.keys(this.gaugeEls) as ChoreKey[]) {
      this.proj.copy(this.model.chores.anchors[key]).project(this.camera);
      pos.push({
        key,
        x: ((this.proj.x + 1) / 2) * w,
        y: ((1 - this.proj.y) / 2) * h,
        vis:
          show && this.proj.z < 1 && Math.abs(this.proj.x) < 1.02 && Math.abs(this.proj.y) < 1.02,
      });
    }
    // centred on the object; hidden ones can't be tabbed to or tapped
    for (const p of pos)
      this.setOverlay(this.gaugeEls[p.key]!, p.x, p.y, p.vis, { hide: true, tab: false });
  }

  /* ---------- labels ---------- */
  registerLabel(id: RoomId, el: HTMLElement | null) {
    if (el) this.labelEls[id] = el;
    else delete this.labelEls[id];
  }

  private updateLabels() {
    const { w, h } = this.size();
    this.placeMarker(this.jasmineEl, this.jasmineAnchor, this.mode === "outside");
    // the photo wall's marker sits just above the middle frame (it moves down with the cut-away walls)
    this.model.homey.frames[1]?.getWorldPosition(this.wallAnchor);
    this.wallAnchor.z += 0.12;
    this.wallAnchor.y += 0.3;
    // only once the house is open (roof lifted), and with no other room open
    this.placeMarker(
      this.wallEl,
      this.wallAnchor,
      this.mode === "inside" && (!this.selected || this.selected === "living"),
    );
    const showL = this.mode === "inside" && !this.closeUp;
    for (const id of ROOM_IDS) {
      const el = this.labelEls[id];
      if (!el) continue;
      this.proj.copy(this.labelAnchors[id]).project(this.camera);
      const vis =
        showL &&
        !this.selected &&
        this.proj.z < 1 &&
        Math.abs(this.proj.x) < 1.1 &&
        Math.abs(this.proj.y) < 1.1;
      this.setOverlay(el, ((this.proj.x + 1) / 2) * w, ((1 - this.proj.y) / 2) * h, vis);
    }
  }

  /* ---------- per frame ---------- */
  update(now: number) {
    if (this.intro) this.stepIntro(now);
    // shadows: while things move (roof lifting, a state change) every frame; otherwise a few times a
    // second, which keeps the bobbing boat's and swaying balloons' shadows moving
    this.frame++;
    if (this.shadowsDirty || this.tweens.length || this.frame % 8 === 0) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsDirty = false;
    }
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      const k = Math.min(1, (now - tw.t0) / tw.ms);
      tw.fn(ease(k));
      if (k >= 1) {
        this.tweens.splice(i, 1);
        tw.done?.();
      }
    }
    const m = this.model;
    applyEvening(this.eveK, this.evening, m.lighting, m.lamps, this.renderer, this.scene, m.T);

    const t = now / 1000;
    const anim = !this.reducedMotion;
    // nilavilakku: brighter after a new note from the other person
    const note = this.ind.newNoteFromPartner;
    m.flames.forEach((f, i) => {
      const s =
        (this.evening || note ? 1 : 0.55) * (anim ? 0.85 + 0.25 * Math.sin(t * 9 + i * 1.7) : 1);
      f.scale.set(s, s * (anim ? 1 + 0.3 * Math.sin(t * 7 + i) : 1), s);
    });
    if (note)
      m.lamps[0].intensity = Math.max(
        m.lamps[0].intensity,
        lampIntensity(1.3 * (0.85 + 0.15 * Math.sin(t * 8))),
      );
    // The hanging verandah lamps lift away with the roof, so their light fades with it.
    const roofOpacity = m.roof.visible ? (m.roofMats[0].opacity ?? 1) : 0;
    for (const i of [1, 2]) if (m.lamps[i]) m.lamps[i].intensity *= roofOpacity;
    // boat lantern: only lit when a trip is coming up
    // (and on your anniversaries, with the garlands)
    const lanternLit = this.ind.tripSoon || m.homey.decor.garlands;
    // when it lights, the lantern flickers on and the boat gives a little bob
    if (lanternLit && this.lanternWas === false) this.lanternLitAt = t;
    this.lanternWas = lanternLit;
    const lighting = anim && t - this.lanternLitAt < 2.2 ? (t - this.lanternLitAt) / 2.2 : 1;
    const flicker = lighting < 1 ? (Math.sin(t * 40) > 0.2 - lighting ? 1 : 0.15) * lighting : 1;
    (m.lantern.material as THREE.MeshBasicMaterial).color.copy(
      lanternLit ? this.lanternColor.copy(LANTERN_OFF).lerp(LANTERN_ON, flicker) : LANTERN_OFF,
    );
    const boatLamp = m.lamps[3];
    if (boatLamp && !lanternLit) boatLamp.intensity = 0;
    else if (boatLamp) boatLamp.intensity *= flicker;
    if (lanternLit && anim) m.lantern.scale.setScalar(1 + 0.15 * Math.sin(t * 3));
    if (anim) {
      const bob = lighting < 1 ? 1 + 3 * Math.sin(lighting * Math.PI) : 1;
      m.boat.position.y = 0.16 + 0.025 * bob * Math.sin(t * 1.3 * (lighting < 1 ? 2.2 : 1));
      m.boat.rotation.z = 0.02 * bob * Math.sin(t * 1.1);
    }
    // closet bell sways gently
    if (m.indicators.bell.visible && anim) m.indicators.bell.rotation.z = 0.12 * Math.sin(t * 2.2);
    // petti glow
    const glow = this.ind.dateThisWeek ? 0.45 + (anim ? 0.15 * Math.sin(t * 1.6) : 0) : 0;
    (m.indicators.pettiGlow.material as THREE.MeshBasicMaterial).opacity = glow;
    m.indicators.pettiLight.intensity = lampIntensity(glow * 1.2);
    // badges fade out while the roof is on
    const badgeOpacity = m.roof.visible ? 1 - (m.roofMats[0].opacity ?? 1) : 1;
    m.indicators.fridgeBadge.sprite.material.opacity = badgeOpacity;
    m.indicators.choreBadge.sprite.material.opacity = badgeOpacity;

    // outside: keep the camera's focus within the compound, and notice when it has been moved
    if (this.mode === "outside" && !this.tweens.length && !this.intro) {
      // past the compound wall the view eases back in (moving camera and focus together, so the view
      // doesn't swing), like a soft edge rather than a wall
      const tg = this.controls.target;
      const back = new THREE.Vector3(
        THREE.MathUtils.clamp(tg.x, -15, 15),
        THREE.MathUtils.clamp(tg.y, 0, 3),
        THREE.MathUtils.clamp(tg.z, -19, 14.5),
      ).sub(tg);
      if (back.lengthSq() > 1e-6) {
        back.multiplyScalar(0.12);
        tg.add(back);
        this.camera.position.add(back);
      }
      // never below the grass
      if (this.camera.position.y < 0.45)
        this.camera.position.y += (0.45 - this.camera.position.y) * 0.3;
      const { w, h } = this.size();
      const home = views(w, h).ext;
      const moved =
        tg.distanceTo(home.t) > 0.8 ||
        Math.abs(this.camera.position.distanceTo(tg) - home.p.distanceTo(home.t)) > 4;
      if (moved !== this.moved) {
        this.moved = moved;
        this.onMovedChange?.(moved);
      }
    } else if (this.moved && this.mode === "inside") {
      this.moved = false;
      this.onMovedChange?.(false);
    }

    // gentle idle drift on the exterior view (not while you're looking at something up close)
    if (
      this.mode === "outside" &&
      !this.tweens.length &&
      anim &&
      this.controls.enabled &&
      !this.moved
    ) {
      this.controls.autoRotate = now - this.lastInteraction > IDLE_DRIFT_AFTER_MS;
      this.controls.autoRotateSpeed = 0.35;
    } else if (this.controls.autoRotate) this.controls.autoRotate = false;

    m.homey.update(t, this.eveK, anim, m.walls.scale.y);
    m.coast.update(t, anim);
    m.chores.update(t, anim);
    this.placeGauges();
    this.updateLabels();
  }
}
