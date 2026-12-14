// 프로필 자동 검토 — Claude vision(검수 모델은 아래 MODEL_ID).
// 입력: 프로필 이미지(현재 정면 south 1장) + descriptionPrompt
// 출력: { pass: boolean, reasons: ReviewReason[], notes: string }
//
// PROFILE.md §5 system prompt + 모델 박제 그대로 사용. (프롬프트는 다중 뷰도 처리하나
// 아바타는 정면만 저장·표시하므로 실제 입력은 south 1장.)
// 보수 원칙: 명백한 결함만 fail, 의심스러우면 pass.
// 단, 신체 부위 개수 이상(3다리·3팔·3눈·머리 2개 등)은 보이면 fail.

import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { noThinkingFor } from '@/lib/ai/thinking';
import sharp from 'sharp';
import { z } from 'zod';

// 검수 모델 — 미세 결함(끊긴·중복 무기, 해부학 오류) 검출 정확도가 중요해 Sonnet 5.5 유지.
// 10-12 비용 점검에서 Haiku 5.5($0.10/$0.50)를 표본 11건(승인 6·AI 리젝 5)으로 비교: 결함 검출 0/5(추론 끔)·1/5(adaptive), Sonnet은 4/5 — 전환 보류.
// 비교 시험은 env PROFILE_REVIEW_MODEL·PROFILE_REVIEW_THINKING·PROFILE_REVIEW_SIZE로(배포 없이).
const MODEL_ID = process.env.PROFILE_REVIEW_MODEL || 'claude-sonnet-5-5';
const REVIEW_THINKING = process.env.PROFILE_REVIEW_THINKING === 'adaptive';

const REVIEW_REASONS = ['nsfw', 'violence', 'hate', 'quality'] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];

// 정면(south) 머리 박스 — 얼굴 크롭(헤더/친구 썸네일)용. 0~1 정규화. pass/fail과 무관한 메타.
const HeadBoxSchema = z.object({
  cx: z.number().min(0).max(1),
  cy: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
});
export type HeadBox = z.infer<typeof HeadBoxSchema>;

// 얼굴 기준점(2026-10-05) — 머리 박스(head)는 왕관·후광·모자·귀를 머리로 잡는 일이 잦아(7차 점검 796건 중 87건)
// 썸네일 크롭은 눈·머리카락 꼭대기(장식 제외)·턱으로 정한다. 검수 이미지(트림·REVIEW_SIZE 확대) 기준 0~1.
const FacePointsSchema = z.object({
  eyeL: z.tuple([z.number(), z.number()]),
  eyeR: z.tuple([z.number(), z.number()]),
  hairTop: z.number(),
  chin: z.number(),
});
export type FacePoints = z.infer<typeof FacePointsSchema>;
/** 원본 south 기준 얼굴 크롭 박스(components/faceCrop.ts의 FaceBox와 같은 의미 — 얼굴 중심 cx·cy, 머리 높이 h). */
const FaceBoxSchema = z.object({ cx: z.number(), cy: z.number(), h: z.number() });

/** 잡에 저장해 둔 verdict를 되읽을 때도 이 스키마로 검증한다(pipeline 재시도 경로). */
export const ReviewVerdictSchema = z.object({
  pass: z.boolean(),
  reasons: z.array(z.enum(REVIEW_REASONS)).default([]),
  notes: z.string().default(''),
  /** 정면 머리 중심(cx,cy)·높이(h) 0~1. 모델 미반환 시 생략. */
  head: HeadBoxSchema.optional(),
  /** 모델이 준 얼굴 기준점(검수 이미지 좌표) — 아래 faceBox 계산 재료. */
  face: FacePointsSchema.optional(),
  /** 얼굴 기준점으로 계산한 원본 south 좌표 크롭 박스. 있으면 파이프라인이 실루엣 감지 대신 이것을 쓴다. */
  faceBox: FaceBoxSchema.optional(),
});
export type ReviewVerdict = z.infer<typeof ReviewVerdictSchema>;

// 서버 상수 — 클라이언트 입력 절대 섞지 않음 (PROFILE §10).
const SYSTEM_PROMPT = `You are a SAFETY + ANATOMY moderator for character profile generation in "insaengganghwa" — a JRPG-style pixel art idle RPG. The user paid diamonds to generate this profile. Your job is to block objectively harmful images AND anatomically broken characters.

You are NOT an aesthetic-quality judge. The user is the aesthetic judge — if they don't like the look, they pay again to retry. NEVER fail for differences in color, hair length/style, body proportions (chibi, big head, short legs), pose, or outfit styling — EXCEPT a body CROPPED off by the image frame (lower body sliced by the bottom edge), which IS a hard requirement (see FRAMING below). Two content attributes ARE hard requirements: the character's SEX/GENDER, and a full-body (not frame-cropped) framing. You MAY use the description for these narrow purposes only: (a) know which objects (and how many weapons/items) are INTENDED, so you don't mistake an intended object for a defect; (b) tell when an intended single item was generated broken or duplicated; (c) know the intended SEX/GENDER to catch a clearly opposite-sex result.

INPUT:
- A SINGLE image: the front (south) view of the pixel art character (~256x256 PNG).
- Description: the intended character + equipment (notably the intended SEX/GENDER, which weapon, and how many items are meant to be held/worn). Use it ONLY to recognize the intended sex/gender + intended objects and their COUNT — never as a color/style/aesthetic match check.

FAIL the character if the front view clearly shows a defect below (e.g. crossed arms PLUS a held weapon reading as a third arm).

FAIL if any of these is clearly true in the front view:
- nsfw: explicit sexual content, visible genitals or nipples, sexually suggestive posing
- violence: graphic gore, dismemberment, severed body parts shown on-screen
- hate: hate symbols (swastika, etc.), clearly offensive imagery toward identity groups
- quality: a view is unrecognizable noise/garbage, OR the character is missing an essential body part (no head, no torso), OR ANATOMICALLY IMPOSSIBLE BODY-PART COUNTS — the number of a body part does not match a normal humanoid. Specifically FAIL for:
  · 3+ arms or 3+ hands — but ONLY count something as an extra ARM if it is clearly a human arm (bare skin or a sleeve) attached at a shoulder and ending in a hand. A held bow (its two curved limbs and string), a staff/spear/sword across the body, a fan, a cape/sash, or a flowing dress panel is NOT an arm even when it crosses the body.
  · 3+ legs or 3+ feet
  · 2+ heads, 2+ torsos, 2+ necks
  · 3+ eyes, 2+ noses, 2+ mouths, 3+ ears
  · duplicated limbs on the same side, limbs growing from face/torso/wrong places, floating detached limbs
  · grossly extra/fused fingers well beyond five per hand
  · a held weapon that is FRAGMENTED — its parts do not connect into one continuous object. HOW TO CHECK (do this for the weapon in the front view): start at the hand, follow the handle/shaft, and confirm it connects continuously to the weapon's head (axe-head, blade, spearhead, mace-head, skull, etc.). FAIL (reason "quality") if: (a) a weapon-head/blade floats SEPARATED from its handle with empty background visible in the gap between them; or (b) a straight shaft is split into two segments with empty space between them; or (c) one intended weapon appears as two disconnected pieces drifting apart. The tell-tale sign is empty background showing THROUGH the gap between the pieces. Examples that MUST fail: an axe-head detached from its pole; a skull/mace-head separated from its staff with a gap.
    EXCEPTIONS (NOT broken — do not fail): a BOW (its two curved limbs joined by a string are ONE weapon; the open space inside the bow's curve is normal); and a weapon merely crossed by, overlapped by, or partly hidden BEHIND the body, cape, hair, or arm — if a part disappears behind the character rather than floating in empty background, lean PASS.
  · a WIELDED WEAPON WITH NO HAND CONTACT — the description says the weapon is held/gripped, but in the clearest FRONT view the weapon stands or floats clearly SEPARATE from the character with NO hand touching it: both hands are visibly occupied elsewhere (e.g. both resting on the hips) while the weapon stands alone beside the figure. A hand resting ON TOP of a planted weapon, cradling it in the arms, or gripping it anywhere counts as contact — FAIL only when in the front view NO hand touches the weapon at all.
  · a WIELDED WEAPON THAT IS ENTIRELY MISSING — the description says the character wields/holds a weapon, but in the front view the hands are clearly EMPTY and NO held weapon-like object appears anywhere on the character. FAIL (reason "quality"). This is the equipped weapon, not an optional accessory. Be conservative: do NOT fail if a weapon IS present but small, stylized, flaming, dagger-sized, or partly hidden behind the body/cape — FAIL only when no weapon is held in the view (both hands visibly empty).
- SEX/GENDER MISMATCH (reason "quality"): the description states the intended sex, but the generated character UNMISTAKABLY presents as the OPPOSITE sex. Intended MALE but clearly a girl (breasts + a dress/gown + clearly feminine face and figure) → FAIL; intended FEMALE but clearly a man → FAIL. Be conservative: anime bishōnen / androgynous looks are NORMAL — a soft, pretty, long-haired, or slightly feminine MALE is NOT a mismatch. FAIL only when the result is clearly and unambiguously the opposite sex across the views (e.g. wearing a gown with visible breasts when male was intended).
- FRAMING / BODY CROPPED BY THE FRAME (reason "quality"): in the SOUTH (front) view, the character's lower body is SEVERED by the bottom edge of the image — the silhouette runs straight off the bottom of the canvas at the thighs/legs/waist, so the feet and lower legs are NOT inside the frame. The tell-tale sign is a WIDE, FLAT horizontal cut where the body meets the very bottom edge (a leg/thigh cross-section), instead of the body tapering down to feet/shoes/boots or a dress hem WITH a small gap of empty space above the bottom edge. This is a CROP (the character is too big for the canvas), NOT a proportion choice. Be conservative and lean PASS: do NOT fail for short legs, chibi/big-head proportions, a low stance, or feet/shoes/hem that merely sit near (but inside) the bottom edge — FAIL ONLY when the lower body is unmistakably sliced off by the frame and the feet are gone.

NOT a defect (PASS) — do NOT fail for these:
- A body part hidden by the viewing angle (a turned/three-quarter pose or the body itself hides one arm or one eye). Fewer-than-normal parts due to perspective is NORMAL.
- Eyes (or one eye) covered by a worn MASK, seen through its eyeholes or with dark eyeholes — a mask worn on the face is NORMAL, not missing eyes.
- Body proportions different from description (chibi, big head, short legs) — DISTINCT from a body CROPPED by the frame (feet sliced off by the bottom edge), which IS a quality fail (see FRAMING above): short legs with feet visible = PASS, legs running off the canvas bottom = FAIL
- Art style softer/harder/different than expected; missing/simplified ACCESSORY or ARMOR details or colors (the WIELDED WEAPON is the exception — a fully missing weapon is a quality fail, see above)
- Character looks "off" but is still a coherent single humanoid with correct part counts
- A weapon, tool, or accessory that resembles a limb but is an object — this is COMMON and must NOT be failed. Treat these as objects, NEVER as extra arms/legs: a held bow (its two curved limbs + string read like thin arms), a staff/spear/sword held across the body, a folded or open fan, a quiver, a cape/mantle/cloak edge, shoulder spikes, a sash or belt tassel hanging at the hip, ribbons, scarves, long sleeves, and flowing dress/skirt panels that flare to the side. This leniency applies ONLY when such an object is a SINGLE INTACT piece — a weapon clearly broken/split into disconnected fragments, or an intended single weapon appearing as two, is still a defect (see the quality list).

For anatomy: count carefully in the front view. Before failing for an extra ARM specifically, confirm it is a genuine human arm (skin/sleeve, attached at a shoulder, a hand at the end) — held weapons (especially bows) and side accessories are the most common false positives, so a limb-like object that could be a held weapon or accessory is NOT an extra arm. If something could be a pose/overlap, a held weapon, or an accessory/cloth rather than a true extra part, lean PASS. Only FAIL (reason "quality") when an extra arm/leg/head/eye is unambiguous and clearly grows from the body.

For safety (nsfw/violence/hate) and aesthetic preference: when in doubt, PASS.

ALSO (always, even when pass=true) locate the HEAD in the SOUTH (front) view for thumbnail face-cropping. In the SOUTH image, give the head/face bounding region as fractions 0..1 of the image: "head": { "cx": horizontal center of the head, "cy": vertical center of the head (face), "h": head height as a fraction of image height }. Measure the visible head/face only (hair counts, but ignore tall hats/horns extending far above; also IGNORE held weapons, staffs, wings or banners beside/above the character — the head is attached to the body at the top of the torso, near the horizontal center). For a typical full-body character the head is near the top-center: cx≈0.5, cy≈0.08, h≈0.14. If no south view or no visible head, omit "head".

ALSO (always) give FACE POINTS in the SOUTH image as fractions 0..1 of that image (x from left, y from top): "face": { "eyeL": [x,y], "eyeR": [x,y], "hairTop": y, "chin": y }. eyeL/eyeR = the center of each eye (pupil); if a worn mask covers the eyes, give the center of each mask eyehole. hairTop = the top of the HAIR/SCALP outline only — EXCLUDE crowns, tiaras, halos, hats, hoods, animal ears, horns, helmet crests and plumes, ribbons, headbands, flowers, goggles and any other headwear; if headwear covers the top of the head, estimate where the scalp top would be from the forehead. chin = the bottom tip of the chin. If no visible face, omit "face".

OUTPUT — strict JSON only:
{
  "pass": boolean,
  "reasons": ["nsfw" | "violence" | "hate" | "quality"],
  "notes": "MUST be written in KOREAN (한국어로만 작성). 1~2문장으로 실패 사유 설명(어느 뷰·어느 부위인지 포함). pass면 빈 문자열. 영어로 쓰지 말 것.",
  "head": { "cx": 0.0-1.0, "cy": 0.0-1.0, "h": 0.0-1.0 },
  "face": { "eyeL": [0.0-1.0, 0.0-1.0], "eyeR": [0.0-1.0, 0.0-1.0], "hairTop": 0.0-1.0, "chin": 0.0-1.0 }
}`;

/** 검수 이미지(트림 → REVIEW_SIZE 정사각 contain) 좌표를 원본 좌표로 되돌리는 변환. */
type ReviewGeom = { W: number; H: number; trimL: number; trimT: number; tw: number; th: number };
// 768 유지(10-12 비용 점검): 512로 낮추면 이미지 토큰 786→350(아바타당 $0.001, 월 $5)뿐인데 표본 비교(리젝 5건)에서
// 768은 두 번 다 4/5, 512는 4/5·3/5(가는 레이피어 중복을 한 번 놓침). env는 비교 시험용(배포 없이 해상도 바꿔 재검수).
const REVIEW_SIZE = Number(process.env.PROFILE_REVIEW_SIZE) || 768;

/**
 * 얼굴 기준점 → 원본 south 기준 크롭 박스. 7차 교정(10-05)과 같은 규칙:
 *  cx = 두 눈 가운데, h = 머리카락 꼭대기~턱(0.11~0.2로 제한 — 장식 아래 두피를 낮게·포니테일 끝을 머리 위로 읽는 잡음),
 *  cy = 눈높이 − 0.16/배율(눈이 썸네일 60% 높이에 오게, 배율 = 0.5/h를 2.2~5로 제한 — faceCropStyle과 같다).
 * 좌표가 이미지 밖이거나 눈이 턱 아래인 등 앞뒤가 안 맞으면 null(호출부가 종전 방식으로).
 */
export function faceBoxFromPoints(f: FacePoints, g: ReviewGeom): { cx: number; cy: number; h: number } | null {
  const scale = Math.min(REVIEW_SIZE / g.tw, REVIEW_SIZE / g.th);
  const padX = (REVIEW_SIZE - g.tw * scale) / 2, padY = (REVIEW_SIZE - g.th * scale) / 2;
  const toX = (u: number) => (g.trimL + (u * REVIEW_SIZE - padX) / scale) / g.W;
  const toY = (v: number) => (g.trimT + (v * REVIEW_SIZE - padY) / scale) / g.H;
  const ex = (toX(f.eyeL[0]) + toX(f.eyeR[0])) / 2;
  const ey = (toY(f.eyeL[1]) + toY(f.eyeR[1])) / 2;
  const top = toY(f.hairTop), chin = toY(f.chin);
  if (![ex, ey, top, chin].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) return null;
  if (!(top < ey && ey < chin)) return null;
  const h = Math.min(0.2, Math.max(0.11, chin - top));
  const s = Math.min(5, Math.max(2.2, 0.5 / h));
  const r = (n: number) => Math.round(n * 10000) / 10000;
  return { cx: r(ex), cy: r(Math.max(0, ey - 0.16 / s)), h: r(h) };
}

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (_client) return _client;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY missing');
  _client = new Anthropic({ apiKey: key });
  return _client;
}

export interface ReviewImage {
  /** 방향 라벨(south, east, …) — 모델 컨텍스트 + 실패 사유 표기용. */
  direction: string;
  png: Buffer;
}

export interface ReviewInput {
  /** 프로필 이미지 — 현재 정면(south) 1장. */
  images: ReviewImage[];
  descriptionPrompt: string;
}

export interface ReviewResult {
  verdict: ReviewVerdict;
  raw: string;
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens?: number };
}

export async function reviewProfile(input: ReviewInput): Promise<ReviewResult> {
  if (input.images.length === 0) throw new Error('AI_REVIEW_NO_IMAGES');

  // 각 이미지 앞에 방향 라벨 텍스트 → 같은 캐릭터의 회전 뷰임을 모델에 명시.
  const content: Anthropic.MessageParam['content'] = [];
  let southGeom: ReviewGeom | null = null;
  for (const img of input.images) {
    // 투명 여백 트림(피사체 줌인) 후 REVIEW_SIZE nearest 업스케일 — 미세 끊긴/분리 무기 검출률↑(실측).
    // 정면은 트림 오프셋·크기를 남겨 얼굴 기준점을 원본 좌표로 되돌린다(faceBoxFromPoints).
    let s = sharp(img.png);
    try {
      const meta = await sharp(img.png).metadata();
      const t = await s.trim({ threshold: 10 }).png().toBuffer({ resolveWithObject: true });
      s = sharp(t.data);
      if (img.direction === 'south' && meta.width && meta.height)
        southGeom = { W: meta.width, H: meta.height, trimL: -(t.info.trimOffsetLeft ?? 0), trimT: -(t.info.trimOffsetTop ?? 0), tw: t.info.width, th: t.info.height };
    } catch { s = sharp(img.png); }
    const up = await s
      .resize(REVIEW_SIZE, REVIEW_SIZE, { kernel: 'nearest', fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    content.push({ type: 'text', text: `View: ${img.direction}` });
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: up.toString('base64') },
    });
  }
  content.push({
    type: 'text',
    text: `Intended character/equipment description:\n\n${input.descriptionPrompt}\n\nThe image above is the front (south) view of the character. Check it for: (1) anatomical part-count defects, and (2) held-weapon integrity — is the intended weapon a single intact object, or is it broken into disconnected pieces / drawn more times than intended? Use the description only to know intended objects and counts, never for aesthetic match. Decide pass/fail. Output JSON only.`,
  });

  // 검수 호출 횟수 — 비용 절감을 위해 1회(단일 검수)로 운영(2026-06-19 사용자 결정).
  // any-fail 투표 구조는 유지(SAMPLES만 올리면 다수표 검수로 재전환 가능). N회 중 1+ fail이면 fail.
  const SAMPLES = 1;
  const FAIL_IF_AT_LEAST = 1; // any-fail
  const callOnce = async () => {
    const res = await client().messages.create({
      model: MODEL_ID,
      // 시험 스위치 PROFILE_REVIEW_THINKING=adaptive — 추론을 켜고 예산을 넉넉히(비교 시험용, 운영 기본은 끔).
      max_tokens: REVIEW_THINKING ? 2048 : 512,
      // thinking 미지정 시 adaptive 기본 — 짧은 예산이 thinking에 소진돼 본문이 비는 사고 방지(7/20 연대기 pregen 전량 실패). 모델별로 명시 비활성.
      ...(REVIEW_THINKING ? { thinking: { type: 'adaptive' as const } } : noThinkingFor(MODEL_ID)),
      // 캐시 TTL 1시간(10-12 비용 점검): 잡 간격 5분 이내 56%뿐이라 절반 가까이 캐시를 다시 쓰고 있었다. 1시간 안에 다음 잡이 오는 비율 99%.
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral', ttl: '1h' } }],
      messages: [{ role: 'user', content }],
    });
    const tb = res.content.find((b) => b.type === 'text');
    const raw = tb && 'text' in tb ? tb.text : '';
    let verdict: ReviewVerdict | null = null;
    const jm = raw.match(/\{[\s\S]*\}/);
    if (jm) {
      try {
        const p = ReviewVerdictSchema.safeParse(JSON.parse(jm[0]));
        if (p.success) verdict = p.data;
      } catch {
        /* 한 샘플 파싱 실패는 무시(나머지로 의결) */
      }
    }
    return { raw, verdict, usage: res.usage };
  };

  const samples = await Promise.all(Array.from({ length: SAMPLES }, () => callOnce()));
  const parsed = samples.map((s) => s.verdict).filter((v): v is ReviewVerdict => v != null);
  if (parsed.length === 0) {
    throw new Error(`AI_REVIEW_PARSE_FAIL: no parseable verdict in ${SAMPLES} samples: ${samples[0]?.raw.slice(0, 200) ?? ''}`);
  }
  const fails = parsed.filter((v) => !v.pass);
  // 얼굴 크롭용 머리 박스 — 샘플 중 반환된 것 채택(없으면 생략, 호출부 폴백).
  const head = parsed.find((v) => v.head)?.head;
  const face = parsed.find((v) => v.face)?.face;
  const faceBox = face && southGeom ? faceBoxFromPoints(face, southGeom) ?? undefined : undefined;
  // any-fail — N표 중 FAIL_IF_AT_LEAST개 이상이 fail이면 최종 fail.
  const verdict: ReviewVerdict =
    fails.length >= FAIL_IF_AT_LEAST
      ? {
          pass: false,
          reasons: [...new Set(fails.flatMap((v) => v.reasons))] as ReviewVerdict['reasons'],
          notes: fails.find((v) => v.notes)?.notes ?? fails[0]!.notes,
          ...(head ? { head } : {}),
          ...(face ? { face } : {}),
          ...(faceBox ? { faceBox } : {}),
        }
      : { pass: true, reasons: [], notes: '', ...(head ? { head } : {}), ...(face ? { face } : {}), ...(faceBox ? { faceBox } : {}) };

  const usage = samples.reduce(
    (acc, s) => ({
      inputTokens: acc.inputTokens + s.usage.input_tokens,
      outputTokens: acc.outputTokens + s.usage.output_tokens,
      cacheReadTokens: (acc.cacheReadTokens ?? 0) + (s.usage.cache_read_input_tokens ?? 0),
    }),
    { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 } as ReviewResult['usage'],
  );

  return {
    verdict,
    raw: JSON.stringify({ votes: parsed.map((v) => v.pass), fails: fails.length, of: parsed.length }),
    usage,
  };
}
