// MediaPipe(TFLite) WASM 로더가 정보성 줄을 console.error 로 찍는 경우가 있어
// (예: 'INFO: Created TensorFlow Lite XNNPACK delegate for CPU.') 그 접두사만 조용히 넘긴다.
// 진짜 오류(다른 모든 console.error)는 그대로 전달한다.

let installed = false;

export function silenceTfliteInfoLogs(): void {
  if (installed || typeof console === 'undefined' || typeof console.error !== 'function') return;
  installed = true;
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === 'string' && first.startsWith('INFO: Created TensorFlow Lite')) return;
    original(...args);
  };
}
