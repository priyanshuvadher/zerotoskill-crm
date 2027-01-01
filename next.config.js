const nextConfig = {
  poweredByHeader: false,
  output: 'standalone',
  // Certificate template + fonts are read from disk by the API route
  outputFileTracingIncludes: { '/api/[[...path]]': ['./lib/certificate/**/*'] },
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'avatars.githubusercontent.com', pathname: '/**' },
    ],
  },
  // Renamed from experimental.serverComponentsExternalPackages in Next 15
  serverExternalPackages: ['mongodb'],
  webpack(config, { dev }) {
    if (dev) {
      // Reduce CPU/memory from file watching
      config.watchOptions = {
        poll: 2000, // check every 2 seconds
        aggregateTimeout: 300, // wait before rebuilding
        ignored: ['**/node_modules'],
      };
    }
    return config;
  },
  onDemandEntries: {
    maxInactiveAge: 10000,
    pagesBufferLength: 2,
  },
  // Each LMS section has its own address; the server answers all of them with the app, which then opens that section.
  async rewrites() {
    return [{ source: '/:page(dashboard|admissions|students|fees|payments|faculty|batches|courses|lms|assignments|users|roles|community|certificates|settings)', destination: '/' }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // Security: the app cannot be framed by other sites (clickjacking) and the API is same-origin only
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self';" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
