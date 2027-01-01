/**
 * 색 토큰은 CSS 변수(rgb 3채널) 기반 — src/index.css의 :root(라이트: Warm Alabaster + Deep Forest Emerald)와
 * @media (prefers-color-scheme: dark)(Obsidian + #34D399)에서 값이 바뀐다.
 * <alpha-value> 패턴이라 bg-okay-soft/70 같은 투명도 유틸도 그대로 동작한다.
 */
const c = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  // 다크 테마는 prefers-color-scheme: dark 미디어 쿼리로 전환한다 (index.css 의 :root 토큰 + dark: 유틸)
  darkMode: 'media',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 공부하면 용돈줌 v2.0 디자인 시스템 — Warm Alabaster + Deep Forest Emerald(#0B6B50)
        canvas: c('canvas'),
        ink: c('ink'),
        subink: c('subink'),
        muted: c('muted'),
        line: c('line'),
        slate: {
          50: c('slate-50'),
          100: c('slate-100'),
          200: c('slate-200'),
          300: c('slate-300'),
          400: c('slate-400'),
          500: c('slate-500'),
          600: c('slate-600'),
          700: c('slate-700'),
          800: c('slate-800'),
          900: c('slate-900'),
        },
        mint: {
          DEFAULT: c('mint'),
          soft: c('mint-soft'),
          pale: c('mint-pale'),
          dark: c('mint-dark'),
          line: c('mint-line'),
        },
        okay: {
          DEFAULT: c('okay'),
          soft: c('okay-soft'),
          dark: c('okay-dark'),
        },
        warn: {
          DEFAULT: c('warn'),
          soft: c('warn-soft'),
          dark: c('warn-dark'),
        },
        danger: {
          DEFAULT: c('danger'),
          soft: c('danger-soft'),
        },
        info: {
          DEFAULT: c('info'),
          soft: c('info-soft'),
        },
        blue: {
          700: c('blue-700'),
          800: c('blue-800'),
        },
      },
      fontFamily: {
        sans: [
          '"Pretendard Variable"',
          'Pretendard',
          'Noto Sans KR',
          'Apple SD Gothic Neo',
          'Malgun Gothic',
          'system-ui',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 2px rgba(17, 24, 21, 0.04), 0 10px 28px rgba(17, 24, 21, 0.06)',
        // v2.0.6 디자인 다듬기 — 에메랄드 버튼/선택 칩 아래 번지던 컬러 그림자(0 8px 18px rgba(11,107,80,0.18))를
        // 아주 얇은 중립 그림자로 교체. 클래스 이름(shadow-mint)은 기존 사용처와 호환되게 유지한다.
        mint: '0 1px 2px rgba(17, 24, 21, 0.08)',
      },
      // shadow-mint 의 색도 에메랄드(mint) 대신 중립 잉크색으로 — 1px 얇은 중립 그림자
      boxShadowColor: {
        mint: 'rgba(17, 24, 21, 0.08)',
      },
      borderRadius: {
        xl2: '1.25rem',
      },
    },
  },
  plugins: [],
};
