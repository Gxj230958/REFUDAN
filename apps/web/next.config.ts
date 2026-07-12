import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/agent-studio",
        destination: "/workspace/studio",
        permanent: true,
      },
      {
        source: "/senior-inbox",
        destination: "/workspace/inbox",
        permanent: true,
      },
      {
        source: "/admin/school-metrics",
        destination: "/workspace/admin/school-metrics",
        permanent: true,
      },
      {
        source: "/admin/audit-center",
        destination: "/workspace/admin/audit-center",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
