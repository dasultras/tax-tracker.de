/** @type {import('next').NextConfig} */
const nextConfig = {
    output: 'export',
    
    webpack: (config) => {
      // Enable polling based on env variable being set
      // https://github.com/vercel/next.js/issues/36774
      if (process.env.NEXT_WEBPACK_USEPOLLING) {
        config.watchOptions = {
          poll: 1000,
          aggregateTimeout: 300,
        };
      }
      return config;
    },
};

export default nextConfig;
