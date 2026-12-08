export const GOOGLE = {
  clientId: '',
  apiKey: '',
  appId: '', // Cloud project number
};

export const isGoogleConfigured = () => Boolean(GOOGLE.clientId && GOOGLE.apiKey && GOOGLE.appId);
