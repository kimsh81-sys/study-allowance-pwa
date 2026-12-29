import type { Role } from '../types/v18';

/**
 * 역할 선택 카드용 아바타 (부모님 / 학생) — 인라인 SVG 대신 @3x 투명 PNG(public/mascot/role-*.png).
 * 삼성 인터넷 강제 다크가 인라인 SVG 의 눈·안경 같은 작은 도형 색을 반전시키는 것을 피한다.
 * 뒤의 민트 원은 배경(bg-mint-soft)으로 그려 다크 테마에서도 테마 토큰을 따라간다.
 */
export function RoleAvatar({ role, className }: { role: Role; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-mint-soft ${
        className ?? ''
      }`}
      aria-hidden="true"
    >
      <img
        src={`${import.meta.env.BASE_URL}mascot/role-${role}.png`}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="h-full w-full select-none"
      />
    </span>
  );
}
