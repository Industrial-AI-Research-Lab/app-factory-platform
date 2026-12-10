// Pure helper for the A2A page's failure alerts. Kept out of the component so
// it can be unit-tested in isolation, same reason as a2aAuthForm.js.

import { maskBrand } from '../utils/brand.js';
import { API_ERROR_KEYS, localizeApiError } from '../localization/apiError.js';

export function describeError(prefix, text) {
  return `${prefix}: ${maskBrand(text)}`;
}

export function describeApiError(t, fallbackKey, error) {
  if (Object.hasOwn(API_ERROR_KEYS, error?.code ?? error?.detail?.code)) {
    return localizeApiError(t, error, fallbackKey);
  }
  if (error?.status === 422 && Array.isArray(error.detail)) {
    const authInvalid = error.detail.some(issue => issue?.loc?.[0] === 'body' && issue.loc[1] === 'auth');
    const hint = t(authInvalid ? 'adminUi.a2aValidationAuth' : 'adminUi.a2aValidationForm');
    return describeError(t(fallbackKey), hint);
  }
  return error?.message ? describeError(t(fallbackKey), error.message) : t(fallbackKey);
}
