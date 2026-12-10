// Pure helpers for the A2A server auth form. Kept out of the component so the
// serialization logic (which has real branching) can be unit-tested in isolation.

// One source of truth for the form's auth shape, so every input is controlled from the
// first render (no undefined→value warnings) and the form's init sites can't drift apart.
export const EMPTY_AUTH = {
  type: 'none', token: '', header_name: '',
  token_url: '', client_id: '', client_secret: '',
  grant_type: 'client_credentials', refresh_token: '', scope: '',
};

// A displayed secret is masked (not the real value) when it carries the "***" the backend
// inserts (_mask_token). Matches the backend's own restore heuristic (AUTH_SECRET_FIELDS).
export const isMaskedSecret = (v) => typeof v === 'string' && v.includes('***');

// The update endpoint restores stored secrets from their masks. Stateless preview receives no stored secret.
export const buildAuthPayload = (auth, { dropMaskedSecrets = false } = {}) => {
  const keepSecret = (v) => Boolean(v) && !(dropMaskedSecrets && isMaskedSecret(v));
  const out = { type: auth.type };
  const emitSecret = (field) => {
    if (keepSecret(auth[field])) out[field] = auth[field];
  };
  if (auth.type === 'bearer' || auth.type === 'api_key') {
    emitSecret('token');
    if (auth.type === 'api_key' && auth.header_name) out.header_name = auth.header_name;
  } else if (auth.type === 'oauth2') {
    if (auth.token_url) out.token_url = auth.token_url;
    if (auth.client_id) out.client_id = auth.client_id;
    if (auth.grant_type) out.grant_type = auth.grant_type;
    if (auth.scope) out.scope = auth.scope;
    if (auth.grant_type === 'client_credentials') {
      emitSecret('client_secret');
    } else if (auth.grant_type === 'refresh_token') {
      emitSecret('refresh_token');
    }
    if (auth.header_name) {
      out.header_name = auth.header_name;
      emitSecret('token');
    }
  }
  return out;
};
