// qrcode@1.5.4 — 브라우저 번들(lib/browser.js)이 내보내는 create() 만 최소 선언한다.
// (공식 @types/qrcode 는 @types/node 를 끌어들여 테스트의 node 내장 모듈 타입 전제를 바꾸므로 쓰지 않는다)
declare module 'qrcode' {
  export interface QRCodeOptions {
    version?: number;
    errorCorrectionLevel?: 'low' | 'medium' | 'quartile' | 'high' | 'L' | 'M' | 'Q' | 'H';
    maskPattern?: number;
    toSJISFunc?: (codePoint: string) => number;
  }
  export interface QRCodeModules {
    size: number;
    data: Uint8Array;
  }
  export interface QRCodeSymbol {
    modules: QRCodeModules;
    version: number;
    maskPattern: number;
  }
  export function create(text: string, options?: QRCodeOptions): QRCodeSymbol;
}
