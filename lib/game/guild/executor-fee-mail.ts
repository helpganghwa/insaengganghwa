import { josa } from 'josa';

import type { GuildRole } from './permissions';

/**
 * 집행관 수수료 우편 본문(2026-12-21) — 수금 때 집행관 몫 10%를 지갑 대신 받기형 우편으로 준다.
 * 대리 수금(길드장·부길드장)이면 집행관이 받은 줄 몰랐다(휴지인형 #voTDqvMV 문의). 본인 수금도 같은 우편으로 통일.
 *
 * - zoneNames: 이번 수금으로 이 집행관 몫이 나온 구역(일괄 수금이면 여럿, 첫 구역 + "외 N곳").
 * - actor: 대신 수금한 사람의 직책·닉네임. 집행관 본인이 걷었으면 null(누가 걷었는지 적지 않는다).
 *   닉네임을 못 읽으면 직책만 적는다(분배 우편 taxMailBody와 같은 규칙).
 */
export function executorFeeMailBody(
  zoneNames: string[],
  amount: bigint,
  actor: { role: GuildRole; nick: string | null } | null,
): string {
  const where = zoneNames.length > 1 ? `${zoneNames[0]} 외 ${zoneNames.length - 1}곳` : (zoneNames[0] ?? '');
  const who = actor
    ? actor.nick
      ? `${actor.role === 'leader' ? '길드장' : '부길드장'} ${actor.nick}님이 `
      : josa(`${actor.role === 'leader' ? '길드장' : '부길드장'}#{이} `)
    : '';
  return josa(`${who}${where} 세금을 수금했습니다. 집행관 몫 💎${amount.toLocaleString('ko-KR')}#{을} 보내 드립니다.`);
}

export const EXECUTOR_FEE_MAIL_TITLE = '집행관 수수료';
