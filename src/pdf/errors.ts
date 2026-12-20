const GENERIC = '이 파일을 읽지 못했습니다. 다시 스캔하거나 직접 입력해 주세요.';

/** 확인서 읽기 오류를 선생님이 볼 한국어 안내로 바꾼다. */
export function pdfErrorMessage(e: unknown): string {
  if (!(e instanceof Error)) return GENERIC;
  if (e.name === 'PasswordException') return '암호가 걸린 PDF입니다. 암호를 푼 뒤 다시 올려 주세요.';
  if (e.name === 'InvalidPDFException' || e.name === 'MissingPDFException') return 'PDF 파일이 아니거나 깨진 파일입니다.';
  return /[가-힣]/.test(e.message) ? e.message : GENERIC;
}
