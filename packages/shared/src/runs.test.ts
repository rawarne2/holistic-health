import { describe, expect, it } from "vitest";

import {
  climbText,
  distanceText,
  paceText,
  parseDistance,
  RUN_KINDS,
  runProblem,
  runTime,
  runTitle,
  splitRows,
} from "./runs";

const FIVE_ONE = 8207.65; // 5.1 mi

describe("the numbers of a run, ready to read", () => {
  it("writes the time", () => {
    expect(runTime(2540)).toBe("42:20");
    expect(runTime(3725)).toBe("1:02:05");
    expect(runTime(45)).toBe("0:45");
  });

  it("writes the distance in either unit, without needless zeros", () => {
    expect(distanceText(FIVE_ONE, "mi")).toBe("5.1 mi");
    expect(distanceText(FIVE_ONE, "km")).toBe("8.21 km");
    expect(distanceText(8046.72, "mi")).toBe("5 mi");
  });

  it("works out the pace, and rounds the whole of it", () => {
    expect(paceText(FIVE_ONE, 2540, "mi")).toBe("8:18 /mi");
    expect(paceText(FIVE_ONE, 2540, "km")).toBe("5:09 /km");
    expect(paceText(1609.344, 479.6, "mi")).toBe("8:00 /mi"); // never "7:60"
  });

  it("writes the climb in feet beside miles and meters beside kilometers", () => {
    expect(climbText(26, "mi")).toBe("+85 ft");
    expect(climbText(26, "km")).toBe("+26 m");
    expect(climbText(0, "mi")).toBe("+0 ft");
  });
});

describe("parseDistance", () => {
  it("reads a typed distance as meters, with a point or a comma", () => {
    expect(parseDistance("5.1", "mi")).toBe(FIVE_ONE);
    expect(parseDistance("5,1", "mi")).toBe(FIVE_ONE);
    expect(parseDistance(" 10 ", "km")).toBe(10_000);
    expect(parseDistance("200", "mi")).toBe(321_868.8);
  });

  it("is null for anything else, and outside the limits", () => {
    for (const bad of ["", "abc", "0", "-3", "201", "5.1.2", "1e3", "."]) expect(parseDistance(bad, "mi")).toBeNull();
    expect(parseDistance("322", "km")).toBeNull();
    // Rounds to nothing.
    expect(parseDistance("0.000001", "mi")).toBeNull();
  });
});

describe("splitRows", () => {
  it("keeps the unit the splits were made in", () => {
    expect(splitRows({ split_unit: "km", splits: [{ meters: 1000, seconds: 301 }, { meters: 400, seconds: 118 }] })).toEqual([
      { label: "Km 1", time: "5:01" },
      { label: "Last 0.4 km", time: "1:58" },
    ]);
  });

  it("numbers a last split that is as good as whole", () => {
    expect(splitRows({ split_unit: "mi", splits: [{ meters: 1609.34, seconds: 500 }, { meters: 1605, seconds: 499 }] })).toEqual([
      { label: "Mile 1", time: "8:20" },
      { label: "Mile 2", time: "8:19" },
    ]);
  });

  it("is empty without splits", () => expect(splitRows({ split_unit: null, splits: [] })).toEqual([]));
});

describe("runTitle", () => {
  it("is the planned session's name, or the kind", () => {
    expect(runTitle("easy", "Threshold run")).toBe("Threshold run");
    expect(RUN_KINDS.map((kind) => runTitle(kind, null))).toEqual(["Easy run", "Long run", "Hard run", "Race", "Run"]);
  });
});

describe("runProblem", () => {
  const now = new Date("2027-01-07T23:00:00Z");
  const good = { started_at: "2027-01-07T22:00:00Z", distance_m: FIVE_ONE, seconds: 2540 };

  it("is null for a good run, also right at the limits", () => {
    expect(runProblem(good, now)).toBeNull();
    expect(runProblem({ ...good, seconds: 172_800, distance_m: 321_869 }, now)).toBeNull();
    expect(runProblem({ ...good, started_at: "2027-01-07T23:01:00Z" }, now)).toBeNull();
  });

  it("says what is missing or cannot be", () => {
    expect(runProblem({ ...good, distance_m: 0 }, now)).toBe("Enter a distance.");
    expect(runProblem({ ...good, distance_m: NaN }, now)).toBe("Enter a distance.");
    expect(runProblem({ ...good, distance_m: 321_870 }, now)).toBe("A run can't be longer than 200 miles.");
    expect(runProblem({ ...good, seconds: 0 }, now)).toBe("Enter how long it took.");
    expect(runProblem({ ...good, seconds: 172_801 }, now)).toBe("A run can't be longer than 48 hours.");
    expect(runProblem({ ...good, started_at: "2027-01-07T23:01:01Z" }, now)).toBe("That's in the future.");
  });
});
