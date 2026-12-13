import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { answerDatedRental, classifyIntent, extractSlots } from "../src/ai/agents/concierge";
import { parseRentalDates } from "../src/ai/agents/rental-dates";
import type { ToolResult } from "../src/ai/tools";

const now = new Date("2026-12-13T08:00:00Z");
const enquiry = "Can you check availability for an automatic car for 3 passengers, pick-up and drop-off in Dhaka Gulshan, December 16 to 19, 2026, budget under BDT 7,000 per day? Just show the available options and do not make a reservation.";
const range = { pickup: "2026-12-16", dropoff: "2026-12-19", days: 3 };
const user = (content: string) => ({ role: "user" as const, content });
const rental = (slug: string, name: string, pricePerDay: number) => ({ slug, name, pricePerDay, seats: 5, location: "Dhaka Gulshan", transmission: "Automatic" });

function fixture(mode: "available" | "sold-out" | "db-error" = "available") {
  const calls: { name: string; input: unknown }[] = [];
  const tool = async (name: string, input: unknown): Promise<ToolResult> => {
    calls.push({ name, input });
    if (name === "search_vehicles") return { ok: true, data: [rental("toyota-corolla", "Toyota Corolla", 4000), rental("honda-vezel", "Honda Vezel", 6500)] };
    if (name !== "check_availability") throw new Error("Unexpected write or other tool: " + name);
    if (mode === "db-error") return { ok: false, error: "unreachable" };
    const { slug } = input as { slug: string };
    return { ok: true, data: { available: mode === "available" && slug === "toyota-corolla", estimatedTotal: 12000 } };
  };
  return { calls, tool };
}

describe("exact rental windows", () => {
  it("reads named, day-first, and ISO dates and calculates the duration", () => {
    for (const phrase of ["December 16 to 19, 2026", "16–19 December 2026", "2026-12-16 to 2026-12-19", "Dec 16, 2026 through Dec 19, 2026"]) {
      assert.deepEqual(parseRentalDates(phrase, now), range, phrase);
    }
  });
  it("reads labelled dates separated by pickup times or full sentences", () => {
    for (const phrase of [
      "Show available cars in Dhaka Gulshan. Pickup 16 December 2026 at 10 AM, return 19 December 2026 at 10 AM.",
      "Returning on Dec 19, 2026 at 10 AM. Pick up on 16 December at 10 AM.",
      "Pick-up date: 2026-12-16 at 10 am. Drop-off date: December 19 at 10 am.",
    ]) {
      assert.deepEqual(parseRentalDates(phrase, now), range, phrase);
      const slots = extractSlots([user(phrase)]);
      assert.equal(slots.pickupDate, range.pickup);
      assert.equal(slots.dropoffDate, range.dropoff);
      assert.equal(slots.days, 3);
    }
    assert.deepEqual(parseRentalDates("Return 19 December 2026 at 10 AM", now), { pickup: range.dropoff });
    assert.equal(parseRentalDates("Pickup 30 February 2027 at 10 AM. Return 2 March 2027 at 10 AM.", now)?.invalid, true);
  });
  it("handles year boundaries and rejects impossible or backwards dates", () => {
    assert.deepEqual(parseRentalDates("December 30 to January 2, 2027", now), { pickup: "2026-12-30", dropoff: "2027-01-02", days: 3 });
    for (const invalid of ["February 30 to March 2, 2027", "2026-12-19 to 2026-12-16", "December 19 to 16, 2026", "2027-01-01 to 2027-04-15"]) {
      assert.equal(parseRentalDates(invalid, now)?.invalid, true, invalid);
    }
  });
  it("accepts later corrected dates and uses the prior dates when a follow-up has none", () => {
    const first = extractSlots([user(enquiry)]);
    assert.equal(first.days, 3);
    assert.equal(first.pickupDate, range.pickup);
    assert.equal(first.dropoffDate, range.dropoff);
    assert.equal(extractSlots([user(enquiry), user("Are both cars available?")]).dropoffDate, range.dropoff);
    const edited = extractSlots([user(enquiry), user("Actually December 20 to 22, 2026 instead")]);
    assert.equal(edited.dropoffDate, "2026-12-22");
    assert.equal(edited.days, 2);
    assert.equal(edited.budgetPerDay, 7000);
  });
  it("accepts a return date supplied in the next turn or changed on its own", () => {
    const separate = extractSlots([user("Pick-up December 16, 2026"), user("Return December 19, 2026")]);
    assert.equal(separate.pickupDate, range.pickup);
    assert.equal(separate.dropoffDate, range.dropoff);
    assert.equal(separate.days, 3);
    const changed = extractSlots([user(enquiry), user("Return December 21, 2026 instead")]);
    assert.equal(changed.pickupDate, range.pickup);
    assert.equal(changed.dropoffDate, "2026-12-21");
    assert.equal(changed.days, 5);
  });
  it("checks the exact range read-only, excludes sold-out cards and carries the quote into the booking link", async () => {
    const slots = extractSlots([user(enquiry)]);
    const mode = classifyIntent(enquiry, slots);
    assert.equal(mode, "search");
    const { calls, tool } = fixture();
    const reply = await answerDatedRental(slots, mode, tool);
    assert.match(reply!.message, /2026-12-16 to 2026-12-19 \(3 days\)/);
    assert.doesNotMatch(reply!.message, /how many days|Honda/i);
    assert.deepEqual(reply!.vehicles.map((v) => v.trip), [{ pickup: range.pickup, dropoff: range.dropoff, location: "Dhaka Gulshan", total: 12000 }]);
    assert.deepEqual(calls.map((c) => c.name), ["search_vehicles", "check_availability", "check_availability"]);
    assert.deepEqual(calls[1].input, { slug: "toyota-corolla", pickupDate: range.pickup, dropoffDate: range.dropoff });
    assert.equal((calls[0].input as { priceMax: number }).priceMax, 7000);
  });
  it("asks for only the missing return date instead of guessing a booking window", async () => {
    const { tool, calls } = fixture();
    const reply = await answerDatedRental({ pickupDate: "2026-12-16" }, "availability", tool);
    assert.match(reply!.message, /What date will you return/);
    assert.deepEqual(calls, []);
  });
  it("distinguishes sold out from a check failure without inventing available cars", async () => {
    const slots = extractSlots([user(enquiry)]);
    for (const [state, expected] of [["sold-out", /None of/], ["db-error", /couldn't confirm/]] as const) {
      const { tool } = fixture(state);
      const reply = await answerDatedRental(slots, "search", tool);
      assert.match(reply!.message, expected);
      assert.equal(reply!.vehicles.length, 0);
    }
  });
});
