// Build for the test server (ng build --configuration testserver): the app is
// served by the test server's nginx, which proxies /api/ to its Django, so every
// call (login, data and alarms) goes to the test server and its database.
export const environment = {
  production: true,
  apiUrl: '/api/',
  alarmApiUrl: '/api/',
};
