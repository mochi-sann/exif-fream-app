import { describe, expect, it } from "vitest";
import {
	calculateFrameHeight,
	getOrientedDimensions,
	getStylePalette,
} from "./image-compose";

describe("calculateFrameHeight", () => {
	it("uses proportional height within limits", () => {
		expect(calculateFrameHeight(1000)).toBe(160);
	});

	it("enforces minimum value", () => {
		expect(calculateFrameHeight(300)).toBe(110);
	});

	it("enforces maximum value", () => {
		expect(calculateFrameHeight(4000)).toBe(360);
	});
});

describe("getOrientedDimensions", () => {
	it("swaps width and height for orientation 6", () => {
		expect(getOrientedDimensions(3000, 2000, 6)).toEqual({
			width: 2000,
			height: 3000,
		});
	});

	it("keeps dimensions for orientation 1", () => {
		expect(getOrientedDimensions(3000, 2000, 1)).toEqual({
			width: 3000,
			height: 2000,
		});
	});
});

describe("getStylePalette", () => {
	it("returns black palette", () => {
		expect(getStylePalette("black")).toEqual({
			frameBackground: "#0f0f10",
			frameForeground: "#f5f5f5",
			divider: "#777777",
		});
	});

	it("returns white palette", () => {
		expect(getStylePalette("white")).toEqual({
			frameBackground: "#f5f2ea",
			frameForeground: "#111111",
			divider: "#2f2f2f",
		});
	});
});
