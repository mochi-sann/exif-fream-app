export type FrameStyle = "black" | "white";

export type ProcessingStatus = "pending" | "processing" | "done" | "error";

export interface ExifFields {
	shotAt: string;
	camera: string;
	lens: string;
	focalLength: string;
	aperture: string;
	shutterSpeed: string;
	iso: string;
}

export interface ExtractedExif {
	fields: ExifFields;
	orientation: number;
}

export interface ProcessedImage {
	id: string;
	file: File;
	fileName: string;
	originalUrl: string;
	framedUrl: string | null;
	fields: ExifFields;
	style: FrameStyle;
	borderSize: number;
	status: ProcessingStatus;
	error?: string;
}
