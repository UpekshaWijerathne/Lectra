// @vitest-environment jsdom

import React from "react";

import {
  describe,
  it,
  expect,
  afterEach,
} from "vitest";

import {
  render,
  screen,
  cleanup,
} from "@testing-library/react";

import "@testing-library/jest-dom/vitest";

// Basic Welcome component
function Welcome() {
  return (
    <h1>
      Welcome to Lectra
    </h1>
  );
}

// Frontend basic tests
describe("Lectra Frontend Tests", () => {

  afterEach(() => {
    cleanup();
  });

  it("TC-F01: displays the welcome heading", () => {
    render(<Welcome />);

    expect(
      screen.getByRole("heading", {
        name: "Welcome to Lectra",
      })
    ).toBeInTheDocument();
  });

  it("TC-F02: displays the correct heading level", () => {
    render(<Welcome />);

    const heading =
      screen.getByRole("heading", {
        level: 1,
      });

    expect(heading).toHaveTextContent(
      "Welcome to Lectra"
    );
  });

});