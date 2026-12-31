import * as THREE from 'three';
import { CONFIG } from '../config';
import type { GameState, PickResult } from '../types';
import { CameraRig } from './CameraRig';
import { InputManager } from './InputManager';
import { Arena } from '../world/Arena';
import { Player } from '../entities/Player';
import type { AttackTarget } from '../entities/Player';
import { Enemy } from '../entities/Enemy';
import { FloatingText } from '../fx/FloatingText';
import { Hud } from '../ui/Hud';

/**
 * 게임 오케스트레이터: 씬·렌더러·루프·상태머신·리스타트 총괄.
 */
export class Game {
  private readonly _renderer: THREE.WebGLRenderer;
  private readonly _scene = new THREE.Scene();
  private readonly _clock = new THREE.Clock();
  private _cameraRig!: CameraRig;
  private _input!: InputManager;
  private readonly _hud = new Hud();
  private readonly _arena = new Arena();

  private _player!: Player;
  private _enemies: Enemy[] = [];
  private _kills = 0;
  private _state: GameState = 'running';
  private _elapsed = 0;

  // 클릭 지점 머커스
  private _marker!: THREE.Mesh;
  private _markerTimer = 0;

  constructor() {
    const container = document.getElementById('app')!;
    this._renderer = new THREE.WebGLRenderer({ antialias: true });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.PIXEL_RATIO_CAP));
    this._renderer.setSize(window.innerWidth, window.innerHeight);
    this._renderer.shadowMap.enabled = true;
    this._renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this._renderer.domElement);

    this._scene.background = new THREE.Color(CONFIG.COLORS.background);
    this._scene.fog = new THREE.FogExp2(CONFIG.COLORS.fog, 0.012);

    this._cameraRig = new CameraRig(window.innerWidth / window.innerHeight);
    this._hud.bindRestart(() => this.restart());
  }

  start(): void {
    this._arena.addTo(this._scene);
    FloatingText.init(this._scene);
    this._buildMarker();

    this._input = new InputManager(
      this._renderer.domElement,
      this._cameraRig.camera,
      (r) => this.handlePick(r),
    );

    this.spawnEntities();

    window.addEventListener('resize', this.onWindowResize);
    this._renderer.setAnimationLoop(this.gameLoop);
  }

  // ---------- 스폰 ----------

  private spawnEntities(): void {
    this._player = new Player(
      () => this._arena.colliders,
      () => this.setState('defeat'),
    );
    this._player.finalizeBuild();
    this._player.group.position.set(0, 0, 0);
    this._scene.add(this._player.group);
    this._cameraRig.follow(this._player.group.position, 1); // 즉시 배치

    this._enemies = [];
    const half = CONFIG.ARENA_SIZE / 2 - 5;
    for (let i = 0; i < CONFIG.ENEMY_COUNT; i++) {
      const enemy = new Enemy(
        () => this._arena.colliders,
        CONFIG.ENEMY_AGGRO_RANGE,
        (e) => this.onEnemyKilled(e),
      );
      enemy.finalizeBuild();
      // 중앙 스폰존(반경 7) 회피 배치
      let x = 0;
      let z = 0;
      for (let tries = 0; tries < 40; tries++) {
        x = (Math.random() * 2 - 1) * half;
        z = (Math.random() * 2 - 1) * half;
        if (Math.hypot(x, z) > 7) break;
      }
      enemy.spawnAt(x, z);
      enemy.setTarget(this._player);
      enemy.setCameraForBillboard(this._cameraRig.camera);
      this._scene.add(enemy.group);
      this._enemies.push(enemy);
    }
    this._refreshHitMeshes();

    this._kills = 0;
    this._hud.setPlayerHp(this._player.hp, this._player.stats.maxHp);
    this._hud.setKills(0, CONFIG.ENEMY_COUNT);
  }

  private _refreshHitMeshes(): void {
    this._input.enemyHitMeshes = [];
    for (const e of this._enemies) {
      if (e.alive) this._input.enemyHitMeshes.push(...e.hitMeshes);
    }
  }

  private _buildMarker(): void {
    const geo = new THREE.RingGeometry(0.32, 0.45, 24);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: '#e8d9b0', transparent: true, opacity: 0, depthWrite: false,
    });
    this._marker = new THREE.Mesh(geo, mat);
    this._marker.position.y = 0.02;
    this._marker.visible = false;
    this._scene.add(this._marker);
  }

  // ---------- 입력 처리 ----------

  private handlePick(r: PickResult): void {
    if (this._state !== 'running' || !this._player.alive) return;
    if (r.kind === 'enemy') {
      this._player.setAttackTarget(r.enemy as unknown as AttackTarget);
    } else {
      this._player.setMoveTarget(r.point);
      // 머커스 표시
      this._marker.position.set(r.point.x, 0.02, r.point.z);
      this._marker.visible = true;
      this._markerTimer = 0.4;
    }
  }

  // ---------- 콜백 ----------

  private onEnemyKilled(_enemy: Enemy): void {
    if (this._state !== 'running') return;
    this._kills++;
    this._hud.setKills(this._kills, CONFIG.ENEMY_COUNT);
    this._refreshHitMeshes();
    if (this._kills >= CONFIG.ENEMY_COUNT) {
      this.setState('victory');
    }
  }

  private setState(state: GameState): void {
    if (this._state !== 'running') return;
    this._state = state;
    this._input.setEnabled(false);
    if (state === 'victory') {
      this._hud.showOverlay('승리', '모든 몬스터를 격퇴했습니다!');
    } else {
      this._hud.showOverlay('패배', '용사가 쓰러졌습니다…');
    }
  }

  restart(): void {
    // 기존 엔티티 dispose + 재생성 (누수 방지)
    this._player.dispose();
    this._scene.remove(this._player.group);
    for (const e of this._enemies) {
      e.dispose();
      this._scene.remove(e.group);
    }
    this._enemies = [];
    this._state = 'running';
    this._elapsed = 0;
    this._hud.hideOverlay();
    this._input.setEnabled(true);
    this.spawnEntities();
  }

  // ---------- 루프 ----------

  private readonly gameLoop = (): void => {
    const dt = Math.min(this._clock.getDelta(), CONFIG.DT_CLAMP);
    this._elapsed += dt;

    if (this._state === 'running') {
      this._player.update(dt, this._elapsed);
      for (const e of this._enemies) {
        e.update(dt, this._elapsed);
        e.updateBillboard();
        if (e.removePending) {
          this._scene.remove(e.group);
          e.dispose();
        }
      }
      this._enemies = this._enemies.filter((e) => !e.removePending);
      if (this._player.alive) {
        this._hud.setPlayerHp(this._player.hp, this._player.stats.maxHp);
      }
    }

    // 머커스 페이드
    if (this._markerTimer > 0) {
      this._markerTimer -= dt;
      const mat = this._marker.material as THREE.MeshBasicMaterial;
      const t = Math.max(0, this._markerTimer / 0.4);
      mat.opacity = t * 0.9;
      this._marker.scale.setScalar(1 + (1 - t) * 0.6);
      if (this._markerTimer <= 0) this._marker.visible = false;
    }

    this._arena.update(dt);
    FloatingText.update(dt);
    this._cameraRig.follow(this._player.group.position, dt);
    this._renderer.render(this._scene, this._cameraRig.camera);
  };

  private readonly onWindowResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.PIXEL_RATIO_CAP));
    this._renderer.setSize(w, h);
    this._cameraRig.setAspect(w / h);
  };
}