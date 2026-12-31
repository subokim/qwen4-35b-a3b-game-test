import * as THREE from 'three';
import { CONFIG } from '../config';
import type { EnemyAIState, ObstacleCollider } from '../types';
import { Entity } from './Entity';
import { moveWithCollisions, angleLerp } from './movement';

/** 적이 공격할 대상 최소 계약 */
export interface EnemyAttackTarget {
  readonly alive: boolean;
  takeDamage(amount: number): void;
  readonly group: THREE.Object3D;
}

const IDLE_WANDER_INTERVAL: [number, number] = [1.5, 3.5];
const DEATH_ANIM_TIME = 0.9;

export class Enemy extends Entity {
  aiState: EnemyAIState = 'idle';
  /** 쓰러짐 anim 종료 후 제거 예약 여부 (Game이 폴링해 dispose) */
  removePending = false;

  private _target: EnemyAttackTarget | null = null;
  private _cooldown = 0;
  private _animPhase = Math.random() * Math.PI * 2;
  private _heading = Math.random() * Math.PI * 2;
  private _wanderTimer = randRange(IDLE_WANDER_INTERVAL[0], IDLE_WANDER_INTERVAL[1]);
  private _wanderDir: { x: number; z: number } | null = null;
  private _homePos = new THREE.Vector3();
  private _knockback = new THREE.Vector3();
  private _deathTimer = 0;
  private _killReported = false;

  // anim 본 참조
  private _legL!: THREE.Mesh;
  private _legR!: THREE.Mesh;
  private _armL!: THREE.Group;
  private _armR!: THREE.Group;

  // 체력바 (빌보드)
  private _hpBarFg!: THREE.Mesh;
  private _hpBarGroup!: THREE.Group;

  private readonly _colliders: () => ObstacleCollider[];
  private readonly _aggroRange: number;
  private readonly _onKilled: (enemy: Enemy) => void;

  constructor(
    colliders: () => ObstacleCollider[],
    aggroRange: number,
    onKilled: (enemy: Enemy) => void,
  ) {
    super(CONFIG.ENEMY);
    this._colliders = colliders;
    this._aggroRange = aggroRange;
    this._onKilled = onKilled;
  }

  protected buildBody(): void {
    const bodyMat = new THREE.MeshStandardMaterial({ color: CONFIG.COLORS.enemyBody, roughness: 0.85 });
    const skinMat = new THREE.MeshStandardMaterial({ color: CONFIG.COLORS.enemySkin, roughness: 0.8 });

    // 다리
    const legGeo = new THREE.CapsuleGeometry(0.12, 0.45, 4, 8);
    legGeo.translate(0, -0.3, 0);
    this._legL = new THREE.Mesh(legGeo, bodyMat);
    this._legL.position.set(-0.15, 0.66, 0);
    this._legR = new THREE.Mesh(legGeo.clone(), bodyMat);
    this._legR.position.set(0.15, 0.66, 0);

    // 몸통 (약간 앞으로 구부정한 좀비 자세)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.45, 4, 10), bodyMat);
    torso.position.set(0, 1.18, 0.06);
    torso.rotation.x = 0.18;

    // 머리 + 적조 눈
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), skinMat);
    head.position.set(0, 1.72, 0.14);
    // 눈 (적조)
    const eyeMat = new THREE.MeshStandardMaterial({
      color: '#ff3b3b', emissive: '#ff2222', emissiveIntensity: 1.4,
    });
    const eyeGeo = new THREE.SphereGeometry(0.035, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.07, 1.74, 0.3);
    const eyeR = new THREE.Mesh(eyeGeo.clone(), eyeMat);
    eyeR.position.set(0.07, 1.74, 0.3);

    // 팔 (앞으로 뻗은 좀비 자세)
    const armGeo = new THREE.CapsuleGeometry(0.08, 0.4, 4, 8);
    armGeo.translate(0, -0.24, 0);
    this._armL = new THREE.Group();
    this._armL.position.set(-0.34, 1.42, 0.08);
    this._armL.rotation.x = -1.1; // 앞으로 뻗음
    this._armL.add(new THREE.Mesh(armGeo, skinMat));
    this._armR = new THREE.Group();
    this._armR.position.set(0.34, 1.42, 0.08);
    this._armR.rotation.x = -1.1;
    this._armR.add(new THREE.Mesh(armGeo.clone(), skinMat));

    for (const m of [this._legL, this._legR, torso, head, eyeL, eyeR]) {
      m.castShadow = true;
      this.body.add(m);
    }
    this._armL.traverse((o) => { ((o as THREE.Mesh)).castShadow = true; });
    this._armR.traverse((o) => { ((o as THREE.Mesh)).castShadow = true; });
    this.body.add(this._armL, this._armR);

    // 히트 메시 등록 (레이캐스트 타깃)
    for (const m of [this._legL, this._legR, torso, head]) {
      (m as THREE.Mesh).userData['owner'] = this;
      this.hitMeshes.push(m as THREE.Mesh);
    }

    this._buildHpBar();
  }

  private _buildHpBar(): void {
    this._hpBarGroup = new THREE.Group();
    this._hpBarGroup.position.y = 2.25;

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.12),
      new THREE.MeshBasicMaterial({ color: '#1a0d0d', transparent: true, opacity: 0.85, depthWrite: false }),
    );
    // 전경: 좌측 기준 reposition용 geometry offset
    const fgGeo = new THREE.PlaneGeometry(1.0, 0.08);
    fgGeo.translate(0.5, 0, 0); //左끝을 origin으로
    this._hpBarFg = new THREE.Mesh(
      fgGeo,
      new THREE.MeshBasicMaterial({ color: '#d23b3b', depthWrite: false }),
    );
    this._hpBarFg.position.x = -0.5;
    this._hpBarFg.position.z = 0.001;

    this._hpBarGroup.add(bg, this._hpBarFg);
    this._hpBarGroup.visible = false; // 피격/추적 시에만 표시
    this.group.add(this._hpBarGroup);
  }

  /** 스폰 배치 */
  spawnAt(x: number, z: number): void {
    this.group.position.set(x, 0, z);
    this._homePos.set(x, 0, z);
  }

  setTarget(t: EnemyAttackTarget | null): void {
    this._target = t;
  }

  // ---------- AI FSM ----------

  override update(dt: number, elapsed: number): void {
    this.updateFlash(dt);

    if (this.aiState === 'dead') {
      this._updateDeathAnim(dt);
      return;
    }

    this._cooldown = Math.max(0, this._cooldown - dt);
    this._applyKnockback(dt);

    const tgt = this._target;
    const tgtAlive = !!tgt && tgt.alive;
    const distToPlayer = tgtAlive ? this._distTo(tgt!.group) : Infinity;

    switch (this.aiState) {
      case 'idle':
        this._updateIdle(dt, distToPlayer);
        break;
      case 'chase':
        if (!tgtAlive || distToPlayer > this._aggroRange * 1.8) {
          this.aiState = 'idle';
          this._wanderDir = null;
          break;
        }
        this._updateChase(dt, distToPlayer);
        break;
      case 'attack':
        if (!tgtAlive) { this.aiState = 'idle'; break; }
        this._updateAttack(dt, distToPlayer);
        break;
    }

    this._updateHpBar(elapsed);
  }

  private _updateIdle(dt: number, distToPlayer: number): void {
    if (distToPlayer <= this._aggroRange) {
      this.aiState = 'chase';
      return;
    }
    // 소반경 wander
    this._wanderTimer -= dt;
    if (this._wanderTimer <= 0) {
      this._wanderTimer = randRange(IDLE_WANDER_INTERVAL[0], IDLE_WANDER_INTERVAL[1]);
      const ang = Math.random() * Math.PI * 2;
      this._wanderDir = { x: Math.cos(ang), z: Math.sin(ang) };
    }
    if (this._wanderDir) {
      // 홈에서 4m 이상 떨어지면 방향 전환
      const dxHome = this._homePos.x - this.group.position.x;
      const dzHome = this._homePos.z - this.group.position.z;
      if (Math.hypot(dxHome, dzHome) > 4) {
        this._wanderDir = { x: dxHome, z: dzHome };
      }
      this._step(this._wanderDir.x, this._wanderDir.z, this.stats.moveSpeed * 0.35, dt);
      this._animPhase += dt * 4;
      this._applyWalkAnim(0.3);
    }
  }

  private _updateChase(dt: number, distToPlayer: number): void {
    if (distToPlayer <= this.stats.attackRange) {
      this.aiState = 'attack';
      this._cooldown = Math.min(this._cooldown, 0.3); // 진입 후 soon 타격
      return;
    }
    const t = this._target!;
    const dx = t.group.position.x - this.group.position.x;
    const dz = t.group.position.z - this.group.position.z;
    this._faceTowards(dx, dz, dt);
    this._step(dx, dz, this.stats.moveSpeed, dt);
    this._animPhase += dt * 7;
    this._applyWalkAnim(0.5);
  }

  private _updateAttack(dt: number, distToPlayer: number): void {
    const t = this._target!;
    if (distToPlayer > this.stats.attackRange * 1.3) {
      this.aiState = 'chase';
      return;
    }
    // 정지 + 타깃 주시
    this._faceTowards(
      t.group.position.x - this.group.position.x,
      t.group.position.z - this.group.position.z,
      dt,
      true,
    );
    this._applyWalkAnim(0);
    // 팔 치기 모션 (쿨다운 위상 기반)
    const phase = this._cooldown > 0 ? 1 - this._cooldown / this.stats.attackCooldown : 1;
    const swing = this._cooldown > 0 ? Math.sin(Math.min(phase, 1) * Math.PI) : 0;
    this._armL.rotation.x = -1.1 - swing * 0.9;
    this._armR.rotation.x = -1.1 - swing * 0.9;

    if (this._cooldown <= 0) {
      this._cooldown = this.stats.attackCooldown;
      t.takeDamage(this.stats.damage);
    }
  }

  private _step(dirX: number, dirZ: number, speed: number, dt: number): void {
    moveWithCollisions(this.group, dirX, dirZ, speed * dt, this._colliders());
  }

  private _distTo(obj: THREE.Object3D): number {
    return Math.hypot(
      obj.position.x - this.group.position.x,
      obj.position.z - this.group.position.z,
    );
  }

  private _faceTowards(dx: number, dz: number, dt: number, instant = false): void {
    if (Math.hypot(dx, dz) < 1e-6) return;
    const desired = Math.atan2(dx, dz);
    this._heading = instant
      ? desired
      : angleLerp(this._heading, desired, 1 - Math.exp(-10 * dt));
    this.group.rotation.y = this._heading;
  }

  private _applyWalkAnim(amp: number): void {
    const s = Math.sin(this._animPhase) * amp;
    this._legL.rotation.x = s;
    this._legR.rotation.x = -s;
    if (this.aiState !== 'attack') {
      this._armL.rotation.x = -1.1 + s * 0.3;
      this._armR.rotation.x = -1.1 - s * 0.3;
    }
  }

  /** 체력바 빌보드 갱신 (아이소 고정 각도 → 카메라 quaternion 복사) */
  private _updateHpBar(_elapsed: number): void {
    void _elapsed;
    const show = this.hp < this.stats.maxHp || this.aiState !== 'idle';
    this._hpBarGroup.visible = show;
    if (!show) return;
    this._hpBarFg.scale.x = Math.max(0.0001, this.hp / this.stats.maxHp);
  }

  setCameraForBillboard(camera: THREE.Camera): void {
    this._billboardCam = camera;
  }

  private readonly _qParent = new THREE.Quaternion();
  private readonly _qFinal = new THREE.Quaternion();

  /** 빌보드 갱신: 월드에 고정된 카메라 시점을 유지 — 로컬 quaternion = parentWorld⁻¹ · camWorld */
  updateBillboard(): void {
    if (!this._hpBarGroup.visible || !this._billboardCam) return;
    this.group.getWorldQuaternion(this._qParent).invert();
    this._qFinal
      .copy(this._qParent)
      .multiply(this._billboardCam.quaternion);
    this._hpBarGroup.quaternion.copy(this._qFinal);
  }

  private _billboardCam: THREE.Camera | null = null;

  // ---------- 나크백 ----------

  private _applyKnockback(dt: number): void {
    if (this._knockback.lengthSq() < 1e-6) return;
    this.group.position.x += this._knockback.x * dt;
    this.group.position.z += this._knockback.z * dt;
    this._knockback.multiplyScalar(Math.max(0, 1 - 8 * dt));
  }

  private applyKnockbackFrom(fromX: number, fromZ: number, force: number): void {
    const dx = this.group.position.x - fromX;
    const dz = this.group.position.z - fromZ;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return;
    this._knockback.set((dx / len) * force, 0, (dz / len) * force);
  }

  // ---------- 피해/사망 ----------

  override takeDamage(amount: number, fromWorldPos?: THREE.Vector3): void {
    if (!this.alive) return;
    super.takeDamage(amount, fromWorldPos);
    if (fromWorldPos) {
      this.applyKnockbackFrom(fromWorldPos.x, fromWorldPos.z, 3.5);
    }
    // 맞으면 즉시 반격 추적 (idle 방지)
    if (this.aiState === 'idle') this.aiState = 'chase';
    this._hpBarGroup.visible = true;
  }

  protected die(): void {
    this.aiState = 'dead';
    this.alive = false;
    this._deathTimer = 0;
    this._hpBarGroup.visible = false;
    for (const m of this.hitMeshes) delete m.userData['owner'];
  }

  private _updateDeathAnim(dt: number): void {
    this._deathTimer += dt;
    const t = Math.min(this._deathTimer / DEATH_ANIM_TIME, 1);
    // 옆으로 쓰러지며 가라앉음
    this.body.rotation.z = t * Math.PI * 0.5;
    this.body.position.y = -t * 0.3;
    if (t >= 1) {
      if (!this._killReported) {
        this._killReported = true;
        this._onKilled(this);
      }
      this.removePending = true;
    }
  }
}

function randRange(a: number, b: number): number {
  return a + Math.random() * (b - a);
}