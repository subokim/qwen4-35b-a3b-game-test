# 아레나 (Arena) — Diablo-style 3D Sample Game

## 이 Repo의 의미
- 이 Repository는 Qwen4-35b-a3b의 코딩 성능을 확인하기 위한 테스트 프로젝트입니다.
- 실험은 VScode + Cline (coding agent) + Qwen4-35b-a3b (model - OpenRouter 활용)

### Local LLM 적용시 고려할 점
- Strix Halo 등에서 Qwen 모델을 올릴 때, kv 캐시가 넉넉하도록 세팅해주세요.
- 대화창에서 대화가 길어지면, 에러가 생깁니다.
- 그렇지 않으면, Cline 창에서 compress 버튼을 자주 눌러서 context 가 넘치지 않게 해주세요.
- 새로운 대화창으로 넘어가면 context size 가 줄어서 Agent가 자동으로 실행되는 중간에 끊어지는 일이 없습니다.

## 프로젝트 내용

웹페이지에서 구동되는 **디아블로2 스타일의 3D 액션 RPG 샘플 게임**입니다.
Three.js + Vite + TypeScript로 구현되었으며, 시나리오 없이 «열린 아레나에서 몬스터를 클릭해 격퇴하고, 전멸시키면 승리»하는 핵심 루프만 담고 있습니다.

게임 엔진의 기초 구성요소(클릭 이동/공격 타게팅, 적 AI 상태머신, 피해 처리, 체력 표시, 승패 판정, 리스타트)가 어떻게 동작하는지 확인하는 것이 목적입니다.

## 게임 규칙 (핵심 루프)

1. **지면 좌클릭** → 플레이어가 해당 지점으로 이동 (직선 스티어링, 장애물 밀려남 처리, 클릭 지점에 머커스 표시)
2. **적 좌클릭** → 적이 사거리 안될 때까지 다가간 뒤 쿨다운마다 자동 공격. 다른 곳 클릭 시 타깃 해제
3. **피해 발생** → 적 머리 위 빌보드 체력바 감소 + 플로팅데미지 숫자 + 피격 플래시 (적색 emissive)
4. **승패 판정** → 적 전멸 시 승리 오버레이, 플레이어 체력 0이면 패배 오버레이. 두 경우 모두 리스타트 버튼으로 전체 재시작

## 조작법

| 입력 | 동작 |
|---|---|
| 지면 좌클릭 | 해당 지점으로 이동 |
| 적 좌클릭 | 공격 타깃 지정 (접근 후 자동 공격) |
| 빈 곳 클릭 | 공격 타깃 해제 |

> 데스크톱 마우스 전용입니다. 모바일은 지원하지 않습니다.

## 기술 스택

- **런타임**: [Three.js](https://threejs.org/) `^0.188.0` — 물리/애니메이션 라이브러리 없음 (이동은 직접 스티어링, 애니메이션은 절차적 procedural 처리)
- **번들러**: Vite `^8`
- **언어**: TypeScript `~5.9` (strict 모드, ES2022, moduleResolution Bundler)
- **에셋**: 외부 3D 모델·사운드 미사용 — 모든 메시는 Three.js 프리미티브(캡슐/구/원통 등)와 CanvasTexture로 조립

## 시작하기

### 요구 사항

- Node.js (Node 20+ 권장)

### 설치 및 실행

```bash
# 의존성 설치
npm install

# 개발 서버 실행 (http://localhost:5173)
npm run dev

# 프로덕션 빌드 (타입체크 포함)
npm run build

# 빌드 결과 미리보기
npm run preview

# 타입체크만 실행
npm run typecheck
```

## 프로젝트 구조

```
3dgame/
├── index.html                  # 풀스크린 캔버스 + DOM HUD 오버레이 (한글 UI)
├── package.json                # scripts: dev / build / preview / typecheck
├── tsconfig.json               # strict, ES2022, Bundler 해석
├── vite.config.ts              # 포트 5173 설정
└── src/
    ├── main.ts                 # 엔트리: new Game().start()
    ├── config.ts               # 튜닝 상수 (CONFIG) — 통계·색상·카메라·클램프값
    ├── types.ts                # 공용 타입 (EntityStats, PickResult, GameState 등)
    ├── core/
    │   ├── Game.ts             # 오케스트레이터: 씬·렌더루프·상태머신·리스타트
    │   ├── CameraRig.ts        # 고정 아이소메트릭 카메라 + 지수 스무딩 추적
    │   └── InputManager.ts     # 포인터 이벤트 → 레이캐스트 pick 추상화
    ├── entities/
    │   ├── Entity.ts           # 추상 베이스: 체력/피해/사망/dispose 공통화
    │   ├── Player.ts           # 클릭이동/공격 FSM + 절차적 보행·공격 anim
    │   ├── Enemy.ts            # 4-state AI FSM + 빌보드 체력바
    │   └── movement.ts         # 원형 충돌 밀려남·경계 clamp·각도 보간 유틸
    ├── world/
    │   └── Arena.ts            # 바닥/경계벽/바위·나무 소품/조명/안개 + 충돌원 목록
    ├── fx/
    │   └── FloatingText.ts     # 데미지 숫자 스프라이트 (풀 pool 재사용)
    └── ui/
        └── Hud.ts              # DOM HUD 갱신: 체력바·처치 카운터·승패 오버레이
```

## 아키텍처 개요

단일 씬 + `renderer.setAnimationLoop` 게임 루프 구조입니다.

```
pointerdown → InputManager.pick() → PickResult (enemy | ground)
                                          ↓
                                   Game.handlePick()
                                          ↓
                            Player.setAttackTarget / setMoveTarget
                                          ↓
      매 프레임: player.update(dt) → enemy.update(dt) → cameraRig.follow()
               → FloatingText.update() → render
```

- **게임 상태**: `running` | `victory` | `defeat` — running 외에서는 엔티티 갱신을 정지하고 오버레이를 표시합니다
- **적 AI FSM**: `idle`(wander) → `chase`(어그로 범위 내 추적) → `attack`(쿨다운 간격 공격) → `dead`(쓰러짐 후 제거)
- **리스타트**: 객체 재사용이 아니라 dispose + 재생성 방식으로 메모리 누수를 방지합니다

## 튜닝 (src/config.ts)

| 설정 | 기본값 | 설명 |
|---|---|---|
| `ARENA_SIZE` | 60 | 아레나 한 변 길이 (units) |
| `PLAYER` | hp 100 / dmg 12 / speed 8 | 플레이어 통계 |
| `ENEMY` | hp 40 / dmg 6 / speed 3.5 | 적 통계 (아키타입 1종) |
| `ENEMY_AGGRO_RANGE` | 10 | 적 추적 감지 반경 |
| `ENEMY_COUNT` | 8 | 스폰 적 수 |
| `CAMERA_OFFSET` | (0, 16, 13) | 아이소메트릭 카메라 오프셋 |
| `DT_CLAMP` | 0.1 | 탭 전환 폭주 방지용 dt 클램프 |

## 검증

자동 단위테스트 프레임워크는 도입하지 않았으며, 다음 3층으로 검증합니다:

1. **정적 검증**: `npm run typecheck` (strict 모드, 에러 0 목표)
2. **빌드 검증**: `npm run build` → `npm run preview`로 프로덕션 번들 기동 확인
3. **수동 플레이 체크리스트**: 이동/타게팅/피격 이펙트/어그로/충돌/승패/리스타트/리사이즈 등 (`ai_plan/implementation_plan.md` 참조)

## 범위 제외 (의도적)

인벤토리 · 전리품 · 스킬 · 레벨업 · 퀘스트는 이번 샘플의 범위에서 제외되었습니다 (`config.ts`에 여지만 확보). 적 아키타입도 근접 1종이며 N기를 통계 차이 없이 스폰합니다.

## 기획서

상세 설계는 [`ai_plan/implementation_plan.md`](./ai_plan/implementation_plan.md)를 참고하세요.
