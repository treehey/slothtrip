import { describe, expect, it } from "vitest";
import {
  selectBookingReliability,
  selectGeoReliability,
  selectMoneyReliability,
  selectTransportReliability
} from "./index.js";

describe("reliability selectors", () => {
  it("maps geo facts conservatively", () => {
    expect(
      selectGeoReliability({
        id: "p1",
        name: "P",
        geo: { latitude: 1, longitude: 1, source: "manual" }
      }).label
    ).toBe("confirmed");
    expect(
      selectGeoReliability({
        id: "p1",
        name: "P",
        geo: { latitude: 1, longitude: 1, source: "provider" }
      }).label
    ).toBe("reference");
    expect(selectGeoReliability({ id: "p1", name: "P", match_status: "auto_matched" }).label).toBe(
      "estimated"
    );
    expect(selectGeoReliability({ id: "p1", name: "P" }).label).toBe("pending");
  });
  it("keeps route state independent and treats missing/failed as pending", () => {
    const base = {
      id: "s",
      dayId: "d",
      destinationItemId: "i",
      mode: "walk" as const,
      locked: false,
      fileSource: "map" as const,
      extensions: {}
    };
    expect(
      selectTransportReliability({
        ...base,
        origin: "provider",
        status: "stale",
        fileStatus: "verified"
      })
    ).toEqual({ label: "confirmed", routeStatus: "stale" });
    expect(
      selectTransportReliability({
        ...base,
        origin: "ai",
        status: "current",
        fileStatus: "suggested"
      }).label
    ).toBe("estimated");
    expect(
      selectTransportReliability({ ...base, origin: "provider", status: "failed" }).label
    ).toBe("pending");
  });
  it("keeps payment and booking business states alongside labels", () => {
    expect(
      selectMoneyReliability({
        id: "e",
        category: "other",
        money: { amount: 1, currency: "CNY", certainty: "paid" },
        booking_status: "paid"
      })
    ).toEqual({ label: "confirmed", paymentStatus: "paid" });
    expect(
      selectMoneyReliability({ id: "e", category: "other", money: { amount: 1, currency: "CNY" } })
        .label
    ).toBe("pending");
    expect(selectBookingReliability({ status: "booked" })).toEqual({
      label: "confirmed",
      bookingStatus: "booked"
    });
    expect(selectBookingReliability({ status: "not_required" })).toEqual({
      bookingStatus: "not_required"
    });
  });
});
