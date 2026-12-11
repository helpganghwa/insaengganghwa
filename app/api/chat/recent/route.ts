import { NextResponse } from 'next/server';

import { and, eq, sql } from 'drizzle-orm';

import { getSessionUserId } from '@/lib/auth/session';
import { getActiveServerId } from '@/lib/game/servers';
import { db } from '@/lib/db/client';
import { characters } from '@/lib/db/schema/server';
import { profiles } from '@/lib/db/schema/profiles';
import {
  getChatBlocks,
  getMyGuildChannel,
  getRecentChat,
  isChatEnabled,
  type ChatMessageDto,
  type ChatUserMeta,
} from '@/lib/game/chat/service';
import { memoryRateLimited } from '@/lib/memory-ratelimit';
import { chatMiniTopic, chatTopic, whisperTopic } from '@/lib/game/chat/realtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 채널별 최신 항목 id(문자열 직렬화 — bigint는 JSON에 실을 수 없다). null=그 채널에 항목 없음. */
type LatestIds = { all: string | null; guild: string | null; whisper: string | null };
const EMPTY_LATEST: LatestIds = { all: null, guild: null, whisper: null };
/** 노티점 + 활성 서버에 내 캐릭터가 있는지(같은 문장에서 함께 읽는다). */
type LatestWithGuard = LatestIds & { hasChar: boolean };

/**
 * 미니바 노티점(0155) — 전체/길드/귓속말의 '가장 최근 항목 id'를 한 문(스칼라 서브셀렉트 3개)으로.
 * 왕복을 1회로 고정한다(각 채널 인덱스의 max 스캔이라 비용은 사실상 상수).
 *
 * gid(길드 id)는 클라가 준 값을 검증 없이 쓴다 — 이 응답이 노출하는 것은 id 하나뿐이라
 * 본문·소속 어느 것도 새지 않는다. 실제 길드 메시지 조회 경로(getMyGuildChannel)는 그대로
 * 소속 검증을 거치므로, 여기 검증 1쿼리는 폴링 비용만 늘리고 얻는 게 없다.
 */
/**
 * 노티점 30초 캐시(2026-12-11 렉 점검, 사용자 확정) — 열린 도크마다 15초 폴링에 이 문장이 붙었다. 인스턴스 메모리에
 * (유저·서버·길드)별로 30초 둔다. 점은 최대 30초 늦게 켜질 수 있다. 보고 있는 채널의 새 메시지는 실시간·폴링 본문으로
 * 오고, 클라는 '서버 최신 id > 본 id'일 때만 점을 켜므로 늦은 값이 가짜 점을 만들지 않는다(ChatDock recomputeDot).
 */
const LATEST_TTL_MS = 30_000;
const LATEST_MAX = 5000;
const latestCache = new Map<string, { at: number; v: LatestWithGuard }>();

async function latestChannelIds(
  userId: string,
  serverId: number,
  gidRaw: string | null,
): Promise<LatestWithGuard> {
  const gid = gidRaw && /^\d{1,19}$/.test(gidRaw) ? BigInt(gidRaw) : null;
  const key = `${userId}:${serverId}:${gid ?? ''}`;
  const hit = latestCache.get(key);
  if (hit && Date.now() - hit.at < LATEST_TTL_MS) return hit.v;
  const v = await readLatestChannelIds(userId, serverId, gid);
  if (latestCache.size >= LATEST_MAX) {
    const now = Date.now();
    for (const [k, e] of latestCache) if (now - e.at >= LATEST_TTL_MS) latestCache.delete(k);
    if (latestCache.size >= LATEST_MAX) latestCache.clear();
  }
  // 캐릭터 없음(hasChar=false)은 캐시하지 않는다 — 방금 캐릭터를 만든 유저가 30초간 빈 채팅을 보지 않게(검수 12-11).
  if (v.hasChar) latestCache.set(key, { at: Date.now(), v });
  return v;
}

async function readLatestChannelIds(
  userId: string,
  serverId: number,
  gid: bigint | null,
): Promise<LatestWithGuard> {
  const [row] = (await db.execute(sql`
    select
      (select max(id)::text from chat_messages
        where server_id = ${serverId} and guild_id is null) as all_id,
      ${
        gid === null
          ? sql`null::text`
          : sql`(select max(id)::text from chat_messages
                  where server_id = ${serverId} and guild_id = ${gid})`
      } as guild_id,
      (select max(id)::text from whisper_messages m
        where m.server_id = ${serverId} and m.to_user_id = ${userId}::uuid and m.hidden_at is null
          -- 차단 양방향 제외(감사 §4) — 목록·미읽음과 같은 술어여야 한다. 안 맞추면 차단한
          -- 상대의 메시지가 노티점만 켜고, 목록엔 안 보여 끌 방법이 없는 점이 된다.
          and not exists (
            select 1 from chat_blocks b
            where (b.user_id = ${userId}::uuid and b.blocked_user_id = m.from_user_id)
               or (b.user_id = m.from_user_id and b.blocked_user_id = ${userId}::uuid)
          )) as whisper_id,
      -- 그 서버에 내 캐릭터가 있는가(2026-09-21 ⑱) — srv 쿠키는 검증 없이 활성 서버가 되므로,
      -- 쿠키만 바꾸면 남의 서버 월드 채팅을 읽을 수 있었다. 왕복을 늘리지 않으려고 이미 도는
      -- 이 문장에 편승시킨다(PK 조회라 비용 상수).
      exists (select 1 from characters c
               where c.user_id = ${userId}::uuid and c.server_id = ${serverId}) as has_char
  `)) as unknown as {
    all_id: string | null;
    guild_id: string | null;
    whisper_id: string | null;
    has_char: boolean;
  }[];
  return {
    all: row?.all_id ?? null,
    guild: row?.guild_id ?? null,
    whisper: row?.whisper_id ?? null,
    hasChar: row?.has_char ?? false,
  };
}

/**
 * 최근 채팅 조회(0125) — ChatDock 초기 로드·폴링 폴백 공용.
 * GET /api/chat/recent?limit=1|200&channel=all|guild — 세션 필수(스크래핑 방지).
 * 길드 채널은 소속 검증 후에만 조회(미가입=길드 메시지 미노출). disabled면 UI가 도크 숨김.
 */
export async function GET(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  // 조회 리밋(인메모리, 2026-08-06) — 정상 클라는 분당 최대 ~8회(15s 폴링+탭 전환).
  // 30/분이면 실사용에 안 걸리고 스크래핑·폭주만 막는다. 감사: 조회 3라우트 리밋 0 지적.
  if (memoryRateLimited(`chatRecent:${userId}`, 30, 60_000)) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }
  if (!(await isChatEnabled())) return NextResponse.json({ disabled: true, messages: [] });
  const url = new URL(req.url);
  const limitRaw = Number(url.searchParams.get('limit'));
  // 상한 200 — 유저 화면은 '최신 200건 고정'(페이지네이션 없음)이라 한 번에 받는 최대치가 200.
  const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 200 ? limitRaw : 200;
  const channel = url.searchParams.get('channel') === 'guild' ? 'guild' : 'all';
  const serverId = await getActiveServerId();

  // 경량 모드(2026-07-21) — 닫힌 미니바의 15초 상시 폴링용. 차단목록·닉네임·(전체 채널이면)
  // 길드 조회를 생략해 폴링당 DB 왕복을 최소화(세션당 하루 수천 회 × 전 세션 누적 절감).
  // 차단 필터·채널 토픽은 클라이언트가 초기/전체 조회에서 받은 상태를 유지한다.
  // 증분 폴링(2026-08-06, 동접 1천 대비) — 클라가 마지막으로 본 항목 id를 after로 보내면
  // 그 이후 항목만 돌려준다(평시 0~3건, ~1-2KB). after 항목이 목록에 없으면(오래 자리 비움·
  // 정리됨) 전체를 돌려주고 mode='full'로 알린다 — 클라는 델타면 append, full이면 치환.
  const after = url.searchParams.get('after');
  const slice = (msgs: { id: string }[]) => {
    if (!after) return { mode: 'full' as const, messages: msgs };
    const i = msgs.findIndex((m) => m.id === after);
    if (i < 0) return { mode: 'full' as const, messages: msgs };
    return { mode: 'delta' as const, messages: msgs.slice(i + 1) };
  };

  // 응답 정규화(감사 C 오버패칭) — 행마다 발신자 메타 10필드를 인라인하면 200건에서
  // 85~90%가 중복이다(활성 발언자 10~20명). users(발신자별 1회) + messages(참조)로
  // 분리해 전송 −50~60%. 클라 조립은 fetchRecent 단일 지점(ChatDock)이 담당.
  // 시스템 라인(sys/sysGuild)은 유저 필드가 원래 빈 값이라 users에 싣지 않는다.
  const normalize = (msgs: ChatMessageDto[]) => {
    const users: Record<string, ChatUserMeta> = {};
    const slim = msgs.map((m) => {
      const {
        nickname, publicCode, avatar, faceThumb, faceBox, guildName, guildEmblemUrl,
        executorZone, executorZoneRegion, repTitle, isMeleeChampion,
        ...rest
      } = m;
      if (m.userId && !m.sys && !m.sysGuild && !users[m.userId]) {
        users[m.userId] = {
          nickname, publicCode, avatar, faceThumb, faceBox, guildName, guildEmblemUrl,
          executorZone, executorZoneRegion, repTitle, isMeleeChampion,
        };
      }
      return rest;
    });
    return { users, messages: slim };
  };

  // 폴링(열림 포함)은 전부 lite — 차단목록·닉네임·토픽은 열기/탭 전환의 전체 조회가 담당.
  // 월드 채널 lite + 캐시 히트 = DB 0쿼리(길드는 소속 검증 1쿼리만 — 보안상 생략 불가).
  if (url.searchParams.get('lite') === '1') {
    const guild = channel === 'guild' ? await getMyGuildChannel(userId, serverId) : null;
    const guildId = channel === 'guild' && guild ? BigInt(guild.guildId) : null;
    const [full, latestIds] = await Promise.all([
      channel === 'guild' && !guild ? Promise.resolve([]) : getRecentChat(serverId, limit, guildId),
      latestChannelIds(userId, serverId, url.searchParams.get('gid')),
    ]);
    // 활성 서버에 캐릭터가 없으면 그 서버 채팅을 볼 자격이 없다(쿠키 위조 방어).
    if (!latestIds.hasChar) {
      return NextResponse.json({ mode: 'full', messages: [], users: {}, latestIds: EMPTY_LATEST });
    }
    const { mode, messages } = slice(full);
    // serverId — 클라가 노티점 '본 위치'를 서버별로 저장한다(11-16 검수 C8). lite가 첫 응답일 수 있어 여기에도 싣는다.
    return NextResponse.json({ mode, ...normalize(messages as ChatMessageDto[]), latestIds, serverId });
  }

  const [blocked, [meChar], guild] = await Promise.all([
    getChatBlocks(userId, serverId),
    // 내 표시 정보 — 닉과 함께 publicCode도(멘션 '나 지목' 판정을 닉 문자열이 아니라 불변 코드로
    // 하기 위해, 2026-08-07 이름 감사 H2). 닉으로 비교하면 내가 남이 쓰던 닉을 물려받았을 때
    // 그 사람을 부른 과거 멘션이 전부 '나를 부른 것'으로 강조된다.
    db
      .select({ nickname: characters.nickname, publicCode: profiles.publicCode })
      .from(characters)
      .innerJoin(profiles, eq(profiles.id, characters.userId))
      .where(and(eq(characters.userId, userId), eq(characters.serverId, serverId)))
      .limit(1),
    getMyGuildChannel(userId, serverId),
  ]);

  const guildId = channel === 'guild' && guild ? BigInt(guild.guildId) : null;
  // 길드 탭인데 미가입 → 메시지 없이 가입 안내만(UI가 처리).
  // latestIds를 전체 조회에도 동봉(2026-08-07) — lite 폴링(60초)만 실으면 새로고침 직후
  // 첫 폴링까지 노티점 판정 자체가 불가능한 공백이 생긴다. 길드 id는 여기서 이미 해소됨.
  const [full, latestIds] = await Promise.all([
    channel === 'guild' && !guild ? Promise.resolve([]) : getRecentChat(serverId, limit, guildId),
    latestChannelIds(userId, serverId, guild ? guild.guildId : null),
  ]);
  // 전체 조회는 이미 내 캐릭터를 읽는다 — 없으면 그 서버 사람이 아니므로 토픽도 내주지 않는다.
  if (!meChar) {
    return NextResponse.json({ mode: 'full', messages: [], users: {}, latestIds: EMPTY_LATEST });
  }
  const { mode, messages } = slice(full);

  return NextResponse.json({
    channel: chatTopic(serverId, guildId),
    // 월드 채널 실시간 토픽(HMAC 포함) — **요청한 탭과 무관하게 항상 월드 것**. 위 channel은 길드 탭을
    // 요청하면 길드 토픽이 되므로, 패널 열림 중의 월드 구독은 이 값을 쓴다(클라 조립 금지).
    worldChannel: chatTopic(serverId),
    // 미니바 준실시간 토픽(HMAC 포함, 2026-09-21 ⑱) — 클라가 조립하지 않고 이 값을 쓴다.
    miniChannel: chatMiniTopic(serverId),
    // 활성 서버를 명시로 내려준다 — 클라가 토픽 문자열에서 파싱하던 것을 없앴다(토픽에 HMAC이
    // 붙어 형식이 바뀌면 조용히 NaN이 된다, 2026-09-21 ⑱).
    serverId,
    // 길드 실시간 토픽(HMAC 토큰 포함) — 소속 검증된 응답으로만 전달(비길드원 도청 차단).
    guildChannel: guild ? chatTopic(serverId, BigInt(guild.guildId)) : null,
    // 내 귓속말 수신 토픽(HMAC 토큰 포함) — 같은 원칙(세션 검증된 응답으로만 전달). threads
    // 응답의 topic과 같은 값이다. 클라가 도크를 열지 않아도(=threads를 부르기 전에도) 수신
    // 토픽을 구독해 노티점을 실시간으로 켤 수 있도록, 마운트 시 도는 이 전체 조회에 동봉한다.
    whisperChannel: whisperTopic(serverId, userId),
    me: userId,
    meNickname: meChar?.nickname ?? null,
    mePublicCode: meChar?.publicCode ?? null,
    guild: guild ? { id: guild.guildId, name: guild.guildName } : null,
    mode,
    ...normalize(messages as ChatMessageDto[]),
    blocked,
    latestIds,
  });
}
