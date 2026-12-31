/**
 * v2.0.8 추천 자세 예시 그림 — 웜 알라바스터(#F7F6F2) 바탕 + 딥 포레스트 에메랄드(#0B6B50) 미니멀 SVG.
 * 책상 위 책·노트와 공부하는 학생 실루엣, 약 50cm 떨어진 폰, 측면 45°~90° 부채꼴 각도를 한 장에 담는다.
 *
 * v2.0.12 — 색을 전부 index.css 의 도표 토큰(--diagram-*)으로 칠한다.
 *   라이트: 알라바스터 바탕 + 딥 포레스트 선(기존 그대로).
 *   다크: 옵시디언(#0D1110) 바탕 + 밝은 에메랄드(#34D399) 선·실루엣·라벨 —
 *   어두운 시트 안에서도 선·학생·폰·`약 50cm`·`45°~90°` 글자가 또렷하다.
 */
export function StudyPostureDiagram({ className }: { className?: string }) {
  const INK = 'var(--diagram-ink)';
  const INK_SOFT = 'var(--diagram-ink-soft)';
  const INK_FAINT = 'var(--diagram-ink-faint)';
  const INK_HAIR = 'var(--diagram-ink-hair)';
  const CONE = 'var(--diagram-cone)';
  const BOOK = 'var(--diagram-book)';
  const SCREEN = 'var(--diagram-screen)';
  const BG = 'var(--diagram-bg)';
  return (
    <svg
      viewBox="0 0 340 210"
      role="img"
      aria-label="추천 자세: 약 50cm 거리에서 측면 45도에서 90도 사이로, 책과 공부하는 자세가 함께 보이게 폰을 놓아요"
      className={className}
      data-testid="study-posture-diagram"
    >
      <rect x="0" y="0" width="340" height="210" rx="18" style={{ fill: BG }} data-testid="posture-diagram-bg" />

      {/* 바닥 · 책상 */}
      <line x1="20" y1="188" x2="320" y2="188" style={{ stroke: INK_HAIR }} strokeWidth="2" strokeLinecap="round" />
      <line x1="96" y1="152" x2="316" y2="152" style={{ stroke: INK }} strokeWidth="3.2" strokeLinecap="round" />
      <line x1="112" y1="152" x2="112" y2="188" style={{ stroke: INK_SOFT }} strokeWidth="3" strokeLinecap="round" />
      <line x1="302" y1="152" x2="302" y2="188" style={{ stroke: INK_SOFT }} strokeWidth="3" strokeLinecap="round" />

      {/* 의자 */}
      <line x1="34" y1="150" x2="88" y2="150" style={{ stroke: INK_SOFT }} strokeWidth="4" strokeLinecap="round" />
      <line x1="38" y1="150" x2="32" y2="104" style={{ stroke: INK_SOFT }} strokeWidth="4" strokeLinecap="round" />

      {/* 학생 실루엣 — 책 쪽으로 고개를 숙인 측면 자세 */}
      <path d="M66 148 L84 112" style={{ stroke: INK }} strokeWidth="16" strokeLinecap="round" fill="none" />
      <path d="M66 148 L106 148" style={{ stroke: INK }} strokeWidth="12" strokeLinecap="round" />
      <path d="M104 148 L104 182" style={{ stroke: INK }} strokeWidth="9" strokeLinecap="round" />
      <path d="M84 120 Q106 134 126 146" style={{ stroke: INK }} strokeWidth="8" strokeLinecap="round" fill="none" />
      <circle cx="100" cy="88" r="15" style={{ fill: INK }} />
      <path d="M111 93 Q116 96 112 102" style={{ stroke: INK }} strokeWidth="4" strokeLinecap="round" fill="none" />

      {/* 책상 위 책·노트 */}
      <path
        d="M126 149 Q138 137 150 144 L150 150 L126 150 Z"
        style={{ fill: BOOK, stroke: INK }}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M174 149 Q162 137 150 144 L150 150 L174 150 Z"
        style={{ fill: BOOK, stroke: INK }}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <line x1="150" y1="144" x2="150" y2="150" style={{ stroke: INK }} strokeWidth="2" />

      {/* 시야 부채꼴 45°~90° — 폰에서 학생·책 쪽으로 */}
      <path d="M272 96 L104 82 L150 150 Z" style={{ fill: CONE }} />
      <line x1="272" y1="96" x2="104" y2="82" style={{ stroke: INK_SOFT }} strokeWidth="1.6" strokeDasharray="3 4" />
      <line x1="272" y1="96" x2="150" y2="150" style={{ stroke: INK_SOFT }} strokeWidth="1.6" strokeDasharray="3 4" />
      <path d="M226 92 A46 46 0 0 0 231 113" fill="none" style={{ stroke: INK }} strokeWidth="2" strokeLinecap="round" />
      <text x="190" y="116" textAnchor="middle" fontSize="12" fontWeight="800" style={{ fill: INK }} fontFamily="inherit">
        45°~90°
      </text>

      {/* 폰 — 책상 오른쪽에 세워 둔 측면 카메라 */}
      <line x1="272" y1="148" x2="272" y2="152" style={{ stroke: INK }} strokeWidth="3" strokeLinecap="round" />
      <rect
        x="258"
        y="84"
        width="28"
        height="64"
        rx="6"
        style={{ fill: BG, stroke: INK }}
        strokeWidth="3"
      />
      <rect x="263" y="92" width="18" height="46" rx="3" style={{ fill: SCREEN }} />
      <circle cx="272" cy="88.5" r="2" style={{ fill: INK }} />

      {/* 약 50cm 거리 표시 */}
      <line x1="112" y1="54" x2="274" y2="54" style={{ stroke: INK_FAINT }} strokeWidth="1.8" strokeDasharray="4 4" />
      <line x1="112" y1="47" x2="112" y2="61" style={{ stroke: INK }} strokeWidth="2" strokeLinecap="round" />
      <line x1="274" y1="47" x2="274" y2="61" style={{ stroke: INK }} strokeWidth="2" strokeLinecap="round" />
      <rect x="154" y="30" width="78" height="22" rx="11" style={{ fill: BG }} />
      <text x="193" y="45" textAnchor="middle" fontSize="13" fontWeight="800" style={{ fill: INK }} fontFamily="inherit">
        약 50cm
      </text>
    </svg>
  );
}
