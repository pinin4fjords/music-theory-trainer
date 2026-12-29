// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { bootApp, button } from "./app-harness.js";

const RUNNING = { id: "aaaaaaa", date: "2026-12-27T08:00:00Z" };

function openData({ running = RUNNING, latest = async () => running } = {}) {
  const update = { running, latest: vi.fn(latest), refresh: vi.fn() };
  const { router } = bootApp({ update });
  router.navigate("data");
  return { ...update, router };
}

const card = () => document.querySelector(".app-version-card").textContent;

describe("App version, under Your data", () => {
  it("names the running build and says when it is the latest", async () => {
    openData();
    expect(card()).toContain("Build aaaaaaa, 27 December 2026");
    await vi.waitFor(() => expect(card()).toContain("This is the latest version."));
  });

  it("says when the site has a newer build", async () => {
    openData({ latest: async () => ({ id: "bbbbbbb", date: "2026-12-28T08:00:00Z" }) });
    await vi.waitFor(() => expect(card()).toContain("A newer version is ready."));
  });

  it("checks again when the app comes back to the front, until the page is left", async () => {
    const { latest, router } = openData();
    await vi.waitFor(() => expect(card()).toContain("This is the latest version."));
    latest.mockResolvedValue({ id: "bbbbbbb", date: "2026-12-28T08:00:00Z" });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(card()).toContain("A newer version is ready."));
    router.navigate("home");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(latest).toHaveBeenCalledTimes(2);
  });

  it("says when it couldn't check, and can be refreshed all the same", async () => {
    const update = openData({ latest: async () => { throw new TypeError("offline"); } });
    await vi.waitFor(() => expect(card()).toContain("Couldn't check for a newer version."));
    button(/^Refresh the app$/).click();
    expect(update.refresh).toHaveBeenCalledOnce();
    expect(button(/^Refreshing…$/).disabled).toBe(true);
  });

  it("has no build to compare in a working copy", () => {
    const update = openData({ running: { id: "", date: "" } });
    expect(card()).toContain("Development copy");
    expect(update.latest).not.toHaveBeenCalled();
  });
});
