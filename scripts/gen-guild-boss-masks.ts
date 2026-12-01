// 카르나스 머리별 선택 마스크·윤곽선은 scratchpad 파이썬으로 만들었다(12-01). 재생성 절차:
//   대기 띠(public/sprites/world-boss/hydra/idle.webp) 9프레임마다, 머리+목 다각형(GuildBossView HIT와 같은 경계) 안의 불투명 픽셀을
//   다섯 머리 씨앗에서 동시에 채워(먼저 닿은 머리가 차지 — 겹침 0) 머리 영역을 정하고,
//   mask-<part>.webp = 그 영역 × 다각형 경계 6px 깃털(목이 몸통에 닿는 곳이 흐려짐),
//   outline-<part>.webp = 그 영역 바로 바깥의 투명 칸 1px 금빛(#fde68a) — 몸·다른 목과 맞닿은 곳엔 선이 없다.
export {};
