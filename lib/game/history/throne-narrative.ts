import 'server-only';

import Anthropic from '@anthropic-ai/sdk';
import { NO_THINKING } from '@/lib/ai/thinking';

import type { Piece, PieceText } from './throne-pieces';

/**
 * 왕좌의 계보 이야기꾼(2026-12-21) — 글 조각마다 사실표만 보고 역사서 문체로 쓴다. 결과는 곧바로 나가지 않는다:
 * 동기화가 제안으로 쌓고 운영자가 어드민에서 적용해야 위키에 실린다(연대기 시대 요약과 같은 방식).
 *
 * 문체는 확정 시안(2026-12-21)을 따른다 — 장면이 이어지는 이야기책·역사서, 쉬운 말, 기록에 없는 생각·감정은 지어내지 않는다.
 * 결과를 코드가 검사한다(숫자는 사실표의 것만, 표식은 허용된 것만, 금지 낱말·줄표·이모지, 날짜 순서, 길이).
 */
const MODEL_ID = 'claude-sonnet-5-5';
let _client: Anthropic | null = null;
function client(): Anthropic {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY missing');
  return (_client ??= new Anthropic({ apiKey: key, timeout: 40_000, maxRetries: 1 }));
}

const SYSTEM = `너는 한 게임 대륙의 '왕좌의 계보'라는 역사책을 쓰는 사관이다. 대륙에는 여섯 개의 왕좌(전투력, 최고 강화, 합산 강화, 레이드 처치, 대난투, 무한의 탑)가 있고, 왕좌의 주인은 그 분야에서 가장 앞선 한 사람이다. 너는 이 책의 한 부분을 쓴다.

문체:
- 소설 같은 이야기책이자 역사서. 장면이 이어지며 흐르게 쓰고, 짧은 문장으로 끊어 읽는 맛을 살린다. 설명문·안내문처럼 쓰지 않는다.
- 쉬운 말만. 치세·재위·즉위·열전·각축·선대·별권·이레·개국·패권·군림 같은 어려운 한자어를 쓰지 않는다.
- 기록에 없는 생각·감정·대사·의도를 지어내지 않는다(실제 사람들이다). 분하다·다짐했다·기뻐했다 금지. 이야기의 맛은 날짜·때(새벽·오전·오후·저녁)·순서·걸린 시간으로만 낸다.
- 뒷날 돌아보는 사관의 목소리는 조금 써도 된다(예: "그때는 아무도 몰랐다. 이 자리가 그 뒤로 한 번도 주인을 바꾸지 않으리라는 것을."). 단 사실표로 확인되는 것만.
- 문장 예시(이 결을 따를 것): "9월 24일은 오래 기억될 날이다. 새벽에는 전투력의 왕좌가, 오전에는 최고 강화와 합산 강화의 왕좌가, 오후에는 레이드 처치의 왕좌가 차례로 지인에게 넘어갔다."

규칙:
- [사실]에 있는 것만 쓴다. 숫자(날짜·날수·시간·분·횟수·사람 수)는 [사실]에 있는 것만 그대로 쓴다. 새 숫자를 만들지 않는다.
- 오늘까지의 날수는 숫자로 쓰지 말고 [사실]에 적힌 표식({N|combat} 같은 것)을 그대로 쓴다. 화면이 'N일째'로 바꿔 넣는다. 예: "오늘로 {N|melee}다." "9월 17일부터 {N|melee}, 이 자리는 주인을 바꾸지 않았다."
- 1위·2위·순위·등수·1등이라는 말을 쓰지 않는다. '왕좌', '주인', '자리'로 쓴다.
- 줄표(—, –), 이모지, 느낌표를 쓰지 않는다. '인생강화'라는 말을 쓰지 않는다.
- 사람 이름은 [사실]의 철자 그대로. 조사는 이름의 받침에 맞게 붙인다.
- 사람을 그·그녀·그는·그의로 가리키지 않는다(성별을 모른다). 다시 가리킬 때도 이름을 쓴다.
- 표식 뒤에 '째'·'일'을 붙이지 않는다. 표식이 곧 'N일째'다. 표식은 '오늘로 {N|tower}다', '9월 17일부터 {N|melee}' 처럼만 쓴다.
- '가장 오래', '처음 있는 일' 같은 비교·최상급은 [사실]에 그렇게 적혀 있을 때만 쓴다.
- [사실]에 없는 일(주인이 비었다, 누가 누구에게서 빼앗았다 등)을 추측해 쓰지 않는다. 짧은 교체는 [사실]에 적힌 횟수와 이름만 쓴다.
- 날짜는 일어난 순서대로 쓴다.

출력은 JSON 하나만: {"title": string, "paras": string[]}
- title: 시대 조각일 때만 그 시대의 이름(4~10자, 예: "두 사람의 다툼", "지인의 시대"). 다른 조각이면 빈 문자열.
- paras: 문단 배열. 조각마다 정해진 문단 수와 길이를 지킨다.`;

const SHAPE: Record<Piece['kind'], { paras: [number, number]; chars: [number, number]; brief: string }> = {
  era: { paras: [2, 2], chars: [90, 230], brief: '한 시대를 여는 두 문단. 첫 문단은 시대가 어떻게 시작됐는지, 둘째 문단은 그 시대에 있었던 굵직한 일. 진행 중인 시대면 둘째 문단을 지금의 모습으로 맺는다.' },
  king: { paras: [3, 3], chars: [60, 200], brief: '지금의 왕이 걸어온 길을 세 문단으로. 처음 이름이 나온 날, 다시 일어선 날, 지금의 모습 순서. 사관의 돌아보는 한 문장을 넣어도 좋다.' },
  throne: { paras: [2, 3], chars: [50, 200], brief: '이 왕좌 하나의 이야기. 처음 앉은 사람부터 지금의 주인까지 시간순으로. 짧게 스쳐 간 주인은 묶어서 한두 문장으로.' },
  former: { paras: [3, 3], chars: [60, 200], brief: '지금은 왕좌에 없지만 먼저 앉았던 사람의 이야기 세 문단. 처음 오른 날, 가장 오래 지킨 자리, 자리를 내준 날 순서. 마지막에 합친 날수를 담는다.' },
  ending: { paras: [3, 3], chars: [40, 160], brief: '책을 닫는 맺음 세 문단. 기록의 첫날 이전은 알 수 없다는 여운, 그동안 이름을 올린 사람들(가장 짧게 머문 주인과 지금도 남아 있는 주인), 다음 쪽은 누군가 왕좌를 빼앗는 날 쓰일 것이라는 맺음.' },
};

const PRONOUN = /(^|[\s,.])(그는|그의|그가|그를|그에게|그녀)/;
const FORBIDDEN = /1위|2위|3위|순위|등수|1등|치세|재위|즉위|열전|각축|선대|별권|이레|개국|패권|군림|인생강화|[—–!]|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

/** 검사 — 통과면 null, 아니면 이유. */
export function validatePiece(t: PieceText, p: Piece): string | null {
  const shape = SHAPE[p.kind];
  if (p.kind === 'era' && (!t.title || t.title.length < 2 || t.title.length > 12)) return 'title';
  if (t.paras.length < shape.paras[0] || t.paras.length > shape.paras[1]) return `paras ${t.paras.length}`;
  const all = [t.title ?? '', ...t.paras].join('\n');
  if (FORBIDDEN.test(all)) return 'forbidden';
  if (PRONOUN.test(all)) return 'pronoun';
  for (const para of t.paras) {
    const len = para.replace(/\{N\|[a-z]+\}/g, '00일째').length;
    if (len < shape.chars[0] * 0.6 || len > shape.chars[1] * 1.3) return `length ${len}`;
  }
  for (const m of all.matchAll(/\{[^}]*\}/g)) if (!p.markers.includes(m[0])) return `marker ${m[0]}`;
  // 이름 속 숫자(예: 대장장이0cwp)는 숫자 검사에서 뺀다.
  let plain = all.replace(/\{N\|[a-z]+\}/g, ' ');
  for (const n of [...p.names].sort((a, b) => b.length - a.length)) plain = plain.split(n).join(' ');
  const allowed = new Set(p.numbers);
  for (const m of plain.matchAll(/\d+/g)) if (!allowed.has(Number(m[0]))) return `number ${m[0]}`;
  let prev = 0;
  // 인물 이야기(지금의 왕·먼저 앉았던 사람)는 여러 왕좌를 오가며 끝난 날을 되짚는 게 자연스러워 순서 검사를 하지 않는다.
  if (p.kind !== 'king' && p.kind !== 'former')
  for (const para of t.paras)
    for (const m of para.replace(/\{N\|[a-z]+\}/g, ' ').matchAll(/(\d{1,2})월\s?(\d{1,2})일/g)) {
      const k = Number(m[1]) * 100 + Number(m[2]);
      if (k < prev) return `date order ${m[0]}`;
      prev = k;
    }
  return null;
}

const REASON_KO: [string, string][] = [
  ['pronoun', '사람을 그·그녀로 가리켰다. 이름으로 다시 쓸 것'],
  ['title', '시대 이름(title)이 없거나 길이가 맞지 않는다(4~10자)'],
  ['paras', '문단 수가 정해진 것과 다르다'],
  ['forbidden', '금지 표현(등수·어려운 한자어·줄표·느낌표·이모지)을 썼다'],
  ['length', '문단 길이가 맞지 않는다'],
  ['marker', '사실에 없는 표식을 썼다. 표식은 [사실]에 적힌 것만'],
  ['number', '[사실]에 없는 숫자를 썼다. 오늘까지의 날수는 숫자 대신 표식으로'],
  ['date order', '날짜가 앞뒤로 거꾸로 나왔다. 일어난 순서대로'],
];

function parse(raw: string): PieceText | null {
  const body = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!body) return null;
  try {
    const j = JSON.parse(body) as { title?: unknown; paras?: unknown };
    if (!Array.isArray(j.paras)) return null;
    const paras = j.paras
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.replace(/\s*\n\s*/g, ' ').replace(/(\{N\|[a-z]+\})(?:일째|째)/g, '$1').trim())
      .filter(Boolean);
    const title = typeof j.title === 'string' ? j.title.trim() : '';
    return { ...(title ? { title } : {}), paras };
  } catch {
    return null;
  }
}

/** 조각 하나를 쓴다. 검사에 두 번 걸리면 null(기본 문장이 남는다). */
export async function narratePiece(p: Piece): Promise<PieceText | null> {
  let feedback = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const shape = SHAPE[p.kind];
    const user =
      `[쓸 부분]\n${shape.brief}\n문단 ${shape.paras[0] === shape.paras[1] ? shape.paras[0] : `${shape.paras[0]}~${shape.paras[1]}`}개, 문단마다 ${shape.chars[0]}~${shape.chars[1]}자.\n\n` +
      `[사실 — 이것만 근거로]\n${p.lines.join('\n')}\n\n` +
      (p.markers.length ? `[쓸 수 있는 날수 표식]\n${p.markers.join(' ')}\n\n` : '') +
      (feedback ? `[직전 초안의 문제 — 고쳐서 다시 쓸 것]\n${feedback}\n\n` : '') +
      'JSON으로만 답하라.';
    const res = await client().messages.create({
      model: MODEL_ID,
      max_tokens: 1400,
      thinking: NO_THINKING,
      system: SYSTEM,
      messages: [{ role: 'user', content: user }],
    });
    const raw = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
    const t = parse(raw);
    if (!t) {
      console.warn('[history.throne] 응답 파싱 실패', p.key, raw.slice(0, 80));
      return null;
    }
    if (p.kind !== 'era') delete t.title;
    const bad = validatePiece(t, p);
    if (!bad) return t;
    console.warn('[history.throne] 검사 실패', p.key, bad, process.env.THRONE_DEBUG ? JSON.stringify(t) : '');
    feedback = REASON_KO.find(([k]) => bad.startsWith(k))?.[1] ?? bad;
  }
  return null;
}
