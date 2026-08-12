import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./App.js";

describe("SlothTrip Studio M3 shell", () => {
  it("shows the project, current Schema, and M3 persistence scope", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "SlothTrip Studio" })).toBeInTheDocument();
    expect(screen.getByText("TripSpec 1.1.0")).toBeInTheDocument();
    expect(
      screen.getByText("Local persistence complete; M4 visual workbench next")
    ).toBeInTheDocument();
  });
});
