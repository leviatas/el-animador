import { describe, expect, it } from "vitest";
import { normalizeSettings, randomBetween } from "./statues";

describe("randomBetween", () => {
  it("cubre ambos extremos y acepta el rango al revés", () => {
    expect(randomBetween(5, 10, () => 0)).toBe(5);
    expect(randomBetween(5, 10, () => 0.9999)).toBe(10);
    expect(randomBetween(10, 5, () => 0)).toBe(5);
    expect(randomBetween(7, 7, () => 0.5)).toBe(7);
  });
});

describe("normalizeSettings", () => {
  it("completa con los valores por defecto y acota", () => {
    expect(normalizeSettings({ danceMin: 0, freezeMax: 1000 })).toMatchObject({
      danceMin: 2,
      danceMax: 25,
      freezeMax: 120,
      autoResume: true,
    });
    expect(normalizeSettings({ danceMin: Number.NaN }).danceMin).toBe(2);
  });
});

