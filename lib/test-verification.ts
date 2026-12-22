export const DEFAULT_TEST_VERIFICATION_CODE = '123456';

export function isTestVerificationEnabled() {
  return process.env.NODE_ENV !== 'production' || Boolean(process.env.FEWORI_TEST_VERIFICATION_CODE?.trim());
}

export function getTestVerificationCode() {
  return process.env.FEWORI_TEST_VERIFICATION_CODE?.trim() || DEFAULT_TEST_VERIFICATION_CODE;
}

export function verifyTestCode(code: string) {
  if (!isTestVerificationEnabled()) return false;
  return code.trim() === getTestVerificationCode();
}
