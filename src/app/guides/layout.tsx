import type { Metadata } from "next";
import { siteGuides } from "@/lib/site-content";
import { SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Civic Complaint Guides: Local Services, RTI and More",
  description:
    "Find steps for local-service complaints, evidence, escalation, RTI, FIR, consumer complaints, and CPGRAMS in India.",
  keywords: [
    "RTI application India",
    "how to file FIR India",
    "consumer complaint India",
    "CPGRAMS grievance portal",
    "civic rights India",
    "citizen guide India",
    "RTI template",
    "consumer court India",
  ],
  alternates: {
    canonical: "/guides",
  },
  openGraph: {
    title: "Civic Complaint Guides: Local Services, RTI and More | Kranti",
    description:
      "Find steps for local-service complaints, evidence, escalation, RTI, FIR, consumer complaints, and CPGRAMS in India.",
    url: `${SITE_URL}/guides`,
    type: "website",
  },
};

export default function GuidesLayout({ children }: { children: React.ReactNode }) {
  const itemListLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Citizen Guides — Kranti",
    description: "Civic guides for Indian citizens on local services, RTI, FIR, consumer complaints, evidence, CPGRAMS, and escalation",
    url: `${SITE_URL}/guides`,
    numberOfItems: siteGuides.length,
    itemListElement: siteGuides.map((guide, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      item: {
        "@type": "Article",
        headline: guide.title,
        description: guide.summary,
        url: `${SITE_URL}/guides/${guide.slug}`,
      },
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListLd) }}
      />
      {children}
    </>
  );
}
