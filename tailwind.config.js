/**
 * 색 토큰은 CSS 변수(rgb 3채널) 기반 — src/index.css의 :root(라이트)와
 * @media (prefers-color-scheme: dark)(따뜻한 차콜 다크)에서 값이 바뀐다.
 * <alpha-value> 패턴이라 bg-okay-soft/70 같은 투명도 유틸도 그대로 동작한다.
 */
const c = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 공부용 v1.8.3 디자인 시스템 — 따뜻한 크림 아이보리 + 민트 그린 + 다크 브라운 타이포
        canvas: c('canvas'),
        ink: c('ink'),
        subink: c('subink'),
        muted: c('muted'),
        line: c('line'),
        // 기존 slate 유틸(bg-slate-50/100 …)을 따뜻한 뉴트럴 톤으로 재매핑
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
        // 공부용 브랜드 민트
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
        card: '0 1px 2px rgba(63, 50, 38, 0.04), 0 6px 16px rgba(63, 50, 38, 0.05)',
        mint: '0 6px 16px rgba(69, 181, 166, 0.28)',
      },
      borderRadius: {
        xl2: '1.25rem',
      },
    },
  },
  plugins: [],
};
