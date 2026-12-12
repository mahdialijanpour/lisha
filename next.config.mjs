export default {
  devIndicators: false,
  skipTrailingSlashRedirect: true,
  serverExternalPackages: ['pg'],
  poweredByHeader: false,
  outputFileTracingExcludes: { '/*': ['./.sites-local/**/*', './data/**/*', './assets-original/**/*'] },
};
