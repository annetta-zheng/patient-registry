import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/utils";
import { AppLayout } from "./AppLayout";

let isBroken: boolean;

function Fragile() {
  if (isBroken) throw new Error("render failed");
  return <h1>Recovered</h1>;
}

beforeEach(() => {
  isBroken = true;
  // React reports a caught render error to the console; keep the test output readable.
  vi.spyOn(console, "error").mockImplementation(() => {});
  renderWithProviders(
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/patients" element={<h1>All patients</h1>} />
        <Route path="/fragile" element={<Fragile />} />
      </Route>
    </Routes>,
    { route: "/fragile" },
  );
});

it("shows a message for a page that cannot render, and recovers on Try again", async () => {
  expect(screen.getByRole("alert")).toHaveTextContent("This page could not be shown");

  isBroken = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(screen.getByRole("heading", { name: "Recovered" })).toBeInTheDocument();
});

it("keeps the header, whose link leads back to a working page", async () => {
  await userEvent.click(screen.getByRole("link", { name: "Patient Records" }));

  expect(screen.getByRole("heading", { name: "All patients" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
