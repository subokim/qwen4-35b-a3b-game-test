import * as THREE from 'three';
import { CONFIG } from '../config';
import type { ObstacleCollider } from '../types';

/**
 * 아레나 월드 구성: 지면/경계벽/바위·나무 소품/조명/안개.
 * colliders가 충돌원 목록이며 Player/Enemy 스티어링에 사용된다.
 */
export class Arena {
  readonly colliders: ObstacleCollider[] = [];
  private readonly _group = new THREE.Group();
  private readonly _torches: THREE.PointLight[] = [];
  private _elapsed = 0;

  constructor() {
    this._buildGround();
    this._buildWalls();
    this._buildProps();
    this._buildLights();
  }

  addTo(scene: THREE.Scene): void {
    scene.add(this._group);
  }

  /** torch flicker 등 주기적 갱신 */
  update(dt: number): void {
    this._elapsed += dt;
    for (let i = 0; i < this._torches.length; i++) {
      const t = this._torches[i];
      // sin 중첩 근사 flicker
      t.intensity =
        14 + Math.sin(this._elapsed * 9 + i * 2.1) * 3 + Math.sin(this._elapsed * 23 + i) * 1.5;
    }
  }

  dispose(): void {
    this._group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const sm = m as THREE.MeshStandardMaterial;
          if (sm.map) sm.map.dispose();
          m.dispose();
        }
      }
    });
    this._group.clear();
    this.colliders.length = 0;
    this._torches.length = 0;
  }

  private _buildGround(): void {
    const size = CONFIG.ARENA_SIZE;
    const tex = makeGroundTexture();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(size / 6, size / 6);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this._group.add(ground);
  }

  private _buildWalls(): void {
    const size = CONFIG.ARENA_SIZE;
    const half = size / 2;
    const wallH = 3;
    const wallT = 1.2;
    const mat = new THREE.MeshStandardMaterial({ color: CONFIG.COLORS.wall, roughness: 0.9 });

    const defs: Array<{ x: number; z: number; sx: number; sz: number }> = [
      { x: 0, z: -half - wallT / 2, sx: size + wallT * 2, sz: wallT },
      { x: 0, z: half + wallT / 2, sx: size + wallT * 2, sz: wallT },
      { x: -half - wallT / 2, z: 0, sx: wallT, sz: size + wallT * 2 },
      { x: half + wallT / 2, z: 0, sx: wallT, sz: size + wallT * 2 },
    ];

    for (const d of defs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(d.sx, wallH, d.sz), mat);
      wall.position.set(d.x, wallH / 2, d.z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this._group.add(wall);
      // 벽 AABB → 원형 충돌원 열개로 근사 (엔티티는 원 collide만 사용)
      const isZWall = d.sz > d.sx;
      const count = Math.max(4, Math.round((isZWall ? d.sz : d.sx) / 3));
      for (let i = 0; i <= count; i++) {
        const t = i / count - 0.5;
        const cx = isZWall ? d.x : t * d.sx;
        const cz = isZWall ? t * d.sz : d.z;
        this.colliders.push({ x: cx, z: cz, r: 1.8 });
      }
    }
  }

  private _buildProps(): void {
    const half = CONFIG.ARENA_SIZE / 2 - 4;
    const rng = mulberry32(1337); // 결정론적 배치

    // 바위
    const rockMat = new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.rock,
      roughness: 0.85,
      flatShading: true,
    });
    for (let i = 0; i < 8; i++) {
      const p = randomSpawnPoint(rng, half);
      const s = 0.7 + rng() * 1.3;
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), rockMat);
      rock.position.set(p.x, s * 0.55, p.z);
      rock.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this._group.add(rock);
      this.colliders.push({ x: p.x, z: p.z, r: s + 0.35 });
    }

    // 나무 (줄기 + 수관)
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3623', roughness: 0.95 });
    const crownMat = new THREE.MeshStandardMaterial({ color: '#2f4a26', roughness: 0.9, flatShading: true });
    for (let i = 0; i < 5; i++) {
      const p = randomSpawnPoint(rng, half);
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.6, 6), trunkMat);
      trunk.position.y = 1.3;
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), crownMat);
      crown.position.y = 3.2;
      trunk.castShadow = true;
      crown.castShadow = true;
      tree.add(trunk, crown);
      tree.position.set(p.x, 0, p.z);
      this._group.add(tree);
      this.colliders.push({ x: p.x, z: p.z, r: 0.8 });
    }

    // 횃불 기둥 (장식 PointLight, flicker)
    const postMat = new THREE.MeshStandardMaterial({ color: '#3a3128', roughness: 0.9 });
    const flameMat = new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.torch,
      emissive: CONFIG.COLORS.torch,
      emissiveIntensity: 1.6,
    });
    const corners: Array<[number, number]> = [
      [-half + 2, -half + 2],
      [half - 2, -half + 2],
      [-half + 2, half - 2],
      [half - 2, half - 2],
    ];
    for (const [x, z] of corners) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.6, 6), postMat);
      post.position.set(x, 1.3, z);
      post.castShadow = true;
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), flameMat);
      flame.position.set(x, 2.8, z);
      const light = new THREE.PointLight(CONFIG.COLORS.torch, 14, 16, 1.8);
      light.position.set(x, 3.0, z);
      this._group.add(post, flame, light);
      this._torches.push(light);
      this.colliders.push({ x, z, r: 0.5 });
    }
  }

  private _buildLights(): void {
    const hemi = new THREE.HemisphereLight(0x8899bb, 0x332a20, 0.55);
    this._group.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe8c4, 1.6);
    sun.position.set(-18, 26, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    const extent = CONFIG.ARENA_SIZE / 2 + 6;
    cam.left = -extent;
    cam.right = extent;
    cam.top = extent;
    cam.bottom = -extent;
    cam.near = 1;
    cam.far = 80;
    sun.shadow.bias = -0.0004;
    this._group.add(sun, sun.target);
  }
}

// ---------- helpers ----------

/** 바닥 절차적 텍스처 (돌바닥 느낌) */
function makeGroundTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = CONFIG.COLORS.ground;
  g.fillRect(0, 0, 256, 256);

  // 노이즈 얼룩
  const rng = mulberry32(42);
  for (let i = 0; i < 900; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const r = 1 + rng() * 3;
    g.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // 돌 이음새 금
  g.strokeStyle = CONFIG.COLORS.groundLine;
  g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    const p = i * 64;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 시드 RNG (결정론적 소품 배치) */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 중앙 스폰존(반경 6)을 피한 무작위 지점 */
function randomSpawnPoint(rng: () => number, half: number): { x: number; z: number } {
  for (let tries = 0; tries < 30; tries++) {
    const x = (rng() * 2 - 1) * half;
    const z = (rng() * 2 - 1) * half;
    if (Math.hypot(x, z) > 6) return { x, z };
  }
  return { x: half * 0.5, z: half * 0.5 };
}