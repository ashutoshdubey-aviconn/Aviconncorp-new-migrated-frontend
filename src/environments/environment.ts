export const environment = {
  production: false,
  // Use the canonical backend hostname (matches production/staging):
  // All APIs on the test server (decided 2026-11-17). Main was: 'https://asem.aviconncorp.com/api/'
  apiUrl: 'http://43.204.53.81/api/',
  // Alarm endpoints (alarmList/, alarmListDetail/, alarmTypeApi/, alarmapi/,
  // snapshot/, consumptionAlarms/, gateway-status/, meter-disconnections/).
  // Plain HTTP: the server's certificate is for asem.aviconncorp.com, not this
  // IP, so https:// is rejected by browsers. Over HTTP the login token is sent
  // unencrypted, and an HTTPS-hosted dashboard will block these calls as mixed
  // content. Switch to an https:// hostname once the server has one.
  alarmApiUrl: 'http://43.204.53.81/api/',
};

