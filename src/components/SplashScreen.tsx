import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SPLASH_DARK_BG,
  SPLASH_LIGHT_BG,
  SPLASH_MAX_MS,
  detectSplashVariant,
  resolveSplashShow,
  splashVideoUrl,
  subscribeSplashVariant,
  type SplashStorage,
  type SplashVariant,
} from '../lib/splash';

/**
 * 공부하면 용돈줌 v2.0.18 — 가입 전 첫 화면(스플래시) 영상 오버레이.
 * · 현재 테마(라이트 #FFFFFF / 다크 #0D1110)에 맞는 mp4 를 자동 선택한다.
 * · 앱 첫 진입 시 세션당 1회(sessionStorage)만 재생하고, ?splash=1 로 강제 재생, ?splash=0 으로 숨길 수 있다.
 * · 우상단 `건너뛰기` · `소리 켜기/끄기`(탭 시 음소거 해제), 영상 실패·자동재생 차단·6.5초 초과 시 즉시 앱으로 넘어간다.
 * · 화면 아래 앱은 그대로 렌더되므로 이 오버레이가 앱 진입을 막지 않는다.
 */

const BASE_URL = import.meta.env.BASE_URL;

function getSessionStorage(): SplashStorage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** React StrictMode 의 초기화 2회 호출에도 세션 플래그를 한 번만 세우도록 페이지 로드당 1회만 판단한다 */
let initialDecision: { show: boolean } | null = null;

function decideInitialShow(): boolean {
  if (initialDecision) return initialDecision.show;
  const { show } = resolveSplashShow({
    search: typeof window !== 'undefined' ? window.location.search : '',
    storage: getSessionStorage(),
  });
  initialDecision = { show };
  return show;
}

function SoundIcon({ on }: { on: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z" fill="currentColor" stroke="none" />
      {on ? (
        <>
          <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
          <path d="M18.2 6.4a8 8 0 0 1 0 11.2" />
        </>
      ) : (
        <path d="m16 9.5 5 5m0-5-5 5" />
      )}
    </svg>
  );
}

export function SplashScreen() {
  const [show, setShow] = useState<boolean>(() => decideInitialShow());
  const [variant, setVariant] = useState<SplashVariant>(() => detectSplashVariant());
  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const doneRef = useRef(false);

  const dismiss = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setShow(false);
  }, []);

  // 테마 변경(시스템 다크 전환 · html.dark · data-theme · 저장 설정)을 따라 영상을 바꾼다
  useEffect(() => {
    if (!show) return;
    return subscribeSplashVariant(setVariant);
  }, [show]);

  // 안전장치: 영상이 끝나지 않거나 로드가 늦어도 최대 6.5초 뒤에는 앱으로 진입한다
  useEffect(() => {
    if (!show) return;
    const timer = window.setTimeout(dismiss, SPLASH_MAX_MS);
    return () => window.clearTimeout(timer);
  }, [show, dismiss]);

  // 음소거 상태로 자동재생 시도 — 자동재생이 차단되면 앱 진입을 막지 않도록 바로 닫는다
  useEffect(() => {
    if (!show) return;
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    video.muted = true;
    try {
      const played = video.play();
      if (played && typeof played.catch === 'function') {
        played.catch(() => {
          if (!cancelled) dismiss();
        });
      }
    } catch {
      dismiss();
    }
    return () => {
      cancelled = true;
    };
  }, [show, variant, dismiss]);

  if (!show) return null;

  const src = splashVideoUrl(variant, BASE_URL);
  const bg = variant === 'dark' ? SPLASH_DARK_BG : SPLASH_LIGHT_BG;

  const toggleSound = () => {
    const video = videoRef.current;
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (!video) return;
    video.muted = nextMuted;
    if (!nextMuted) {
      // 사용자 탭(제스처) 안에서 음소거를 풀고 재생을 이어 간다
      try {
        void video.play();
      } catch {
        // ignore
      }
    }
  };

  const chipClass =
    'pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-[#0D1110]/60 px-3.5 py-2 text-[13px] font-bold leading-none text-white shadow-sm backdrop-blur-sm transition active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center"
      style={{ backgroundColor: bg }}
      role="dialog"
      aria-modal="true"
      aria-label="공부하면 용돈줌 시작 화면"
      data-testid="splash-screen"
      data-variant={variant}
    >
      <video
        ref={videoRef}
        key={src}
        src={src}
        className="h-full w-full object-contain"
        style={{ backgroundColor: bg }}
        autoPlay
        playsInline
        muted={muted}
        preload="auto"
        controls={false}
        disablePictureInPicture
        aria-hidden="true"
        data-testid="splash-video"
        onEnded={dismiss}
        onError={dismiss}
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-end gap-2 p-4"
        style={{
          paddingTop: 'max(1rem, env(safe-area-inset-top))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <button
          type="button"
          className={chipClass}
          onClick={toggleSound}
          aria-pressed={!muted}
          aria-label={muted ? '소리 켜기' : '소리 끄기'}
          data-testid="splash-sound"
        >
          <SoundIcon on={!muted} />
          {muted ? '소리 켜기' : '소리 끄기'}
        </button>
        <button
          type="button"
          className={chipClass}
          onClick={dismiss}
          aria-label="건너뛰기"
          data-testid="splash-skip"
        >
          건너뛰기
        </button>
      </div>
    </div>
  );
}
