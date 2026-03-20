// ============================================================
// 极速飞车 - SPEED RACER - Bloom/Neon Engine
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { WORLDS, LEVELS } from './levels.js';
import { audioManager } from './audio.js';

const CFG = {
  trackWidth: 14, barrierH: 2.5, maxSpeed: 300,
  accel: 100, brake: 160, decel: 25,
  steerSpd: 3.2, driftSteerMul: 1.6, driftFriction: 0.985, driftMinSpd: 40,
  nitroMul: 1.7, nitroDrain: 22, nitroGainDrift: 18, maxNitro: 100,
  camDist: 16, camH: 6, camLook: 12, segments: 300,
  bloomStr: 1.8, bloomRad: 0.6, bloomThresh: 0.2,
};

// ==================== SAVE ====================
const Save = {
  load() { try { return JSON.parse(localStorage.getItem('srSave')) || { ul: 0, s: {}, t: {} }; } catch { return { ul: 0, s: {}, t: {} }; } },
  save(d) { try { localStorage.setItem('srSave', JSON.stringify(d)); } catch {} }
};

// ==================== TRACK ====================
class Track {
  constructor(ld) { this.ld = ld; this.w = ld.trackWidth || CFG.trackWidth; this.curve = null; this.len = 0; this.objs = []; }

  build(scene) {
    const pts = this.ld.trackPoints.map(p => new THREE.Vector3(p[0], p[1], p[2]));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
    this.len = 0;
    let prev = this.curve.getPoint(0);
    for (let i = 1; i <= 1000; i++) { const p = this.curve.getPoint(i / 1000); this.len += prev.distanceTo(p); prev = p; }
    this._buildRoad(scene);
    this._buildBarriers(scene);
    this._buildEnv(scene);
    this._buildStart(scene);
  }

  _buildRoad(scene) {
    const S = CFG.segments, hw = this.w / 2;
    const v = [], idx = [], c = [];
    for (let i = 0; i <= S; i++) {
      const t = i / S;
      const pt = this.curve.getPoint(t);
      const tan = this.curve.getTangent(t).normalize();
      const R = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
      const L = pt.clone().add(R.clone().multiplyScalar(-hw));
      const Rp = pt.clone().add(R.clone().multiplyScalar(hw));
      v.push(L.x, L.y + 0.01, L.z, pt.x, pt.y + 0.01, pt.z, Rp.x, Rp.y + 0.01, Rp.z);
      const bv = 0.12 + Math.sin(t * S * 0.5) * 0.015;
      const dash = (Math.floor(t * S * 2) % 4) < 2;
      c.push(bv, bv, bv + 0.01, 1);
      c.push(dash ? 0.7 : bv, dash ? 0.6 : bv, dash ? 0.05 : bv + 0.01, 1);
      c.push(bv, bv, bv + 0.01, 1);
      if (i < S) { const b = i * 3; idx.push(b, b+1, b+3, b+1, b+4, b+3, b+1, b+2, b+4, b+2, b+5, b+4); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
    geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 }));
    mesh.receiveShadow = true;
    scene.add(mesh); this.objs.push(mesh);
    this._buildGlowEdges(scene, S);
  }

  _buildGlowEdges(scene, S) {
    const hw = this.w / 2;
    const env = this.ld.envType || 'city';
    let ec = env.includes('neon') ? [0xff00ff, 0xaa00ff] : env.includes('space') ? [0x00ffcc, 0x00ff66] :
      env.includes('beach') ? [0x00ffdd, 0x00aaff] : env.includes('mountain') ? [0xffcc00, 0xff6600] : [0x00ddff, 0x0066ff];

    for (const side of [-1, 1]) {
      const sv = [], sc = [], si = [];
      for (let i = 0; i <= S; i++) {
        const t = i / S;
        const pt = this.curve.getPoint(t), tan = this.curve.getTangent(t).normalize();
        const R = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
        const edge = pt.clone().add(R.clone().multiplyScalar(hw * side));
        const inner = edge.clone().add(R.clone().multiplyScalar(-0.5 * side));
        const outer = edge.clone().add(R.clone().multiplyScalar(0.5 * side));
        sv.push(inner.x, inner.y + 0.04, inner.z, outer.x, outer.y + 0.04, outer.z);
        const pulse = 0.5 + 0.5 * Math.sin(t * 30);
        const col = new THREE.Color(ec[0]).lerp(new THREE.Color(ec[1]), pulse);
        sc.push(col.r * 0.2, col.g * 0.2, col.b * 0.2, col.r, col.g, col.b);
        if (i < S) { const b = i * 2; si.push(b, b+1, b+2, b+1, b+3, b+2); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(sv, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
      geo.setIndex(si);
      // Emissive = glow through bloom
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
      const m = new THREE.Mesh(geo, mat); scene.add(m); this.objs.push(m);
    }
  }

  _buildBarriers(scene) {
    const S = CFG.segments, hw = this.w / 2, bh = CFG.barrierH;
    const env = this.ld.envType || 'city';
    const ec = env.includes('neon') ? 0xff00cc : env.includes('space') ? 0x00ffaa : 0x0088ff;

    for (const side of [-1, 1]) {
      const v = [], n = [], c = [], idx = [];
      for (let i = 0; i <= S; i++) {
        const t = i / S;
        const pt = this.curve.getPoint(t), tan = this.curve.getTangent(t).normalize();
        const R = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
        const edge = pt.clone().add(R.clone().multiplyScalar((hw + 0.3) * side));
        v.push(edge.x, edge.y, edge.z, edge.x, edge.y + bh, edge.z);
        n.push(R.x * side, 0, R.z * side, R.x * side, 0, R.z * side);
        const stripe = Math.floor(t * S * 1.5) % 3;
        const col = new THREE.Color(ec);
        if (stripe === 0) { c.push(col.r, col.g, col.b, col.r * 1.5, col.g * 1.5, col.b * 1.5); }
        else if (stripe === 1) { c.push(0.6, 0.6, 0.65, 0.9, 0.9, 0.95); }
        else { c.push(col.r * 0.5, col.g * 0.5, col.b * 0.5, col.r * 0.8, col.g * 0.8, col.b * 0.8); }
        if (i < S) { const b = i * 2; idx.push(b, b+2, b+1, b+1, b+2, b+3); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      geo.setIndex(idx);
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true, emissive: new THREE.Color(ec), emissiveIntensity: 0.15,
        roughness: 0.3, metalness: 0.5, transparent: true, opacity: 0.85
      });
      const m = new THREE.Mesh(geo, mat); scene.add(m); this.objs.push(m);
    }
  }

  _buildEnv(scene) {
    const env = this.ld.envType || 'city';
    // Ground
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000),
      new THREE.MeshStandardMaterial({ color: this.ld.groundColor || 0x1a3a1a, roughness: 0.9 }));
    gm.rotation.x = -Math.PI / 2; gm.position.y = -0.5; gm.receiveShadow = true;
    scene.add(gm); this.objs.push(gm);

    // Buildings / decorations
    for (let i = 0; i < 100; i++) {
      const t = i / 100;
      const pt = this.curve.getPoint(t), tan = this.curve.getTangent(t).normalize();
      const R = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
      for (const side of [-1, 1]) {
        for (let row = 0; row < 2; row++) {
          const dist = this.w / 2 + 6 + row * 18 + Math.random() * 12;
          const pos = pt.clone().add(R.clone().multiplyScalar(dist * side));
          if (env.includes('city') || env.includes('neon') || env.includes('highway'))
            this._addBuilding(scene, pos, env, row);
          else if (env.includes('mountain') || env.includes('snow'))
            this._addTree(scene, pos, env);
          else if (env.includes('beach'))
            this._addPalm(scene, pos);
          else if (env.includes('space'))
            this._addSpaceObj(scene, pos);
        }
      }
    }

    // Neon billboards
    if (env.includes('city') || env.includes('neon') || env.includes('highway')) this._addBillboards(scene);
    // Street lights with GLOW
    this._addLights(scene);
    // Starfield for space
    if (env.includes('space')) this._addStars(scene);
  }

  _addBuilding(scene, pos, env, row) {
    const w = 5 + Math.random() * 12, h = row === 0 ? 10 + Math.random() * 25 : 20 + Math.random() * 50, d = 5 + Math.random() * 12;
    let color, emissive, ei;
    if (env.includes('neon')) {
      const hue = Math.random();
      color = new THREE.Color().setHSL(hue, 0.5, 0.05);
      emissive = new THREE.Color().setHSL(hue, 1, 0.08);
      ei = 0.8;
    } else if (env.includes('night')) {
      color = new THREE.Color(0x0a1520); emissive = new THREE.Color(0x050a10); ei = 0.3;
    } else {
      color = new THREE.Color(0.45 + Math.random() * 0.25, 0.45 + Math.random() * 0.25, 0.5 + Math.random() * 0.25);
      emissive = new THREE.Color(0x000000); ei = 0;
    }
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: ei, roughness: 0.7, metalness: 0.3 }));
    m.position.set(pos.x, h / 2 - 0.5, pos.z);
    m.rotation.y = Math.random() * Math.PI * 0.5;
    m.castShadow = true;
    scene.add(m); this.objs.push(m);

    // GLOWING window strips (key visual for QQ飞车 city look)
    if (env.includes('night') || env.includes('neon')) {
      for (let r = 0; r < Math.floor(h / 4); r++) {
        if (Math.random() > 0.35) {
          const wg = new THREE.Mesh(new THREE.BoxGeometry(w * 0.75, 0.6, d * 0.75),
            new THREE.MeshBasicMaterial({
              color: env.includes('neon') ? new THREE.Color().setHSL(Math.random(), 1, 0.5) : new THREE.Color(1, 0.95, 0.6)
            }));
          wg.position.set(pos.x, r * 4 + 2.5, pos.z);
          scene.add(wg); this.objs.push(wg);
        }
      }
    }
  }

  _addBillboards(scene) {
    const colors = [0xff0055, 0x00aaff, 0xffaa00, 0x00ff88, 0xff00ff, 0x00ffcc];
    for (let i = 0; i < 16; i++) {
      const t = (i + 0.5) / 16;
      const pt = this.curve.getPoint(t), tan = this.curve.getTangent(t).normalize();
      const R = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
      const side = i % 2 === 0 ? 1 : -1;
      const pos = pt.clone().add(R.clone().multiplyScalar((this.w / 2 + 3) * side));
      // Pole
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 7, 6),
        new THREE.MeshStandardMaterial({ color: 0x666666, metalness: 0.8, roughness: 0.3 }));
      pole.position.set(pos.x, 3.5, pos.z);
      scene.add(pole); this.objs.push(pole);
      // Billboard - EMISSIVE for bloom glow!
      const col = new THREE.Color(colors[i % colors.length]);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(4, 2.5, 0.15),
        new THREE.MeshBasicMaterial({ color: col })); // MeshBasicMaterial = full brightness = bloom glow
      panel.position.set(pos.x, 8, pos.z);
      panel.lookAt(pt);
      scene.add(panel); this.objs.push(panel);
    }
  }

  _addLights(scene) {
    const env = this.ld.envType || 'city';
    for (let i = 0; i < 30; i++) {
      const t = i / 30;
      const pt = this.curve.getPoint(t), tan = this.curve.getTangent(t).normalize();
      const R = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
      const side = i % 2 === 0 ? 1 : -1;
      const pos = pt.clone().add(R.clone().multiplyScalar((this.w / 2 + 0.8) * side));
      // Pole
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 5, 5),
        new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.7, roughness: 0.4 }));
      pole.position.set(pos.x, 2.5, pos.z);
      scene.add(pole); this.objs.push(pole);
      // Light globe - BLOOM GLOW
      const lc = env.includes('neon') ? new THREE.Color().setHSL(i / 30, 1, 0.6) : new THREE.Color(0xffffcc);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 6), new THREE.MeshBasicMaterial({ color: lc }));
      globe.position.set(pos.x, 5.3, pos.z);
      scene.add(globe); this.objs.push(globe);
      // Actual point light every few lamps
      if (i % 5 === 0) {
        const pl = new THREE.PointLight(lc, env.includes('neon') ? 3 : 1.5, 40);
        pl.position.set(pos.x, 5.3, pos.z);
        scene.add(pl); this.objs.push(pl);
      }
    }
  }

  _addTree(scene, pos, env) {
    const h = 3 + Math.random() * 4;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.4, h, 6),
      new THREE.MeshStandardMaterial({ color: 0x6B4226, roughness: 0.9 }));
    trunk.position.set(pos.x, h / 2, pos.z);
    scene.add(trunk); this.objs.push(trunk);
    const fc = env.includes('snow') ? 0xeeeeff : 0x1a7a1a;
    const fol = new THREE.Mesh(new THREE.ConeGeometry(2 + Math.random() * 2, 4, 6),
      new THREE.MeshStandardMaterial({ color: fc, roughness: 0.8 }));
    fol.position.set(pos.x, h + 2, pos.z);
    scene.add(fol); this.objs.push(fol);
  }

  _addPalm(scene, pos) {
    const h = 6 + Math.random() * 4;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.25, h, 8),
      new THREE.MeshStandardMaterial({ color: 0x8B6914, roughness: 0.9 }));
    trunk.position.set(pos.x, h / 2, pos.z);
    scene.add(trunk); this.objs.push(trunk);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.6, 3.5, 4),
        new THREE.MeshStandardMaterial({ color: 0x228B22, roughness: 0.7 }));
      leaf.position.set(pos.x + Math.cos(a) * 1.2, h + 0.3, pos.z + Math.sin(a) * 1.2);
      leaf.rotation.z = Math.cos(a) * 0.7; leaf.rotation.x = Math.sin(a) * 0.7;
      scene.add(leaf); this.objs.push(leaf);
    }
  }

  _addSpaceObj(scene, pos) {
    const geo = Math.random() > 0.5 ? new THREE.OctahedronGeometry(2 + Math.random() * 3, 0) : new THREE.TorusGeometry(2, 0.4, 8, 12);
    const hue = Math.random();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(hue, 0.4, 0.15),
      emissive: new THREE.Color().setHSL(hue, 1, 0.1), emissiveIntensity: 0.8,
      metalness: 0.7, roughness: 0.3
    }));
    m.position.set(pos.x, 3 + Math.random() * 10, pos.z);
    m.rotation.set(Math.random(), Math.random(), Math.random());
    scene.add(m); this.objs.push(m);
  }

  _addStars(scene) {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(600 * 3);
    for (let i = 0; i < 600; i++) {
      p[i * 3] = (Math.random() - 0.5) * 1200;
      p[i * 3 + 1] = 50 + Math.random() * 250;
      p[i * 3 + 2] = (Math.random() - 0.5) * 1200;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.8, transparent: true, opacity: 0.7 }));
    scene.add(m); this.objs.push(m);
  }

  _buildStart(scene) {
    const pt = this.curve.getPoint(0), tan = this.curve.getTangent(0).normalize();
    const R = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
    // Checkered
    for (let x = 0; x < 8; x++) for (let z = 0; z < 2; z++) {
      const ch = new THREE.Mesh(new THREE.PlaneGeometry(this.w / 8, 1),
        new THREE.MeshBasicMaterial({ color: (x + z) % 2 ? 0xffffff : 0x111111, side: THREE.DoubleSide }));
      ch.position.copy(pt).add(R.clone().multiplyScalar((x - 3.5) * this.w / 8)).add(tan.clone().multiplyScalar((z - 0.5)));
      ch.position.y += 0.04; ch.rotation.x = -Math.PI / 2; ch.rotation.z = Math.atan2(tan.x, tan.z);
      scene.add(ch); this.objs.push(ch);
    }
    // Arch - EMISSIVE RED GLOW
    const archMat = new THREE.MeshBasicMaterial({ color: 0xff2200 }); // Bloom will make this glow
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, CFG.barrierH + 4, 0.8), archMat);
      p.position.copy(pt).add(R.clone().multiplyScalar((this.w / 2 + 1) * s));
      p.position.y = (CFG.barrierH + 4) / 2;
      scene.add(p); this.objs.push(p);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(this.w + 3, 1, 1.2), archMat);
    top.position.copy(pt); top.position.y = CFG.barrierH + 4.5;
    top.rotation.y = Math.atan2(tan.x, tan.z);
    scene.add(top); this.objs.push(top);
  }

  frame(t) {
    t = ((t % 1) + 1) % 1;
    const point = this.curve.getPoint(t), tangent = this.curve.getTangent(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    return { point, tangent, right };
  }

  cleanup(scene) {
    this.objs.forEach(o => {
      scene.remove(o);
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (Array.isArray(o.material)) o.material.forEach(m => m.dispose()); else o.material.dispose(); }
    });
    this.objs = [];
  }
}

// ==================== CAR (QQ飞车 Style) ====================
class Car {
  constructor(scene, color, isPlayer) {
    this.scene = scene; this.color = color; this.isPlayer = isPlayer;
    this.trackT = 0; this.latOff = 0; this.speed = 0; this._prevT = 0;
    this.maxSpeed = CFG.maxSpeed;
    this.drifting = false; this.driftAngle = 0; this.driftDir = 0;
    this.nitro = isPlayer ? 50 : 0; this.boosting = false;
    this.lap = 0; this.lapTimes = []; this.finished = false;
    this.maxSpdReached = 0; this.driftCount = 0;
    this.group = new THREE.Group();
    this._buildModel(color);
    scene.add(this.group);
    this._fx = [];
    if (isPlayer) this._setupFX();
  }

  _buildModel(color) {
    const bc = new THREE.Color(color);
    const bodyMat = new THREE.MeshStandardMaterial({ color: bc, metalness: 0.85, roughness: 0.15, envMapIntensity: 1 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.7, roughness: 0.3 });
    const accentMat = new THREE.MeshStandardMaterial({ color: bc, emissive: bc, emissiveIntensity: 0.3, metalness: 0.8, roughness: 0.2 });

    // Chassis
    this.group.add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 4.8), darkMat).translateY(0.22));
    // Body
    const body = new THREE.Mesh(new THREE.BoxGeometry(2, 0.65, 4.2), bodyMat);
    body.position.y = 0.62; body.castShadow = true; this.group.add(body);
    // Nose
    this.group.add(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 1.4), bodyMat).translateY(0.52).translateZ(2.3));
    // Hood scoop
    this.group.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.2, 1.3), accentMat).translateY(1.05).translateZ(0.8));
    // Cabin
    const cabMat = new THREE.MeshStandardMaterial({ color: 0x1a1a30, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.5 });
    this.group.add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.5), cabMat).translateY(1.12).translateZ(-0.2));
    // Spoiler
    this.group.add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.07, 0.4), accentMat).translateY(1.5).translateZ(-2.1));
    for (const x of [-0.8, 0.8]) this.group.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.45, 0.07), accentMat).translateX(x).translateY(1.28).translateZ(-2.1));
    // Side skirts with glow
    for (const x of [-1.05, 1.05]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 3.8),
        new THREE.MeshBasicMaterial({ color: bc })); // MeshBasic = bloom glow
      skirt.position.set(x, 0.32, 0);
      this.group.add(skirt);
    }
    // Wheels
    const wg = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 12);
    const wm = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5, metalness: 0.4 });
    const rg = new THREE.CylinderGeometry(0.18, 0.18, 0.23, 6);
    const rm = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.9, roughness: 0.2 });
    this.wheels = [];
    [[-1.05, 0.33, 1.5], [1.05, 0.33, 1.5], [-1.05, 0.33, -1.5], [1.05, 0.33, -1.5]].forEach(p => {
      const wGrp = new THREE.Group();
      const w = new THREE.Mesh(wg, wm); w.rotation.z = Math.PI / 2; wGrp.add(w);
      const r = new THREE.Mesh(rg, rm); r.rotation.z = Math.PI / 2; wGrp.add(r);
      wGrp.position.set(...p); this.group.add(wGrp); this.wheels.push(wGrp);
    });
    // Headlights - BRIGHT for bloom
    for (const x of [-0.55, 0.55]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 0.08), new THREE.MeshBasicMaterial({ color: 0xffffee }));
      hl.position.set(x, 0.55, 3.0); this.group.add(hl);
    }
    // Tail lights - RED GLOW
    for (const x of [-0.55, 0.55]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.08), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      tl.position.set(x, 0.55, -2.45); this.group.add(tl);
    }
    // UNDERGLOW - blue neon under car (QQ飞车 signature look)
    this.underglow = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 5),
      new THREE.MeshBasicMaterial({ color: 0x0066ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide }));
    this.underglow.rotation.x = Math.PI / 2; this.underglow.position.y = 0.03;
    this.group.add(this.underglow);
  }

  _setupFX() {
    // Boost flames - additive blending for bloom
    const bc = 80;
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(bc * 3), 3));
    bg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(bc * 3), 3));
    this.boostPts = new THREE.Points(bg, new THREE.PointsMaterial({
      size: 1.5, vertexColors: true, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    this.scene.add(this.boostPts); this._fx.push(this.boostPts);
    this._bd = Array.from({ length: bc }, () => ({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() }));

    // Drift sparks
    const dc = 50;
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(dc * 3), 3));
    dg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(dc * 3), 3));
    this.driftPts = new THREE.Points(dg, new THREE.PointsMaterial({
      size: 0.5, vertexColors: true, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    this.scene.add(this.driftPts); this._fx.push(this.driftPts);
    this._dd = Array.from({ length: dc }, () => ({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() }));
  }

  updateFX(dt, track) {
    if (!this.boostPts) return;
    const fr = track.frame(this.trackT);
    const cp = this.worldPos(track);
    const showFlame = this.boosting || this.speed > this.maxSpeed * 0.4;

    // Boost flames
    const bp = this.boostPts.geometry.attributes.position.array;
    const bc = this.boostPts.geometry.attributes.color.array;
    for (let i = 0; i < this._bd.length; i++) {
      const d = this._bd[i];
      if (d.life > 0) {
        d.life -= dt * (this.boosting ? 1.8 : 2.5);
        d.pos.add(d.vel.clone().multiplyScalar(dt));
        bp[i*3]=d.pos.x; bp[i*3+1]=d.pos.y; bp[i*3+2]=d.pos.z;
        if (this.boosting) { // Blue flames for boost
          bc[i*3]=0.3+d.life*0.3; bc[i*3+1]=0.5+d.life*0.4; bc[i*3+2]=1;
        } else { // Orange fire
          bc[i*3]=1; bc[i*3+1]=d.life*0.6; bc[i*3+2]=d.life*0.15;
        }
      } else if (showFlame && Math.random() > (this.boosting ? 0.05 : 0.4)) {
        d.life = 1;
        const back = fr.tangent.clone().multiplyScalar(-1);
        d.pos.copy(cp).add(back.clone().multiplyScalar(2.6));
        d.pos.add(fr.right.clone().multiplyScalar((Math.random() > 0.5 ? 0.3 : -0.3)));
        d.pos.y += 0.35;
        d.vel.copy(back).multiplyScalar(8 + Math.random() * 10);
        d.vel.x += (Math.random()-0.5) * (this.boosting ? 3 : 1.5);
        d.vel.y += Math.random() * 3;
        d.vel.z += (Math.random()-0.5) * (this.boosting ? 3 : 1.5);
        bp[i*3]=d.pos.x; bp[i*3+1]=d.pos.y; bp[i*3+2]=d.pos.z;
      } else { bp[i*3+1]=-100; }
    }
    this.boostPts.geometry.attributes.position.needsUpdate = true;
    this.boostPts.geometry.attributes.color.needsUpdate = true;

    // Drift sparks
    const dp = this.driftPts.geometry.attributes.position.array;
    const dcc = this.driftPts.geometry.attributes.color.array;
    for (let i = 0; i < this._dd.length; i++) {
      const d = this._dd[i];
      if (d.life > 0) {
        d.life -= dt * 4; d.pos.add(d.vel.clone().multiplyScalar(dt)); d.vel.y -= 15 * dt;
        dp[i*3]=d.pos.x; dp[i*3+1]=Math.max(0.05,d.pos.y); dp[i*3+2]=d.pos.z;
        dcc[i*3]=1; dcc[i*3+1]=0.8*d.life; dcc[i*3+2]=0.1*d.life;
      } else if (this.drifting && this.speed > CFG.driftMinSpd && Math.random() > 0.25) {
        d.life = 1;
        d.pos.copy(cp).add(fr.right.clone().multiplyScalar((this.driftDir > 0 ? -1 : 1) * 1.2));
        d.pos.add(fr.tangent.clone().multiplyScalar(-1.5)); d.pos.y = 0.1;
        d.vel.set((Math.random()-0.5)*7, 2+Math.random()*6, (Math.random()-0.5)*7);
        dp[i*3]=d.pos.x; dp[i*3+1]=d.pos.y; dp[i*3+2]=d.pos.z;
      } else { dp[i*3+1]=-100; }
    }
    this.driftPts.geometry.attributes.position.needsUpdate = true;
    this.driftPts.geometry.attributes.color.needsUpdate = true;

    // Underglow
    if (this.underglow) {
      if (this.boosting) { this.underglow.material.color.setHex(0x00ccff); this.underglow.material.opacity = 0.25 + Math.sin(Date.now()*0.01)*0.08; }
      else if (this.drifting) { this.underglow.material.color.setHex(0xff8800); this.underglow.material.opacity = 0.2; }
      else { this.underglow.material.color.setHex(0x0055ff); this.underglow.material.opacity = 0.08 + (this.speed/this.maxSpeed)*0.12; }
    }
  }

  worldPos(track) {
    const f = track.frame(this.trackT);
    return f.point.clone().add(f.right.clone().multiplyScalar(this.latOff));
  }

  updateModel(track) {
    const f = track.frame(this.trackT);
    const p = this.worldPos(track);
    this.group.position.copy(p); this.group.position.y += 0.12;
    const look = p.clone().add(f.tangent.clone().multiplyScalar(5));
    look.y = p.y + 0.12; this.group.lookAt(look);
    if (this.drifting) this.group.rotation.y += this.driftAngle * 0.6;
    const ws = this.speed * 0.015;
    this.wheels.forEach(w => { w.children[0].rotation.x += ws; w.children[1].rotation.x += ws; });
  }

  cleanup() {
    this.scene.remove(this.group);
    this._fx.forEach(f => this.scene.remove(f));
  }
}

// ==================== AI ====================
class AI {
  constructor(car, diff) {
    this.car = car; this.diff = diff;
    this.tgtOff = 0; this.timer = 0;
    car.maxSpeed = CFG.maxSpeed * (0.6 + diff * 0.4);
  }
  update(dt, track) {
    const c = this.car; if (c.finished) return;
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = 1 + Math.random() * 2; this.tgtOff = (Math.random() - 0.5) * track.w * 0.5; }
    const cur = track.frame(c.trackT), ahead = track.frame(c.trackT + 0.02);
    const curv = cur.tangent.angleTo(ahead.tangent);
    const tgtSpd = c.maxSpeed * (1 - curv * 2.5 * (1.2 - this.diff));
    c.speed += (c.speed < tgtSpd ? CFG.accel * (0.5 + this.diff * 0.5) : -CFG.brake * 0.4) * dt;
    c.speed = THREE.MathUtils.clamp(c.speed, 0, c.maxSpeed);
    const diff = this.tgtOff - c.latOff;
    const hw = track.w / 2 - 1.5;
    c.latOff += Math.sign(diff) * Math.min(Math.abs(diff), CFG.steerSpd * dt * 2.5);
    c.latOff = THREE.MathUtils.clamp(c.latOff, -hw, hw);
    c.trackT += (c.speed * dt) / track.len;
    c.updateModel(track);
  }
}

// ==================== SPEED LINES ====================
class SpeedLines {
  constructor(scene) {
    const n = 60, pos = new Float32Array(n * 6), col = new Float32Array(n * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    scene.add(this.mesh);
    this.data = Array.from({ length: n }, () => ({ life: 0 }));
  }
  update(dt, cam, speed, maxSpd) {
    const r = speed / maxSpd;
    if (r < 0.6) { this.mesh.visible = false; return; }
    this.mesh.visible = true; this.mesh.material.opacity = (r - 0.6) * 2.5;
    const p = this.mesh.geometry.attributes.position.array;
    const c = this.mesh.geometry.attributes.color.array;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    for (let i = 0; i < this.data.length; i++) {
      const d = this.data[i]; d.life -= dt * 3;
      if (d.life <= 0 && Math.random() > 0.6) {
        d.life = 1;
        const o = new THREE.Vector3((Math.random()-0.5)*20,(Math.random()-0.5)*12,-8-Math.random()*15)
          .applyQuaternion(cam.quaternion).add(cam.position);
        const e = fwd.clone().multiplyScalar(3 + r * 8);
        p[i*6]=o.x; p[i*6+1]=o.y; p[i*6+2]=o.z;
        p[i*6+3]=o.x+e.x; p[i*6+4]=o.y+e.y; p[i*6+5]=o.z+e.z;
      }
      c[i*6]=c[i*6+3]=0.7; c[i*6+1]=c[i*6+4]=0.9; c[i*6+2]=c[i*6+5]=1;
      if (d.life <= 0) p[i*6+1]=p[i*6+4]=-1000;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
  cleanup(scene) { scene.remove(this.mesh); }
}

// ==================== MINIMAP ====================
class Minimap {
  constructor() {
    this.cvs = document.getElementById('minimap');
    this.ctx = this.cvs?.getContext('2d');
  }
  draw(track, player, ais) {
    if (!this.ctx || !track.curve) return;
    const ctx = this.ctx, w = this.cvs.width, h = this.cvs.height;
    ctx.clearRect(0, 0, w, h);
    let mnX = Infinity, mxX = -Infinity, mnZ = Infinity, mxZ = -Infinity;
    const pts = [];
    for (let i = 0; i <= 80; i++) {
      const p = track.curve.getPoint(i / 80); pts.push(p);
      mnX = Math.min(mnX, p.x); mxX = Math.max(mxX, p.x);
      mnZ = Math.min(mnZ, p.z); mxZ = Math.max(mxZ, p.z);
    }
    const rX = mxX - mnX || 1, rZ = mxZ - mnZ || 1;
    const sc = Math.min((w - 16) / rX, (h - 16) / rZ);
    const oX = (w - rX * sc) / 2, oZ = (h - rZ * sc) / 2;
    const ts = (x, z) => ({ x: (x - mnX) * sc + oX, y: (z - mnZ) * sc + oZ });
    ctx.strokeStyle = 'rgba(0,180,255,0.5)'; ctx.lineWidth = 2.5; ctx.beginPath();
    pts.forEach((p, i) => { const s = ts(p.x, p.z); i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y); });
    ctx.closePath(); ctx.stroke();
    ais.forEach(a => { const p = a.worldPos(track); const s = ts(p.x, p.z);
      ctx.fillStyle = '#ff3333'; ctx.beginPath(); ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2); ctx.fill(); });
    const pp = player.worldPos(track); const ps = ts(pp.x, pp.z);
    ctx.shadowColor = '#00ff00'; ctx.shadowBlur = 6;
    ctx.fillStyle = '#00ff00'; ctx.beginPath(); ctx.arc(ps.x, ps.y, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
}

// ==================== INPUT ====================
class Input {
  constructor() {
    this.left = false; this.right = false; this.gas = false;
    this.brake = false; this.drift = false; this.nitro = false;
    this._touch(); this._keys();
  }
  _touch() {
    const bind = (id, prop) => {
      const el = document.getElementById(id); if (!el) return;
      const on = e => { e.preventDefault(); this[prop] = true; el.classList.add('active'); };
      const off = e => { e.preventDefault(); this[prop] = false; el.classList.remove('active'); };
      el.addEventListener('touchstart', on, { passive: false });
      el.addEventListener('touchend', off, { passive: false });
      el.addEventListener('touchcancel', off, { passive: false });
      el.addEventListener('mousedown', on); el.addEventListener('mouseup', off); el.addEventListener('mouseleave', off);
    };
    bind('btn-left','left'); bind('btn-right','right');
    bind('btn-gas','gas'); bind('btn-brake','brake');
    bind('btn-drift','drift'); bind('btn-nitro','nitro');
  }
  _keys() {
    const m = { ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',
      ArrowUp:'gas',KeyW:'gas',ArrowDown:'brake',KeyS:'brake',
      Space:'drift',KeyN:'nitro',ShiftLeft:'nitro',ShiftRight:'nitro' };
    window.addEventListener('keydown', e => { if (m[e.code]) { this[m[e.code]] = true; e.preventDefault(); } });
    window.addEventListener('keyup', e => { if (m[e.code]) { this[m[e.code]] = false; e.preventDefault(); } });
  }
}

// ==================== GAME ====================
class Game {
  constructor() {
    this.state = 'title';
    this.renderer = null; this.scene = null; this.camera = null;
    this.composer = null; // EffectComposer for bloom
    this.input = new Input();
    this.minimap = new Minimap();
    this.save = Save.load();
    this.track = null; this.player = null;
    this.aiCars = []; this.ais = [];
    this.speedLines = null; this.dirLight = null;
    this.currentLvl = 0; this.raceTime = 0;
    this.lapStart = 0; this.bestLap = Infinity;
    this.cdVal = 0; this.cdTimer = 0; this.lastT = 0;
    this.init();
  }

  init() {
    const canvas = document.getElementById('gameCanvas');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.5, 600);
    window.addEventListener('resize', () => this._resize());
    this._ui();
    this._menuScene();
    this._loop(performance.now());
  }

  _menuScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020010);
    this.scene.fog = new THREE.FogExp2(0x020010, 0.008);
    this.scene.add(new THREE.AmbientLight(0x303050, 0.4));
    const dl = new THREE.DirectionalLight(0x8888ff, 0.5); dl.position.set(20, 40, 15); this.scene.add(dl);
    this.camera.position.set(0, 12, 25); this.camera.lookAt(0, 0, 0);

    // Setup bloom for menu too
    this._setupBloom();

    // Particles
    const n = 400, g = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      p[i*3]=(Math.random()-0.5)*80; p[i*3+1]=Math.random()*35; p[i*3+2]=(Math.random()-0.5)*80;
      const c = new THREE.Color().setHSL(0.55+Math.random()*0.2, 1, 0.5);
      col[i*3]=c.r; col[i*3+1]=c.g; col[i*3+2]=c.b;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.menuPtcl = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.6, vertexColors: true, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    this.scene.add(this.menuPtcl);

    // Rotating car on menu
    this.menuCar = new THREE.Group();
    const carBody = new THREE.Mesh(new THREE.BoxGeometry(2, 0.65, 4),
      new THREE.MeshStandardMaterial({ color: 0x0088ff, metalness: 0.9, roughness: 0.1 }));
    carBody.position.y = 0.5; this.menuCar.add(carBody);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x1a1a40, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.5 }));
    cabin.position.y = 1; this.menuCar.add(cabin);
    // Glow strips
    for (const x of [-1.05, 1.05]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 3.5), new THREE.MeshBasicMaterial({ color: 0x00aaff }));
      strip.position.set(x, 0.3, 0); this.menuCar.add(strip);
    }
    // Underglow
    const ug = new THREE.Mesh(new THREE.PlaneGeometry(3, 5),
      new THREE.MeshBasicMaterial({ color: 0x0066ff, transparent: true, opacity: 0.15, side: THREE.DoubleSide }));
    ug.rotation.x = Math.PI / 2; ug.position.y = 0.02; this.menuCar.add(ug);
    this.menuCar.position.y = 2;
    this.scene.add(this.menuCar);

    // Platform
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.5, 0.3, 32),
      new THREE.MeshStandardMaterial({ color: 0x111122, metalness: 0.8, roughness: 0.3, emissive: 0x0033aa, emissiveIntensity: 0.3 }));
    plat.position.y = 1.7; this.scene.add(plat);
  }

  _setupBloom() {
    const w = window.innerWidth, h = window.innerHeight;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), CFG.bloomStr, CFG.bloomRad, CFG.bloomThresh);
    this.composer.addPass(this.bloomPass);
  }

  _ui() {
    const $ = id => document.getElementById(id);
    $('start-btn').onclick = () => this.showLevelSelect();
    $('howto-btn').onclick = () => this._show('howto-screen');
    $('howto-back').onclick = () => this._show('title-screen');
    $('level-back').onclick = () => this._show('title-screen');
    $('pause-btn').onclick = () => this.pause();
    $('resume-btn').onclick = () => this.resume();
    $('restart-btn').onclick = () => { this._hide('pause-screen'); this.startRace(this.currentLvl); };
    $('quit-btn').onclick = () => { this._hide('pause-screen'); this.endRace(); this.showLevelSelect(); };
    $('next-level-btn').onclick = () => {
      this._hide('results-screen');
      this.currentLvl < LEVELS.length - 1 ? this.startRace(this.currentLvl + 1) : this.showLevelSelect();
    };
    $('retry-btn').onclick = () => { this._hide('results-screen'); this.startRace(this.currentLvl); };
    $('back-menu-btn').onclick = () => { this._hide('results-screen'); this.endRace(); this.showLevelSelect(); };

    const ia = () => { audioManager.init(); audioManager.resume(); document.removeEventListener('touchstart', ia); document.removeEventListener('click', ia); };
    document.addEventListener('touchstart', ia, { once: true });
    document.addEventListener('click', ia, { once: true });
  }

  _show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.remove('active')); document.getElementById(id).classList.add('active'); }
  _hide(id) { document.getElementById(id).classList.remove('active'); }
  _hideAll() { document.querySelectorAll('.screen').forEach(s => s.classList.remove('active')); }

  showLevelSelect() {
    this.state = 'levelSelect';
    this._show('level-screen');
    const tabs = document.getElementById('world-tabs'); tabs.innerHTML = '';
    WORLDS.forEach((w, i) => {
      const b = document.createElement('button');
      b.className = 'world-tab' + (i === 0 ? ' active' : '');
      b.textContent = `${w.icon} ${w.name}`;
      b.onclick = () => { document.querySelectorAll('.world-tab').forEach(t => t.classList.remove('active')); b.classList.add('active'); this._renderGrid(i); };
      tabs.appendChild(b);
    });
    this._renderGrid(0);
  }

  _renderGrid(wi) {
    const grid = document.getElementById('level-grid'); grid.innerHTML = '';
    for (let i = wi * 5; i < wi * 5 + 5 && i < LEVELS.length; i++) {
      const ul = i <= this.save.ul, stars = this.save.s[i] || 0, done = stars > 0;
      const card = document.createElement('div');
      card.className = `level-card ${ul ? 'unlocked' : 'locked'} ${done ? 'completed' : ''}`;
      card.innerHTML = `<span class="level-num">${i + 1}</span><span class="level-stars">${done ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : ''}</span>`;
      if (ul) card.onclick = () => { audioManager.init(); audioManager.resume(); this.startRace(i); };
      grid.appendChild(card);
    }
  }

  async startRace(li) {
    this.currentLvl = li;
    const ld = LEVELS[li];
    this._show('loading-screen');
    document.getElementById('loading-title').textContent = ld.name;
    document.getElementById('loading-tip').textContent = ld.tips || '';
    const fill = document.getElementById('loading-fill');
    fill.style.width = '0%';
    this.endRace();
    await this._delay(50); fill.style.width = '20%';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ld.skyColor);
    this.scene.fog = new THREE.FogExp2(ld.fogColor, ld.fogDensity);

    this.scene.add(new THREE.AmbientLight(0x506080, 0.6));
    this.scene.add(new THREE.HemisphereLight(ld.skyColor, ld.groundColor || 0x333333, 0.4));
    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
    this.dirLight.position.set(50, 100, 50);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.camera.left = -80; this.dirLight.shadow.camera.right = 80;
    this.dirLight.shadow.camera.top = 80; this.dirLight.shadow.camera.bottom = -80;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.scene.add(this.dirLight); this.scene.add(this.dirLight.target);

    // Extra colored lights for neon/night envs
    if (ld.envType && (ld.envType.includes('neon') || ld.envType.includes('night') || ld.envType.includes('space'))) {
      for (let i = 0; i < 8; i++) {
        const pl = new THREE.PointLight(new THREE.Color().setHSL(i / 8, 1, 0.5), 4, 60);
        const tp = ld.trackPoints[i % ld.trackPoints.length];
        pl.position.set(tp[0], 10, tp[2]);
        this.scene.add(pl);
      }
    }

    // Setup bloom for race
    this._setupBloom();
    // Adjust bloom based on environment
    if (ld.envType?.includes('neon') || ld.envType?.includes('night') || ld.envType?.includes('space')) {
      this.bloomPass.strength = 2.2;
    } else {
      this.bloomPass.strength = 1.2;
    }

    await this._delay(50); fill.style.width = '40%';
    this.track = new Track(ld); this.track.build(this.scene);
    await this._delay(50); fill.style.width = '60%';

    this.player = new Car(this.scene, 0x0088ff, true);
    this.aiCars = []; this.ais = [];
    const ac = [0xff2222, 0x22dd22, 0xff8800, 0xff00ff, 0xffdd00];
    for (let i = 0; i < (ld.aiCount || 3); i++) {
      const c = new Car(this.scene, ac[i % ac.length], false);
      c.trackT = -0.003 * (i + 1); c.latOff = ((i % 3) - 1) * 3;
      this.aiCars.push(c); this.ais.push(new AI(c, ld.aiDifficulty));
    }
    this.speedLines = new SpeedLines(this.scene);
    await this._delay(50); fill.style.width = '80%';
    this._updateCam(0, true);
    await this._delay(200); fill.style.width = '100%';
    await this._delay(300);
    this._hideAll(); this._startCountdown();
  }

  _startCountdown() {
    this.state = 'countdown'; this.cdVal = 3; this.cdTimer = 0;
    document.getElementById('countdown').classList.remove('hidden');
    document.getElementById('count-text').textContent = '3';
    document.getElementById('count-text').style.color = '#fff';
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('controls').classList.remove('hidden');
    audioManager.playBeep(false);
    this.raceTime = 0; this.lapStart = 0; this.bestLap = Infinity;
    const c = this.player;
    c.lap = 0; c.maxSpdReached = 0; c.driftCount = 0; c.lapTimes = [];
    c.finished = false; c.speed = 0; c.nitro = 50; c._prevT = 0;
    this.aiCars.forEach(a => { a.lap = 0; a.finished = false; a.speed = 0; a._prevT = ((a.trackT % 1) + 1) % 1; });
  }

  pause() { if (this.state !== 'racing') return; this.state = 'paused'; this._show('pause-screen'); audioManager.stopBGM(); }
  resume() { this._hide('pause-screen'); this.state = 'racing'; audioManager.startBGM(140); }

  endRace() {
    audioManager.stopAll();
    if (this.player) { this.player.cleanup(); this.player = null; }
    this.aiCars.forEach(c => c.cleanup()); this.aiCars = []; this.ais = [];
    if (this.track && this.scene) { this.track.cleanup(this.scene); this.track = null; }
    if (this.speedLines && this.scene) { this.speedLines.cleanup(this.scene); this.speedLines = null; }
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('controls').classList.add('hidden');
    document.getElementById('countdown').classList.add('hidden');
  }

  _showResults() {
    this.state = 'results'; audioManager.stopBGM(); audioManager.stopEngine();
    const lvl = LEVELS[this.currentLvl], pos = this._pos(), passed = pos <= lvl.requiredPosition;
    let stars = 0;
    if (passed) { stars = 1; if (pos <= 2) stars = 2; if (pos === 1) stars = 3; }
    if (passed) {
      if (this.currentLvl >= this.save.ul) this.save.ul = Math.min(this.currentLvl + 1, LEVELS.length - 1);
      if (stars > (this.save.s[this.currentLvl] || 0)) this.save.s[this.currentLvl] = stars;
      const pt = this.save.t[this.currentLvl] || Infinity;
      if (this.raceTime < pt) this.save.t[this.currentLvl] = this.raceTime;
      Save.save(this.save);
    }
    const fmt = t => { const m = Math.floor(t/60), s = Math.floor(t%60), ms = Math.floor((t%1)*100); return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(ms).padStart(2,'0')}`; };
    document.getElementById('result-title').textContent = passed ? '恭喜过关！' : '比赛结束';
    document.getElementById('result-position').textContent = `第 ${pos} 名`;
    document.getElementById('result-time').textContent = fmt(this.raceTime);
    document.getElementById('result-best-lap').textContent = this.bestLap < Infinity ? fmt(this.bestLap) : '--:--.--';
    document.getElementById('result-max-speed').textContent = `${Math.round(this.player.maxSpdReached)} km/h`;
    document.getElementById('result-drifts').textContent = this.player.driftCount;
    const se = document.getElementById('result-stars'); se.innerHTML = '';
    for (let i = 0; i < 3; i++) { const s = document.createElement('span'); s.textContent = i < stars ? '★' : '☆'; s.style.color = i < stars ? '#ffd700' : '#444'; se.appendChild(s); }
    document.getElementById('next-level-btn').style.display = passed && this.currentLvl < LEVELS.length - 1 ? 'block' : 'none';
    if (passed) audioManager.playVictory();
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('controls').classList.add('hidden');
    this._show('results-screen');
  }

  _pos() {
    const all = [this.player, ...this.aiCars];
    all.sort((a, b) => b.lap !== a.lap ? b.lap - a.lap : b.trackT - a.trackT);
    return all.indexOf(this.player) + 1;
  }

  // ==================== LOOP ====================
  _loop(ts) {
    requestAnimationFrame(t => this._loop(t));
    const dt = Math.min((ts - this.lastT) / 1000, 0.05);
    this.lastT = ts;

    if (this.state === 'title' || this.state === 'levelSelect') {
      if (this.menuPtcl) this.menuPtcl.rotation.y += dt * 0.06;
      if (this.menuCar) this.menuCar.rotation.y += dt * 0.5;
      this.composer?.render();
      return;
    }
    if (this.state === 'countdown') { this._updateCD(dt); this._updateCam(dt, false); this.composer?.render(); return; }
    if (this.state === 'racing') { this._updateRace(dt); this._updateCam(dt, false); this.composer?.render(); return; }
    if (this.state === 'paused' || this.state === 'results') {
      if (this.player && this.track) {
        this.camera.position.x += Math.sin(ts * 0.0003) * 0.03;
        this.camera.position.z += Math.cos(ts * 0.0003) * 0.03;
        this.camera.lookAt(this.player.worldPos(this.track));
      }
      this.composer?.render();
    }
  }

  _updateCD(dt) {
    this.cdTimer += dt;
    if (this.cdTimer >= 1) {
      this.cdTimer -= 1; this.cdVal--;
      const el = document.getElementById('count-text');
      if (this.cdVal > 0) {
        el.textContent = this.cdVal; el.style.animation = 'none';
        requestAnimationFrame(() => el.style.animation = 'countPop 0.5s ease-out');
        audioManager.playBeep(false);
      } else if (this.cdVal === 0) {
        el.textContent = 'GO!'; el.style.color = '#00ff00';
        el.style.animation = 'none';
        requestAnimationFrame(() => el.style.animation = 'countPop 0.5s ease-out');
        audioManager.playBeep(true); audioManager.startEngine(); audioManager.startBGM(140);
      } else {
        document.getElementById('countdown').classList.add('hidden');
        el.style.color = '#fff'; this.state = 'racing';
      }
    }
  }

  _updateRace(dt) {
    if (!this.track || !this.player) return;
    this.raceTime += dt;
    const T = this.track, C = this.player, I = this.input;
    const hw = T.w / 2 - 1.5;

    // Accel/brake
    if (I.gas) C.speed += CFG.accel * (C.boosting ? CFG.nitroMul : 1) * dt;
    else if (I.brake) C.speed -= CFG.brake * dt;
    else C.speed -= CFG.decel * dt;
    C.speed = THREE.MathUtils.clamp(C.speed, 0, C.maxSpeed * (C.boosting ? CFG.nitroMul : 1));
    C.maxSpdReached = Math.max(C.maxSpdReached, C.speed);

    // Steer
    let steer = 0;
    if (I.left) steer = -1; if (I.right) steer = 1;

    // Drift
    if (I.drift && C.speed > CFG.driftMinSpd && steer !== 0) {
      if (!C.drifting) { C.drifting = true; C.driftDir = steer; C.driftCount++; audioManager.playDrift(); }
      C.driftAngle = C.driftDir * 0.7;
      steer = C.driftDir * CFG.driftSteerMul;
      C.nitro = Math.min(CFG.maxNitro, C.nitro + CFG.nitroGainDrift * dt);
      C.speed *= Math.pow(CFG.driftFriction, dt * 60);
    } else {
      if (C.drifting) { C.drifting = false; C.driftAngle *= 0.5; audioManager.stopDrift(); }
      C.driftAngle *= 0.88;
    }

    // Nitro
    if (I.nitro && C.nitro > 5 && !C.boosting) { C.boosting = true; audioManager.playBoost(); }
    if (C.boosting) { C.nitro -= CFG.nitroDrain * dt; if (C.nitro <= 0 || !I.nitro) { C.nitro = Math.max(0, C.nitro); C.boosting = false; } }

    // Lateral
    C.latOff += steer * CFG.steerSpd * Math.min(C.speed / 60, 1) * dt * 12;
    if (Math.abs(C.latOff) > hw) { C.latOff = Math.sign(C.latOff) * hw; C.speed *= 0.85; audioManager.playCollision(); }

    // Track progress
    C.trackT += (C.speed * dt) / T.len;
    const cT = ((C.trackT % 1) + 1) % 1;
    if (cT < 0.05 && C._prevT > 0.95) {
      C.lap++;
      const lt = this.raceTime - this.lapStart; C.lapTimes.push(lt);
      if (lt < this.bestLap) this.bestLap = lt;
      this.lapStart = this.raceTime;
      audioManager.playLapComplete();
      if (C.lap >= LEVELS[this.currentLvl].laps) { C.finished = true; this._showResults(); return; }
    }
    C._prevT = cT;
    audioManager.updateEngine(C.speed, C.maxSpeed);
    C.updateModel(T); C.updateFX(dt, T);

    // AI
    this.ais.forEach((ai, i) => {
      ai.update(dt, T);
      const ac = this.aiCars[i];
      const at = ((ac.trackT % 1) + 1) % 1;
      if (at < 0.05 && ac._prevT > 0.95) ac.lap++;
      ac._prevT = at;
    });

    if (this.speedLines) this.speedLines.update(dt, this.camera, C.speed, C.maxSpeed);
    this._updateHUD();
    this.minimap.draw(T, C, this.aiCars);

    if (this.dirLight) {
      const cp = C.worldPos(T);
      this.dirLight.position.set(cp.x + 40, 80, cp.z + 40);
      this.dirLight.target.position.copy(cp);
    }
  }

  _updateCam(dt, instant) {
    if (!this.player || !this.track) return;
    const C = this.player, f = this.track.frame(C.trackT), p = C.worldPos(this.track);
    const dist = CFG.camDist - (C.speed / C.maxSpeed) * 3;
    const tgt = p.clone().add(f.tangent.clone().multiplyScalar(-dist));
    tgt.y += CFG.camH;
    if (C.drifting) tgt.add(f.right.clone().multiplyScalar(-C.driftDir * 2));
    const look = p.clone().add(f.tangent.clone().multiplyScalar(CFG.camLook));
    look.y += 1.5;
    if (instant) this.camera.position.copy(tgt);
    else this.camera.position.lerp(tgt, 1 - Math.pow(0.012, dt));
    this.camera.lookAt(look);
    if (C.speed > C.maxSpeed * 0.85) {
      const s = (C.speed / C.maxSpeed - 0.85) * 3;
      this.camera.position.x += (Math.random() - 0.5) * s * 0.15;
      this.camera.position.y += (Math.random() - 0.5) * s * 0.08;
    }
  }

  _updateHUD() {
    const C = this.player, lvl = LEVELS[this.currentLvl];
    document.getElementById('speed-num').textContent = Math.round(C.speed);
    const p = this._pos(), suf = ['st','nd','rd','th','th','th'];
    document.getElementById('pos-num').textContent = p;
    document.getElementById('pos-suffix').textContent = suf[p-1]||'th';
    document.getElementById('lap-text').textContent = `${Math.min(C.lap+1, lvl.laps)}/${lvl.laps}`;
    const m = Math.floor(this.raceTime/60), s = Math.floor(this.raceTime%60), ms = Math.floor((this.raceTime%1)*100);
    document.getElementById('timer-text').textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(ms).padStart(2,'0')}`;
    document.getElementById('nitro-fill').style.width = `${C.nitro}%`;
    const se = document.getElementById('speed-num');
    if (C.boosting) se.style.background = 'linear-gradient(180deg,#00ccff,#0044ff)';
    else if (C.speed > C.maxSpeed * 0.8) se.style.background = 'linear-gradient(180deg,#ff4444,#ff8800)';
    else se.style.background = 'linear-gradient(180deg,#fff,#00d0ff)';
    se.style.webkitBackgroundClip = 'text'; se.style.webkitTextFillColor = 'transparent';
  }

  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) this.composer.setSize(w, h);
  }

  _delay(ms) { return new Promise(r => setTimeout(r, ms)); }
}

// ==================== INIT ====================
window.addEventListener('load', () => { window.game = new Game(); });
