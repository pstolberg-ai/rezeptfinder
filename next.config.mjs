/** @type {import('next').NextConfig} */
const nextConfig = {
  // The recipe CSVs are read at runtime; make sure they ship with the serverless functions.
  outputFileTracingIncludes: {
    "/api/**": ["./data/**"],
  },
};
export default nextConfig;
