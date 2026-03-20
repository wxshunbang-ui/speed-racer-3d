// ============================================================
// 极速飞车 - SPEED RACER - Main Game Engine
// QQ飞车风格 3D 赛车游戏
// ============================================================

const CONFIG = {
  trackWidth: 14,
  barrierHeight: 2.5,
  maxSpeed: 300,
  acceleration: 100,
  braking: 160,
  naturalDecel: 25,
  steerSpeed: 3.0,
  driftSteerMultiplier: 1.6,
  driftFriction: 0.985,
  driftMinSpeed: 40,
  nitroBoostMultiplier: 1.7,
  nitroDrainRate: 22,
  nitroGainFromDrift: 18,
  maxNitro: 100,
  cameraDistance: 16,
  cameraHeight: 6,
  cameraLookAhead: 12,
  trackSegments: 350,
  boostParticleCount: 80,
  driftParticleCount: 50,
};

// ==================== SAVE DATA ====================
class SaveData {
  static load() {
    try {
      return JSON.parse(localStorage.getItem('speedRacerSave')) || { unlockedLevel: 0, stars: {}, bestTimes: {} };
    } catch { return { unlockedLevel: 0, stars: {}, bestTimes: {} }; }
  }
  static save(data) {
    try { localStorage.setItem('speedRacerSave', JSON.stringify(data)); } catch {}
  }
}

// ==================== TRACK ====================
class Track {
  constructor(levelData) {
    this.data = levelData;
    this.width = levelData.trackWidth || CONFIG.trackWidth;
    this.curve = null;
    this.trackLength = 0;
    this.mesh = null;
    this.objects = []; // all scene objects for cleanup
  }

  build(scene) {
    const pts = this.data.trackPoints.map(p => new THREE.Vector3(p[0], p[1], p[2]));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);

    const samples = 1000;
    this.trackLength = 0;
    let prev = this.curve.getPoint(0);
    for (let i = 1; i <= samples; i++) {
      const pt = this.curve.getPoint(i / samples);
      this.trackLength += prev.distanceTo(pt);
      prev = pt;
    }

    this.buildRoad(scene);
    this.buildBarriers(scene);
    this.buildEnvironment(scene);
    this.buildStartFinish(scene);
  }

  buildRoad(scene) {
    const seg = CONFIG.trackSegments;
    const hw = this.width / 2;
    const vertices = [], indices = [], colors = [];

    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const pt = this.curve.getPoint(t);
      const tan = this.curve.getTangent(t).normalize();
      const right = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();

      const L = pt.clone().add(right.clone().multiplyScalar(-hw));
      const C = pt.clone();
      const R = pt.clone().add(right.clone().multiplyScalar(hw));

      // 3 vertices per row for center lane marking
      vertices.push(L.x, L.y + 0.01, L.z);
      vertices.push(C.x, C.y + 0.01, C.z);
      vertices.push(R.x, R.y + 0.01, R.z);

      // Darker asphalt with subtle variation
      const v = 0.18 + Math.sin(t * seg * 0.5) * 0.02;
      // Left lane
      colors.push(v, v, v + 0.02, 1);
      // Center - dashed yellow line
      const isDash = (Math.floor(t * seg * 2) % 4) < 2;
      if (isDash) {
        colors.push(0.8, 0.7, 0.1, 1);
      } else {
        colors.push(v, v, v + 0.02, 1);
      }
      // Right lane
      colors.push(v, v, v + 0.02, 1);

      if (i < seg) {
        const b = i * 3;
        // Left quad
        indices.push(b, b + 1, b + 3, b + 1, b + 4, b + 3);
        // Right quad
        indices.push(b + 1, b + 2, b + 4, b + 2, b + 5, b + 4);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: 0x333333 });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.objects.push(this.mesh);

    // Glowing edge lines (QQ飞车风格 - 蓝色发光边缘)
    this.buildGlowEdges(scene, seg);
  }

  buildGlowEdges(scene, seg) {
    const hw = this.width / 2;
    const envType = this.data.envType || 'city';

    let edgeColor1 = 0x00ccff, edgeColor2 = 0x0066ff;
    if (envType.includes('neon')) { edgeColor1 = 0xff00ff; edgeColor2 = 0x8800ff; }
    else if (envType.includes('space')) { edgeColor1 = 0x00ffcc; edgeColor2 = 0x00ff66; }
    else if (envType.includes('beach')) { edgeColor1 = 0x00ffcc; edgeColor2 = 0x00aaff; }
    else if (envType.includes('mountain')) { edgeColor1 = 0xffaa00; edgeColor2 = 0xff6600; }

    for (const side of [-1, 1]) {
      // Glowing strip on road edge
      const stripVerts = [], stripColors = [], stripIdx = [];
      const stripW = 0.4;

      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        const pt = this.curve.getPoint(t);
        const tan = this.curve.getTangent(t).normalize();
        const right = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
        const edge = pt.clone().add(right.clone().multiplyScalar(hw * side));

        const inner = edge.clone().add(right.clone().multiplyScalar(-stripW * side));
        const outer = edge.clone().add(right.clone().multiplyScalar(stripW * side));

        stripVerts.push(inner.x, inner.y + 0.03, inner.z);
        stripVerts.push(outer.x, outer.y + 0.03, outer.z);

        // Animated glow color
        const pulse = 0.5 + 0.5 * Math.sin(t * 20);
        const c = new THREE.Color(edgeColor1).lerp(new THREE.Color(edgeColor2), pulse);
        stripColors.push(c.r * 0.3, c.g * 0.3, c.b * 0.3, 1);
        stripColors.push(c.r, c.g, c.b, 1);

        if (i < seg) {
          const b = i * 2;
          stripIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(stripVerts, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(stripColors, 4));
      geo.setIndex(stripIdx);

      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      scene.add(mesh);
      this.objects.push(mesh);
    }
  }

  buildBarriers(scene) {
    const seg = CONFIG.trackSegments;
    const hw = this.width / 2;
    const bh = CONFIG.barrierHeight;
    const envType = this.data.envType || 'city';

    let baseColor = new THREE.Color(0x1a3050);
    let stripeColor1 = new THREE.Color(0x0088ff);
    let stripeColor2 = new THREE.Color(0x004488);
    let emissive = new THREE.Color(0x002244);

    if (envType.includes('neon')) {
      stripeColor1 = new THREE.Color(0xff00cc);
      stripeColor2 = new THREE.Color(0x8800ff);
      emissive = new THREE.Color(0x220044);
    } else if (envType.includes('space')) {
      stripeColor1 = new THREE.Color(0x00ffaa);
      stripeColor2 = new THREE.Color(0x006644);
      emissive = new THREE.Color(0x002211);
    }

    for (const side of [-1, 1]) {
      const verts = [], norms = [], colors = [], idx = [];

      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        const pt = this.curve.getPoint(t);
        const tan = this.curve.getTangent(t).normalize();
        const right = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
        const edge = pt.clone().add(right.clone().multiplyScalar((hw + 0.2) * side));

        verts.push(edge.x, edge.y, edge.z);
        verts.push(edge.x, edge.y + bh, edge.z);
        norms.push(right.x * side, 0, right.z * side);
        norms.push(right.x * side, 0, right.z * side);

        // QQ飞车风格条纹护栏 - 交替蓝白
        const stripe = Math.floor(t * seg * 1.5) % 3;
        if (stripe === 0) {
          colors.push(stripeColor1.r, stripeColor1.g, stripeColor1.b, 1);
          colors.push(stripeColor1.r * 1.5, stripeColor1.g * 1.5, stripeColor1.b * 1.5, 1);
        } else if (stripe === 1) {
          colors.push(0.9, 0.9, 0.95, 1);
          colors.push(1, 1, 1, 1);
        } else {
          colors.push(stripeColor2.r, stripeColor2.g, stripeColor2.b, 1);
          colors.push(stripeColor2.r * 1.2, stripeColor2.g * 1.2, stripeColor2.b * 1.2, 1);
        }

        if (i < seg) {
          const b = i * 2;
          idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
      geo.setIndex(idx);

      const mat = new THREE.MeshPhongMaterial({
        vertexColors: true,
        emissive: emissive,
        emissiveIntensity: 0.4,
        shininess: 60,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(geo, mat);
      scene.add(mesh);
      this.objects.push(mesh);
    }
  }

  buildEnvironment(scene) {
    const envType = this.data.envType || 'city';

    // Ground
    const groundGeo = new THREE.PlaneGeometry(3000, 3000);
    const groundMat = new THREE.MeshLambertMaterial({ color: this.data.groundColor || 0x2a5a2a });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.5;
    ground.receiveShadow = true;
    scene.add(ground);
    this.objects.push(ground);

    // Buildings / Decorations - 密集城市环境(QQ飞车风格)
    const decoCount = 120;
    for (let i = 0; i < decoCount; i++) {
      const t = i / decoCount;
      const pt = this.curve.getPoint(t);
      const tan = this.curve.getTangent(t).normalize();
      const right = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();

      for (const side of [-1, 1]) {
        // Multiple rows of buildings
        for (let row = 0; row < 3; row++) {
          const dist = this.width / 2 + 5 + row * 15 + Math.random() * 10;
          const pos = pt.clone().add(right.clone().multiplyScalar(dist * side));

          if (envType.includes('city') || envType.includes('neon') || envType.includes('highway')) {
            this.addBuilding(scene, pos, envType, row);
          } else if (envType.includes('mountain') || envType.includes('snow')) {
            if (row === 0) this.addTree(scene, pos, envType);
            else if (Math.random() > 0.5) this.addRock(scene, pos);
          } else if (envType.includes('beach')) {
            if (row === 0) this.addPalmTree(scene, pos);
          } else if (envType.includes('space')) {
            this.addSpaceStructure(scene, pos, row);
          }
        }
      }
    }

    // QQ飞车风格 - 路边广告牌
    if (envType.includes('city') || envType.includes('neon') || envType.includes('highway')) {
      this.addBillboards(scene);
    }

    // Sky decorations
    if (envType.includes('space')) {
      this.addStarfield(scene);
    }

    // 路灯 (QQ飞车风格)
    this.addStreetLights(scene);
  }

  addBuilding(scene, pos, envType, row) {
    const w = 5 + Math.random() * 12;
    const h = row === 0 ? (10 + Math.random() * 20) : (15 + Math.random() * 40);
    const d = 5 + Math.random() * 12;

    const geo = new THREE.BoxGeometry(w, h, d);

    let color, emissive, emissiveIntensity;
    if (envType.includes('neon')) {
      const hue = Math.random();
      color = new THREE.Color().setHSL(hue, 0.6, 0.08);
      emissive = new THREE.Color().setHSL(hue, 1, 0.15);
      emissiveIntensity = 0.6;
    } else if (envType.includes('night')) {
      color = new THREE.Color(0x15202a);
      emissive = new THREE.Color(0x0a1520);
      emissiveIntensity = 0.3;
    } else {
      color = new THREE.Color(
        0.5 + Math.random() * 0.3,
        0.5 + Math.random() * 0.3,
        0.55 + Math.random() * 0.3
      );
      emissive = new THREE.Color(0x000000);
      emissiveIntensity = 0;
    }

    const mat = new THREE.MeshPhongMaterial({ color, emissive, emissiveIntensity });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, h / 2 - 0.5, pos.z);
    mesh.rotation.y = Math.random() * Math.PI * 0.5;
    mesh.castShadow = true;
    scene.add(mesh);
    this.objects.push(mesh);

    // Window lights
    if (envType.includes('night') || envType.includes('neon')) {
      const rows = Math.floor(h / 4);
      for (let r = 0; r < rows; r++) {
        if (Math.random() > 0.4) {
          const wGeo = new THREE.BoxGeometry(w * 0.7, 0.8, d * 0.7);
          const wColor = envType.includes('neon')
            ? new THREE.Color().setHSL(Math.random(), 1, 0.5)
            : new THREE.Color(1, 0.95, 0.7);
          const wMat = new THREE.MeshBasicMaterial({ color: wColor, transparent: true, opacity: 0.6 });
          const wMesh = new THREE.Mesh(wGeo, wMat);
          wMesh.position.set(pos.x, r * 4 + 2, pos.z);
          scene.add(wMesh);
          this.objects.push(wMesh);
        }
      }
    }

    // 顶部装饰(QQ飞车风格 - 屋顶广告/天线)
    if (h > 20 && Math.random() > 0.6) {
      const antennaGeo = new THREE.CylinderGeometry(0.1, 0.1, 5, 4);
      const antennaMat = new THREE.MeshPhongMaterial({ color: 0x888888 });
      const antenna = new THREE.Mesh(antennaGeo, antennaMat);
      antenna.position.set(pos.x, h + 2, pos.z);
      scene.add(antenna);
      this.objects.push(antenna);

      // Red light on top
      const lightGeo = new THREE.SphereGeometry(0.3, 6, 6);
      const lightMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      const light = new THREE.Mesh(lightGeo, lightMat);
      light.position.set(pos.x, h + 4.5, pos.z);
      scene.add(light);
      this.objects.push(light);
    }
  }

  addBillboards(scene) {
    const billboardColors = [0xff0044, 0x0088ff, 0xffaa00, 0x00ff88, 0xff00ff, 0x00ccff];
    const count = 20;

    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const pt = this.curve.getPoint(t);
      const tan = this.curve.getTangent(t).normalize();
      const right = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();

      const side = i % 2 === 0 ? 1 : -1;
      const dist = this.width / 2 + 3;
      const pos = pt.clone().add(right.clone().multiplyScalar(dist * side));

      // Billboard pole
      const poleGeo = new THREE.CylinderGeometry(0.15, 0.15, 6, 6);
      const poleMat = new THREE.MeshPhongMaterial({ color: 0x888888 });
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(pos.x, 3, pos.z);
      scene.add(pole);
      this.objects.push(pole);

      // Billboard panel
      const panelGeo = new THREE.BoxGeometry(4, 2.5, 0.2);
      const color = billboardColors[i % billboardColors.length];
      const panelMat = new THREE.MeshBasicMaterial({ color: color });
      const panel = new THREE.Mesh(panelGeo, panelMat);
      panel.position.set(pos.x, 7, pos.z);
      panel.lookAt(pt);
      scene.add(panel);
      this.objects.push(panel);

      // Billboard frame glow
      const frameGeo = new THREE.BoxGeometry(4.3, 2.8, 0.1);
      const frameMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.3,
      });
      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.position.copy(panel.position);
      frame.rotation.copy(panel.rotation);
      scene.add(frame);
      this.objects.push(frame);
    }
  }

  addStreetLights(scene) {
    const count = 40;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const pt = this.curve.getPoint(t);
      const tan = this.curve.getTangent(t).normalize();
      const right = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();

      const side = i % 2 === 0 ? 1 : -1;
      const pos = pt.clone().add(right.clone().multiplyScalar((this.width / 2 + 1) * side));

      // Pole
      const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 5, 6);
      const poleMat = new THREE.MeshPhongMaterial({ color: 0x666666 });
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(pos.x, 2.5, pos.z);
      scene.add(pole);
      this.objects.push(pole);

      // Light
      const lightGeo = new THREE.SphereGeometry(0.25, 6, 6);
      const lightColor = this.data.envType.includes('neon') ? 0xff00ff : 0xffffcc;
      const lightMat = new THREE.MeshBasicMaterial({ color: lightColor });
      const light = new THREE.Mesh(lightGeo, lightMat);
      light.position.set(pos.x, 5.2, pos.z);
      scene.add(light);
      this.objects.push(light);
    }
  }

  addTree(scene, pos, envType) {
    const h = 3 + Math.random() * 4;
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.4, h, 6);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6B4226 });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.set(pos.x, h / 2, pos.z);
    scene.add(trunk);
    this.objects.push(trunk);

    const foliageGeo = new THREE.ConeGeometry(2 + Math.random() * 2, 4 + Math.random() * 3, 6);
    const fc = envType.includes('snow') ? 0xeeeeff : 0x1a7a1a;
    const foliageMat = new THREE.MeshLambertMaterial({ color: fc });
    const foliage = new THREE.Mesh(foliageGeo, foliageMat);
    foliage.position.set(pos.x, h + 2, pos.z);
    scene.add(foliage);
    this.objects.push(foliage);
  }

  addRock(scene, pos) {
    const geo = new THREE.DodecahedronGeometry(1 + Math.random() * 3, 0);
    const mat = new THREE.MeshLambertMaterial({ color: 0x888888 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 1, pos.z);
    mesh.rotation.set(Math.random(), Math.random(), Math.random());
    scene.add(mesh);
    this.objects.push(mesh);
  }

  addPalmTree(scene, pos) {
    const h = 6 + Math.random() * 4;
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.3, h, 8);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8B6914 });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.set(pos.x, h / 2, pos.z);
    scene.add(trunk);
    this.objects.push(trunk);

    // Palm leaves
    for (let i = 0; i < 6; i++) {
      const leafGeo = new THREE.ConeGeometry(0.8, 4, 4);
      const leafMat = new THREE.MeshLambertMaterial({ color: 0x228B22 });
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      const angle = (i / 6) * Math.PI * 2;
      leaf.position.set(
        pos.x + Math.cos(angle) * 1.5,
        h + 0.5,
        pos.z + Math.sin(angle) * 1.5
      );
      leaf.rotation.z = Math.cos(angle) * 0.8;
      leaf.rotation.x = Math.sin(angle) * 0.8;
      scene.add(leaf);
      this.objects.push(leaf);
    }
  }

  addSpaceStructure(scene, pos, row) {
    const geo = row === 0
      ? new THREE.OctahedronGeometry(2 + Math.random() * 3, 0)
      : new THREE.TorusGeometry(2 + Math.random() * 3, 0.5, 8, 12);
    const hue = Math.random();
    const mat = new THREE.MeshPhongMaterial({
      color: new THREE.Color().setHSL(hue, 0.4, 0.2),
      emissive: new THREE.Color().setHSL(hue, 1, 0.1),
      emissiveIntensity: 0.6,
      shininess: 100,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 3 + Math.random() * 10, pos.z);
    mesh.rotation.set(Math.random(), Math.random(), Math.random());
    scene.add(mesh);
    this.objects.push(mesh);
  }

  addStarfield(scene) {
    const count = 500;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 1000;
      positions[i * 3 + 1] = 50 + Math.random() * 200;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 1000;
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.8, transparent: true, opacity: 0.8 });
    const stars = new THREE.Points(geo, mat);
    scene.add(stars);
    this.objects.push(stars);
  }

  buildStartFinish(scene) {
    const pt = this.curve.getPoint(0);
    const tan = this.curve.getTangent(0).normalize();
    const right = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();

    // Checkered start line on road
    const lineW = this.width;
    const checks = 10;
    const checkSize = lineW / checks;
    for (let x = 0; x < checks; x++) {
      for (let z = 0; z < 2; z++) {
        const isWhite = (x + z) % 2 === 0;
        const checkGeo = new THREE.PlaneGeometry(checkSize, 1);
        const checkMat = new THREE.MeshBasicMaterial({
          color: isWhite ? 0xffffff : 0x111111,
          side: THREE.DoubleSide,
        });
        const check = new THREE.Mesh(checkGeo, checkMat);
        const offset = right.clone().multiplyScalar((x - checks / 2 + 0.5) * checkSize);
        const fwd = tan.clone().multiplyScalar((z - 0.5) * 1);
        check.position.copy(pt).add(offset).add(fwd);
        check.position.y += 0.04;
        check.rotation.x = -Math.PI / 2;
        check.rotation.z = Math.atan2(tan.x, tan.z);
        scene.add(check);
        this.objects.push(check);
      }
    }

    // Arch gate (QQ飞车风格起终点拱门)
    const archW = this.width + 4;
    const archH = CONFIG.barrierHeight + 4;

    // Pillars
    for (const s of [-1, 1]) {
      const pillarGeo = new THREE.BoxGeometry(1, archH, 1);
      const pillarMat = new THREE.MeshPhongMaterial({
        color: 0xcc0000,
        emissive: 0x660000,
        emissiveIntensity: 0.5,
      });
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      const pPos = pt.clone().add(right.clone().multiplyScalar((archW / 2) * s));
      pillar.position.copy(pPos);
      pillar.position.y = archH / 2;
      scene.add(pillar);
      this.objects.push(pillar);
    }

    // Top bar
    const topGeo = new THREE.BoxGeometry(archW, 1.2, 1.5);
    const topMat = new THREE.MeshPhongMaterial({
      color: 0xff0000,
      emissive: 0xff2200,
      emissiveIntensity: 0.6,
    });
    const top = new THREE.Mesh(topGeo, topMat);
    top.position.copy(pt);
    top.position.y = archH + 0.5;
    top.rotation.y = Math.atan2(tan.x, tan.z);
    scene.add(top);
    this.objects.push(top);
  }

  getFrameAtT(t) {
    t = ((t % 1) + 1) % 1;
    const point = this.curve.getPoint(t);
    const tangent = this.curve.getTangent(t).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    return { point, tangent, right, up };
  }

  cleanup(scene) {
    this.objects.forEach(obj => {
      scene.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    });
    this.objects = [];
  }
}

// ==================== CAR (QQ飞车风格跑车) ====================
class Car {
  constructor(scene, color, isPlayer) {
    this.scene = scene;
    this.isPlayer = isPlayer;
    this.color = color;

    this.trackT = 0;
    this.lateralOffset = 0;
    this.speed = 0;
    this.heading = 0;
    this._prevT = 0;

    this.maxSpeed = CONFIG.maxSpeed;
    this.drifting = false;
    this.driftAngle = 0;
    this.driftDirection = 0;
    this.nitro = isPlayer ? 50 : 0;
    this.boosting = false;

    this.lap = 0;
    this.lapTimes = [];
    this.lastCrossedStart = false;
    this.finished = false;
    this.totalTime = 0;
    this.maxSpeedReached = 0;
    this.driftCount = 0;

    this.group = new THREE.Group();
    this.buildModel(color);
    scene.add(this.group);

    this._particleObjects = [];
    if (isPlayer) this.setupEffects();
  }

  buildModel(color) {
    // QQ飞车风格跑车模型 - 更流线型
    const bodyColor = new THREE.Color(color);

    // 底盘
    const chassisGeo = new THREE.BoxGeometry(2.2, 0.3, 4.5);
    const chassisMat = new THREE.MeshPhongMaterial({
      color: 0x111111,
      shininess: 80,
    });
    const chassis = new THREE.Mesh(chassisGeo, chassisMat);
    chassis.position.y = 0.25;
    this.group.add(chassis);

    // 车身主体 - 低矮流线型
    const bodyGeo = new THREE.BoxGeometry(2, 0.7, 4);
    const bodyMat = new THREE.MeshPhongMaterial({
      color: bodyColor,
      shininess: 120,
      specular: 0x888888,
      envMapIntensity: 1,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.65;
    body.castShadow = true;
    this.group.add(body);
    this.bodyMesh = body;

    // 车头 - 尖锐前端
    const noseGeo = new THREE.BoxGeometry(1.8, 0.5, 1.2);
    const nose = new THREE.Mesh(noseGeo, bodyMat);
    nose.position.set(0, 0.55, 2.2);
    this.group.add(nose);

    // 引擎盖隆起
    const hoodGeo = new THREE.BoxGeometry(1.4, 0.25, 1.5);
    const hood = new THREE.Mesh(hoodGeo, bodyMat);
    hood.position.set(0, 1.1, 0.8);
    this.group.add(hood);

    // 座舱
    const cabinGeo = new THREE.BoxGeometry(1.5, 0.55, 1.6);
    const cabinMat = new THREE.MeshPhongMaterial({
      color: 0x222244,
      shininess: 150,
      specular: 0xaaaaff,
      transparent: true,
      opacity: 0.6,
    });
    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.set(0, 1.15, -0.2);
    this.group.add(cabin);

    // 后扰流板
    const spoilerMat = new THREE.MeshPhongMaterial({
      color: bodyColor,
      emissive: bodyColor,
      emissiveIntensity: 0.2,
      shininess: 100,
    });
    const spoilerGeo = new THREE.BoxGeometry(2.4, 0.08, 0.4);
    const spoiler = new THREE.Mesh(spoilerGeo, spoilerMat);
    spoiler.position.set(0, 1.5, -2);
    this.group.add(spoiler);

    // 扰流板支架
    for (const x of [-0.8, 0.8]) {
      const legGeo = new THREE.BoxGeometry(0.08, 0.5, 0.08);
      const leg = new THREE.Mesh(legGeo, spoilerMat);
      leg.position.set(x, 1.25, -2);
      this.group.add(leg);
    }

    // 侧裙
    for (const x of [-1.05, 1.05]) {
      const skirtGeo = new THREE.BoxGeometry(0.15, 0.3, 3.5);
      const skirtMat = new THREE.MeshPhongMaterial({
        color: 0x111111,
        emissive: bodyColor,
        emissiveIntensity: 0.15,
      });
      const skirt = new THREE.Mesh(skirtGeo, skirtMat);
      skirt.position.set(x, 0.35, 0);
      this.group.add(skirt);
    }

    // 车轮
    const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.25, 12);
    const wheelMat = new THREE.MeshPhongMaterial({ color: 0x111111, shininess: 40 });
    const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 6);
    const rimMat = new THREE.MeshPhongMaterial({ color: 0xcccccc, shininess: 100 });
    this.wheels = [];

    [[-1.05, 0.35, 1.4], [1.05, 0.35, 1.4], [-1.05, 0.35, -1.4], [1.05, 0.35, -1.4]].forEach(pos => {
      const wheelGroup = new THREE.Group();
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheelGroup.add(wheel);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.z = Math.PI / 2;
      wheelGroup.add(rim);
      wheelGroup.position.set(...pos);
      this.group.add(wheelGroup);
      this.wheels.push(wheelGroup);
    });

    // 前大灯 (QQ飞车风格 - 明亮)
    for (const x of [-0.6, 0.6]) {
      const hlGeo = new THREE.BoxGeometry(0.4, 0.15, 0.1);
      const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffee });
      const hl = new THREE.Mesh(hlGeo, hlMat);
      hl.position.set(x, 0.6, 2.8);
      this.group.add(hl);
    }

    // 尾灯
    for (const x of [-0.6, 0.6]) {
      const tlGeo = new THREE.BoxGeometry(0.5, 0.12, 0.1);
      const tlMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      const tl = new THREE.Mesh(tlGeo, tlMat);
      tl.position.set(x, 0.6, -2.3);
      this.group.add(tl);
    }
    this.tailLights = this.group.children.slice(-2);

    // 车底发光 (QQ飞车风格 - 蓝色底光)
    const underglowGeo = new THREE.PlaneGeometry(2.5, 5);
    const underglowMat = new THREE.MeshBasicMaterial({
      color: 0x0088ff,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
    });
    this.underglow = new THREE.Mesh(underglowGeo, underglowMat);
    this.underglow.rotation.x = Math.PI / 2;
    this.underglow.position.y = 0.05;
    this.group.add(this.underglow);
  }

  setupEffects() {
    // 尾焰粒子系统 (QQ飞车风格 - 大火焰)
    const boostCount = CONFIG.boostParticleCount;
    const bGeo = new THREE.BufferGeometry();
    const bPos = new Float32Array(boostCount * 3);
    const bCol = new Float32Array(boostCount * 3);
    const bSize = new Float32Array(boostCount);

    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    bGeo.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
    bGeo.setAttribute('size', new THREE.Float32BufferAttribute(bSize, 1));

    const bMat = new THREE.PointsMaterial({
      size: 1.2,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.boostParticles = new THREE.Points(bGeo, bMat);
    this.scene.add(this.boostParticles);
    this._particleObjects.push(this.boostParticles);
    this._boostData = Array.from({ length: boostCount }, () => ({
      life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3()
    }));

    // 漂移火花粒子
    const dCount = CONFIG.driftParticleCount;
    const dGeo = new THREE.BufferGeometry();
    const dPos = new Float32Array(dCount * 3);
    const dCol = new Float32Array(dCount * 3);

    dGeo.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3));
    dGeo.setAttribute('color', new THREE.Float32BufferAttribute(dCol, 3));

    const dMat = new THREE.PointsMaterial({
      size: 0.4,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.driftParticles = new THREE.Points(dGeo, dMat);
    this.scene.add(this.driftParticles);
    this._particleObjects.push(this.driftParticles);
    this._driftData = Array.from({ length: dCount }, () => ({
      life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3()
    }));
  }

  updateEffects(dt, track) {
    if (!this.boostParticles) return;
    const frame = track.getFrameAtT(this.trackT);
    const carPos = this.getWorldPosition(track);

    // === 尾焰/加速火焰 ===
    const bp = this.boostParticles.geometry.attributes.position.array;
    const bc = this.boostParticles.geometry.attributes.color.array;

    const showFlames = this.boosting || this.speed > this.maxSpeed * 0.5;

    for (let i = 0; i < this._boostData.length; i++) {
      const p = this._boostData[i];
      if (p.life > 0) {
        p.life -= dt * (this.boosting ? 2 : 3);
        p.pos.add(p.vel.clone().multiplyScalar(dt));
        bp[i * 3] = p.pos.x;
        bp[i * 3 + 1] = p.pos.y;
        bp[i * 3 + 2] = p.pos.z;

        // Fire colors: white -> yellow -> orange -> red
        if (p.life > 0.7) {
          bc[i * 3] = 1; bc[i * 3 + 1] = 1; bc[i * 3 + 2] = 0.8;
        } else if (p.life > 0.4) {
          bc[i * 3] = 1; bc[i * 3 + 1] = 0.7 * p.life / 0.4; bc[i * 3 + 2] = 0;
        } else {
          bc[i * 3] = 1 * p.life / 0.4; bc[i * 3 + 1] = 0.2 * p.life / 0.4; bc[i * 3 + 2] = 0;
        }

        if (this.boosting && p.life > 0.5) {
          bc[i * 3] = 0.3; bc[i * 3 + 1] = 0.6; bc[i * 3 + 2] = 1; // Blue boost
        }
      } else if (showFlames && Math.random() > (this.boosting ? 0.1 : 0.5)) {
        p.life = 1;
        const back = frame.tangent.clone().multiplyScalar(-1);
        // Two exhaust pipes
        const exhaustSide = Math.random() > 0.5 ? 0.3 : -0.3;
        p.pos.copy(carPos).add(back.clone().multiplyScalar(2.5));
        p.pos.add(frame.right.clone().multiplyScalar(exhaustSide));
        p.pos.y += 0.4;

        const spread = this.boosting ? 2 : 1;
        p.vel.copy(back).multiplyScalar(8 + Math.random() * 8);
        p.vel.x += (Math.random() - 0.5) * spread;
        p.vel.y += Math.random() * 3;
        p.vel.z += (Math.random() - 0.5) * spread;

        bp[i * 3] = p.pos.x; bp[i * 3 + 1] = p.pos.y; bp[i * 3 + 2] = p.pos.z;
      } else {
        bp[i * 3 + 1] = -100;
      }
    }
    this.boostParticles.geometry.attributes.position.needsUpdate = true;
    this.boostParticles.geometry.attributes.color.needsUpdate = true;

    // === 漂移火花 ===
    const dp = this.driftParticles.geometry.attributes.position.array;
    const dc = this.driftParticles.geometry.attributes.color.array;

    for (let i = 0; i < this._driftData.length; i++) {
      const p = this._driftData[i];
      if (p.life > 0) {
        p.life -= dt * 4;
        p.pos.add(p.vel.clone().multiplyScalar(dt));
        p.vel.y -= 15 * dt;
        dp[i * 3] = p.pos.x;
        dp[i * 3 + 1] = Math.max(0.05, p.pos.y);
        dp[i * 3 + 2] = p.pos.z;
        // Bright orange-yellow sparks
        dc[i * 3] = 1; dc[i * 3 + 1] = 0.8 * p.life; dc[i * 3 + 2] = 0.2 * p.life;
      } else if (this.drifting && this.speed > CONFIG.driftMinSpeed && Math.random() > 0.3) {
        p.life = 1;
        const ws = this.driftDirection > 0 ? -1 : 1;
        p.pos.copy(carPos);
        p.pos.add(frame.right.clone().multiplyScalar(ws * 1.2));
        p.pos.add(frame.tangent.clone().multiplyScalar(-1.5));
        p.pos.y = 0.1;
        p.vel.set(
          (Math.random() - 0.5) * 6,
          2 + Math.random() * 5,
          (Math.random() - 0.5) * 6
        );
        dp[i * 3] = p.pos.x; dp[i * 3 + 1] = p.pos.y; dp[i * 3 + 2] = p.pos.z;
      } else {
        dp[i * 3 + 1] = -100;
      }
    }
    this.driftParticles.geometry.attributes.position.needsUpdate = true;
    this.driftParticles.geometry.attributes.color.needsUpdate = true;

    // Underglow pulsing
    if (this.underglow) {
      if (this.boosting) {
        this.underglow.material.color.setHex(0x00ccff);
        this.underglow.material.opacity = 0.3 + Math.sin(Date.now() * 0.01) * 0.1;
      } else if (this.drifting) {
        this.underglow.material.color.setHex(0xff8800);
        this.underglow.material.opacity = 0.25;
      } else {
        this.underglow.material.color.setHex(0x0066ff);
        this.underglow.material.opacity = 0.1 + (this.speed / this.maxSpeed) * 0.15;
      }
    }
  }

  getWorldPosition(track) {
    const frame = track.getFrameAtT(this.trackT);
    return frame.point.clone().add(frame.right.clone().multiplyScalar(this.lateralOffset));
  }

  updateModel(track) {
    const frame = track.getFrameAtT(this.trackT);
    const pos = this.getWorldPosition(track);

    this.group.position.copy(pos);
    this.group.position.y += 0.15;

    const lookTarget = pos.clone().add(frame.tangent.clone().multiplyScalar(5));
    lookTarget.y = pos.y + 0.15;
    this.group.lookAt(lookTarget);

    if (this.drifting) {
      this.group.rotation.y += this.driftAngle * 0.6;
    }

    // Wheel spin
    const wheelSpeed = this.speed * 0.015;
    this.wheels.forEach(w => {
      w.children[0].rotation.x += wheelSpeed;
      w.children[1].rotation.x += wheelSpeed;
    });

    // Brake lights brighter when braking
    if (this.tailLights) {
      this.tailLights.forEach(tl => {
        if (tl && tl.material) {
          tl.material.color.setHex(this.speed < 10 ? 0xff4444 : 0xff0000);
        }
      });
    }
  }

  cleanup() {
    this.scene.remove(this.group);
    this._particleObjects.forEach(p => this.scene.remove(p));
  }
}

// ==================== AI ====================
class AIController {
  constructor(car, difficulty) {
    this.car = car;
    this.difficulty = difficulty;
    this.targetOffset = 0;
    this.changeTimer = 0;
    car.maxSpeed = CONFIG.maxSpeed * (0.6 + difficulty * 0.4);
  }

  update(dt, track) {
    const car = this.car;
    if (car.finished) return;

    this.changeTimer -= dt;
    if (this.changeTimer <= 0) {
      this.changeTimer = 1 + Math.random() * 2;
      this.targetOffset = (Math.random() - 0.5) * track.width * 0.5;
    }

    // Look ahead
    const aheadT = car.trackT + 0.02;
    const curFrame = track.getFrameAtT(car.trackT);
    const aheadFrame = track.getFrameAtT(aheadT);
    const curvature = curFrame.tangent.angleTo(aheadFrame.tangent);

    const targetSpeed = car.maxSpeed * (1 - curvature * 2.5 * (1.2 - this.difficulty));
    if (car.speed < targetSpeed) {
      car.speed += CONFIG.acceleration * (0.5 + this.difficulty * 0.5) * dt;
    } else {
      car.speed -= CONFIG.braking * 0.4 * dt;
    }
    car.speed = Math.max(0, Math.min(car.speed, car.maxSpeed));

    // Steer
    const diff = this.targetOffset - car.lateralOffset;
    const hw = track.width / 2 - 1.5;
    car.lateralOffset += Math.sign(diff) * Math.min(Math.abs(diff), CONFIG.steerSpeed * dt * 2.5);
    car.lateralOffset = THREE.MathUtils.clamp(car.lateralOffset, -hw, hw);

    // Move
    car.trackT += (car.speed * dt) / track.trackLength;
    car.updateModel(track);
  }
}

// ==================== SPEED LINES ====================
class SpeedLines {
  constructor(scene) {
    const count = 60;
    const positions = new Float32Array(count * 6);
    const colors = new Float32Array(count * 6);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    this.mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    scene.add(this.mesh);
    this.lines = Array.from({ length: count }, () => ({ life: 0 }));
  }

  update(dt, camera, speed, maxSpeed) {
    const ratio = speed / maxSpeed;
    if (ratio < 0.6) { this.mesh.visible = false; return; }

    this.mesh.visible = true;
    this.mesh.material.opacity = (ratio - 0.6) * 2;

    const pos = this.mesh.geometry.attributes.position.array;
    const col = this.mesh.geometry.attributes.color.array;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);

    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i];
      line.life -= dt * 3;
      if (line.life <= 0 && Math.random() > 0.6) {
        line.life = 1;
        const offset = new THREE.Vector3(
          (Math.random() - 0.5) * 20,
          (Math.random() - 0.5) * 12,
          -8 - Math.random() * 15
        ).applyQuaternion(camera.quaternion).add(camera.position);
        const end = fwd.clone().multiplyScalar(3 + ratio * 8);
        pos[i * 6] = offset.x; pos[i * 6 + 1] = offset.y; pos[i * 6 + 2] = offset.z;
        pos[i * 6 + 3] = offset.x + end.x;
        pos[i * 6 + 4] = offset.y + end.y;
        pos[i * 6 + 5] = offset.z + end.z;
      }
      const a = Math.max(0, line.life);
      col[i * 6] = col[i * 6 + 3] = 0.7;
      col[i * 6 + 1] = col[i * 6 + 4] = 0.9;
      col[i * 6 + 2] = col[i * 6 + 5] = 1;
      if (line.life <= 0) pos[i * 6 + 1] = pos[i * 6 + 4] = -1000;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }

  cleanup(scene) { scene.remove(this.mesh); }
}

// ==================== MINIMAP ====================
class Minimap {
  constructor() {
    this.canvas = document.getElementById('minimap');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
  }

  draw(track, playerCar, aiCars) {
    if (!this.ctx || !track.curve) return;
    const ctx = this.ctx;
    const w = this.canvas.width, h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const points = [];
    for (let i = 0; i <= 80; i++) {
      const p = track.curve.getPoint(i / 80);
      points.push(p);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }

    const rX = maxX - minX || 1, rZ = maxZ - minZ || 1;
    const scale = Math.min((w - 16) / rX, (h - 16) / rZ);
    const oX = (w - rX * scale) / 2, oZ = (h - rZ * scale) / 2;
    const toS = (x, z) => ({ x: (x - minX) * scale + oX, y: (z - minZ) * scale + oZ });

    // Track path
    ctx.strokeStyle = 'rgba(0, 180, 255, 0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    points.forEach((p, i) => { const s = toS(p.x, p.z); i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y); });
    ctx.closePath();
    ctx.stroke();

    // AI dots
    aiCars.forEach(ai => {
      const p = ai.getWorldPosition(track);
      const s = toS(p.x, p.z);
      ctx.fillStyle = '#ff3333';
      ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, Math.PI * 2); ctx.fill();
    });

    // Player dot (larger, with glow)
    const pp = playerCar.getWorldPosition(track);
    const ps = toS(pp.x, pp.z);
    ctx.shadowColor = '#00ff00';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#00ff00';
    ctx.beginPath(); ctx.arc(ps.x, ps.y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
}

// ==================== INPUT ====================
class InputControls {
  constructor() {
    this.left = false;
    this.right = false;
    this.gas = false;
    this.brake = false;
    this.drift = false;
    this.nitro = false;
    this._setupTouch();
    this._setupKeyboard();
  }

  _setupTouch() {
    const bind = (id, prop) => {
      const el = document.getElementById(id);
      if (!el) return;
      const on = (e) => { e.preventDefault(); this[prop] = true; el.classList.add('active'); };
      const off = (e) => { e.preventDefault(); this[prop] = false; el.classList.remove('active'); };
      el.addEventListener('touchstart', on, { passive: false });
      el.addEventListener('touchend', off, { passive: false });
      el.addEventListener('touchcancel', off, { passive: false });
      el.addEventListener('mousedown', on);
      el.addEventListener('mouseup', off);
      el.addEventListener('mouseleave', off);
    };
    bind('btn-left', 'left');
    bind('btn-right', 'right');
    bind('btn-gas', 'gas');
    bind('btn-brake', 'brake');
    bind('btn-drift', 'drift');
    bind('btn-nitro', 'nitro');
  }

  _setupKeyboard() {
    const map = {
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'gas', KeyW: 'gas',
      ArrowDown: 'brake', KeyS: 'brake',
      Space: 'drift',
      KeyN: 'nitro', ShiftLeft: 'nitro', ShiftRight: 'nitro',
    };
    window.addEventListener('keydown', e => { if (map[e.code]) { this[map[e.code]] = true; e.preventDefault(); } });
    window.addEventListener('keyup', e => { if (map[e.code]) { this[map[e.code]] = false; e.preventDefault(); } });
  }
}

// ==================== MAIN GAME ====================
class Game {
  constructor() {
    this.state = 'title';
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.controls = new InputControls();
    this.minimap = new Minimap();
    this.saveData = SaveData.load();

    this.track = null;
    this.playerCar = null;
    this.aiCars = [];
    this.aiControllers = [];
    this.speedLines = null;
    this.dirLight = null;

    this.currentLevel = 0;
    this.raceTime = 0;
    this.lapStartTime = 0;
    this.bestLapTime = Infinity;
    this.countdownValue = 0;
    this.countdownTimer = 0;
    this.lastTime = 0;

    this.init();
  }

  init() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: document.getElementById('gameCanvas'),
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;

    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.5, 600);
    window.addEventListener('resize', () => this.onResize());

    this.setupUI();
    this.setupMenuScene();
    this.loop(performance.now());
  }

  setupMenuScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050515);
    this.scene.fog = new THREE.FogExp2(0x050515, 0.006);

    this.scene.add(new THREE.AmbientLight(0x404060, 0.5));
    const dl = new THREE.DirectionalLight(0xffffff, 0.6);
    dl.position.set(30, 60, 20);
    this.scene.add(dl);

    this.camera.position.set(0, 15, 30);
    this.camera.lookAt(0, 0, 0);

    // Menu particles
    const count = 300;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(count * 3);
    const pCol = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 80;
      pPos[i * 3 + 1] = Math.random() * 40;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 80;
      const c = new THREE.Color().setHSL(0.55 + Math.random() * 0.15, 1, 0.5);
      pCol[i * 3] = c.r; pCol[i * 3 + 1] = c.g; pCol[i * 3 + 2] = c.b;
    }
    pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new THREE.Float32BufferAttribute(pCol, 3));
    this.menuParticles = new THREE.Points(pGeo, new THREE.PointsMaterial({
      size: 0.6, vertexColors: true, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.scene.add(this.menuParticles);
  }

  setupUI() {
    const $ = id => document.getElementById(id);
    $('start-btn').onclick = () => this.showLevelSelect();
    $('howto-btn').onclick = () => this.showScreen('howto-screen');
    $('howto-back').onclick = () => this.showScreen('title-screen');
    $('level-back').onclick = () => this.showScreen('title-screen');
    $('pause-btn').onclick = () => this.pauseGame();
    $('resume-btn').onclick = () => this.resumeGame();
    $('restart-btn').onclick = () => { this.hideScreen('pause-screen'); this.startRace(this.currentLevel); };
    $('quit-btn').onclick = () => { this.hideScreen('pause-screen'); this.endRace(); this.showLevelSelect(); };
    $('next-level-btn').onclick = () => {
      this.hideScreen('results-screen');
      this.currentLevel < LEVELS.length - 1 ? this.startRace(this.currentLevel + 1) : this.showLevelSelect();
    };
    $('retry-btn').onclick = () => { this.hideScreen('results-screen'); this.startRace(this.currentLevel); };
    $('back-menu-btn').onclick = () => { this.hideScreen('results-screen'); this.endRace(); this.showLevelSelect(); };

    const initAudio = () => {
      audioManager.init();
      audioManager.resume();
      document.removeEventListener('touchstart', initAudio);
      document.removeEventListener('click', initAudio);
    };
    document.addEventListener('touchstart', initAudio, { once: true });
    document.addEventListener('click', initAudio, { once: true });
  }

  showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
  }

  hideScreen(id) { document.getElementById(id).classList.remove('active'); }
  hideAllScreens() { document.querySelectorAll('.screen').forEach(s => s.classList.remove('active')); }

  showLevelSelect() {
    this.state = 'levelSelect';
    this.showScreen('level-screen');

    const tabs = document.getElementById('world-tabs');
    tabs.innerHTML = '';
    WORLDS.forEach((w, i) => {
      const btn = document.createElement('button');
      btn.className = 'world-tab' + (i === 0 ? ' active' : '');
      btn.textContent = `${w.icon} ${w.name}`;
      btn.onclick = () => {
        document.querySelectorAll('.world-tab').forEach(t => t.classList.remove('active'));
        btn.classList.add('active');
        this.renderLevelGrid(i);
      };
      tabs.appendChild(btn);
    });
    this.renderLevelGrid(0);
  }

  renderLevelGrid(worldIdx) {
    const grid = document.getElementById('level-grid');
    grid.innerHTML = '';
    const start = worldIdx * 5;
    for (let i = start; i < start + 5 && i < LEVELS.length; i++) {
      const unlocked = i <= this.saveData.unlockedLevel;
      const stars = this.saveData.stars[i] || 0;
      const completed = stars > 0;
      const card = document.createElement('div');
      card.className = `level-card ${unlocked ? 'unlocked' : 'locked'} ${completed ? 'completed' : ''}`;
      card.innerHTML = `<span class="level-num">${i + 1}</span>
        <span class="level-stars">${completed ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : ''}</span>`;
      if (unlocked) card.onclick = () => { audioManager.init(); audioManager.resume(); this.startRace(i); };
      grid.appendChild(card);
    }
  }

  async startRace(levelIndex) {
    this.currentLevel = levelIndex;
    const ld = LEVELS[levelIndex];

    this.showScreen('loading-screen');
    document.getElementById('loading-title').textContent = ld.name;
    document.getElementById('loading-tip').textContent = ld.tips || '';
    const fill = document.getElementById('loading-fill');
    fill.style.width = '0%';

    this.endRace();
    await this.delay(50);
    fill.style.width = '20%';

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ld.skyColor);
    this.scene.fog = new THREE.FogExp2(ld.fogColor, ld.fogDensity);

    // Lights
    this.scene.add(new THREE.AmbientLight(0x606880, 0.7));
    const hemi = new THREE.HemisphereLight(ld.skyColor, ld.groundColor || 0x333333, 0.5);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
    this.dirLight.position.set(50, 100, 50);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.camera.left = -80;
    this.dirLight.shadow.camera.right = 80;
    this.dirLight.shadow.camera.top = 80;
    this.dirLight.shadow.camera.bottom = -80;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Neon environment point lights
    if (ld.envType && (ld.envType.includes('neon') || ld.envType.includes('night'))) {
      for (let i = 0; i < 10; i++) {
        const pl = new THREE.PointLight(
          new THREE.Color().setHSL(i / 10, 1, 0.5), 3, 60
        );
        const tp = ld.trackPoints[i % ld.trackPoints.length];
        pl.position.set(tp[0], 12, tp[2]);
        this.scene.add(pl);
      }
    }

    await this.delay(50);
    fill.style.width = '40%';

    this.track = new Track(ld);
    this.track.build(this.scene);

    await this.delay(50);
    fill.style.width = '60%';

    // Player car
    this.playerCar = new Car(this.scene, 0x0088ff, true);
    this.playerCar.trackT = 0;

    // AI cars
    this.aiCars = [];
    this.aiControllers = [];
    const aiColors = [0xff2222, 0x22dd22, 0xff8800, 0xff00ff, 0xffdd00];
    for (let i = 0; i < (ld.aiCount || 3); i++) {
      const ai = new Car(this.scene, aiColors[i % aiColors.length], false);
      ai.trackT = -0.003 * (i + 1);
      ai.lateralOffset = ((i % 3) - 1) * 3;
      this.aiCars.push(ai);
      this.aiControllers.push(new AIController(ai, ld.aiDifficulty));
    }

    this.speedLines = new SpeedLines(this.scene);

    await this.delay(50);
    fill.style.width = '80%';

    this.updateCamera(0, true);
    await this.delay(200);
    fill.style.width = '100%';
    await this.delay(300);

    this.hideAllScreens();
    this.startCountdown();
  }

  startCountdown() {
    this.state = 'countdown';
    this.countdownValue = 3;
    this.countdownTimer = 0;

    document.getElementById('countdown').classList.remove('hidden');
    document.getElementById('count-text').textContent = '3';
    document.getElementById('count-text').style.color = '#fff';
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('controls').classList.remove('hidden');

    audioManager.playBeep(false);

    this.raceTime = 0;
    this.lapStartTime = 0;
    this.bestLapTime = Infinity;
    const car = this.playerCar;
    car.lap = 0; car.totalTime = 0; car.maxSpeedReached = 0;
    car.driftCount = 0; car.lapTimes = []; car.finished = false;
    car.speed = 0; car.nitro = 50; car._prevT = 0;
    this.aiCars.forEach(c => { c.lap = 0; c.finished = false; c.speed = 0; c._prevT = ((c.trackT % 1) + 1) % 1; });
  }

  pauseGame() {
    if (this.state !== 'racing') return;
    this.state = 'paused';
    this.showScreen('pause-screen');
    audioManager.stopBGM();
  }

  resumeGame() {
    this.hideScreen('pause-screen');
    this.state = 'racing';
    audioManager.startBGM(140);
  }

  endRace() {
    audioManager.stopAll();
    if (this.playerCar) { this.playerCar.cleanup(); this.playerCar = null; }
    this.aiCars.forEach(c => c.cleanup());
    this.aiCars = [];
    this.aiControllers = [];
    if (this.track && this.scene) { this.track.cleanup(this.scene); this.track = null; }
    if (this.speedLines && this.scene) { this.speedLines.cleanup(this.scene); this.speedLines = null; }
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('controls').classList.add('hidden');
    document.getElementById('countdown').classList.add('hidden');
  }

  showResults() {
    this.state = 'results';
    audioManager.stopBGM();
    audioManager.stopEngine();

    const level = LEVELS[this.currentLevel];
    const pos = this.getPlayerPosition();
    const passed = pos <= level.requiredPosition;

    let stars = 0;
    if (passed) { stars = 1; if (pos <= 2) stars = 2; if (pos === 1) stars = 3; }

    if (passed) {
      if (this.currentLevel >= this.saveData.unlockedLevel)
        this.saveData.unlockedLevel = Math.min(this.currentLevel + 1, LEVELS.length - 1);
      const prev = this.saveData.stars[this.currentLevel] || 0;
      if (stars > prev) this.saveData.stars[this.currentLevel] = stars;
      const prevT = this.saveData.bestTimes[this.currentLevel] || Infinity;
      if (this.raceTime < prevT) this.saveData.bestTimes[this.currentLevel] = this.raceTime;
      SaveData.save(this.saveData);
    }

    const fmt = t => {
      const m = Math.floor(t / 60), s = Math.floor(t % 60), ms = Math.floor((t % 1) * 100);
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
    };

    document.getElementById('result-title').textContent = passed ? '恭喜过关！' : '比赛结束';
    document.getElementById('result-position').textContent = `第 ${pos} 名`;
    document.getElementById('result-time').textContent = fmt(this.raceTime);
    document.getElementById('result-best-lap').textContent = this.bestLapTime < Infinity ? fmt(this.bestLapTime) : '--:--.--';
    document.getElementById('result-max-speed').textContent = `${Math.round(this.playerCar.maxSpeedReached)} km/h`;
    document.getElementById('result-drifts').textContent = this.playerCar.driftCount;

    const starsEl = document.getElementById('result-stars');
    starsEl.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const s = document.createElement('span');
      s.textContent = i < stars ? '★' : '☆';
      s.style.color = i < stars ? '#ffd700' : '#444';
      starsEl.appendChild(s);
    }

    document.getElementById('next-level-btn').style.display =
      passed && this.currentLevel < LEVELS.length - 1 ? 'block' : 'none';

    if (passed) audioManager.playVictory();

    document.getElementById('hud').classList.add('hidden');
    document.getElementById('controls').classList.add('hidden');
    this.showScreen('results-screen');
  }

  getPlayerPosition() {
    const all = [this.playerCar, ...this.aiCars];
    all.sort((a, b) => b.lap !== a.lap ? b.lap - a.lap : b.trackT - a.trackT);
    return all.indexOf(this.playerCar) + 1;
  }

  // ==================== GAME LOOP ====================
  loop(timestamp) {
    requestAnimationFrame(t => this.loop(t));
    const dt = Math.min((timestamp - this.lastTime) / 1000, 0.05);
    this.lastTime = timestamp;

    if (this.state === 'title' || this.state === 'levelSelect') {
      if (this.menuParticles) this.menuParticles.rotation.y += dt * 0.08;
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'countdown') {
      this.updateCountdown(dt);
      this.updateCamera(dt, false);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'racing') {
      this.updateRace(dt);
      this.updateCamera(dt, false);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'paused' || this.state === 'results') {
      if (this.playerCar && this.track) {
        this.camera.position.x += Math.sin(timestamp * 0.0003) * 0.03;
        this.camera.position.z += Math.cos(timestamp * 0.0003) * 0.03;
        this.camera.lookAt(this.playerCar.getWorldPosition(this.track));
      }
      this.renderer.render(this.scene, this.camera);
    }
  }

  updateCountdown(dt) {
    this.countdownTimer += dt;
    if (this.countdownTimer >= 1) {
      this.countdownTimer -= 1;
      this.countdownValue--;
      const el = document.getElementById('count-text');
      if (this.countdownValue > 0) {
        el.textContent = this.countdownValue;
        el.style.animation = 'none';
        requestAnimationFrame(() => el.style.animation = 'countPop 0.5s ease-out');
        audioManager.playBeep(false);
      } else if (this.countdownValue === 0) {
        el.textContent = 'GO!';
        el.style.color = '#00ff00';
        el.style.animation = 'none';
        requestAnimationFrame(() => el.style.animation = 'countPop 0.5s ease-out');
        audioManager.playBeep(true);
        audioManager.startEngine();
        audioManager.startBGM(140);
      } else {
        document.getElementById('countdown').classList.add('hidden');
        el.style.color = '#fff';
        this.state = 'racing';
      }
    }
  }

  updateRace(dt) {
    if (!this.track || !this.playerCar) return;
    this.raceTime += dt;

    const track = this.track;
    const car = this.playerCar;
    const input = this.controls;
    const hw = track.width / 2 - 1.5;

    // === Player physics ===
    // Acceleration
    if (input.gas) {
      let a = CONFIG.acceleration;
      if (car.boosting) a *= CONFIG.nitroBoostMultiplier;
      car.speed += a * dt;
    } else if (input.brake) {
      car.speed -= CONFIG.braking * dt;
    } else {
      car.speed -= CONFIG.naturalDecel * dt;
    }

    const maxSpd = car.maxSpeed * (car.boosting ? CONFIG.nitroBoostMultiplier : 1);
    car.speed = THREE.MathUtils.clamp(car.speed, 0, maxSpd);
    car.maxSpeedReached = Math.max(car.maxSpeedReached, car.speed);

    // Steering
    let steer = 0;
    if (input.left) steer = -1;
    if (input.right) steer = 1;

    // Drift
    if (input.drift && car.speed > CONFIG.driftMinSpeed && steer !== 0) {
      if (!car.drifting) {
        car.drifting = true;
        car.driftDirection = steer;
        car.driftCount++;
        audioManager.playDrift();
      }
      car.driftAngle = car.driftDirection * 0.7;
      steer = car.driftDirection * CONFIG.driftSteerMultiplier;
      car.nitro = Math.min(CONFIG.maxNitro, car.nitro + CONFIG.nitroGainFromDrift * dt);
      car.speed *= Math.pow(CONFIG.driftFriction, dt * 60);
    } else {
      if (car.drifting) { car.drifting = false; car.driftAngle *= 0.5; audioManager.stopDrift(); }
      car.driftAngle *= 0.88;
    }

    // Nitro
    if (input.nitro && car.nitro > 5 && !car.boosting) {
      car.boosting = true;
      audioManager.playBoost();
    }
    if (car.boosting) {
      car.nitro -= CONFIG.nitroDrainRate * dt;
      if (car.nitro <= 0 || !input.nitro) { car.nitro = Math.max(0, car.nitro); car.boosting = false; }
    }

    // Lateral
    const latSpeed = steer * CONFIG.steerSpeed * Math.min(car.speed / 60, 1);
    car.lateralOffset += latSpeed * dt * 12;

    // Barrier collision
    if (Math.abs(car.lateralOffset) > hw) {
      car.lateralOffset = Math.sign(car.lateralOffset) * hw;
      car.speed *= 0.85;
      audioManager.playCollision();
    }

    // Move on track
    car.trackT += (car.speed * dt) / track.trackLength;

    // Lap detection
    const cT = ((car.trackT % 1) + 1) % 1;
    if (cT < 0.05 && car._prevT > 0.95) {
      car.lap++;
      const lapTime = this.raceTime - this.lapStartTime;
      car.lapTimes.push(lapTime);
      if (lapTime < this.bestLapTime) this.bestLapTime = lapTime;
      this.lapStartTime = this.raceTime;
      audioManager.playLapComplete();
      if (car.lap >= LEVELS[this.currentLevel].laps) {
        car.finished = true;
        this.showResults();
        return;
      }
    }
    car._prevT = cT;

    audioManager.updateEngine(car.speed, car.maxSpeed);
    car.updateModel(track);
    car.updateEffects(dt, track);

    // === AI ===
    this.aiControllers.forEach((ai, i) => {
      ai.update(dt, track);
      const ac = this.aiCars[i];
      const at = ((ac.trackT % 1) + 1) % 1;
      if (at < 0.05 && ac._prevT > 0.95) ac.lap++;
      ac._prevT = at;
    });

    // === Effects ===
    if (this.speedLines) this.speedLines.update(dt, this.camera, car.speed, car.maxSpeed);

    // === HUD ===
    this.updateHUD();
    this.minimap.draw(track, car, this.aiCars);

    // Move light with player
    if (this.dirLight) {
      const cp = car.getWorldPosition(track);
      this.dirLight.position.set(cp.x + 40, 80, cp.z + 40);
      this.dirLight.target.position.copy(cp);
    }
  }

  updateCamera(dt, instant) {
    if (!this.playerCar || !this.track) return;
    const car = this.playerCar;
    const frame = this.track.getFrameAtT(car.trackT);
    const carPos = car.getWorldPosition(this.track);

    const camDist = CONFIG.cameraDistance - (car.speed / car.maxSpeed) * 3;
    const behind = frame.tangent.clone().multiplyScalar(-camDist);
    const targetPos = carPos.clone().add(behind);
    targetPos.y += CONFIG.cameraHeight;

    // Add drift camera offset
    if (car.drifting) {
      const driftOffset = frame.right.clone().multiplyScalar(-car.driftDirection * 2);
      targetPos.add(driftOffset);
    }

    const lookAt = carPos.clone().add(frame.tangent.clone().multiplyScalar(CONFIG.cameraLookAhead));
    lookAt.y += 1.5;

    if (instant) {
      this.camera.position.copy(targetPos);
    } else {
      this.camera.position.lerp(targetPos, 1 - Math.pow(0.015, dt));
    }
    this.camera.lookAt(lookAt);

    // Speed shake
    if (car.speed > car.maxSpeed * 0.85) {
      const s = (car.speed / car.maxSpeed - 0.85) * 3;
      this.camera.position.x += (Math.random() - 0.5) * s * 0.15;
      this.camera.position.y += (Math.random() - 0.5) * s * 0.08;
    }
  }

  updateHUD() {
    const car = this.playerCar;
    const level = LEVELS[this.currentLevel];

    document.getElementById('speed-num').textContent = Math.round(car.speed);

    const pos = this.getPlayerPosition();
    const suf = ['st', 'nd', 'rd', 'th', 'th', 'th'];
    document.getElementById('pos-num').textContent = pos;
    document.getElementById('pos-suffix').textContent = suf[pos - 1] || 'th';

    document.getElementById('lap-text').textContent = `${Math.min(car.lap + 1, level.laps)}/${level.laps}`;

    const m = Math.floor(this.raceTime / 60), s = Math.floor(this.raceTime % 60), ms = Math.floor((this.raceTime % 1) * 100);
    document.getElementById('timer-text').textContent =
      `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;

    document.getElementById('nitro-fill').style.width = `${car.nitro}%`;

    const speedEl = document.getElementById('speed-num');
    if (car.boosting) speedEl.style.background = 'linear-gradient(180deg, #00ccff, #0066ff)';
    else if (car.speed > car.maxSpeed * 0.8) speedEl.style.background = 'linear-gradient(180deg, #ff4444, #ff8800)';
    else speedEl.style.background = 'linear-gradient(180deg, #fff, #00d0ff)';
    speedEl.style.webkitBackgroundClip = 'text';
    speedEl.style.webkitTextFillColor = 'transparent';
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  delay(ms) { return new Promise(r => setTimeout(r, ms)); }
}

// ==================== INIT ====================
window.addEventListener('load', () => { window.game = new Game(); });
