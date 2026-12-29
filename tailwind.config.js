/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // v1.8 라이트 디자인 시스템 토큰
        canvas: '#F8FAFC',
        ink: '#0F172A',
        subink: '#475569',
        muted: '#64748B',
        line: '#E2E8F0',
        okay: {
          DEFAULT: '#16A34A',
          soft: '#DCFCE7',
          dark: '#15803D',
        },
        warn: {
          DEFAULT: '#D97706',
          soft: '#FEF3C7',
          dark: '#B45309',
        },
        danger: {
          DEFAULT: '#DC2626',
          soft: '#FEE2E2',
        },
        info: {
          DEFAULT: '#2563EB',
          soft: '#DBEAFE',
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
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.04)',
      },
      borderRadius: {
        xl2: '1.25rem',
      },
    },
  },
  plugins: [],
};
