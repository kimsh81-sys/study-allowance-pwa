/**
 * 공부하면 용돈줌 v2.0.19 — 공부 중 이탈 OS 알림 헬퍼
 *
 * · 공부 세션 중 창을 닫거나 백그라운드로 가면 `공부중이에요~!!` 알림을 띄운다.
 * · 10분이 지나 자동 반영·종료되면 `공부 시간이 반영되었어요!` 완료 알림을 시도한다.
 * · 권한이 `granted` 일 때만 띄우고, Service Worker `registration.showNotification` 우선 ·
 *   실패하면 `new Notification` 폴백. iOS Safari(비-홈화면)·권한 거부·미지원 환경은
 *   에러 없이 조용히 넘어간다.
 * · 권한 팝업은 앱이 스스로 띄우지 않는다 — 공부용 첫 화면의 한 줄 `알림 켜기` 버튼(사용자 탭)에서만 요청한다.
 */

export type NotifyPermission = 'granted' | 'denied' | 'default' | 'unsupported';

/** 이탈 알림 제목 — 사용자 지정 문구 */
export const LEAVE_NOTIFY_TITLE = '공부중이에요~!!';
/** 이탈 알림 본문 */
export const LEAVE_NOTIFY_BODY =
  '잠시 나가셨어요. 10분 안에 돌아오지 않으면 지금까지 공부한 시간만 반영되고 종료돼요.';
/** 10분 경과 자동 반영 완료 알림 제목 */
export const LEAVE_DONE_NOTIFY_TITLE = '공부 시간이 반영되었어요!';
/** 10분 경과 자동 반영 완료 알림 본문 */
export const LEAVE_DONE_NOTIFY_BODY = '잠시 나가 있던 시간은 빼고, 이탈 직전까지 공부한 시간만 반영했어요.';

export const LEAVE_NOTIFY_TAG = 'study-allowance-leave';
export const LEAVE_DONE_NOTIFY_TAG = 'study-allowance-leave-done';

/** 알림 클릭 시 열 첫 화면 경로 (앱 첫 화면 /start) */
export const NOTIFY_CLICK_START_PATH = 'start';

export interface NotifyPayload {
  title: string;
  body: string;
  tag: string;
  /** 알림 클릭 시 열 상대 경로 (기본: 첫 화면 start) */
  url?: string;
}

export interface NotifyOptions {
  /** Service Worker 등록 객체 (주입용 — 기본은 navigator.serviceWorker) */
  registration?: Pick<ServiceWorkerRegistration, 'showNotification'> | null;
  /** DOM Notification 생성자 (주입용 — 기본은 전역 Notification) */
  NotificationCtor?: typeof Notification | null;
  /** 아이콘 기준 URL (기본: import.meta.env.BASE_URL) */
  baseUrl?: string;
}

export function getNotifyPermission(): NotifyPermission {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
    const p = Notification.permission;
    if (p === 'granted' || p === 'denied' || p === 'default') return p;
    return 'unsupported';
  } catch {
    return 'unsupported';
  }
}

/** 사용자 탭(제스처) 안에서만 호출한다 — 알림 권한을 1회 요청 */
export async function requestNotifyPermission(): Promise<NotifyPermission> {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
    if (typeof Notification.requestPermission !== 'function') return getNotifyPermission();
    const result = await Notification.requestPermission();
    if (result === 'granted' || result === 'denied' || result === 'default') return result;
    return getNotifyPermission();
  } catch {
    return 'unsupported';
  }
}

function resolveBaseUrl(baseUrl?: string): string {
  let base = baseUrl;
  if (base == null) {
    try {
      base = (import.meta.env && import.meta.env.BASE_URL) || '/';
    } catch {
      base = '/';
    }
  }
  return base.endsWith('/') ? base : `${base}/`;
}

function notificationOptions(payload: NotifyPayload, base: string): NotificationOptions & { renotify?: boolean } {
  const icon = `${base}icons/icon-192.png`;
  return {
    body: payload.body,
    tag: payload.tag,
    renotify: true,
    icon,
    badge: icon,
    data: { url: `${base}${payload.url ?? NOTIFY_CLICK_START_PATH}` },
  };
}

async function resolveRegistration(): Promise<Pick<ServiceWorkerRegistration, 'showNotification'> | null> {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
    const sw = navigator.serviceWorker;
    if (!sw) return null;
    if (typeof sw.getRegistration === 'function') {
      const existing = await sw.getRegistration();
      if (existing && typeof existing.showNotification === 'function') return existing;
    }
    const ready = await sw.ready;
    return ready && typeof ready.showNotification === 'function' ? ready : null;
  } catch {
    return null;
  }
}

/**
 * OS 알림 표시 — 권한 granted 일 때만 시도하고 실패는 모두 조용히 삼킨다.
 * Service Worker 등록이 있으면 `registration.showNotification`, 없으면 `new Notification` 폴백.
 */
export async function showStudyNotification(
  payload: NotifyPayload,
  options: NotifyOptions = {},
): Promise<boolean> {
  const base = resolveBaseUrl(options.baseUrl);
  const permission = getNotifyPermission();
  const hasInjected = options.registration != null || options.NotificationCtor != null;
  if (!hasInjected && permission !== 'granted') return false;

  // 1) Service Worker 알림 우선 (백그라운드·잠금 화면에서도 뜬다)
  try {
    const reg = options.registration ?? (await resolveRegistration());
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(payload.title, notificationOptions(payload, base));
      return true;
    }
  } catch {
    // SW 알림 실패 → 아래 new Notification 폴백
  }

  // 2) new Notification 폴백 (iOS Safari 비-홈화면에서는 생성자가 던질 수 있어 try/catch)
  try {
    const Ctor =
      options.NotificationCtor ?? (typeof Notification !== 'undefined' ? Notification : null);
    if (typeof Ctor === 'function') {
      new Ctor(payload.title, notificationOptions(payload, base));
      return true;
    }
  } catch {
    // 미지원·권한 거부 환경 — 조용히 무시
  }
  return false;
}

/** 이탈 알림 — `공부중이에요~!!` */
export function notifyStudyLeft(options?: NotifyOptions): Promise<boolean> {
  return showStudyNotification(
    { title: LEAVE_NOTIFY_TITLE, body: LEAVE_NOTIFY_BODY, tag: LEAVE_NOTIFY_TAG },
    options,
  );
}

/** 10분 경과 자동 반영 완료 알림 — `공부 시간이 반영되었어요!` */
export function notifyStudyAutoFinished(options?: NotifyOptions): Promise<boolean> {
  return showStudyNotification(
    { title: LEAVE_DONE_NOTIFY_TITLE, body: LEAVE_DONE_NOTIFY_BODY, tag: LEAVE_DONE_NOTIFY_TAG },
    options,
  );
}
