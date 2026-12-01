/**
 * The setting: the house stands a little back from a Kerala beach. The lawn runs out into low grassy
 * land, a sandy beach and the sea fill the view behind the house, low headlands rise to either side,
 * and the horizon fades into haze. Plus the clouds the camera dives through when the app opens.
 *
 * Built after the prototype's house (its own seeded noise; the prototype's RNG sequence is unchanged).
 * One terrain mesh, one sea, a handful of cloud sprites shown only during the intro.
 */
import * as THREE from "three";
import { keepSeparate } from "../builder";
import type { BuildCtx } from "../context";

export interface Coast {
  clouds: THREE.Group;
  /** White by day; warm peach at dusk (more solid, so the dark sky behind doesn't turn them grey). */
  setCloudLook(evening: boolean): void;
  sea: THREE.Mesh;
  update(t: number, anim: boolean): void;
}

/** Small value-noise helpers (seeded, deterministic). */
function makeNoise(seed: number) {
  let s = seed;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const perm = Array.from({ length: 512 }, next);
  const hash = (x: number, y: number) => perm[(((x * 73856093) ^ (y * 19349663)) >>> 0) % 512];
  const sm = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      xf = x - xi,
      yf = y - yi;
    const a = hash(xi, yi),
      b = hash(xi + 1, yi),
      c = hash(xi, yi + 1),
      d = hash(xi + 1, yi + 1);
    return a + (b - a) * sm(xf) + (c - a) * sm(yf) + (a - b - c + d) * sm(xf) * sm(yf);
  };
  const fbm = (x: number, y: number) => {
    let v = 0,
      a = 0.5,
      f = 1;
    for (let i = 0; i < 5; i++) {
      v += a * noise(x * f, y * f);
      f *= 2.03;
      a *= 0.5;
    }
    return v;
  };
  return { next, fbm };
}

const SEA_LEVEL = -1.3;

export function buildCoast(ctx: BuildCtx): Coast {
  const { M } = ctx;
  const { next: rnd, fbm } = makeNoise(4242);
  const grassTile = M.grass.tile ?? 4;

  // ---------------- land: a ring from inside the compound out to the horizon ----------------
  const R0 = 30,
    R1 = 460,
    NR = 72,
    NT = 240;
  const pos: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    grassy: number[] = [],
    idx: number[] = [];
  const lawn = new THREE.Color(1, 1, 1);
  const field = new THREE.Color(0.78, 0.84, 0.62);
  const hill = new THREE.Color(0.32, 0.45, 0.26);
  const far = new THREE.Color(0.4, 0.48, 0.5);
  // (the scene is lit brightly, so the sand is darker here than it looks)
  const sand = new THREE.Color(0.44, 0.35, 0.21);
  const wetSand = new THREE.Color(0.32, 0.27, 0.19);
  const c = new THREE.Color();
  for (let i = 0; i <= NR; i++) {
    const kr = i / NR,
      r = R0 + (R1 - R0) * Math.pow(kr, 1.7);
    for (let j = 0; j <= NT; j++) {
      const th = (j / NT) * Math.PI * 2;
      const x = Math.cos(th) * r,
        z = Math.sin(th) * r;
      // "behind the house" as seen from the usual camera is towards -x,-z: the sea is that way
      const vv = (x + z) / Math.SQRT2,
        ww = (x - z) / Math.SQRT2;
      const rise = Math.min(1, Math.max(0, (r - 48) / 60));
      let h = Math.max(0, fbm(x * 0.025 + 10, z * 0.025) - 0.4) * 10 * rise;
      // headlands either side of the bay, and higher ground inland (in front of the house)
      const sideHill =
        Math.pow(Math.min(1, Math.abs(ww) / 260), 1.6) *
        70 *
        Math.min(1, Math.max(0, (r - 120) / 200));
      const inland = Math.min(1, Math.max(0, (vv - 60) / 260)) * 55;
      h += (sideHill + inland) * (0.6 + 0.8 * fbm(x * 0.008, z * 0.008 + 3));
      const shore = -82 + 9 * Math.sin(ww / 34) + 5 * Math.sin(ww / 13);
      let s = 0;
      if (vv < shore) {
        // the beach slopes into the sea; out on the headlands it's a low cliff instead
        const cliff = Math.min(1, Math.abs(ww) / 240);
        h = Math.min(h * cliff * 1.2, (vv - shore) * (0.18 + cliff * 0.4)) - 0.2;
      }
      const toShore = vv - shore;
      if (toShore < 14 && toShore > -18) s = Math.max(0, 1 - Math.abs(toShore - 1) / 15);
      // under the lawn: never below it (it's a flat square at y = 0)
      if (Math.abs(x) < 46 && Math.abs(z) < 46) h = Math.max(h, 0.03);
      else if (r < 70) h = Math.max(h, 0.03);
      pos.push(x, h, z);
      uv.push((x + 45) / grassTile, (45 - z) / grassTile);
      // colour: the lawn's own grass near the house, fading to fields, hills and haze; sand at the shore
      const d = Math.min(1, Math.max(0, (r - 40) / 90));
      c.copy(lawn).lerp(field, d);
      if (h > 6) c.lerp(hill, Math.min(1, (h - 6) / 30));
      if (r > 220) c.lerp(far, Math.min(1, (r - 220) / 220));
      if (s > 0) c.lerp(toShore < 0 ? wetSand : sand, Math.min(1, s * 1.3));
      col.push(c.r, c.g, c.b);
      grassy.push(Math.max(0, 1 - s * 1.5) * (1 - Math.min(1, Math.max(0, (r - 70) / 110))));
    }
  }
  for (let i = 0; i < NR; i++)
    for (let j = 0; j < NT; j++) {
      const a = i * (NT + 1) + j,
        b = a + 1,
        cc = a + NT + 1,
        d = cc + 1;
      idx.push(a, b, cc, b, d, cc);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("grassy", new THREE.Float32BufferAttribute(grassy, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // the lawn's own grass texture (so the edge of the lawn disappears), fading out where it's sand or far away
  const landMat = (M.grass.m as THREE.MeshStandardMaterial).clone();
  landMat.vertexColors = true;
  landMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float grassy;\nvarying float vGrassy;",
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGrassy = grassy;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vGrassy;")
      .replace(
        "#include <map_fragment>",
        "#ifdef USE_MAP\n  vec4 sampledDiffuseColor = texture2D( map, vMapUv );\n  diffuseColor *= mix( vec4( 1.0 ), sampledDiffuseColor, vGrassy );\n#endif",
      );
  };
  landMat.customProgramCacheKey = () => "veedu-land";
  const land = keepSeparate(new THREE.Mesh(geo, landMat));
  land.receiveShadow = true;
  land.castShadow = false;
  land.name = "land";
  ctx.root.add(land);

  // ---------------- the sea ----------------
  const ripple = document.createElement("canvas");
  ripple.width = ripple.height = 256;
  {
    const g = ripple.getContext("2d")!;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 700; i++) {
      const x = rnd() * 256,
        y = rnd() * 256,
        w = 6 + rnd() * 22;
      g.strokeStyle = `rgba(${rnd() < 0.5 ? "190,220,230" : "120,160,175"},${0.25 + rnd() * 0.35})`;
      g.lineWidth = 1 + rnd() * 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + w / 2, y - 2 - rnd() * 2, x + w, y);
      g.stroke();
    }
  }
  const seaTex = new THREE.CanvasTexture(ripple);
  seaTex.wrapS = seaTex.wrapT = THREE.RepeatWrapping;
  seaTex.repeat.set(220, 220);
  seaTex.anisotropy = 4;
  const sea = keepSeparate(
    new THREE.Mesh(
      new THREE.PlaneGeometry(4000, 4000),
      new THREE.MeshStandardMaterial({
        color: 0x1d6f86,
        map: seaTex,
        roughness: 0.28,
        metalness: 0.12,
      }),
    ),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = SEA_LEVEL;
  sea.castShadow = false;
  sea.receiveShadow = false;
  sea.name = "sea";
  ctx.root.add(sea);

  // ---------------- intro clouds (hidden except while the camera dives through them) ----------------
  // two versions of the same puffs: soft for daylight, denser for dusk (so the peach isn't muddied
  // by the dark sky showing through)
  const puffs = Array.from({ length: 30 }, () => ({
    px: 46 + rnd() * 164,
    py: 96 + rnd() * 80,
    pr: 26 + rnd() * 56,
  }));
  const drawClouds = (dense: boolean) => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 256;
    const g = cv.getContext("2d")!;
    for (const { px, py, pr } of puffs) {
      const gr = g.createRadialGradient(px, py - pr * 0.2, 0, px, py, pr);
      gr.addColorStop(0, `rgba(255,255,255,${dense ? 0.95 : 0.6})`);
      gr.addColorStop(0.6, `rgba(250,250,252,${dense ? 0.6 : 0.35})`);
      gr.addColorStop(1, "rgba(240,242,248,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 256);
    }
    // soft shaded undersides (warm rose at dusk, grey by day)
    g.globalCompositeOperation = "source-atop";
    const shade = g.createLinearGradient(0, 90, 0, 220);
    shade.addColorStop(0, "rgba(255,255,255,0)");
    shade.addColorStop(1, dense ? "rgba(200,120,130,0.4)" : "rgba(150,160,180,0.45)");
    g.fillStyle = shade;
    g.fillRect(0, 0, 256, 256);
    return cv;
  };
  const cloudCanvas = drawClouds(false);
  const duskTex = new THREE.CanvasTexture(drawClouds(true));
  const cloudTex = new THREE.CanvasTexture(cloudCanvas);
  const clouds = keepSeparate(new THREE.Group());
  clouds.name = "intro-clouds";
  // not tone-mapped: the colour is used exactly as given (tone mapping greys out the peach)
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudTex,
    transparent: true,
    depthWrite: false,
    fog: false,
    opacity: 0.92,
    toneMapped: false,
  });
  for (let i = 0; i < 46; i++) {
    const sp = new THREE.Sprite(cloudMat);
    const a = rnd() * Math.PI * 2,
      r = Math.sqrt(rnd()) * 85;
    sp.position.set(25 + Math.cos(a) * r, 50 + rnd() * 34, 45 + Math.sin(a) * r);
    sp.scale.set(38 + rnd() * 34, 26 + rnd() * 20, 1);
    clouds.add(sp);
  }
  clouds.visible = false;
  ctx.root.add(clouds);

  function update(t: number, anim: boolean) {
    if (anim) seaTex.offset.set((t * 0.0016) % 1, (t * 0.0011) % 1);
  }
  let cloudEvening: boolean | null = null;
  function setCloudLook(evening: boolean) {
    if (evening === cloudEvening) return;
    cloudEvening = evening;
    cloudMat.map = evening ? duskTex : cloudTex;
    cloudMat.color.setHex(evening ? 0xffb48c : 0xfbfbfd);
    cloudMat.opacity = evening ? 1 : 0.92;
    cloudMat.needsUpdate = true;
  }
  return { clouds, sea, update, setCloudLook };
}
