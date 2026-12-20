/**
 * 탭 사이 오너먼트 사용 신호(12-21 검수) — 보드의 '오너먼트로 주사위 사기'와 오너먼트 교환이 같은 잔액을 쓰므로,
 * 한쪽에서 쓴 만큼 다른 쪽 화면의 남은 수를 맞춘다. delta>0 사용, delta<0 되돌림.
 */
export type OrnSig = { seq: number; from: 'board' | 'orn'; delta: number };
