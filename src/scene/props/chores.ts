/**
 * The wash area and kitchen show how the chores are going (see src/lib/chores.ts): each chore has an
 * object that changes as it comes due, and a point where its gauge floats.
 *
 *   laundry   a pile of clothes grows beside the washing machine (a sock slides off when due)
 *   dishes    plates, bowls and cups stack up in and beside the sink
 *   trash     a pedal bin by the fridge fills; the lid lifts, then bags overflow onto the floor
 *   fridge    takeout boxes pile up on top of the fridge
 *   vacuum    dust (and dust bunnies) settle on the wash-area floor
 *   mop       the floor loses its shine and footprints show
 *   bathroom  a toilet in the corner gives off cartoon green wisps (and a fly or two)
 *   sheets    a neat folded stack on a bench becomes a rumpled, then messy, pile
 *
 * Fixed pieces use shared materials so they merge into the house's existing draw calls; the parts that
 * change are instanced or few. Built after the prototype with its own seeded RNG.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { keepSeparate } from "../builder";
import type { BuildCtx } from "../context";
import { P } from "../config";
import { CHORE_KEYS, type ChoreKey } from "@/lib/chores";

export interface ChoreScene {
  /** Where each chore's gauge floats (world space). */
  anchors: Record<ChoreKey, THREE.Vector3>;
  /** 0 = just done … 1 = due (and a little beyond when overdue). */
  set(levels: Partial<Record<ChoreKey, number>>): void;
  update(t: number, anim: boolean): void;
}

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ramp = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));

export function buildChores(
  ctx: BuildCtx,
  washFloor: THREE.MeshStandardMaterial | undefined,
): ChoreScene {
  const { b, M, color, root } = ctx;
  let seed = 909;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    v = new THREE.Vector3(),
    sc = new THREE.Vector3(),
    e = new THREE.Euler(),
    col = new THREE.Color();
  const group = (name: string) => {
    const g = keepSeparate(new THREE.Group());
    g.name = name;
    root.add(g);
    return g;
  };
  const porcelain = color({ color: 0xf4f2ec, roughness: 0.25, metalness: 0.05 });
  const plasticGrey = color({ color: 0x5b6067, roughness: 0.55 });
  const plasticRed = color({ color: 0xa8402f, roughness: 0.5 });
  const steel = color({ color: 0xb9bdc2, roughness: 0.3, metalness: 0.7 });
  const wood = M.teak;

  // ================= laundry: a pile of clothes beside the machine =================
  const garmentGeo = (() => {
    const g = new THREE.SphereGeometry(0.22, 12, 8);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k),
        y = p.getY(k),
        z = p.getZ(k);
      // a squashed, softly folded blob
      p.setXYZ(k, x * 1.2, y * 0.3 + 0.022 * Math.sin(x * 28 + z * 21), z * 0.92);
    }
    g.computeVertexNormals();
    return g;
  })();
  // (darker than they look: the scene is lit brightly)
  const laundryColors = [
    0x6e675c, 0x22324a, 0x4b4946, 0x6a4230, 0x48543c, 0x7d776c, 0x2e3a4c, 0x5a5550, 0x705a45,
    0x3c4858,
  ];
  const PILE = 28;
  // one mesh, garments in order bottom-up with their colours baked in: a stage is just a draw count
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < PILE; i++) {
    const layer = Math.floor(i / 5);
    const a = rnd() * Math.PI * 2,
      r = Math.max(0.02, 0.3 - layer * 0.05) * Math.sqrt(rnd());
    const s = 0.85 + rnd() * 0.35;
    m4.compose(
      v.set(
        6.42 + Math.cos(a) * r,
        P + 0.05 + layer * 0.095 + rnd() * 0.03,
        0.95 + Math.sin(a) * r,
      ),
      q.setFromEuler(e.set((rnd() - 0.5) * 0.5, rnd() * 6.28, (rnd() - 0.5) * 0.5)),
      sc.setScalar(s),
    );
    const g = garmentGeo.clone().applyMatrix4(m4).toNonIndexed();
    col.setHex(laundryColors[i % laundryColors.length]);
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) cols.set([col.r, col.g, col.b], k * 3);
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    parts.push(g);
  }
  const perGarment = parts[0].attributes.position.count;
  const pileGeo = mergeGeometries(parts);
  const pile = new THREE.Mesh(pileGeo, std({ color: 0xffffff, roughness: 1, vertexColors: true }));
  pile.castShadow = pile.receiveShadow = true;
  const laundry = group("chore-laundry");
  laundry.add(pile);
  const sock = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.03, 0.12, 4, 8),
    std({ color: 0xe8e2d6, roughness: 1 }),
  );
  sock.rotation.set(Math.PI / 2, 0, 0.8);
  sock.position.set(6.05, P + 0.03, 1.18);
  laundry.add(sock);

  // ================= vacuum and mop, leaning on the hall-side wall, well apart =================
  {
    // upright vacuum against the wall, near the kitchen corner
    const x = 3.22,
      z = -0.82;
    const base = b.box(plasticGrey, 0.3, 0.08, 0.26, x + 0.02, P, z);
    base.rotation.y = -0.15;
    b.box(plasticRed, 0.16, 0.52, 0.18, x - 0.02, P + 0.08, z);
    b.cyl(steel, 0.016, 0.016, 0.62, x - 0.04, P + 0.6, z, null, 8).rotation.z = -0.08;
    b.box(plasticGrey, 0.14, 0.035, 0.035, x - 0.07, P + 1.22, z);
    b.cyl(
      color({ color: 0x2a2d31, roughness: 0.6 }),
      0.045,
      0.045,
      0.05,
      x + 0.1,
      P,
      z + 0.1,
      null,
      12,
    ).rotation.x = Math.PI / 2;
    // mop and its bucket, a metre along the same wall (before the doorway)
    const mx = 3.18,
      mz = 0.42;
    const handle = b.cyl(wood, 0.014, 0.014, 1.35, mx, P + 0.08, mz, null, 8);
    handle.rotation.z = -0.1;
    const head = b.cyl(
      color({ color: 0xe6dfcf, roughness: 1 }),
      0.08,
      0.11,
      0.12,
      mx + 0.07,
      P,
      mz,
      null,
      12,
    );
    head.scale.set(1, 1, 0.7);
    b.cyl(
      color({ color: 0x2f6fa3, roughness: 0.4 }),
      0.17,
      0.14,
      0.26,
      3.5,
      P,
      0.0,
      null,
      16,
      true,
    );
    b.cyl(
      color({ color: 0x2a5a86, roughness: 0.2 }),
      0.15,
      0.15,
      0.01,
      3.5,
      P + 0.2,
      0.0,
      null,
      16,
    );
  }

  // ================= floor: dust (vacuum) and lost shine / footprints (mop) =================
  const floorDecal = (
    draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
    y: number,
  ) => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    draw(c.getContext("2d")!, 512, 512);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      roughness: 1,
      opacity: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const m = keepSeparate(new THREE.Mesh(new THREE.PlaneGeometry(3.7, 3.7), mat));
    m.rotation.x = -Math.PI / 2;
    m.position.set(5.0, P + y, 1.0);
    m.receiveShadow = true;
    m.castShadow = false;
    m.visible = false;
    root.add(m);
    return m;
  };
  const dust = floorDecal((g, w, h) => {
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * w,
        y = rnd() * h;
      // denser along the walls and in the corners, where dust really gathers
      const edge = Math.min(x, y, w - x, h - y) / (w / 2);
      if (rnd() < edge * 0.75) continue;
      g.fillStyle = `rgba(${150 + rnd() * 40},${140 + rnd() * 35},${125 + rnd() * 30},${0.25 + rnd() * 0.45})`;
      g.beginPath();
      g.arc(x, y, 0.6 + rnd() * 1.8, 0, 7);
      g.fill();
    }
    // a soft grey film
    const gr = g.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.7);
    gr.addColorStop(0, "rgba(170,160,145,0.05)");
    gr.addColorStop(1, "rgba(170,160,145,0.28)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }, 0.004);
  const smudge = floorDecal((g, w, h) => {
    // a trail of footprints and a few drips, dull against the polished floor
    g.fillStyle = "rgba(60,40,30,0.32)";
    for (let i = 0; i < 9; i++) {
      const x = 90 + i * 40 + (i % 2) * 18,
        y = 380 - i * 32;
      g.save();
      g.translate(x, y);
      g.rotate(-0.6);
      g.beginPath();
      g.ellipse(0, 0, 9, 18, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.ellipse(0, -24, 7, 7, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(70,50,35,${0.12 + rnd() * 0.15})`;
      g.beginPath();
      g.ellipse(rnd() * w, rnd() * h, 10 + rnd() * 30, 6 + rnd() * 16, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }, 0.006);
  // dust bunnies in the corners
  const bunnyGeo = new THREE.IcosahedronGeometry(0.05, 1);
  const bunnies = keepSeparate(
    new THREE.InstancedMesh(
      bunnyGeo,
      std({ color: 0xa79f93, roughness: 1, transparent: true, opacity: 0.85 }),
      6,
    ),
  );
  [
    [3.3, -0.75],
    [6.75, 2.75],
    [3.3, 2.75],
    [5.6, -0.8],
    [4.2, 2.8],
    [6.7, 1.6],
  ].forEach(([x, z], i) => {
    bunnies.setMatrixAt(
      i,
      m4.compose(
        v.set(x, P + 0.03, z),
        q.identity(),
        sc.set(1 + rnd() * 0.6, 0.6, 1 + rnd() * 0.6),
      ),
    );
  });
  bunnies.visible = false;
  root.add(bunnies);
  const floorRoughness = washFloor?.roughness ?? 0.8;

  // ================= bathroom: a toilet in the corner, and its cartoon smell =================
  {
    const x = 6.5,
      z = 2.42;
    // tank against the side wall, bowl in front of it (facing into the room)
    b.box(porcelain, 0.2, 0.42, 0.44, x + 0.32, P + 0.38, z);
    b.box(porcelain, 0.22, 0.04, 0.46, x + 0.32, P + 0.8, z);
    b.box(steel, 0.02, 0.02, 0.06, x + 0.2, P + 0.72, z - 0.15);
    b.cyl(porcelain, 0.12, 0.1, 0.36, x + 0.08, P, z, null, 18);
    const bowl = b.cyl(porcelain, 0.2, 0.15, 0.1, x + 0.02, P + 0.32, z, null, 20);
    bowl.scale.set(1.25, 1, 1);
    const seat = b.cyl(
      color({ color: 0xece6da, roughness: 0.4 }),
      0.2,
      0.2,
      0.025,
      x + 0.02,
      P + 0.42,
      z,
      null,
      20,
      true,
    );
    seat.scale.set(1.25, 1, 1);
    b.box(color({ color: 0xece6da, roughness: 0.4 }), 0.04, 0.32, 0.36, x + 0.24, P + 0.45, z);
    // a small bath mat
    b.box(color({ color: 0x7d8f6a, roughness: 1 }), 0.42, 0.01, 0.6, x - 0.32, P, z).castShadow =
      false;
  }
  const stinkTex = (() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.strokeStyle = "rgba(120,200,70,0.95)";
    g.lineWidth = 7;
    g.lineCap = "round";
    g.beginPath();
    for (let y = 120; y > 8; y -= 2) {
      const x = 32 + 13 * Math.sin(y / 14);
      if (y === 120) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.strokeStyle = "rgba(200,240,150,0.7)";
    g.lineWidth = 2.5;
    g.stroke();
    return new THREE.CanvasTexture(c);
  })();
  const stinkMat = new THREE.SpriteMaterial({
    map: stinkTex,
    transparent: true,
    depthWrite: false,
    opacity: 0,
  });
  const stink = group("chore-bathroom");
  const wisps: { s: THREE.Sprite; ph: number; dx: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Sprite(stinkMat);
    s.scale.set(0.16, 0.32, 1);
    stink.add(s);
    wisps.push({ s, ph: i / 4, dx: (i - 1.5) * 0.09 });
  }
  const flyGeo = new THREE.SphereGeometry(0.012, 6, 4);
  const flies = [0, 1].map(() => {
    const f = new THREE.Mesh(flyGeo, std({ color: 0x1b1b1b, roughness: 0.5 }));
    stink.add(f);
    return f;
  });
  stink.visible = false;

  // ================= sheets: a bench on the far side with a stack of sheets =================
  {
    const x = 3.32,
      z = 2.12;
    b.box(wood, 0.42, 0.05, 1.0, x, P + 0.4, z);
    for (const dz of [-0.42, 0.42]) b.box(wood, 0.36, 0.4, 0.06, x, P, z + dz);
    b.box(wood, 0.34, 0.03, 0.88, x, P + 0.12, z); // a shelf underneath
  }
  // (deeper than they look: the scene is lit brightly)
  const sheetColors = [0xb9b2a4, 0x5f7a96, 0xa88f6c, 0x8f7a90];
  const neat = group("chore-sheets-neat");
  sheetColors.forEach((c, i) => {
    // a folded sheet: a soft slab with a darker fold line
    const s = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.07, 0.4, 1, 1, 1),
      std({ color: c, roughness: 0.95 }),
    );
    s.position.set(3.32 + (rnd() - 0.5) * 0.02, P + 0.46 + i * 0.07, 2.12 + (rnd() - 0.5) * 0.02);
    s.rotation.y = (rnd() - 0.5) * 0.06;
    s.castShadow = s.receiveShadow = true;
    neat.add(s);
  });
  const rumpled = group("chore-sheets-rumpled");
  const messy = group("chore-sheets-messy");
  {
    const drape = (seedShift: number, h: number, spread: number) => {
      const g = new THREE.PlaneGeometry(0.75, 0.8, 18, 18);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k),
          y = p.getY(k);
        const r = Math.hypot(x, y);
        // a heap in the middle, folds and wrinkles, hanging over the bench's edge
        const lift =
          Math.max(0, h - r * spread) +
          0.03 * Math.sin(x * 19 + seedShift) * Math.cos(y * 17 - seedShift);
        p.setXYZ(k, x, lift - Math.max(0, Math.abs(x) - 0.2) * 0.9, y);
      }
      g.computeVertexNormals();
      return g;
    };
    const a = new THREE.Mesh(
      drape(1, 0.12, 0.35),
      std({ color: 0xb9b2a4, roughness: 1, side: THREE.DoubleSide }),
    );
    a.position.set(3.32, P + 0.43, 2.12);
    a.castShadow = a.receiveShadow = true;
    rumpled.add(a);
    // in the rumpled stage, two folded sheets are still underneath
    for (let i = 0; i < 2; i++) {
      const s = neat.children[i].clone();
      rumpled.add(s);
    }
    const m1 = new THREE.Mesh(
      drape(2.3, 0.26, 0.6),
      std({ color: 0x4a6480, roughness: 1, side: THREE.DoubleSide }),
    );
    m1.position.set(3.32, P + 0.43, 2.1);
    const m2 = new THREE.Mesh(
      drape(4.1, 0.2, 0.5),
      std({ color: 0x8f887c, roughness: 1, side: THREE.DoubleSide }),
    );
    m2.position.set(3.3, P + 0.5, 2.2);
    m2.rotation.y = 0.9;
    const pillow = new THREE.Mesh(garmentGeo, std({ color: 0xa88f6c, roughness: 1 }));
    pillow.position.set(3.38, P + 0.62, 2.02);
    pillow.scale.set(0.7, 0.9, 0.55);
    // one corner trailing to the floor
    const trail = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.5, 4, 8),
      std({ color: 0x5f7a96, roughness: 1, side: THREE.DoubleSide }),
    );
    trail.position.set(3.58, P + 0.22, 2.4);
    trail.rotation.set(0.15, 0.3, 0.12);
    for (const m of [m1, m2, pillow, trail]) {
      m.castShadow = m.receiveShadow = true;
      messy.add(m);
    }
  }

  // ================= trash: a pedal bin by the fridge =================
  const binX = 6.62,
    binZ = -2.32;
  {
    b.cyl(steel, 0.19, 0.17, 0.52, binX, P, binZ, null, 22);
    b.box(plasticGrey, 0.1, 0.02, 0.08, binX - 0.2, P, binZ);
  }
  const trash = group("chore-trash");
  const lid = new THREE.Group();
  lid.position.set(binX + 0.19, P + 0.53, binZ); // hinged at the back
  trash.add(lid);
  const lidMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.195, 0.195, 0.035, 22),
    std({ color: 0xc4c8cd, roughness: 0.3, metalness: 0.7 }),
  );
  lidMesh.position.set(-0.19, 0.0175, 0);
  lidMesh.castShadow = true;
  lid.add(lidMesh);
  const fill = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.165, 1, 16),
    std({ color: 0x24272b, roughness: 0.5 }),
  );
  trash.add(fill);
  const bagGeo = (() => {
    const g = new THREE.SphereGeometry(0.15, 12, 9);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k);
      // a tied bin bag: a knot on top
      p.setY(k, y * (y > 0.1 ? 1.4 : 1));
    }
    g.computeVertexNormals();
    return g;
  })();
  const bagMat = std({ color: 0x2b2e33, roughness: 0.35, metalness: 0.1 });
  const overflow = new THREE.Group();
  trash.add(overflow);
  for (const [dx, dy, dz, s] of [
    [-0.02, 0.6, 0.02, 1],
    [0.05, 0.72, -0.06, 0.8],
    [-0.36, 0.12, 0.22, 0.95],
  ]) {
    const bag = new THREE.Mesh(bagGeo, bagMat);
    bag.position.set(binX + dx, P + dy, binZ + dz);
    bag.scale.setScalar(s);
    bag.rotation.y = rnd() * 6;
    bag.castShadow = true;
    overflow.add(bag);
  }
  // a banana peel on the floor for good measure
  const peel = new THREE.Mesh(
    new THREE.TorusGeometry(0.05, 0.015, 6, 10, Math.PI * 1.3),
    std({ color: 0xe3c344, roughness: 0.6 }),
  );
  peel.rotation.x = Math.PI / 2;
  peel.position.set(binX - 0.32, P + 0.015, binZ - 0.22);
  overflow.add(peel);

  // ================= fridge: takeout boxes on top =================
  const fridgeTop = P + 1.85;
  const boxes = group("chore-fridge");
  const boxSpec: [number, number, number, number, number, number][] = [
    // x, z, w, h, d, colour
    [6.55, -1.6, 0.22, 0.09, 0.2, 0xf3eee4],
    [6.62, -1.42, 0.3, 0.05, 0.3, 0xc8a36b], // a pizza box
    [6.5, -1.65, 0.18, 0.08, 0.16, 0xf3eee4],
    [6.68, -1.7, 0.12, 0.12, 0.12, 0xe8e0cf],
  ];
  let stackY = fridgeTop;
  boxSpec.forEach(([x, z, w, h, d, c], i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std({ color: c, roughness: 0.8 }));
    m.position.set(x, stackY + h / 2, z);
    m.rotation.y = (rnd() - 0.5) * 0.5;
    if (i < 2) stackY += h;
    m.castShadow = true;
    boxes.add(m);
    // a red band on the white boxes
    if (c === 0xf3eee4) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.004, h * 0.25, d + 0.004),
        std({ color: 0xb23a2c, roughness: 0.7 }),
      );
      band.position.copy(m.position);
      band.rotation.copy(m.rotation);
      boxes.add(band);
    }
  });

  // ================= dishes: in and beside the sink =================
  const sinkX = 6.63,
    sinkZ = -4.15,
    top = P + 0.91;
  const plateGeo = new THREE.CylinderGeometry(0.11, 0.08, 0.018, 18);
  const bowlGeo = new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const cupGeo = new THREE.CylinderGeometry(0.04, 0.033, 0.09, 12);
  const dishMat = std({ color: 0xffffff, roughness: 0.3, side: THREE.DoubleSide });
  const plates = keepSeparate(new THREE.InstancedMesh(plateGeo, dishMat, 12));
  const bowls = keepSeparate(new THREE.InstancedMesh(bowlGeo, dishMat, 6));
  const cups = keepSeparate(new THREE.InstancedMesh(cupGeo, dishMat, 5));
  const dishColors = [0xf2efe8, 0xd6e2ea, 0xe9d7c0, 0xf2efe8, 0xcfd8c4];
  for (let i = 0; i < 12; i++) {
    // two stacks: in the basin, then on the counter beside it
    const inSink = i < 7;
    const k = inSink ? i : i - 7;
    m4.compose(
      v.set(
        inSink ? sinkX + (rnd() - 0.5) * 0.04 : sinkX - 0.02,
        (inSink ? top - 0.03 : top + 0.012) + k * 0.022,
        inSink ? sinkZ - 0.05 : sinkZ + 0.52,
      ),
      q.setFromEuler(e.set((rnd() - 0.5) * 0.15, rnd() * 6, (rnd() - 0.5) * 0.15)),
      sc.setScalar(1),
    );
    plates.setMatrixAt(i, m4);
    plates.setColorAt(i, col.setHex(dishColors[i % dishColors.length]));
  }
  for (let i = 0; i < 6; i++) {
    m4.compose(
      v.set(
        sinkX + 0.08 - (i % 2) * 0.14,
        top + 0.05 + Math.floor(i / 2) * 0.05,
        sinkZ + 0.12 - (i % 3) * 0.04,
      ),
      q.setFromEuler(e.set(Math.PI + (rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4)),
      sc.setScalar(1),
    );
    bowls.setMatrixAt(i, m4);
    bowls.setColorAt(i, col.setHex(dishColors[(i + 2) % dishColors.length]));
  }
  for (let i = 0; i < 5; i++) {
    m4.compose(
      v.set(
        sinkX + 0.1 - (i % 2) * 0.16,
        top + (i < 3 ? 0.05 : 0.11),
        sinkZ + 0.5 + (i % 3) * 0.08 - 0.1,
      ),
      q.setFromEuler(e.set(0, rnd() * 6, i === 4 ? 1.3 : 0)),
      sc.setScalar(1),
    );
    cups.setMatrixAt(i, m4);
    cups.setColorAt(i, col.setHex([0xb23a2c, 0x3d5874, 0xe2b85a, 0xf2efe8, 0x7d8f6a][i]));
  }
  const dishes = group("chore-dishes");
  for (const im of [plates, bowls, cups]) {
    im.castShadow = true;
    im.count = 0;
    dishes.add(im);
  }

  // ================= where the gauges float =================
  const anchors: Record<ChoreKey, THREE.Vector3> = {
    // on the object itself (its middle), so the gauge stays on it from any angle
    laundry: new THREE.Vector3(6.4, P + 0.35, 0.95),
    vacuum: new THREE.Vector3(3.22, P + 0.3, -0.82),
    mop: new THREE.Vector3(3.2, P + 1.25, 0.42),
    bathroom: new THREE.Vector3(6.55, P + 0.5, 2.42),
    sheets: new THREE.Vector3(3.32, P + 0.55, 2.12),
    trash: new THREE.Vector3(6.62, P + 0.3, -2.32),
    fridge: new THREE.Vector3(6.6, P + 0.95, -1.55),
    dishes: new THREE.Vector3(6.63, P + 0.98, -4.15),
  };

  // ================= state =================
  const level: Record<ChoreKey, number> = Object.fromEntries(
    CHORE_KEYS.map((k) => [k, 0]),
  ) as Record<ChoreKey, number>;
  function set(levels: Partial<Record<ChoreKey, number>>) {
    Object.assign(level, levels);
    // laundry: the pile grows; a sock slides off when it's due
    pileGeo.setDrawRange(0, Math.round(clamp01(level.laundry) * PILE) * perGarment);
    sock.visible = level.laundry >= 0.97;
    // dishes: plates first, then bowls, then cups (and the counter stack)
    const d = clamp01(level.dishes);
    plates.count = Math.round(d * 12);
    bowls.count = Math.round(ramp(d, 0.25, 1) * 6);
    cups.count = Math.round(ramp(d, 0.45, 1) * 5);
    for (const im of [plates, bowls, cups]) im.boundingSphere = null;
    // trash: the bag rises, the lid lifts, then it overflows
    const tr = clamp01(level.trash);
    const h = 0.04 + tr * 0.46;
    fill.scale.set(1, h, 1);
    fill.position.set(binX, P + 0.03 + h / 2, binZ);
    lid.rotation.z = level.trash >= 1 ? 1.25 : tr > 0.85 ? ramp(tr, 0.85, 1) * 0.5 : 0;
    overflow.visible = level.trash >= 1;
    // fridge: takeout boxes appear one by one
    showBoxes(clamp01(level.fridge));
    // floor
    const dv = ramp(level.vacuum, 0.35, 1);
    dust.visible = dv > 0;
    (dust.material as THREE.MeshStandardMaterial).opacity = dv;
    bunnies.visible = level.vacuum >= 0.8;
    const dm = ramp(level.mop, 0.4, 1);
    smudge.visible = dm > 0;
    (smudge.material as THREE.MeshStandardMaterial).opacity = dm * 0.9;
    // a freshly mopped floor shines; it dulls as mopping comes due
    if (washFloor) washFloor.roughness = floorRoughness * (0.45 + 0.55 * clamp01(level.mop));
    // bathroom
    stink.visible = level.bathroom >= 0.7;
    // sheets: neat → rumpled → messy
    neat.visible = level.sheets < 0.55;
    rumpled.visible = level.sheets >= 0.55 && level.sheets < 0.9;
    messy.visible = level.sheets >= 0.9;
  }
  const boxIndexOfChild: number[] = [];
  {
    let bi = -1;
    boxes.children.forEach((m) => {
      const isBand =
        Math.abs(
          ((m as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex() - 0xb23a2c,
        ) < 1;
      if (!isBand) bi++;
      boxIndexOfChild.push(bi);
    });
  }
  // which takeout boxes show (a box and its red band share an index)
  function showBoxes(f: number) {
    boxes.children.forEach((m, i) => (m.visible = f >= [0.35, 0.6, 0.85, 1][boxIndexOfChild[i]]));
  }

  function update(t: number, anim: boolean) {
    if (stink.visible) {
      const k = ramp(level.bathroom, 0.7, 1);
      stinkMat.opacity = 0.25 + 0.6 * k;
      for (const w of wisps) {
        const p = anim ? (t * 0.45 + w.ph) % 1 : w.ph;
        w.s.position.set(
          6.5 + w.dx + (anim ? 0.04 * Math.sin(t * 2 + w.ph * 9) : 0),
          P + 0.55 + p * 0.7,
          2.42 + w.dx * 0.6,
        );
        w.s.material.rotation = 0.15 * Math.sin(t * 1.5 + w.ph * 7);
        w.s.scale.set(0.14 + p * 0.06, 0.3 + p * 0.08, 1);
      }
      flies.forEach((f, i) => {
        f.visible = level.bathroom >= 1;
        const a = anim ? t * (2.4 + i) + i * 3 : i * 3;
        f.position.set(
          6.5 + 0.18 * Math.cos(a),
          P + 0.75 + 0.08 * Math.sin(a * 1.7),
          2.42 + 0.18 * Math.sin(a),
        );
      });
    }
  }

  set({});
  return { anchors, set, update };
}
