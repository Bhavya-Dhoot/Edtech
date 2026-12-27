import type { NextConfig } from "next";

// The site is a static export that the API server serves from the same address.
// In development, `next dev` maps /projector/ABCD to the /projector page in the same way.
const dev = process.env.NODE_ENV === "development";

const config: NextConfig = {
  reactStrictMode: true,
  images: { unoptimized: true },
  ...(dev
    ? {
        async rewrites() {
          return ["projector", "mic", "teacher", "debug"].map((page) => ({
            source: `/${page}/:code`,
            destination: `/${page}`,
          }));
        },
      }
    : { output: "export" as const }),
};

export default config;
