import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import OpenChallengesMatchBanner from "./OpenChallengesMatchBanner";

describe("OpenChallengesMatchBanner", () => {
  it("renders nothing when metaGameCount is zero", () => {
    const { container } = render(
      <MemoryRouter>
        <OpenChallengesMatchBanner
          metaGame="abande"
          gameDisplayName="Abande"
          metaGameCount={0}
          variantCount={0}
          onDismiss={() => {}}
        />
      </MemoryRouter>
    );
    expect(container.firstChild).toBeNull();
  });

  it("shows counts and link when metaGameCount is positive", () => {
    render(
      <MemoryRouter>
        <OpenChallengesMatchBanner
          metaGame="abande"
          gameDisplayName="Abande"
          metaGameCount={3}
          variantCount={1}
          onDismiss={() => {}}
        />
      </MemoryRouter>
    );
    expect(screen.getByTestId("new-challenge-open-banner")).toBeTruthy();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/challenges/abande");
  });
});