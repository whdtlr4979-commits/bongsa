import { describe, it, expect } from 'vitest';
import { pdfErrorMessage } from '../../src/pdf/errors';

describe('pdfErrorMessage', () => {
  it('암호가 걸린 PDF', () => {
    expect(pdfErrorMessage(Object.assign(new Error('No password given'), { name: 'PasswordException' }))).toBe('암호가 걸린 PDF입니다. 암호를 푼 뒤 다시 올려 주세요.');
  });
  it('깨졌거나 PDF가 아닌 파일', () => {
    expect(pdfErrorMessage(Object.assign(new Error('Invalid PDF structure.'), { name: 'InvalidPDFException' }))).toBe('PDF 파일이 아니거나 깨진 파일입니다.');
  });
  it('한국어로 만든 우리 오류는 그대로', () => {
    expect(pdfErrorMessage(new Error('쪽이 없는 PDF입니다.'))).toBe('쪽이 없는 PDF입니다.');
  });
  it('그 밖의 영어 오류는 일반 안내로', () => {
    expect(pdfErrorMessage(new Error('Cannot read properties of undefined'))).toBe('이 파일을 읽지 못했습니다. 다시 스캔하거나 직접 입력해 주세요.');
    expect(pdfErrorMessage('x')).toBe('이 파일을 읽지 못했습니다. 다시 스캔하거나 직접 입력해 주세요.');
  });
});
