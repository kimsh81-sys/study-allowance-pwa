/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 공부용 v1.8.3 디자인 시스템 — 따뜻한 크림 아이보리 + 민트 그린 + 다크 브라운 타이포
        canvas: '#FAF7F2',
        ink: '#3F3226',
        subink: '#6E5E4E',
        muted: '#9C8C7A',
        line: '#ECE2D4',
        // 기존 slate 유틸(bg-slate-50/100 …)을 따뜻한 뉴트럴 톤으로 재매핑
        slate: {
          50: '#FBF8F3',
          100: '#F5EFE6',
          200: '#ECE3D7',
          300: '#DCD0C0',
          400: '#B9A996',
          500: '#9C8C7A',
          600: '#7D6C5B',
          700: '#5E4F40',
          800: '#43362B',
          900: '#2C2219',
        },
        // 공부용 브랜드 민트
        mint: {
          DEFAULT: '#45B5A6',
          soft: '#E3F4EF',
          pale: '#F1FAF7',
          dark: '#2C8B7E',
          line: '#BFE5DC',
        },
        okay: {
          DEFAULT: '#45B5A6',
          soft: '#E3F4EF',
          dark: '#2C8B7E',
        },
        warn: {
          DEFAULT: '#D98B2B',
          soft: '#FCEFD9',
          dark: '#9A6317',
        },
        danger: {
          DEFAULT: '#D9534F',
          soft: '#FBE5E3',
        },
        info: {
          DEFAULT: '#4E86C6',
          soft: '#E8F0FA',
        },
        blue: {
          700: '#3E6E9F',
          800: '#2F587F',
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
