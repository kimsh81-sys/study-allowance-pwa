import { formatDuration } from '../lib/format';
import type { WeeklyStudy } from '../lib/insights';

/**
 * v2.0.12 — `이번 주` 요일별 순공 막대그래프 (제목 행 + 막대 그리드).
 * 카드 껍데기(section.card[data-testid="study-week-card"])는 ChildStudyPage 가 감싼다.
 *
 * 색은 index.css 의 차트 토큰(--chart-*)을 쓰는 의미 클래스로만 칠한다.
 * 라이트(알라바스터 카드): 활성 막대 #0B6B50 · 지난 막대 #E0DBD2 · 0분 기준선 #E9E5DE.
 * 다크(@media prefers-color-scheme: dark): 활성 막대 #34D399 · 지난 막대 슬레이트 #64748B ·
 *   0분 기준선 rgba(255,255,255,0.18) · 비활성 요일 라벨 #C5CEC9 — 어두운 카드(#161C1A) 위에서도
 *   막대·요일·합계가 또렷하게 읽힌다 (v2.0.12 "다크모드에서 그래프들 잘 안 보여" 수정).
 */
export function WeeklyStudyChart({ week }: { week: WeeklyStudy }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <span className="chart-title text-[14px] font-semibold">이번 주</span>
        <span className="chart-value num text-[18px] font-extrabold tracking-[-0.02em]">
          {week.totalSeconds > 0 ? formatDuration(week.totalSeconds) : '0분'}
        </span>
      </div>
      <div className="mt-4 grid grid-cols-7 items-end gap-2" role="img" aria-label="이번 주 요일별 순공 시간">
        {week.days.map((d) => {
          const height = d.seconds > 0 ? Math.max(10, Math.round((d.seconds / week.maxSeconds) * 78)) : 4;
          const barClass = d.isToday ? 'chart-bar-today' : d.seconds > 0 ? 'chart-bar-past' : 'chart-bar-empty';
          const barTestId = d.isToday ? 'weekly-bar-today' : d.seconds > 0 ? 'weekly-bar-past' : 'weekly-bar-empty';
          const timeLabel = d.seconds > 0 ? formatDuration(d.seconds) : '0분';
          return (
            <div key={d.dateKey} className="flex flex-col items-center gap-2" data-testid="weekly-day">
              <div className="flex h-[82px] w-full items-end justify-center">
                <div
                  className={`w-[22px] rounded-[7px] ${barClass}`}
                  style={{ height: `${height}px` }}
                  data-testid={barTestId}
                  title={`${d.label} ${timeLabel}`}
                  data-seconds={d.seconds}
                />
              </div>
              <span
                className={`text-[12px] leading-none ${
                  d.isToday ? 'chart-day-active font-bold' : 'chart-day font-semibold'
                }`}
                data-testid={d.isToday ? 'weekly-day-label-today' : 'weekly-day-label'}
              >
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
