/** 개인 월드보스(0253) 화면 데이터 — 순수 타입(클라이언트가 import). */
import type { FaceBox } from '@/components/faceCrop';

import type { SoloHit, SoloPower, SoloSlot } from './solo';

export type SoloPiece = { slot: SoloSlot; key: string; name: string; level: number; transcend: number; cp: number; mult: 0 | 1 | 2; score: number; src: string | null };

export type SoloDetail = {
  id: string;
  /** 서버 — 닉네임 프로필 링크(profileHref)용. */
  serverId: number;
  bossCode: string;
  zoneId: number;
  zoneName: string;
  /** active = 도전 가능 · settling = 시간은 지났고 정산 전 · left = 정산 끝. */
  status: 'active' | 'settling' | 'left';
  leaveAt: string;
  total: number;
  /** 넘긴 페이즈 수 — 화면도 이 수를 그대로 'N페이즈'로 보인다(불사조와 같게). */
  stage: number;
  /** dealt = 이 보스에 넣은 피해 전부(모든 도전 합) — 순위 줄 게이지는 dealt / total(11-14 사용자). */
  /** 떠난 뒤(정산됨)엔 rank = 최종 순위, reward = 실제 지급(그 뒤 탈퇴로 다시 세지 않는다). 머무는 동안은 지금 순위·reward null. */
  top: { rank: number; reward: { diamond: number; boxes: number } | null; userId: string; nickname: string; publicCode: string | null; best: number; dealt: number; me: boolean; avatar: string | null; faceBox: FaceBox | null; guildName: string | null; guildEmblem: string | null; title: string | null }[];
  /** 다른 사람들의 최고 기록 상위 40개(큰 순) — 공격 화면 기록 경주. */
  ladder: number[];
  pool: Record<SoloSlot, { key: string; name: string; src: string | null; owned: boolean }[]>;
  me: {
    nickname: string;
    publicCode: string | null;
    faceBox: FaceBox | null;
    /** 순위표 얼굴 = 대표 아바타 정면(faceBox와 짝, #748 — avatarSouth는 출전 아바타라 다를 수 있다). */
    faceSouth: string | null;
    /** 대표 칭호 코드. */
    title: string | null;
    guildName: string | null;
    guildEmblem: string | null;
    best: number | null;
    /** 이 보스에 넣은 피해 전부(모든 도전 합). */
    dealt: number;
    /** 내 도전 기록(최근 30판, 최신 먼저) — 판마다 저장된 10타 그대로(다시 보기). */
    /** 최근 30판(다시 보기는 id로 그 판을 다시 읽는다 — 목록엔 전투력 없음). */
    runs: { id: string; at: string; paid: boolean; score: number; hits: SoloHit[] }[];
    runsTotal: number;
    rank: number | null;
    finalRank: number | null;
    reward: { diamond: number; boxes: number } | null;
    freeLeft: number;
    /** 사 두고 아직 안 쓴 재도전. */
    retryLeft: number;
    retryBought: number;
    /** 다음 재도전 값(대난투 포인트) — 오늘 더 못 사면 null. */
    retryNext: number | null;
    pieces: SoloPiece[];
    power: SoloPower;
    avatarSouth: string | null;
    hasAvatar: boolean;
    ownedRequired: number;
    /** 가진 요구 장비 전부(부위 고르기 목록, 장착 중 먼저·센 순). */
    requiredItems: (Omit<SoloPiece, 'mult'> & { ueid: string; mult: 1 | 2; equipped: boolean })[];
    /** 보유 아바타(아바타 고르기) — keys = 만들 때 입은 부위별 장비(기본 아바타는 null). */
    avatars: { id: string; south: string | null; isDefault: boolean; /** active = 여왕 출전 아바타(#748), rep = 대표 아바타 */ active: boolean; rep: boolean; keys: Partial<Record<SoloSlot, string>> | null }[];
    /** 추천 장착 뒤 전투력 — 지금보다 오를 때만, 아니면 null. */
    bestPower: number | null;
  } | null;
};
