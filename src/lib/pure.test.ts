import { describe, expect, it } from "vitest"
import { isValidDate, today, weekStart } from "./dates"
import { isAllowedRedirectUri } from "./oauth"
import { hashPassword, verifyPassword } from "./password"
import { safeReturnPath } from "./redirects"
import { currentStreak } from "./streaks"

describe("streaks", () => {
  const wed = "2026-01-14"
  it("counts days in a row and lets today be open", () => {
    expect(currentStreak(["2026-01-12", "2026-01-13"], 7, wed).count).toBe(2)
    expect(currentStreak(["2026-01-12", "2026-01-13", wed], 7, wed).count).toBe(3)
  })
  it("breaks when a day was missed", () => {
    expect(currentStreak(["2026-01-10", "2026-01-11", "2026-01-12"], 7, wed).count).toBe(0)
  })
  it("ignores future days", () => {
    expect(currentStreak(["2026-01-15"], 7, wed).count).toBe(0)
  })
  it("counts weeks that reached the target, across a new year", () => {
    const dates = ["2025-12-29", "2026-01-01", "2026-01-05", "2026-01-11"]
    expect(currentStreak(dates, 2, wed)).toEqual({ count: 2, unit: "week" })
    expect(currentStreak([...dates, "2026-01-12", "2026-01-13"], 2, wed).count).toBe(3)
  })
})

describe("dates", () => {
  it("rejects dates that don't exist", () => {
    expect(isValidDate("2026-02-29")).toBe(false)
    expect(isValidDate("2028-02-29")).toBe(true)
    expect(isValidDate("nope")).toBe(false)
  })
  it("starts weeks on Monday", () => {
    expect(weekStart("2026-01-18")).toBe("2026-01-12")
    expect(weekStart("2026-01-12")).toBe("2026-01-12")
  })
  it("uses APP_TIMEZONE", () => {
    process.env.APP_TIMEZONE = "Asia/Tokyo"
    expect(today(new Date("2026-01-01T20:00:00Z"))).toBe("2026-01-02")
    delete process.env.APP_TIMEZONE
    expect(today(new Date("2026-01-01T20:00:00Z"))).toBe("2026-01-01")
  })
})

describe("safeReturnPath", () => {
  it("keeps paths on this site", () => {
    expect(safeReturnPath("/oauth/authorize?a=1&b=2")).toBe("/oauth/authorize?a=1&b=2")
    expect(safeReturnPath("https://life.example/goals")).toBe("/goals")
  })
  it.each(["//evil.example", "https://evil.example", "/\\evil.example", "http://x//evil.example", "javascript:alert(1)", "http://x/\\/evil.example", undefined])(
    "never leaves this site: %s",
    (value) => {
      const target = new URL(safeReturnPath(value), "https://life.example")
      expect(target.origin).toBe("https://life.example")
    }
  )
})

it("accepts only safe redirect addresses", () => {
  expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true)
  expect(isAllowedRedirectUri("http://localhost:3000/cb")).toBe(true)
  for (const bad of ["http://evil.example", "javascript:alert(1)", "https://a.example/#x", "https://claude.ai@evil.example/", "nope"]) {
    expect(isAllowedRedirectUri(bad)).toBe(false)
  }
})

it("hashes passwords with a new salt each time", async () => {
  const [a, b] = await Promise.all([hashPassword("correct horse battery"), hashPassword("correct horse battery")])
  expect(a).not.toBe(b)
  expect(a).not.toContain("correct")
  expect(await verifyPassword("correct horse battery", a)).toBe(true)
  expect(await verifyPassword("wrong", a)).toBe(false)
})
