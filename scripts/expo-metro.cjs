const { getDefaultConfig } = require('expo/metro-config');

module.exports = function createMetroConfig(projectRoot) {
  const config = getDefaultConfig(projectRoot);
  if (process.platform !== 'win32') return config;

  // On this Windows Metro setup, Expo Go's Android HTTP client rejected
  // the chunked multipart response. Use Metro's regular bundle response.
  config.server.enhanceMiddleware = middleware => (request, response, next) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname.endsWith('.bundle') && url.searchParams.get('platform') === 'android') {
      request.headers.accept = 'application/javascript';
    }
    return middleware(request, response, next);
  };
  return config;
};
