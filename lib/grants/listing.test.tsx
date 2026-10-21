import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrantListing } from "@/components/grants/GrantListing";
import { grantRead } from "@/lib/grants/listing";

const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("grant listing", () => {
  it("reads the stored synopsis, eligibility and facts once, and only links http(s)", () => {
    const read = grantRead({
      description: "Supports family therapy for court-referred families.",
      assistance_listing: "93.590",
      posted_date: "2026-09-15",
      eligibility: {
        applicant_types: ["nonprofits_non_higher_education_with_501c3", "state_governments"],
        funding_categories: ["health"],
        is_cost_sharing: false,
        applicant_eligibility_description: "Nonprofits serving families in Utah.",
        description: "Supports family therapy for court-referred families.",
      },
      raw: { opportunity_number: "HHS-2026-1", opportunity_status: "posted", category: "discretionary", additional_info_url: "grants.gov", agency_contact_description: "Write to the office.", agency_email_address: "grants@example.test", expected_number_of_awards: 12, funding_instruments: ["grant"],
        opportunity_assistance_listings: [{ assistance_listing_number: "93.590", program_title: "Community-Based Child Abuse Prevention Grants" }],
        summary: { summary_description: "A second copy that must not replace the column.", applicant_eligibility_description: "Nonprofits serving families in Utah." } },
    });
    expect(read.description).toBe("Supports family therapy for court-referred families.");
    expect(read.eligibility).toBe("Nonprofits serving families in Utah.");
    expect(read.facts).toEqual([
      { label: "Who may apply", value: "Nonprofits non higher education with 501c3, State governments" },
      { label: "Pays for", value: "Health" },
      { label: "Cost sharing", value: "Not required" },
      { label: "Assistance listing", value: "93.590 · Community-Based Child Abuse Prevention Grants" },
      { label: "Posted", value: "Sep 15, 2026" },
      { label: "Opportunity number", value: "HHS-2026-1" },
      { label: "Status", value: "Posted" },
      { label: "Category", value: "Discretionary" },
      { label: "Funding instrument", value: "Grant" },
      { label: "Awards expected", value: "12" },
      { label: "More information", value: "grants.gov" },
    ]);
    expect(read.contact).toBe("Write to the office.\ngrants@example.test");
    expect(read.link).toBeNull();
    expect(grantRead({ raw: { additional_info_url: "https://example.test/nofo", additional_info_url_description: "Full announcement" } }).link).toEqual({ href: "https://example.test/nofo", label: "Full announcement" });
    expect(grantRead({ raw: { url: "javascript:alert(1)" } }).link).toBeNull();
    expect(grantRead({}).description).toBeNull();
  });

  it("shows the synopsis and says when the listing did not load", () => {
    const body = text(renderToStaticMarkup(<GrantListing read={grantRead({ description: "Court-involved families in Utah." })} />));
    expect(body).toContain("The grant Description Court-involved families in Utah.");
    expect(text(renderToStaticMarkup(<GrantListing read={null} />))).toContain("The listing text could not be loaded.");
    expect(text(renderToStaticMarkup(<GrantListing read={grantRead({})} />))).toContain("No description is stored for this listing.");
  });
});
