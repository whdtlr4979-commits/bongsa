import { describe, it, expect, beforeEach, vi } from 'vitest';
import { parseDeploymentId, sharedLink, deploymentFromLocation, rememberCode, recallCode, forgetCode } from '../../src/shared/link';

const ID = 'AKfycbx_abcdefghijklmnopqrstu';
const storage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, m };
};

describe('link', () => {
  it('웹 앱 주소나 배포 ID에서 ID만 꺼낸다', () => {
    expect(parseDeploymentId(`https://script.google.com/macros/s/${ID}/exec`)).toBe(ID);
    expect(parseDeploymentId(`  https://script.google.com/a/macros/school.example/s/${ID}/exec  `)).toBe(ID);
    expect(parseDeploymentId(ID)).toBe(ID);
  });
  it('다른 주소나 짧은 ID는 받지 않는다', () => {
    expect(parseDeploymentId(`https://evil.example/macros/s/${ID}/exec`)).toBeNull();
    expect(parseDeploymentId(`http://script.google.com/macros/s/${ID}/exec`)).toBeNull();
    expect(parseDeploymentId('https://script.google.com/macros/s/short/exec')).toBeNull();
    expect(parseDeploymentId('short_id')).toBeNull();
    expect(parseDeploymentId(`${ID}/../x`)).toBeNull();
  });
  it('공유 링크에는 배포 ID만 들어가고 코드는 없다', () => {
    expect(sharedLink(ID)).toBe(`https://whdtlr4979-commits.github.io/bongsa/?s=${ID}`);
    expect(deploymentFromLocation(`?s=${ID}`)).toBe(ID);
    expect(deploymentFromLocation('?s=bad')).toBeNull();
    expect(deploymentFromLocation('')).toBeNull();
  });
  describe('코드 기억', () => {
    let session: ReturnType<typeof storage>, local: ReturnType<typeof storage>;
    beforeEach(() => { session = storage(); local = storage(); vi.stubGlobal('sessionStorage', session); vi.stubGlobal('localStorage', local); });
    it('기억하기를 고르지 않으면 이 탭(sessionStorage)에만 둔다', () => {
      rememberCode(ID, 'abc123', false);
      expect(session.m.get(`volunteer-hours.code.${ID}`)).toBe('abc123');
      expect(local.m.size).toBe(0);
      expect(recallCode(ID)).toBe('abc123');
    });
    it('기억하기를 고르면 localStorage에 두고, 나가면 둘 다 지운다', () => {
      rememberCode(ID, 'abc123', true);
      expect(local.m.get(`volunteer-hours.code.${ID}`)).toBe('abc123');
      expect(recallCode(ID)).toBe('abc123');
      forgetCode(ID);
      expect(recallCode(ID)).toBeNull();
      expect(local.m.size + session.m.size).toBe(0);
    });
  });
});
