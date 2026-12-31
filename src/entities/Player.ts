import * as THREE from 'three';
import { CONFIG } from '../config';
import type { ObstacleCollider, PlayerActionState } from '../types';
import { Entity } from './Entity';
import { moveWithCollisions, angleLerp } from './movement';

/** 플레이어가 공격 대상으로 삼을 최소 계약 (순환의존 회피) */
export interface AttackTarget {
  readonly alive: boolean;
  takeDamage(amount: number, fromWorldPos?: THREE.Vector3): void;
  readonly group: THREE.Group;
}

const WALK_ANIM_SPEED = 9;

export class Player extends Entity {
  actionState: PlayerActionState = 'idle';
  private _moveTarget: { x: number; z: number } | null = null;
  private _attackTarget: AttackTarget | null = null;
  private _cooldown = 0;
  private _swing = 0;        // 공격 트웬 진행 0→1 (0이면 미스윙)
  private _swingHit = false;
  private _animPhase = 0;    // 보행 사이클 위상
  private _heading = 0;      // 현재 facing (rad)
  private _approaching = false; // 공격 상태에서의 추이동 여부 (anim용)
  private _dying = false;
  private _deathTimer = 0;
  private _deathReported = false;

  // anim용 본 참조
  private _legL!: THREE.Mesh;
  private _legR!: THREE.Mesh;
  private _armL!: THREE.Group;
  private _armR!: THREE.Group;
  private _torso!: THREE.Mesh;

  private readonly _colliders: () => ObstacleCollider[];
  private readonly _onDeath: () => void;

  constructor(colliders: () => ObstacleCollider[], onDeath: () => void) {
    super(CONFIG.PLAYER);
    this._colliders = colliders;
    this._onDeath = onDeath;
  }

  protected buildBody(): void {
    const bodyMat = new THREE.MeshStandardMaterial({ color: CONFIG.COLORS.playerBody, roughness: 0.7 });
    const trimMat = new THREE.MeshStandardMaterial({ color: CONFIG.COLORS.playerTrim, roughness: 0.5, metalness: 0.4 });
    const skinMat = new THREE.MeshStandardMaterial({ color: CONFIG.COLORS.playerSkin, roughness: 0.8 });

    // 다리 (pivot은 hip, 지오메트리는 아래로 오프셋)
    const legGeo = new THREE.CapsuleGeometry(0.13, 0.5, 4, 8);
    legGeo.translate(0, -0.32, 0);
    this._legL = new THREE.Mesh(legGeo, bodyMat);
    this._legL.position.set(-0.16, 0.72, 0);
    this._legR = new THREE.Mesh(legGeo.clone(), bodyMat);
    this._legR.position.set(0.16, 0.72, 0);

    // 몸통 + 벨트
    this._torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.5, 4, 10), bodyMat);
    this._torso.position.y = 1.25;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 14), trimMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.0;

    // 머리 + 투구
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skinMat);
    head.position.y = 1.86;
    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.3, 10), trimMat);
    helm.position.y = 2.02;

    // 팔 (shoulder pivot)
    const armGeo = new THREE.CapsuleGeometry(0.09, 0.42, 4, 8);
    armGeo.translate(0, -0.26, 0);
    this._armL = new THREE.Group();
    this._armL.position.set(-0.38, 1.52, 0);
    this._armL.add(new THREE.Mesh(armGeo, bodyMat));
    this._armR = new THREE.Group();
    this._armR.position.set(0.38, 1.52, 0);
    this._armR.add(new THREE.Mesh(armGeo.clone(), bodyMat));
    // 오른손 검
    const swordGroup = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.14), trimMat);
    blade.position.y = -0.75;
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: '#5a4326', roughness: 0.9 }),
    );
    swordGroup.add(blade, grip);
    swordGroup.position.set(0, -0.5, 0.08);
    this._armR.add(swordGroup);

    for (const m of [this._legL, this._legR, this._torso, belt, head, helm]) {
      m.castShadow = true;
      this.body.add(m);
    }
    this._armL.traverse((o) => { ((o as THREE.Mesh)).castShadow = true; });
    this._armR.traverse((o) => { ((o as THREE.Mesh)).castShadow = true; });
    this.body.add(this._armL, this._armR);
  }

  // ---------- 명령 ----------

  setMoveTarget(p: { x: number; z: number }): void {
    if (!this.alive || this._dying) return;
    this._attackTarget = null;
    this._moveTarget = { ...p };
    this.actionState = 'moving';
  }

  setAttackTarget(t: AttackTarget | null): void {
    if (!this.alive || this._dying) return;
    this._moveTarget = null;
    this._attackTarget = t;
    this.actionState = t ? 'attacking' : 'idle';
  }

  // ---------- update ----------

  override update(dt: number, _elapsed: number): void {
    this.updateFlash(dt);

    if (this._dying) {
      this._updateDeathAnim(dt);
      return;
    }

    this._cooldown = Math.max(0, this._cooldown - dt);

    switch (this.actionState) {
      case 'moving': this._updateMoving(dt); break;
      case 'attacking': this._updateAttacking(dt); break;
      case 'idle':
        // 서서 호흡
        this._torso.position.y = 1.25 + Math.sin(_elapsed * 2.2) * 0.015;
        this._applyAnim(dt);
        break;
    }
  }

  private _updateMoving(dt: number): void {
    const t = this._moveTarget;
    if (!t) { this.actionState = 'idle'; return; }
    const dx = t.x - this.group.position.x;
    const dz = t.z - this.group.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.15) {
      this._moveTarget = null;
      this.actionState = 'idle';
      return;
    }
    this._faceTowards(dx, dz, dt);
    moveWithCollisions(this.group, dx, dz, this.stats.moveSpeed * dt, this._colliders());
    this._approaching = true;
    this._animPhase += dt * WALK_ANIM_SPEED;
    this._applyAnim(dt);
  }

  private _updateAttacking(dt: number): void {
    const target = this._attackTarget;
    if (!target || !target.alive) {
      this._attackTarget = null;
      this.actionState = 'idle';
      return;
    }
    const dx = target.group.position.x - this.group.position.x;
    const dz = target.group.position.z - this.group.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist > this.stats.attackRange * 1.15) {
      // 사거리 밖 → 추이동
      this._faceTowards(dx, dz, dt);
      moveWithCollisions(this.group, dx, dz, this.stats.moveSpeed * dt, this._colliders());
      this._approaching = true;
      this._animPhase += dt * WALK_ANIM_SPEED;
    } else {
      // 사거리 내: 정지 + 타깃 주시
      this._faceTowards(dx, dz, dt, true);
      this._approaching = false;
      if (this._cooldown <= 0 && this._swing === 0) {
        this._cooldown = this.stats.attackCooldown;
        this._swing = 0.0001; // 트웬 시작
        this._swingHit = false;
      }
    }

    // 트웬 진행
    if (this._swing > 0) {
      this._swing += dt / 0.25;
      if (this._swing >= 0.45 && !this._swingHit) {
        this._swingHit = true;
        target.takeDamage(this.stats.damage, this.group.position);
      }
      if (this._swing >= 1) this._swing = 0;
    }
    this._applyAnim(dt);
  }

  private _faceTowards(dx: number, dz: number, dt: number, instant = false): void {
    const desired = Math.atan2(dx, dz);
    this._heading = instant
      ? desired
      : angleLerp(this._heading, desired, 1 - Math.exp(-12 * dt));
    this.group.rotation.y = this._heading;
  }

  /** 절차적 보행/전투 anim 적용 */
  private _applyAnim(dt: number): void {
    void dt;
    const walking = this._approaching || this.actionState === 'moving';
    const amp = walking ? 0.55 : 0;
    const s = Math.sin(this._animPhase) * amp;
    this._legL.rotation.x = s;
    this._legR.rotation.x = -s;
    this._armL.rotation.x = -s * 0.7;
    if (this._swing > 0) {
      // 0→0.5 들어올림, 0.5→1 내려베기
      const p = this._swing < 0.45 ? this._swing / 0.45 : Math.max(0, (1 - this._swing) / 0.55);
      this._armR.rotation.x = -2.6 * p;
    } else {
      this._armR.rotation.x = s * 0.7;
    }
  }

  // ---------- 사망 ----------

  protected die(): void {
    this.alive = false;
    this._dying = true;
    this._deathTimer = 0;
    this._attackTarget = null;
    this._moveTarget = null;
    this.actionState = 'idle';
  }

  private _updateDeathAnim(dt: number): void {
    this._deathTimer += dt;
    const t = Math.min(this._deathTimer / 0.7, 1);
    this.body.rotation.x = -t * Math.PI * 0.45;
    this.body.position.y = -t * 0.25;
    if (t >= 1 && !this._deathReported) {
      this._deathReported = true;
      this._onDeath();
    }
  }
}