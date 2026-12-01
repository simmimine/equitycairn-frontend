import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ContextPanel } from "./context-panel";

const companies = [
  { ticker: "AAPL", name: "Apple Inc.", shown: true },
  { ticker: "ZZZZ", name: null, shown: true },
];

describe("ContextPanel", () => {
  it("explains where the tickers came from", () => {
    render(<ContextPanel companies={companies} />);
    const panel = screen.getByRole("complementary", {
      name: "Coverage at a glance",
    });
    expect(
      within(panel).getByRole("heading", { name: "Coverage at a glance" }),
    ).toBeInTheDocument();
    expect(panel).toHaveTextContent(
      "Your feed follows the tickers you selected during onboarding.",
    );
  });

  it("lists each company, with only the ticker when the name is unknown", () => {
    render(<ContextPanel companies={companies} />);
    const [apple, unknown] = screen.getAllByRole("listitem");
    expect(apple).toHaveTextContent("AAPL");
    expect(apple).toHaveTextContent("Apple Inc.");
    expect(unknown).toHaveTextContent(/^ZZZZ$/);
  });

  it("links to the watchlist page", () => {
    render(<ContextPanel companies={companies} />);
    expect(
      screen.getByRole("link", { name: /manage watchlist/i }),
    ).toHaveAttribute("href", "/watchlist");
  });

  it("renders a 50-ticker watchlist", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({
      ticker: `T${i}`,
      name: `Company ${i}`,
      shown: true,
    }));
    render(<ContextPanel companies={many} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(50);
  });

  it("sets the heading in 16px bold", () => {
    render(<ContextPanel companies={companies} />);
    expect(screen.getByRole("heading")).toHaveClass("text-base", "font-bold");
  });

  it("gives the manage link a focus ring and a 24px target", () => {
    render(<ContextPanel companies={companies} />);
    expect(screen.getByRole("link", { name: /manage watchlist/i })).toHaveClass(
      "focus-visible:ring-3",
      "py-1",
      "-my-1",
    );
  });
});
