/** 월드보스·원정대 오류 코드 — 화면 문구는 호출부(actions)가 매핑한다. */
export type WorldBossErrorCode =
  | 'NOT_FOUND'
  | 'BOSS_NOT_ACTIVE'
  | 'NOT_OWNER_GUILD'
  | 'NO_CHARACTER'
  | 'ALREADY_IN_PARTY'
  | 'ALREADY_FOUGHT'
  | 'ALREADY_REQUESTED'
  | 'KICKED'
  | 'NO_REQUEST'
  | 'PARTY_NOT_RECRUITING'
  | 'PARTY_FULL'
  | 'NOT_LEADER'
  | 'NOT_MEMBER'
  | 'ALREADY_INVITED'
  | 'NO_INVITE'
  | 'NOT_INVITABLE'
  | 'PROFANITY'
  // 개인 월드보스(0253)
  | 'NOT_SOLO'
  | 'BOSS_NOT_FOUND'
  | 'NOT_RESIDENT'
  | 'NO_RUNS'
  | 'NO_POWER'
  | 'BAD_REQUEST'
  // 길드 토벌 월드보스(0257)
  | 'NOT_GUILD_BOSS'
  | 'NO_GUILD'
  | 'NO_EQUIPMENT'
  | 'NO_ATTACKS';

export class WorldBossError extends Error {
  constructor(public readonly code: WorldBossErrorCode) {
    super(code);
    this.name = 'WorldBossError';
  }
}
