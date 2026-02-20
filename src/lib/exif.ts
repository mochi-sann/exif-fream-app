import exifr from "exifr";
import type { ExifFields, ExtractedExif } from "#/types/exif-frame";

interface RawExifValues {
	Make?: string;
	Model?: string;
	DateTimeOriginal?: string | Date;
	LensModel?: string;
	FocalLength?: number;
	FNumber?: number;
	ExposureTime?: number;
	ISO?: number;
	Orientation?: number;
}

const FALLBACK_VALUE = "N/A";
const TAGS_TO_READ = [
	"Make",
	"Model",
	"DateTimeOriginal",
	"LensModel",
	"FocalLength",
	"FNumber",
	"ExposureTime",
	"ISO",
	"Orientation",
] as const;

export async function readExifFromFile(file: File): Promise<ExtractedExif> {
	try {
		const raw = (await exifr.parse(file, {
			pick: [...TAGS_TO_READ],
			tiff: true,
			exif: true,
		})) as RawExifValues | null;

		return {
			fields: normalizeExifFields(raw ?? {}),
			orientation: normalizeOrientation(raw?.Orientation),
		};
	} catch {
		return {
			fields: normalizeExifFields({}),
			orientation: 1,
		};
	}
}

export function normalizeExifFields(raw: RawExifValues): ExifFields {
	return {
		shotAt: formatDateTime(raw.DateTimeOriginal),
		camera: formatCameraName(raw.Make, raw.Model),
		lens: raw.LensModel?.trim() || FALLBACK_VALUE,
		focalLength: formatFocalLength(raw.FocalLength),
		aperture: formatAperture(raw.FNumber),
		shutterSpeed: formatShutterSpeed(raw.ExposureTime),
		iso: formatIso(raw.ISO),
	};
}

export function formatDateTime(value?: string | Date): string {
	if (!value) return FALLBACK_VALUE;

	if (value instanceof Date) {
		const year = value.getFullYear();
		const month = `${value.getMonth() + 1}`.padStart(2, "0");
		const day = `${value.getDate()}`.padStart(2, "0");
		const hour = `${value.getHours()}`.padStart(2, "0");
		const minute = `${value.getMinutes()}`.padStart(2, "0");
		const second = `${value.getSeconds()}`.padStart(2, "0");
		return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
	}

	const trimmed = value.trim();
	if (!trimmed) return FALLBACK_VALUE;

	const match = trimmed.match(
		/^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}:\d{2}:\d{2})$/,
	);
	if (match) {
		return `${match[1]}-${match[2]}-${match[3]} ${match[4]}`;
	}

	return trimmed;
}

export function formatCameraName(make?: string, model?: string): string {
	const combined = `${make ?? ""} ${model ?? ""}`.trim().replace(/\s+/g, " ");
	return combined || FALLBACK_VALUE;
}

export function formatFocalLength(value?: number): string {
	if (!value || Number.isNaN(value)) return FALLBACK_VALUE;
	return `${trimFloat(value)}mm`;
}

export function formatAperture(value?: number): string {
	if (!value || Number.isNaN(value)) return FALLBACK_VALUE;
	return `f/${trimFloat(value)}`;
}

export function formatShutterSpeed(value?: number): string {
	if (!value || Number.isNaN(value) || value <= 0) return FALLBACK_VALUE;

	if (value >= 1) {
		return `${trimFloat(value)}s`;
	}

	const denominator = Math.round(1 / value);
	if (denominator <= 0) return FALLBACK_VALUE;
	return `1/${denominator}s`;
}

export function formatIso(value?: number): string {
	if (!value || Number.isNaN(value)) return FALLBACK_VALUE;
	return `ISO ${Math.round(value)}`;
}

function trimFloat(value: number): string {
	if (Number.isInteger(value)) return `${value}`;
	return value.toFixed(1).replace(/\.0$/, "");
}

function normalizeOrientation(value?: number): number {
	if (!value) return 1;
	if (value < 1 || value > 8) return 1;
	return Math.round(value);
}
