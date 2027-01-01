import {
  CAMERA_DEVICE_OPTIONS,
  CAMERA_DEVICE_QUESTION,
  type CameraDeviceKind,
} from '../lib/cameraDevice';

export interface CameraDevicePickerProps {
  open: boolean;
  current: CameraDeviceKind | null;
  onSelect: (kind: CameraDeviceKind) => void;
  onClose: () => void;
}

/**
 * v2.0.24 — `뭘로 판정하나요?` 기기 선택 모달.
 * 공부 화면의 `자세 조정`과 스쿼트 화면의 기기 배지에서 함께 쓴다.
 */
export function CameraDevicePicker({ open, current, onSelect, onClose }: CameraDevicePickerProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={CAMERA_DEVICE_QUESTION}
      data-testid="camera-device-picker"
    >
      <div className="w-full max-w-sm rounded-[26px] border border-[#2A3A34] bg-[#111A16] p-5 text-[#F2F5F3] shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[24px] font-extrabold tracking-[-0.03em]" data-testid="camera-device-question">
            {CAMERA_DEVICE_QUESTION}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="기기 선택 닫기"
            data-testid="camera-device-picker-close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#2A3A34] text-[16px] font-bold text-[#9DB0A7] transition hover:text-white active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
          >
            ✕
          </button>
        </div>
        <div className="mt-5 space-y-3">
          {CAMERA_DEVICE_OPTIONS.map((option) => {
            const active = current === option.kind;
            return (
              <button
                key={option.kind}
                type="button"
                onClick={() => onSelect(option.kind)}
                data-testid={`camera-device-option-${option.kind}`}
                aria-pressed={active}
                className={`flex min-h-[64px] w-full items-center justify-between rounded-[18px] border px-5 text-left text-[20px] font-extrabold tracking-[-0.02em] transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399] ${
                  active
                    ? 'border-[#34D399] bg-[#0B6B50] text-white'
                    : 'border-[#2A3A34] bg-[#16211D] text-[#F2F5F3] hover:border-[#3C544B]'
                }`}
              >
                <span>{option.label}</span>
                {active && <span className="text-[13px] font-bold text-[#A7F3D0]">선택됨</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
