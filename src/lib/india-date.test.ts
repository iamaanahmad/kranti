import assert from "node:assert/strict";
import test from "node:test";

import { addDays, indiaMidnightIso, isRealCalendarDate, todayInIndia } from "./india-date";

test("today follows the India calendar day", () => {
  assert.equal(todayInIndia(new Date("2026-11-26T18:29:59Z")), "2026-11-26");
  assert.equal(todayInIndia(new Date("2026-11-26T18:30:00Z")), "2026-11-27");
});

test("only real calendar dates are accepted", () => {
  for (const good of ["2026-11-27", "2028-02-29", "2026-12-31"]) assert.equal(isRealCalendarDate(good), true, good);
  for (const bad of ["2026-02-30", "2027-02-29", "2026-13-01", "2026-00-10", "26-11-2026", "2026-1-1", "", "tomorrow"]) {
    assert.equal(isRealCalendarDate(bad), false, bad);
  }
});

test("a date begins at midnight in India", () => {
  assert.equal(indiaMidnightIso("2026-11-20"), "2026-11-19T18:30:00.000Z");
});

test("days can be added across month and year ends", () => {
  assert.equal(addDays("2026-11-27", 7), "2026-12-04");
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});
