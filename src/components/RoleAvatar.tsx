import type { Role } from '../types/v18';

/** 역할 선택 카드용 플랫 아바타 (부모님 / 학생) — 인라인 SVG */
export function RoleAvatar({ role, className }: { role: Role; className?: string }) {
  if (role === 'parent') {
    return (
      <svg viewBox="0 0 96 96" className={className} aria-hidden="true" focusable="false">
        <circle cx="48" cy="48" r="48" fill="#E3F4EF" />
        {/* 어깨 */}
        <path d="M 16 96 C 18 74 32 66 48 66 C 64 66 78 74 80 96 Z" fill="#7FD3C5" />
        {/* 목 */}
        <rect x="41" y="56" width="14" height="14" rx="6" fill="#F1C3A2" />
        {/* 머리카락 뒤 */}
        <path d="M 24 46 C 22 24 34 14 48 14 C 62 14 74 24 72 46 C 72 56 68 62 62 64 L 34 64 C 28 62 24 56 24 46 Z" fill="#6B4A3A" />
        {/* 얼굴 */}
        <ellipse cx="48" cy="44" rx="19" ry="21" fill="#F7D3B6" />
        {/* 앞머리 */}
        <path d="M 29 40 C 30 24 40 18 48 18 C 58 18 67 25 67 40 C 60 32 52 30 46 32 C 40 34 34 36 29 40 Z" fill="#6B4A3A" />
        {/* 안경 */}
        <g fill="none" stroke="#3F3226" strokeWidth="2.2">
          <circle cx="40" cy="45" r="6.5" />
          <circle cx="56" cy="45" r="6.5" />
          <path d="M 46.5 45 L 49.5 45" />
          <path d="M 33.5 44 L 29 43" />
          <path d="M 62.5 44 L 67 43" />
        </g>
        {/* 눈 */}
        <circle cx="40" cy="45" r="1.8" fill="#3F3226" />
        <circle cx="56" cy="45" r="1.8" fill="#3F3226" />
        {/* 볼 */}
        <ellipse cx="34" cy="52" rx="4" ry="2.4" fill="#F4B5A8" opacity="0.8" />
        <ellipse cx="62" cy="52" rx="4" ry="2.4" fill="#F4B5A8" opacity="0.8" />
        {/* 미소 */}
        <path d="M 42 54 Q 48 59 54 54" fill="none" stroke="#3F3226" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 96 96" className={className} aria-hidden="true" focusable="false">
      <circle cx="48" cy="48" r="48" fill="#E3F4EF" />
      {/* 어깨 */}
      <path d="M 16 96 C 18 75 32 67 48 67 C 64 67 78 75 80 96 Z" fill="#F6C05A" />
      {/* 목 */}
      <rect x="41" y="57" width="14" height="13" rx="6" fill="#F1C3A2" />
      {/* 얼굴 */}
      <ellipse cx="48" cy="44" rx="19" ry="21" fill="#F7D3B6" />
      {/* 모자 */}
      <path d="M 28 36 C 29 20 40 13 48 13 C 57 13 67 20 68 36 Z" fill="#5FBF9E" />
      <path d="M 26 36 L 74 36 C 76 36 77 38 76 40 L 74 43 C 73 44 72 44 71 44 L 27 44 C 24 44 22 42 23 39 C 23.5 37 24.5 36 26 36 Z" fill="#45B5A6" />
      <circle cx="48" cy="14" r="3.5" fill="#F6C05A" />
      {/* 머리카락 */}
      <path d="M 30 44 C 32 42 36 42 39 44 L 39 40 L 57 40 L 57 44 C 60 42 64 42 66 44 L 66 36 L 30 36 Z" fill="#5B4034" />
      {/* 눈 */}
      <circle cx="40" cy="50" r="2" fill="#3F3226" />
      <circle cx="56" cy="50" r="2" fill="#3F3226" />
      {/* 볼 */}
      <ellipse cx="33" cy="56" rx="4" ry="2.4" fill="#F4B5A8" opacity="0.8" />
      <ellipse cx="63" cy="56" rx="4" ry="2.4" fill="#F4B5A8" opacity="0.8" />
      {/* 미소 */}
      <path d="M 42 59 Q 48 64 54 59" fill="none" stroke="#3F3226" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
