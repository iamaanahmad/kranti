import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

function buildIdentity(): { revision: string; source: string; deploymentId: string } {
  const deploymentId = process.env.APPWRITE_SITE_DEPLOYMENT;
  const validDeploymentId = deploymentId && /^[a-zA-Z0-9._-]{1,128}$/.test(deploymentId)
    ? deploymentId
    : "";

  // Appwrite Sites provides the source commit for Git deployments, even when
  // the builder does not include .git in the checkout.
  const appwriteRevision = process.env.APPWRITE_VCS_COMMIT_HASH;
  if (appwriteRevision && /^[0-9a-f]{40}$/i.test(appwriteRevision)) {
    return { revision: appwriteRevision.toLowerCase(), source: "commit", deploymentId: validDeploymentId };
  }

  try {
    const revision = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (/^[0-9a-f]{40}$/.test(revision)) {
      return { revision, source: "commit", deploymentId: validDeploymentId };
    }
  } catch {
    // Some deployment builders omit .git; use their commit environment instead.
  }

  const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA;
  if (revision && /^[0-9a-f]{40}$/i.test(revision)) {
    return { revision: revision.toLowerCase(), source: "commit", deploymentId: validDeploymentId };
  }

  if (validDeploymentId) {
    return { revision: `deployment:${validDeploymentId}`, source: "deployment", deploymentId: validDeploymentId };
  }

  return { revision: `build:${randomUUID()}`, source: "build", deploymentId: "" };
}

const identity = buildIdentity();
const buildTime = new Date().toISOString();

const nextConfig: NextConfig = {
  env: {
    KRANTI_BUILD_REVISION: identity.revision,
    KRANTI_BUILD_REVISION_SOURCE: identity.source,
    KRANTI_BUILD_DEPLOYMENT_ID: identity.deploymentId,
    KRANTI_BUILD_TIME: buildTime,
  },
  // ── non-www → www canonical redirect ─────────────────────────────────────
  // The app is hosted at www.kranti.org.in (confirmed working in GSC).
  // Redirect bare domain traffic to www so all signals consolidate on one URL.
  // This also fixes: GSC "Alternative page with proper canonical tag" issue.
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "kranti.org.in" }],
        destination: "https://www.kranti.org.in/:path*",
        permanent: true, // 301 — passes link equity to canonical
      },
    ];
  },

  // ── Security & caching headers ─────────────────────────────────────────────
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Kranti-Revision", value: identity.revision }],
      },
      {
        // Allow public pages to be cached by CDN and browser
        source: "/((?!api|_next|sign-in|sign-up|dashboard|admin|issues|issue/new|petition/new|campaign/new|report/new).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=3600, stale-while-revalidate=86400",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // Auth and private pages: never cache
        source: "/(sign-in|sign-up|dashboard|admin)(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate",
          },
        ],
      },
      {
        // Issue details may include review-pending content for the creator.
        source: "/issues/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
      {
        // Petition details may include review-pending content for the creator.
        source: "/petitions/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
