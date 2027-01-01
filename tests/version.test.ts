import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { existsSync, readFileSync } from 'node:fs';
import { APP_VERSION } from '../src/lib/version';

describe('v2.0.22 버전 표기 · 서비스워커 캐시 · 아이콘/파비콘', () => {
  it('앱 버전은 v2.0.24 이고 서비스워커 캐시도 study-allowance-shell-v2.0.24 로 범프됐다', () => {
    expect(APP_VERSION).toBe('v2.0.24');
    const sw = readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain("study-allowance-shell-v2.0.24");
    expect(sw).not.toContain('study-allowance-shell-v2.0.9');
    expect(sw).toContain("new URL('favicon.ico', BASE_URL)");
    expect(sw).toContain("new URL('quotes.json', BASE_URL)");
  });

  it('package.json · package-lock.json 버전도 2.0.23 다', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    expect(pkg.version).toBe('2.0.24');
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { version: string };
    expect(lock.version).toBe('2.0.24');
  });

  it('실제 favicon.ico 와 새 아이콘 파일이 존재하고, index.html 이 /favicon.ico 를 가리킨다', () => {
    expect(existsSync('public/favicon.ico')).toBe(true);
    const ico = readFileSync('public/favicon.ico');
    // ICO 헤더: reserved(0) + type(1=icon)
    expect(ico[0]).toBe(0);
    expect(ico[1]).toBe(0);
    expect(ico[2]).toBe(1);
    expect(ico[3]).toBe(0);
    for (const file of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) {
      expect(existsSync(`public/icons/${file}`)).toBe(true);
    }
    expect(existsSync('public/mascot/dino-mark.png')).toBe(true);
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('href="/favicon.ico"');
  });
});
