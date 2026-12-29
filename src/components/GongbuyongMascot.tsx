import type { GongbuyongMascotVariant } from '../lib/onboarding';

const BODY = '#9BD9C8';
const BODY_LINE = '#3B8B7E';
const SPIKE = '#57BFB0';
const BELLY = '#E2F5EC';
const INK = '#3F3226';
const BLUSH = '#F7B9B3';
const GOLD = '#F6C05A';
const GOLD_DARK = '#B9822C';

interface MascotProps {
  variant?: GongbuyongMascotVariant;
  className?: string;
  /** 장식용이면 false(기본) — 스크린리더는 이름을 읽지 않는다 */
  labelled?: boolean;
}

/** 4각 반짝이 */
function Sparkle({ x, y, s = 1, fill = GOLD }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M 0 -9 Q 1.5 -1.5 9 0 Q 1.5 1.5 0 9 Q -1.5 1.5 -9 0 Q -1.5 -1.5 0 -9 Z"
      fill={fill}
    />
  );
}

/** 민트색 아기 공룡 `공부용` — 외부 이미지 없이 선명한 인라인 SVG */
export function GongbuyongMascot({ variant = 'reading', className, labelled = false }: MascotProps) {
  const showGlasses = variant === 'trophy';
  const showBook = variant === 'reading';
  const showTrophy = variant === 'trophy';
  const showBoard = variant === 'goal';
  const showTablet = variant === 'ai';
  const showPiggy = variant === 'piggy';
  const showShield = variant === 'shield';

  return (
    <svg
      viewBox="0 0 240 240"
      className={`gb-mascot-svg ${className ?? ''}`}
      style={{ colorScheme: 'light only', forcedColorAdjust: 'none' }}
      role={labelled ? 'img' : undefined}
      aria-label={labelled ? '공부용 아기 공룡 마스코트' : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
    >
      {/* 바닥 그림자 */}
      <ellipse className="gb-floor-shadow" cx="120" cy="215" rx="66" ry="9" fill="#E9DECD" opacity="0.75" />

      {/* 등 스파이크 (머리·등 뒤로 반원 돌기) */}
      <g fill={SPIKE} stroke={BODY_LINE} strokeWidth="2.5">
        <circle cx="86" cy="56" r="12" />
        <circle cx="70" cy="78" r="11" />
        <circle cx="64" cy="103" r="10" />
        <circle cx="64" cy="128" r="9" />
      </g>

      {/* 꼬리 */}
      <path
        d="M 156 196 C 186 204 210 190 218 165 C 207 181 188 184 160 177 Z"
        fill={BODY}
        stroke={BODY_LINE}
        strokeWidth="3"
        strokeLinejoin="round"
      />

      {/* 몸통 */}
      <ellipse cx="120" cy="160" rx="58" ry="50" fill={BODY} stroke={BODY_LINE} strokeWidth="3" />
      {/* 배 (크림색 패치) */}
      <ellipse cx="120" cy="170" rx="34" ry="33" fill={BELLY} />

      {/* 머리 */}
      <circle cx="120" cy="98" r="52" fill={BODY} stroke={BODY_LINE} strokeWidth="3" />

      {/* 얼굴 */}
      {showGlasses ? (
        <g>
          {/* 선글라스 */}
          <rect x="86" y="82" width="30" height="20" rx="9" fill="#3F3226" />
          <rect x="124" y="82" width="30" height="20" rx="9" fill="#3F3226" />
          <rect x="114" y="88" width="12" height="5" rx="2.5" fill="#3F3226" />
          <path d="M 92 86 L 100 86" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
          <path d="M 130 86 L 138 86" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
        </g>
      ) : (
        <g>
          <ellipse cx="101" cy="94" rx="5.5" ry="7" fill={INK} />
          <ellipse cx="139" cy="94" rx="5.5" ry="7" fill={INK} />
          <circle cx="103" cy="91" r="2" fill="#FFFFFF" />
          <circle cx="141" cy="91" r="2" fill="#FFFFFF" />
        </g>
      )}
      <ellipse cx="87" cy="111" rx="8" ry="5" fill={BLUSH} opacity="0.85" />
      <ellipse cx="153" cy="111" rx="8" ry="5" fill={BLUSH} opacity="0.85" />
      <path
        d="M 111 112 Q 120 122 129 112"
        fill="none"
        stroke={INK}
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* 팔 */}
      {showTrophy ? (
        <ellipse cx="176" cy="140" rx="12" ry="19" transform="rotate(35 176 140)" fill={BODY} stroke={BODY_LINE} strokeWidth="3" />
      ) : (
        <ellipse cx="78" cy="150" rx="14" ry="9" transform="rotate(-24 78 150)" fill={BODY} stroke={BODY_LINE} strokeWidth="3" />
      )}
      {!showBook && !showBoard && !showTablet && !showPiggy && !showShield && !showTrophy && (
        <ellipse cx="162" cy="150" rx="14" ry="9" transform="rotate(24 162 150)" fill={BODY} stroke={BODY_LINE} strokeWidth="3" />
      )}

      {/* ── 변형 소품 ─────────────────────────────── */}
      {showBook && (
        <g>
          {/* 오른팔 (책을 잡음) */}
          <ellipse cx="165" cy="156" rx="14" ry="9" transform="rotate(24 165 156)" fill={BODY} stroke={BODY_LINE} strokeWidth="3" />
          {/* 책 표지 */}
          <path
            d="M 76 152 Q 99 143 120 154 Q 141 143 164 152 L 164 188 Q 141 179 120 190 Q 99 179 76 188 Z"
            fill="#E4BE8E"
            stroke="#8A6A4A"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* 책 페이지 */}
          <path d="M 82 153 Q 100 146 117 155 L 117 183 Q 100 175 82 180 Z" fill="#FFF9EE" />
          <path d="M 158 153 Q 140 146 123 155 L 123 183 Q 140 175 158 180 Z" fill="#FFF9EE" />
          <path d="M 120 155 L 120 186" stroke="#B9966C" strokeWidth="2" />
          <path d="M 90 161 Q 100 158 110 162 M 90 168 Q 100 165 110 169" stroke="#D9C7AE" strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M 130 162 Q 140 158 150 161 M 130 169 Q 140 165 150 168" stroke="#D9C7AE" strokeWidth="2" strokeLinecap="round" fill="none" />
          {/* 연필 */}
          <g transform="rotate(32 172 134)">
            <rect x="167" y="108" width="10" height="42" rx="3" fill={GOLD} stroke="#8A6A4A" strokeWidth="2" />
            <path d="M 167 150 L 172 162 L 177 150 Z" fill="#F3D8B0" stroke="#8A6A4A" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M 170.5 157 L 172 162 L 173.5 157 Z" fill={INK} />
            <rect x="167" y="104" width="10" height="7" rx="2.5" fill="#F29AA6" stroke="#8A6A4A" strokeWidth="1.5" />
          </g>
        </g>
      )}

      {showTrophy && (
        <g>
          {/* 트로피 컵 */}
          <circle cx="196" cy="70" r="24" fill="none" stroke={GOLD} strokeWidth="4" opacity="0.55" />
          <path d="M 178 48 L 214 48 L 209 76 Q 196 88 183 76 Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M 178 52 Q 164 52 166 64 Q 168 74 180 72" fill="none" stroke={GOLD_DARK} strokeWidth="3" strokeLinecap="round" />
          <path d="M 214 52 Q 228 52 226 64 Q 224 74 212 72" fill="none" stroke={GOLD_DARK} strokeWidth="3" strokeLinecap="round" />
          <rect x="192" y="84" width="8" height="12" fill={GOLD_DARK} />
          <rect x="181" y="94" width="30" height="7" rx="3" fill={GOLD} stroke={GOLD_DARK} strokeWidth="2" />
          <path d="M 196 56 l 3.5 7 7.5 1 -5.5 5.2 1.3 7.4 -6.8 -3.6 -6.8 3.6 1.3 -7.4 -5.5 -5.2 7.5 -1 z" fill="#FFF4D6" />
          <Sparkle x={52} y={64} s={1} />
          <Sparkle x={36} y={104} s={0.65} fill="#EFC7AE" />
          <Sparkle x={206} y={128} s={0.7} />
          {/* 동전 */}
          <g>
            <circle cx="48" cy="160" r="13" fill={GOLD} stroke={GOLD_DARK} strokeWidth="2.5" />
            <text x="48" y="165" textAnchor="middle" fontSize="14" fontWeight="800" fill={GOLD_DARK}>₩</text>
          </g>
          <g>
            <circle cx="204" cy="168" r="11" fill={GOLD} stroke={GOLD_DARK} strokeWidth="2.5" />
            <text x="204" y="173" textAnchor="middle" fontSize="12" fontWeight="800" fill={GOLD_DARK}>₩</text>
          </g>
        </g>
      )}

      {showBoard && (
        <g>
          {/* 목표 체크 보드 */}
          <rect x="80" y="124" width="80" height="84" rx="12" fill="#FFFFFF" stroke={BODY_LINE} strokeWidth="3" />
          <rect x="104" y="118" width="32" height="12" rx="6" fill={SPIKE} stroke={BODY_LINE} strokeWidth="2.5" />
          {[0, 1, 2].map((row) => (
            <g key={row} transform={`translate(0 ${row * 22})`}>
              <circle cx="100" cy="150" r="7" fill={row < 2 ? '#45B5A6' : '#ECE3D7'} />
              {row < 2 && (
                <path d="M 96.5 150 l 2.5 2.5 4.5 -5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              )}
              <rect x="114" y="145" width={row === 1 ? 32 : 40} height="7" rx="3.5" fill="#E6DACB" />
            </g>
          ))}
          <Sparkle x={196} y={128} s={0.75} />
          <Sparkle x={44} y={148} s={0.6} fill="#BFE5DC" />
        </g>
      )}

      {showTablet && (
        <g>
          {/* AI 순공% 태블릿 */}
          <rect x="82" y="122" width="76" height="88" rx="12" fill="#FFFFFF" stroke={BODY_LINE} strokeWidth="3" />
          <rect x="90" y="130" width="60" height="72" rx="8" fill="#F1FAF7" />
          <circle cx="120" cy="152" r="15" fill="none" stroke="#D6EDE6" strokeWidth="6" />
          <path d="M 120 137 A 15 15 0 1 1 106 160" fill="none" stroke="#45B5A6" strokeWidth="6" strokeLinecap="round" />
          <circle cx="120" cy="152" r="4.5" fill={BODY_LINE} />
          <text x="120" y="184" textAnchor="middle" fontSize="15" fontWeight="800" fill={BODY_LINE}>
            순공 92%
          </text>
          <Sparkle x={48} y={132} s={0.7} fill="#BFE5DC" />
          <Sparkle x={194} y={150} s={0.75} />
        </g>
      )}

      {showPiggy && (
        <g>
          {/* 새끼 돼지 저금통 */}
          <ellipse cx="120" cy="168" rx="36" ry="27" fill="#F7B9C4" stroke="#B76B7C" strokeWidth="3" />
          <path d="M 98 146 L 104 132 L 114 144 Z" fill="#F7B9C4" stroke="#B76B7C" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M 142 146 L 136 132 L 126 144 Z" fill="#F7B9C4" stroke="#B76B7C" strokeWidth="2.5" strokeLinejoin="round" />
          <ellipse cx="120" cy="178" rx="12" ry="9" fill="#F49AAE" stroke="#B76B7C" strokeWidth="2.5" />
          <circle cx="116" cy="178" r="1.8" fill="#8E4A5A" />
          <circle cx="124" cy="178" r="1.8" fill="#8E4A5A" />
          <circle cx="103" cy="162" r="3" fill={INK} />
          <path d="M 104 148 L 136 148" stroke="#B76B7C" strokeWidth="3" strokeLinecap="round" />
          <rect x="94" y="190" width="10" height="10" rx="3" fill="#F49AAE" stroke="#B76B7C" strokeWidth="2" />
          <rect x="136" y="190" width="10" height="10" rx="3" fill="#F49AAE" stroke="#B76B7C" strokeWidth="2" />
          {/* 들어가는 동전 (얼굴을 가리지 않게 옆쪽으로) */}
          <circle cx="66" cy="122" r="13" fill={GOLD} stroke={GOLD_DARK} strokeWidth="2.5" />
          <text x="66" y="127" textAnchor="middle" fontSize="14" fontWeight="800" fill={GOLD_DARK}>₩</text>
          <Sparkle x={52} y={150} s={0.65} />
          <Sparkle x={190} y={132} s={0.75} />
        </g>
      )}

      {showShield && (
        <g transform="translate(120 168) scale(0.9) translate(-120 -168)">
          {/* 안전 방패 */}
          <path
            d="M 120 120 L 164 136 V 170 C 164 192 144 206 120 214 C 96 206 76 192 76 170 V 136 Z"
            fill="#45B5A6"
            stroke="#2C8B7E"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <path
            d="M 120 131 L 154 143 V 169 C 154 185 139 196 120 203 C 101 196 86 185 86 169 V 143 Z"
            fill="#7FD3C5"
          />
          <path
            d="M 102 168 l 13 13 26 -27"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Sparkle x={52} y={132} s={0.65} fill="#BFE5DC" />
          <Sparkle x={190} y={126} s={0.75} />
        </g>
      )}
    </svg>
  );
}

/** 로그인 카드·브랜드 칩에 쓰는 원형 아바타 (머리만) */
export function GongbuyongAvatar({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      style={{ colorScheme: 'light only', forcedColorAdjust: 'none' }}
      aria-hidden="true"
      focusable="false"
    >
      <g fill={SPIKE} stroke={BODY_LINE} strokeWidth="2">
        <circle cx="40" cy="34" r="9" />
        <circle cx="29" cy="50" r="8" />
        <circle cx="24" cy="68" r="7" />
      </g>
      <circle cx="60" cy="62" r="42" fill={BODY} stroke={BODY_LINE} strokeWidth="2.5" />
      <ellipse cx="46" cy="60" rx="4.5" ry="5.8" fill={INK} />
      <ellipse cx="74" cy="60" rx="4.5" ry="5.8" fill={INK} />
      <circle cx="47.6" cy="57.6" r="1.7" fill="#FFFFFF" />
      <circle cx="75.6" cy="57.6" r="1.7" fill="#FFFFFF" />
      <ellipse cx="34" cy="73" rx="6.5" ry="4" fill={BLUSH} opacity="0.85" />
      <ellipse cx="86" cy="73" rx="6.5" ry="4" fill={BLUSH} opacity="0.85" />
      <path d="M 53 76 Q 60 84 67 76" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
