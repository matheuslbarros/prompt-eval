import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ScoreBadge } from "./score";

describe("ScoreBadge", () => {
  it("renders the score with a tone class", () => {
    render(<ScoreBadge score={8.5} />);
    const badge = screen.getByText("8.5");
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain("text-success");
  });
});
