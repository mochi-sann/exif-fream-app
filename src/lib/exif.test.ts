import { describe, expect, it } from "vitest";
import {
	formatCameraName,
	formatDateTime,
	formatShutterSpeed,
	normalizeExifFields,
} from "./exif";

describe("exif formatters", () => {
	it("formats date time in EXIF string format", () => {
		expect(formatDateTime("2026:02:20 12:34:56")).toBe("2026-02-20 12:34:56");
	});

	it("formats date time in Date format", () => {
		expect(formatDateTime(new Date("2026-02-20T12:34:56"))).toBe(
			"2026-02-20 12:34:56",
		);
	});

	it("returns N/A for empty date", () => {
		expect(formatDateTime("")).toBe("N/A");
	});

	it("formats camera name from make and model", () => {
		expect(formatCameraName("Canon", "EOS R5")).toBe("Canon EOS R5");
	});

	it("formats shutter speed to fraction when less than 1 second", () => {
		expect(formatShutterSpeed(1 / 125)).toBe("1/125s");
	});

	it("formats shutter speed to seconds when greater than 1 second", () => {
		expect(formatShutterSpeed(1.6)).toBe("1.6s");
	});
});

describe("normalizeExifFields", () => {
	it("builds normalized fields with fallback values", () => {
		const fields = normalizeExifFields({
			Make: "Nikon",
			Model: "Zf",
			DateTimeOriginal: "2025:03:01 08:00:00",
			LensModel: "NIKKOR 40mm f/2",
			FocalLength: 40,
			FNumber: 2,
			ExposureTime: 1 / 80,
			ISO: 250,
		});

		expect(fields).toEqual({
			shotAt: "2025-03-01 08:00:00",
			camera: "Nikon Zf",
			lens: "NIKKOR 40mm f/2",
			focalLength: "40mm",
			aperture: "f/2",
			shutterSpeed: "1/80s",
			iso: "ISO 250",
		});
	});

	it("falls back to N/A when values are missing", () => {
		expect(normalizeExifFields({})).toEqual({
			shotAt: "N/A",
			camera: "N/A",
			lens: "N/A",
			focalLength: "N/A",
			aperture: "N/A",
			shutterSpeed: "N/A",
			iso: "N/A",
		});
	});
});
