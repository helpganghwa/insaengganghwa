import {
  WORLD_BOSS_AVATAR_BONUS,
  WORLD_BOSS_LOOT_PER_STAGE,
  WORLD_BOSS_PARTY_MAX,
  WORLD_BOSS_STAGE_BASE_HP,
  WORLD_BOSS_STAGE_GROWTH,
  WORLD_BOSS_STAY_MS,
  WORLD_BOSS_TRAIT,
  WORLD_BOSS_WEAK_BONUS,
  WORLD_BOSS_WEAK_PER_SLOT,
} from '@/lib/game/guild/balance';

import { MILEAGE_PER_MELEE_POINT, POINT_EXTRA_PRICES } from '@/lib/game/balance';
import {
  SOLO_CRIT_CHANCE,
  SOLO_CRIT_MULT,
  SOLO_FREE_RUNS_PER_DAY,
  SOLO_HITS_PER_RUN,
  SOLO_PATTERN_LABEL,
  SOLO_PATTERN_TABLE,
  SOLO_PHASE_BASE_HP,
  SOLO_PHASE_BONUS_CAP,
  SOLO_PHASE_BONUS_PER_STAGE,
  SOLO_PHASE_GROWTH,
  SOLO_RANK_REWARDS,
  SOLO_SPREAD,
  SOLO_JOIN_REWARD,
  SOLO_SHARE_POOL,
} from '@/lib/game/world-boss/solo';
import {
  GUILD_BASE_HITS,
  GUILD_CRIT_CHANCE,
  GUILD_CRIT_MULT,
  GUILD_EXTRA,
  GUILD_EXTRA_MAX,
  GUILD_FOG_MS,
  GUILD_PARTS,
  GUILD_PART_BASE_HP,
  GUILD_PART_GROWTH,
  GUILD_PART_LABEL,
  GUILD_POOL_PER_PHASE,
  GUILD_RANK_MIN_SHARE,
  GUILD_RANK_WEIGHTS,
  GUILD_RUNS_PER_DAY,
  GUILD_SPREAD,
} from '@/lib/game/world-boss/guild';
import { worldBossKind } from '@/lib/game/world-boss/bosses';

import type { WikiDocMeta } from '../registry';
import { bpPct, fmtInt } from '../fmt';
import { DocLink, H2, LI, Tbl, UL, Warn } from '../ui';

/** 월드보스(docs/WORLD-BOSS.md) — 본문은 10-11 위키 검토 폼(아티팩트 KBz8hyqHbo4GA689NXB4SH) 제출본을 그대로 옮겼다. 수치는 balance 상수에서 읽는다.
 *  ⚠ 운영자가 소환한다는 사실은 유저에게 절대 노출하지 않는다(10-11 사용자) — '소환'이라는 말도 쓰지 않고 '나타난다'로만. */
export const meta: WikiDocMeta = {
  slug: 'world-boss',
  cat: '경쟁',
  title: '월드보스',
  summary: '세계지도 구역에 나타나는 보스. 잿불의 불사조는 원정대로, 그림자 거미 여왕은 혼자, 오두룡 카르나스는 길드끼리 겨룬다.',
  sections: [
    { id: 'what', label: '개요' },
    { id: 'party', label: '원정대' },
    { id: 'battle', label: '전투' },
    { id: 'power', label: '월드보스 전투력' },
    { id: 'weak', label: '약점' },
    { id: 'traits', label: '특성' },
    { id: 'phase', label: '페이즈' },
    { id: 'reward', label: '보상' },
    { id: 'queen', label: '그림자 거미 여왕' },
    { id: 'queen-pattern', label: '여왕의 패턴' },
    { id: 'queen-reward', label: '여왕 보상' },
    { id: 'karnas', label: '오두룡 카르나스' },
    { id: 'karnas-attack', label: '급류 공격' },
    { id: 'karnas-heads', label: '다섯 머리' },
    { id: 'karnas-rank', label: '머리 순위와 물안개' },
    { id: 'karnas-reward', label: '카르나스 보상' },
  ],
};

const mult = (x: number) => `${x}배`;
/** 급류 성공 확률 줄 — 1번째·10번째만 적고 사이는 줄인다(표가 좁은 화면에서 넘치지 않게). */
const pRange = (p: readonly number[]) => `${Math.round(p[0]! * 100)}% → ${Math.round(p[p.length - 1]! * 100)}%`;
const extraHit: Record<string, string> = {
  crown: `3·6·9번째 ×${GUILD_EXTRA.crown.mult(2)}, 나머지 ×${GUILD_EXTRA.crown.mult(0)}`,
  ice: `×${GUILD_EXTRA.ice.mult(0)} · ${Math.round(GUILD_EXTRA.ice.miss * 100)}%는 빗나감(피해 0)`,
  bolt: `×${GUILD_EXTRA.bolt.mult(0)}`,
  stone: `×${GUILD_EXTRA.stone.mult(0)}`,
  wave: `×${GUILD_EXTRA.wave.mult(0)} → ×${Math.round(GUILD_EXTRA.wave.mult(9) * 100) / 100} 갈수록 셈`,
};
const n = (v: number) => v.toLocaleString('ko-KR');

export default function Doc() {
  const hours = Math.round(WORLD_BOSS_STAY_MS / 3_600_000);
  const karnasHours = Math.round((worldBossKind('hydra_karnas').stayMs ?? WORLD_BOSS_STAY_MS) / 3_600_000);
  return (
    <>
      <H2 id="what">개요</H2>
      <UL>
        <LI>월드보스는 종류마다 싸우는 방식이 다르다. 잿불의 불사조는 원정대로 맞서고, 그림자 거미 여왕은 혼자 도전하며, 오두룡 카르나스는 길드끼리 겨룬다(아래 각 절). 아래 원정대~보상 절은 잿불의 불사조 기준이다.</LI>
        <LI>세계지도 구역에 월드보스가 나타나 {fmtInt(hours)}시간 머문다. 머무는 동안 원정대가 입힌 피해만큼 페이즈가 오르며 전리품이 쌓인다.</LI>
        <LI>
          원정이 종료되는 순간 쌓인 전리품은 그 구역을 점령한 길드의{' '}
          <DocLink slug="conquest" hash="tax">길드 세금</DocLink>으로 들어간다. 머무는 동안 구역 주인이 바뀌면 전리품은 새 주인에게 간다.
        </LI>
      </UL>

      <H2 id="party">원정대</H2>
      <UL>
        <LI>원정대는 그 구역을 점령한 길드의 길드원만 만들 수 있다. 참가는 누구나 신청할 수 있으며, 다른 길드 소속이나 무소속도 원정대장이 수락하면 참가할 수 있다.</LI>
        <LI>
          원정대는 최대 {fmtInt(WORLD_BOSS_PARTY_MAX)}명이다. 원정대장은 <DocLink slug="friends">친구</DocLink>와 길드원을 초대할 수 있고, 초대받은 사람은
          신청·수락 없이 바로 참가한다.
        </LI>
        <LI>한 사람은 보스 한 마리에 한 번만 싸울 수 있다. 여러 원정대에 동시에 신청할 수는 있지만, 한 곳에 들어가면 나머지 신청은 사라진다.</LI>
        <LI>원정대장은 출발 전에 대원을 내보낼 수 있다. 내보내진 사람은 그 원정대에는 다시 신청할 수 없고, 다른 원정대에는 신청할 수 있다. 원정대장이 다시 초대하면 참가할 수 있다.</LI>
        <LI>원정대장이 출발을 누르면 전투가 곧바로 치러지고 결과가 정해진다. 출발 뒤에는 원정대를 바꿀 수 없다.</LI>
      </UL>
      <Warn>모집 중인 원정대는 원정대장이 해산할 수 있고, 원정이 종료되면 자동으로 해산된다. 해산해도 다시 만들거나 다른 원정대에 참가할 수 있다.</Warn>

      <H2 id="battle">전투</H2>
      <UL>
        <LI>전투는 라운드제다. 살아 있는 원정대원이 모두 한 번씩 공격한 뒤 보스가 원정대원 한 명을 쓰러뜨린다. 모두 쓰러질 때까지 이어진다.</LI>
        <LI>원정대원이 많을수록 각자 공격하는 횟수가 늘어난다.</LI>
      </UL>

      <H2 id="power">월드보스 전투력</H2>
      <UL>
        <LI>
          장착한 장비 3개 각각의 <DocLink slug="combat-power">전투력</DocLink>을 더한 값이다. 부위마다 보너스가 붙는다.
        </LI>
      </UL>
      <Tbl
        head={['보너스', '조건', '크기']}
        rows={[
          ['아바타', '대표 아바타를 만들 때 입었던 장비와 같은 장비를 그 부위에 장착. 대표 아바타가 있으면 약점 장비로 바꿔 낀 부위도 유지', `+${bpPct(WORLD_BOSS_AVATAR_BONUS * 10_000)}`],
          ['약점', '보스의 약점 장비를 장착', `+${bpPct(WORLD_BOSS_WEAK_BONUS * 10_000)} (치명 약점 특성이면 +${bpPct(WORLD_BOSS_TRAIT.fatalWeakBonus * 10_000)})`],
        ]}
        firstColNowrap
      />
      <UL>
        <LI>두 보너스는 합해진다. 둘 다 적용된 부위는 +{bpPct((WORLD_BOSS_AVATAR_BONUS + WORLD_BOSS_WEAK_BONUS) * 10_000)}다.</LI>
      </UL>

      <H2 id="weak">약점</H2>
      <UL>
        <LI>
          보스마다 부위별로 약점 장비가 정해져 있다. 기본은 부위마다 {fmtInt(WORLD_BOSS_WEAK_PER_SLOT)}개이며, 넓어진 약점 특성이면{' '}
          {fmtInt(WORLD_BOSS_TRAIT.wideWeak)}개, 치명 약점 특성이면 {fmtInt(WORLD_BOSS_TRAIT.fatalWeak)}개다.
        </LI>
        <LI>약점은 누군가 그 장비를 끼고 공격해 맞혀야 공개된다. 공개된 약점은 보스 상세의 약점 패널에 그림으로 보인다.</LI>
        <LI>약점 장비를 2개 이상 장착하고 공격하면 공격 보상을 얻을 확률이 올라간다.</LI>
      </UL>

      <H2 id="traits">특성</H2>
      <UL>
        <LI>보스마다 나타날 때 특성이 0~2개 붙는다.</LI>
      </UL>
      <Tbl
        head={['특성', '효과']}
        rows={[
          ['연합 원정', `원정대에 길드가 2곳이면 피해 ${mult(WORLD_BOSS_TRAIT.alliance2)}, 3곳 이상이면 ${mult(WORLD_BOSS_TRAIT.alliance3)}`],
          ['한 깃발 아래', `가장 많은 길드의 인원 1명당 +${bpPct(WORLD_BOSS_TRAIT.bannerPer * 10_000)}, ${fmtInt(WORLD_BOSS_PARTY_MAX)}명이 모두 같은 길드면 ${mult(WORLD_BOSS_TRAIT.bannerFull)}`],
          ['소수 정예', `${fmtInt(WORLD_BOSS_TRAIT.eliteMax)}명 이하로 출발하면 피해 ${mult(WORLD_BOSS_TRAIT.eliteMult)}, 공격 보상 ${mult(WORLD_BOSS_TRAIT.eliteRewardMult)}`],
          ['대군', `${fmtInt(WORLD_BOSS_PARTY_MAX)}명을 꽉 채워 출발하면 피해 ${mult(WORLD_BOSS_TRAIT.legionMult)}`],
          ['떠도는 바람', `무소속 대원의 피해 ${mult(WORLD_BOSS_TRAIT.wandererMult)}`],
          ['넓어진 약점', `약점이 부위별 ${fmtInt(WORLD_BOSS_TRAIT.wideWeak)}개`],
          ['치명 약점', `약점이 부위별 ${fmtInt(WORLD_BOSS_TRAIT.fatalWeak)}개, 약점 보너스 +${bpPct(WORLD_BOSS_TRAIT.fatalWeakBonus * 10_000)}`],
          ['황금 깃털', '공격 보상에서 꽝이 나올 확률이 줄어든다'],
          ['무거운 보물', `페이즈 전리품 +${bpPct((WORLD_BOSS_TRAIT.heavyLoot - 1) * 10_000)}`],
        ]}
        firstColNowrap
      />

      <H2 id="phase">페이즈</H2>
      <UL>
        <LI>
          보스의 피해 누적이 페이즈 체력을 넘길 때마다 페이즈가 오른다. 1페이즈 체력은 {n(WORLD_BOSS_STAGE_BASE_HP / 10_000)}만이고 페이즈마다{' '}
          {bpPct((WORLD_BOSS_STAGE_GROWTH - 1) * 10_000)}씩 늘어나며, 상한은 없다.
        </LI>
        <LI>
          페이즈가 오를 때마다 전리품이 💎{n(WORLD_BOSS_LOOT_PER_STAGE.diamond)}·📦{n(WORLD_BOSS_LOOT_PER_STAGE.boxes)}씩 쌓인다. 무거운 보물 특성이면{' '}
          {bpPct((WORLD_BOSS_TRAIT.heavyLoot - 1) * 10_000)}가 추가된다.
        </LI>
      </UL>

      <H2 id="reward">보상</H2>
      <UL>
        <LI>원정대원은 공격할 때마다 보상을 얻을 수 있다. 다이아 또는 상자 또는 꽝 중 하나이며, 피해량과는 관계없다. 공격 횟수가 많을수록 기회가 늘어난다.</LI>
        <LI>원정대원 공격 보상의 합계는 전투 직후 원정 보상 우편으로 받는다.</LI>
        <LI>원정이 종료되는 순간 쌓인 전리품(💎·📦)은 그 구역을 점령한 길드의 세금으로 쌓인다.</LI>
      </UL>
      <Warn>종료 시 구역이 중립이면 전리품은 사라진다.</Warn>

      <H2 id="queen">그림자 거미 여왕</H2>
      <UL>
        <LI>거주지와 상관없이 누구나 도전할 수 있다. 여왕은 한 번에 하나만 나타난다.</LI>
        <LI>
          한 번 도전하면 공격 {fmtInt(SOLO_HITS_PER_RUN)}번을 하고, {fmtInt(SOLO_HITS_PER_RUN)}번 피해의 합이 그 판의 기록이 된다. 하루(0시 기준) {fmtInt(SOLO_FREE_RUNS_PER_DAY)}번은 무료이고, 대난투
          포인트나 마일리지로 보스마다 하루 {fmtInt(POINT_EXTRA_PRICES.wb_retry.length)}번까지 더 도전할 수 있다({POINT_EXTRA_PRICES.wb_retry.join(' · ')}포인트, 마일리지는 {fmtInt(MILEAGE_PER_MELEE_POINT)}배).
        </LI>
        <LI>순위는 가장 높은 기록 하나로 정한다. 같은 기록이면 먼저 세운 사람이 위다. 모든 도전의 피해는 함께 쌓여 페이즈를 올린다.</LI>
        <LI>
          전투력은 <DocLink slug="tower">무한의 탑</DocLink>과 같은 규칙이다. 보스마다 부위별 요구 장비가 있고, 요구 장비를 장착하면 ×1, 그 장비가 대표 아바타를 만들 때 입은
          장비면 ×2, 요구 장비가 아니면 ×0이다.
        </LI>
        <LI>
          공격 1번의 피해는 전투력의 {SOLO_SPREAD[0]}~{SOLO_SPREAD[1]}배이고, {bpPct(SOLO_CRIT_CHANCE * 10_000)} 확률로 치명타(×{SOLO_CRIT_MULT})가 터진다.
        </LI>
      </UL>

      <H2 id="queen-pattern">여왕의 패턴</H2>
      <UL>
        <LI>공격할 때마다 여왕이 아래 중 하나로 맞선다.</LI>
      </UL>
      <Tbl
        head={['패턴', '효과', '확률']}
        rows={SOLO_PATTERN_TABLE.map((r) =>
          r.p === 'normal' ? ['패턴 없음', '피해 그대로', bpPct(r.w * 10_000)] : [SOLO_PATTERN_LABEL[r.p].name, SOLO_PATTERN_LABEL[r.p].desc, bpPct(r.w * 10_000)],
        )}
        firstColNowrap
      />

      <H2 id="queen-reward">여왕 보상</H2>
      <UL>
        <LI>
          1페이즈 체력은 {n(SOLO_PHASE_BASE_HP / 10_000)}만이고 페이즈마다 {bpPct((SOLO_PHASE_GROWTH - 1) * 10_000)}씩 늘어난다.
        </LI>
        <LI>
          원정이 끝나면 참가 보상, 기여도 보상, 순위 보상({SOLO_RANK_REWARDS[SOLO_RANK_REWARDS.length - 1]!.to}위까지)을 함께 우편으로 받는다.
        </LI>
        <LI>
          기여도는 여왕이 받은 전체 피해 중 내가 넣은 피해(모든 도전의 합)다. 기여도 보상은 총 💎{n(SOLO_SHARE_POOL.diamond)} 📦{n(SOLO_SHARE_POOL.boxes)} 가운데 내 기여도만큼의 몫이다.
        </LI>
        <LI>
          참가 보상(💎{n(SOLO_JOIN_REWARD.diamond)} 📦{n(SOLO_JOIN_REWARD.boxes)})과 기여도 보상에는 최종 페이즈마다 +{bpPct(SOLO_PHASE_BONUS_PER_STAGE * 10_000)}(최대 +
          {bpPct(SOLO_PHASE_BONUS_CAP * 10_000)})가 더해진다. 순위는 최고 기록으로 정한다.
        </LI>
        <LI>탈퇴한 계정은 순위와 보상에서 빠지고 아래 순위가 이어받는다. 여왕이 떠난 뒤 상세 화면에서 내 최종 순위와 받은 보상을 볼 수 있다.</LI>
      </UL>
      <Tbl
        head={['순위', '보상']}
        rows={SOLO_RANK_REWARDS.map((r) => [r.from === r.to ? `${r.from}위` : `${r.from}~${r.to}위`, `💎${n(r.diamond)} 📦${n(r.boxes)}`])}
        firstColNowrap
      />

      <H2 id="karnas">오두룡 카르나스</H2>
      <UL>
        <LI>머리 다섯 달린 용으로, 길드끼리 누가 더 많은 피해를 넣는지 겨룬다. 나타나면 {fmtInt(karnasHours)}시간 머문다.</LI>
        <LI>
          <DocLink slug="guild">길드</DocLink>에 속한 길드원이면 거주지와 상관없이 공격할 수 있다. 하루(0시 기준) {fmtInt(GUILD_RUNS_PER_DAY)}번 공격하며, 더 공격하는 방법은 없다.
        </LI>
        <LI>공격할 머리를 고른 뒤 장비를 맞추고 출발한다. 공격한 피해는 그 공격을 시작한 길드에 쌓이고, 나중에 길드를 옮겨도 그대로다.</LI>
        <LI>
          전투력은 위의 월드보스 전투력과 같다(아바타 보너스 +{bpPct(WORLD_BOSS_AVATAR_BONUS * 10_000)}). 약점은 없다. 그날 첫 타를 칠 때의 장비로 정해지고, 도중에 장비를 바꿔도
          그 공격에는 반영되지 않는다.
        </LI>
      </UL>

      <H2 id="karnas-attack">급류 공격</H2>
      <UL>
        <LI>
          한 번 공격은 공격 {fmtInt(GUILD_BASE_HITS)}타로 시작한다. 버튼을 눌러 한 타씩 치고, 한 타의 피해는 전투력의 {GUILD_SPREAD[0]}~{GUILD_SPREAD[1]}배이며{' '}
          {bpPct(GUILD_CRIT_CHANCE * 10_000)} 확률로 치명타(×{GUILD_CRIT_MULT})가 터진다. 공격 {fmtInt(GUILD_BASE_HITS)}타는 칠 때마다 바로 확정된다.
        </LI>
        <LI>
          그다음은 급류 추가 공격으로, 최대 {fmtInt(GUILD_EXTRA_MAX)}번까지 이어 칠 수 있다. 한 번 칠 때마다 &apos;한 번 더&apos;와 &apos;멈추고 확정&apos; 중에 고른다. 뒤로 갈수록 성공
          확률이 낮아지고, 머리마다 성공 확률과 피해가 다르다(아래 다섯 머리 절).
        </LI>
        <LI>급류로 쌓인 피해는 멈추거나 {fmtInt(GUILD_EXTRA_MAX)}번을 다 채워야 확정된다. 성공하지 못하면 반격을 맞아 쌓인 급류 피해만 모두 잃고 공격이 끝난다. 공격 {fmtInt(GUILD_BASE_HITS)}타 피해는 그대로 남는다.</LI>
        <LI>한 타마다 저장되므로 중간에 나가도 그 자리부터 이어서 칠 수 있다. 0시가 지나면 그때까지 쌓인 급류까지 확정되고, 다음 날은 처음부터 다시 친다.</LI>
      </UL>
      <Warn>마감 때 끝내지 못한 공격도 같은 규칙으로 쌓인 급류까지 확정된다.</Warn>

      <H2 id="karnas-heads">다섯 머리</H2>
      <UL>
        <LI>머리마다 다른 것은 급류 추가 공격의 성격뿐이다. 공격 {fmtInt(GUILD_BASE_HITS)}타는 어느 머리든 같다. 급류 한 방은 전투력 기준 배수다. 서리 머리의 빗나감은 반격이 아니라 급류가 이어진다.</LI>
      </UL>
      <Tbl
        head={['머리', '성공 확률(1→10번째)', '급류 한 방']}
        rows={GUILD_PARTS.map((p) => [GUILD_PART_LABEL[p].short, pRange(GUILD_EXTRA[p].p), extraHit[p]!])}
        firstColNowrap
      />

      <H2 id="karnas-rank">머리 순위와 물안개</H2>
      <UL>
        <LI>
          머리마다 피해가 따로 쌓이고 페이즈가 따로 오른다. 1페이즈 체력은 {n(GUILD_PART_BASE_HP / 10_000)}만이고 페이즈마다 {bpPct((GUILD_PART_GROWTH - 1) * 10_000)}씩 늘어난다.
        </LI>
        <LI>
          머리마다 그 머리에 피해를 넣은 길드의 순위가 매겨진다. 피해 합이 많은 순이고, 같으면 먼저 도달한 길드가 위다. 순위에 들려면 그 머리 피해의{' '}
          {bpPct(GUILD_RANK_MIN_SHARE * 10_000)} 이상을 넣어야 한다.
        </LI>
        <LI>
          머리 순위마다 점수를 받는다({GUILD_RANK_WEIGHTS.map((w, i) => `${i + 1}등 ${w}`).join(' · ')}). 페이즈가 높은 머리일수록 점수가 크게 붙어, 한 머리에 힘을 모으면 유리하다. 다섯 머리 점수를 더한 것이 길드 순위다.
        </LI>
        <LI>
          마감 {fmtInt(Math.round(GUILD_FOG_MS / 3_600_000))}시간 전부터 물안개가 낀다. 머리별 1등 길드, 머리 순위, 길드 순위가 가려지고 우리 길드 피해만 보인다. 우리 길드 순위도 가려진다. 순위별 보상은 그대로 보이고, 마감 뒤에 걷힌다.
        </LI>
      </UL>

      <H2 id="karnas-reward">카르나스 보상</H2>
      <UL>
        <LI>
          보상 총량은 서버 페이즈 × 💎{n(GUILD_POOL_PER_PHASE.diamond)} 📦{n(GUILD_POOL_PER_PHASE.boxes)}이다. 서버 페이즈는 모든 길드가 다섯 머리에 넣은 피해 합으로 정해진다(1페이즈{' '}
          {n(SOLO_PHASE_BASE_HP / 10_000)}만, 페이즈마다 {bpPct((SOLO_PHASE_GROWTH - 1) * 10_000)}씩 늘어남).
        </LI>
        <LI>마감되면 길드마다 길드 순위 점수의 비율만큼 나눠 받는다. 💎는 소수점 아래를 버리고 📦는 3개 단위로 받는다.</LI>
        <LI>
          받은 보상은 그 길드의 <DocLink slug="conquest" hash="tax">길드 세금</DocLink>으로 들어가고, 길드원에게 결과 안내 우편이 간다. 개인에게 바로 주는 보상은 없다.
        </LI>
      </UL>
      <Warn>마감 전에 해산한 길드는 보상을 받지 못한다.</Warn>
    </>
  );
}
