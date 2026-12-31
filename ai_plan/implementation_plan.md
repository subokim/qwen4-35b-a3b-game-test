# Implementation Plan

## Overview

웹페이지에서 구동되는 디아블로2 스타일의 3D 액션 RPG 샘플 게임을 Three.js + Vite + TypeScript로 구현한다. 시나리오 없이 «열린 아레나에서 몬스터를 클릭해 격퇴하고, 전멸시키면 승리»하는 핵심 루프만 담으며, 게임 엔진의 기초 구성요소(클릭 이동/공격 타게팅, 적 AI 상태머신, 피해 처리, 체력 표시, 승패 판정, 리스타트)가 얼마나 돌아가는지 확인하는 것이 목적이다.

**High-level 접근**: 단일 씬 + `requestAnimationFrame` 게임 루프. 모든 모델은 외부 에셋 없이 Three.js 프리미티브(캡슐/구/원통 등)와 캔버스 생성 텍스처로 조립한다. 클릭 레이캐스트 → 목표 지점/적 설정 → 엔티티 상태머신이 매 프레임 갱신하는 구조로, 코드량은 적당하되 "게임처럼 보이는" 요소를 모두 포함한다.

**전제/제약**:
- 외부 3D 모델·사운드 에셋 미사용 (프로시저럴 지오메트리 + CanvasTexture). 나중 교체 가능하게 Mesh 빌드는 클래스별로 분리.
- 데스크톱 마우스 전용 조작(우측/좌측 클릭), 모바일 미지원.
- 인벤토리/전리품/스킬/레벨업/퀘스트는 범위 제외(config에 여지만 확보).
- 적 아키타입 1종(근접 좀비형)을 통계 차이 없이 N기 스폰 (기본 8기, config으로 조정).
- UI 텍스트는 한국어.

**게임 규칙(핵심 루프)**:
1. 지면 좌클릭 → 플레이어가 해당 지점으로 이동(직선 스티어링, 장애물 밀려남 처리).
2. 적 좌클릭 → 적이 사거리 안될 때까지 다가간 뒤 쿨다운마다 자동 공격. 다른 곳 클릭하면 타깃 해제.
3. 피해 시 적 머리 위 체력바 감소 + 플로팅데미지 숫자 + 피격 플래시(적색 emissive).
4. 적 전멸 → 승리 오버레이. 플레이어 체력 0 → 패배 오버레이. 두 경우 모두 리스타트 버튼으로 전체 재시작.

## Types

`src/config.ts`에 집중하는 튜닝 상수 타입:

```ts
export interface EntityStats {
  maxHp: number;
  damage: number;
  moveSpeed: number;      // units/sec
  attackRange: number;    // 공격 발동 거리
  attackCooldown: number; // sec
  aggroRange: number;     // 추적 감지 반경 (적용: 적)
}

export interface ObstacleCollider { x: number; z: number; r: number; } // 원형 충돌

export type GameState = 'running' | 'victory' | 'defeat';
export type EnemyAIState = 'idle' | 'chase' | 'attack' | 'dead';
export type PlayerActionState = 'idle' | 'moving' | 'attacking';

// InputManager.pick() 결과 (discriminated union)
export type PickResult =
  | { kind: 'enemy'; enemy: Enemy }
  | { kind: 'ground'; point: THREE.Vector3 };
```

`CONFIG` 객체(값 예시): `ARENA_SIZE=60`, `PLAYER={maxHp:100, damage:12, moveSpeed:8, attackRange:2.2, attackCooldown:0.6}`, `ENEMY={maxHp:40, damage:6, moveSpeed:3.5, attackRange:1.8, attackCooldown:1.2, aggroRange:10, count:8}`, 색상 팔레트, 카메라 오프셋 `{x:0, y:16, z:13}` 등.

## Files

**신규 파일** (모두 `d:\workspace\3dgame\` 하위):

| 파일 | 목적 |
|---|---|
| `package.json` | 스크립트 `dev`/`build`/`preview`/`typecheck`, 의존성 정의 |
| `tsconfig.json` | strict, ES2022, moduleResolution "Bundler", DOM lib |
| `vite.config.ts` | 최소 설정(base 등 기본값) |
| `index.html` | 풀스크린 캔버스 컨테이너 + `#hud` 오버레이 DIV + `<script type="module" src="/src/main.ts">` |
| `src/main.ts` | 엔트리: `new Game().start()` |
| `src/config.ts` | 위 타입 + `CONFIG` 상수 |
| `src/core/Game.ts` | 씬/렌더러/루프/상태머신/리사이즈/리스타트 orchestration |
| `src/core/CameraRig.ts` | 고정 아이소메트릭 카메라_smooth follow |
| `src/core/InputManager.ts` | 포인터 이벤트 → 레이캐스트 pick |
| `src/entities/Entity.ts` | 추상 베이스(체력/피해/사망/메시 그룹) |
| `src/entities/Player.ts` | 플레이어 메시 + 클릭이동/공격 상태머신 + 절차적.anim |
| `src/entities/Enemy.ts` | 적 메시 + AI FSM + 머리 위 체력바(빌보드 플레인) |
| `src/world/Arena.ts` | 바닥/경계벽/바위·장식 소품/조명/안개 + 충돌원 목록 반환 |
| `src/fx/FloatingText.ts` | 캔버스 스프라이트 플로팅데미지 |
| `src/ui/Hud.ts` | DOM HUD(플레이어 체력바, kills 카운터, 조작힌트, 승패오버레이+리스타트 버튼) |

**삭제/이동 파일**: 없음 (빈 워크스페이스, 그린필드).

**설정 업데이트**: 없음(신규 생성만). `.gitignore`(node_modules, dist) 신규 추가 권장.

## Functions

### `src/main.ts`
- 부트스트랩만 담당. `Game` 인스턴스 생성 후 `start()` 호출. 모듈 스크립트 특성상 DOM 로드 후 실행되어 안전.

### `src/config.ts`
- 순수 상수/타입 파일. 로직 없음.

### `src/core/Game.ts` (핵 오케스트레이터)
- `constructor()` — 렌더러(WebGLRenderer, antialias, shadowMap enabled), 씬, 카메라(PerspectiveCamera, fov 45), `Clock`, HUD, InputManager, CameraRig 초기화.
- `start()` — `Arena.build(this.scene)` → 플레이어/적 스폰 → 리사이즈 핸들러 등록 → 루프 시작.
- `spawnPlayer()` / `spawnEnemies()` — 아레나 내 랜덤 배치(중앙 스폰존 회피), 적들은 그룹에 일괄 추가.
- `gameLoop()` — `renderer.setAnimationLoop`. 매 프레임: `dt = clock.getDelta()`(**0.1초로 clamp**, 탭 전환 폭주 방지) → 입력 반영 → `player.update(dt)` → 각 적 `update(dt)` → `cameraRig.follow()` → `FloatingText.update()` → 렌더.
- `handlePick(result: PickResult)` — `enemy`면 `player.setAttackTarget()`, `ground`면 `player.setMoveTarget()`.
- `onEnemyKilled(enemy)` — kill카운터 증가, 전멸 시 `setState('victory')`.
- `onPlayerDied()` — `setState('defeat')`.
- `setState(state: GameState)` — running 외에서는 엔티티 갱신 정지 + HUD 오버레이 표시.
- `restart()` — 기존 엔티티/FloatingText/HUD를 dispose 후 재스폰, state를 running으로. **객체 재사용이 아니라 dispose+재생성**으로 누수 방지(`group.clear()` + geometry/material dispose 헬퍼).
- `onWindowResize()` — aspect/렌더 크기 갱신, `pixelRatio = min(devicePixelRatio, 2)`.

### `src/core/CameraRig.ts`
- `follow(targetPos: Vector3, dt: number)` — 목표 위치 = `target + CONFIG.CAMERA_OFFSET`, 지수 스무딩 `lerp(1 - exp(-8*dt))`. 각도는 상수 고정(회전 입력 없음), `camera.lookAt(target)` 유지.

### `src/core/InputManager.ts`
- `constructor(domElement, onPick: (r: PickResult) => void)` — `pointerdown` 리스너. 좌클릭만 처리(우클릭 컨텍스트 메뉴 차단).
- 내부 `pick(event)` — 마우스 NDC 변환 → 먼저 **적 히트 메시** 대상 `Raycaster.intersectObjects`(가장 가까운 hit 우선) → 미스 시 **지면 Plane 수학 교차**(Y=0 평면, 씬 레이캐스트보다 견고) → `PickResult` 콜백.
- `dispose()` — 리스너 해제.
- 클릭 지점 표시용 머커스(원형 링 mesh, ~0.4초 scale fade)는 Game이 수신 후 배치.

### `src/entities/Entity.ts` (추상 베이스)
- 필드: `group: THREE.Group`, `stats: EntityStats`, `hp`, `alive`, `hitMeshes: Mesh[]`(레이캐스트 대상), `body: Group`.
- `abstract buildBody(): void` — 하위에서 프리미티브로 메시 조립.
- `takeDamage(amount, fromWorldPos)` — hp 감소 → 피격 플래시(emissive 0.15초) → FloatingText 생성 → `hp<=0`이면 `die()`.
- `abstract die(): void`
- `update(_dt)` — 기본 no-op, 하위 override.
- `dispose()` — group 내 geometry/material 재귀 dispose.

### `src/entities/Player.ts extends Entity`
- 상태: `actionState`, `moveTarget`, `attackTarget: Enemy | null`, `attackTimer`, 방향 스무딩(`heading`).
- `setMoveTarget(p)` / `setAttackTarget(e|null)` — 공격 타깃 설정 시 이동 타깃 취소, 상호 배타.
- `update(dt)`:
  - attacking: 거리 > `attackRange*1.15`면 이동으로 복귀, 사거리 내면 정지+타깃 주시+쿨다운마다 피해 부여. 타깃 사망/해제 시 idle.
  - moving: `moveTarget`방향 스티어링, 도착 임계치(0.15) 도달 시 idle. **장애물 충돌원 반경 밀려남** + 아레나 경계 clamp.
  - 절차적 anim: 다리 좌우 스윙(`sin` 기반), 팔 스윙, 공격 시 팔 전방 슬링 트웬(0.25초).
- `die()` — 쓰러짐.anim 후 `game.onPlayerDied()`.

### `src/entities/Enemy.ts extends Entity`
- AI FSM (`idle`/`chase`/`attack`/`dead`):
  - idle: 소반경 wander(랜덤 방향 타이머) 또는 정지. 플레이어 거리 ≤ `aggroRange` → chase.
  - chase: 플레이어 방향 이동(동일 장애물 밀쳐내기), `attackRange` 진입 → attack. 범위 이탈 시 chase 복귀.
  - attack: 정지, 쿨다운마다 `player.takeDamage()`. 플레이어 사망 시 idle.
  - dead: 0.6초 쓰러짐.anim → 제거, `game.onEnemyKilled()` **1회만** 호출(deathFlag 가드).
- 머리 위 체력바: 빌보드 플레인 2개(배경+전경, 전경 `scale.x = hp/maxHp` + 좌측기준 reposition). 아이소 고정 각도이므로 매 프레임 `quaternion.copy(camera.quaternion)`으로 충분.
- 피격 시 짧은 나크백 변위만 추가(피해 파이프라인은 베이스 재사용).

### `src/world/Arena.ts`
- `build(scene: THREE.Scene): ObstacleCollider[]` — 반환값을 Game이 보유해 Player/Enemy 충돌에 전달.
- 지면: PlaneGeometry(60×60) + CanvasTexture 256×256(결정론적 noise/벽돌무늬 패턴), `RepeatWrapping` 타일.
- 경계벽: 4변 BoxGeometry(돌 벽 질감 재질), 충돌원으로 등록.
- 소품: `IcosahedronGeometry`(flatShading) 바위 6~10개 무작위 배치(중앙 스폰존 회피) + 나무(원통 줄기+구형 tree crown) 소량, 각각 원형 충돌원 등록. 장식용 PointLight 2~3개 + sin 노이즈 flicker(torch 느낌).
- 조명: HemisphereLight + DirectionalLight(shadow, shadow map 2048, 아레나 범위에 fit된 shadow camera) + `FogExp2` 약한 안개.

### `src/fx/FloatingText.ts`
- `static spawn(worldPos: Vector3, text: string, color: string)` — CanvasTexture 스프라이트를 **풀(pool)** 에서 가져와 사용, 0.8초간 상승+fade 후 pool 반환(재사용으로 GC 부담 방지).
- `static update(dt: number)` — 액티브 전체 갱신. 용도: 피해 숫자(`-12`).

### `src/ui/Hud.ts`
- DOM 마크업은 `index.html`에 **정적으로 정의**하고 TS에서 요소를 조회(동적 생성보다 단순).
- 메서드: `setPlayerHp(current, max)`(바 width % + 텍스트), `setKills(killed, total)`, `showOverlay(title, subtitle)` / `hideOverlay()`, 리스타트 버튼 콜백은 Game이 주입(`bindRestart(fn)`).
- 레이아웃: 좌상단 플레이어 체력바(D2 감성의 red orb 스타일 CSS 근사), 우상단 "처치 k/N", 하단 조작힌트("좌클릭: 이동 · 적 클릭: 공격"), 중앙 승패 오버레이+리스타트 버튼. 오버레이 외 요소는 `pointer-events: none`.

## Classes

| 클래스 | 파일 | 핵심 역할 |
|---|---|---|
| `Game` | `src/core/Game.ts` | 엔트리 오케스트레이터: 씬·루프·상태기계·리스타트 |
| `CameraRig` | `src/core/CameraRig.ts` | 고정 아이소메트릭 카메라 스무딩 추적 |
| `InputManager` | `src/core/InputManager.ts` | 클릭 → `PickResult` 추상화 |
| `Entity` (abstract) | `src/entities/Entity.ts` | 체력/피해/사망/dispose 공통화 — 서브클래스 `Player`, `Enemy` |
| `Player` | `src/entities/Player.ts` | 클릭이동/공격 FSM, 절차적 anim |
| `Enemy` | `src/entities/Enemy.ts` | 4-state AI FSM, 빌보드 체력바 |
| `Arena` | `src/world/Arena.ts` | 월드 구성 + 충돌원 목록 제공 |
| `FloatingText` | `src/fx/FloatingText.ts` | 데미지 숫자 스프라이트 풀 (정적 static 클래스) |
| `Hud` | `src/ui/Hud.ts` | DOM UI 갱신/오버레이 |

## Dependencies

- **런타임**: `three@^0.188.0` (최신 확인됨). 물리/애니메이션 라이브러리 없음 — 이동은 직접 스티어링, anim은 procedural로 해결(샘플 규모에 충분하고 의존 최소화).
- **개발**: `vite@^8`, `typescript@~7`(또는 5.x LTS — 설치 시/npm 레지스트리 가용성 확인 후 결정), `@types/three@^0.188.0`.
- 설치 명령: `npm install three` + `npm install -D vite typescript @types/three` (워크스페이스 루트에 package.json 생성).
- 통합 요구사항: TS `moduleResolution: "Bundler"` + ESM. Node 24 환경이므로 폴리필/전환 도구 불필요. 사운드·에셋 로더 미사용 → 로드맵 부담 없음.
- **주의**: TypeScript 7이 Vite 8 템플릿과 호환되는지 `npm create`/수동 스캐폴딩 단계에서 확인하고, 문제 시 typescript를 5.x로 고정.

## Testing

자동 단위테스트 프레임워크는 도입하지 않음(정적 타입 검사 + 빌드 + 수동 플레이 검증으로 충분). 검증 3층:

1. **정적 검증**: `npx tsc --noEmit` (strict 모드) — 에러 0 목표. package.json script `typecheck`으로 등록.
2. **빌드 검증**: `npm run build` 성공 → `npm run preview`로 프로덕션 번들 기동 확인.
3. **수동 플레이 체크리스트** (`npm run dev`, 브라우저 확인):
   - [ ] 지면 클릭 → 캐릭터가 이동 후 정지, 클릭 지점에 머커스 표시
   - [ ] 적 클릭 → 접근 후 자동 공격(쿨다운 간격), 다른 곳 클릭 시 타깃 해제
   - [ ] 피격 시 데미지 숫자 + 피격 플래시 + 적 머리 체력바 감소
   - [ ] 적이 어그로 범위 내 플레이어 추적/반격, 좌상단 플레이어 체력바 감소
   - [ ] 장애물/경계벽 통과 없음
   - [ ] 적 8기 전멸 → 승리 오버레이 → 리스타트 → 전체 초기화(적 부활, 체력 풀, 카운터 0)
   - [ ] 플레이어 사망 → 패배 오버레이 → 리스타트 정상 동작
   - [ ] 창 크기 조절 시 왜곡 없음 / 장시간 실행 시 FloatingText pool 재사용으로 메모리 안정

## Implementation Order

빈 워크스페이스 기준, 각 단계 종료 시 dev 서버가 정상 동작하는 상태를 유지(중간 중단 해도 파손물 남기지 않음):

1. **스캐폴딩** — `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `index.html`(HUD 마크업 포함) 생성, `npm install`. `npm run dev` 빈 페이지 기동 확인.
2. **골격** — `src/config.ts` + `src/core/Game.ts` 최소판(렌더러/씬/카메라/루프) + `src/main.ts`. 육안 확인(빈 씬이라도 프레임 루프 도는 상태).
3. **월드** — `src/world/Arena.ts` 연결: 지면/벽/소품/조명/안개, 충돌원 배열 확보.
4. **카메라+입력** — `src/core/CameraRig.ts`, `src/core/InputManager.ts`(pick 디버그 로그로 지점/적 판정 검증).
5. **엔티티 기반** — `src/entities/Entity.ts` + `src/fx/FloatingText.ts`.
6. **플레이어** — `src/entities/Player.ts` 메시/클릭이동/anim, Game 배선 → 이동 동작 검증.
7. **적+전투** — `src/entities/Enemy.ts` FSM/체력바, 양방향 피해 파이프라인(takeDamage→플래시→숫자→사망) 완성.
8. **HUD+승패 루프** — `src/ui/Hud.ts`, 승/패/리스타트 배선(`setState`/`onEnemyKilled`/`restart`).
9. **폴리시** — anim 튜닝(보행 스윙, 공격 트웬, 나크백), 머커스 이펙트, 조명/안개 톤, pixelRatio 캡, dt clamp 점검.
10. **최종 검증** — 위 체크리스트 전부 통과 + `typecheck`/`build`/`preview` 확인.