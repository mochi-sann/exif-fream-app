import type { ExifFields, FrameStyle } from "@/types/exif-frame";

export interface ComposeExifFrameParams {
	file: File;
	fields: ExifFields;
	orientation: number;
	style: FrameStyle;
	borderSize: number;
	jpegQuality?: number;
}

interface StylePalette {
	frameBackground: string;
	frameForeground: string;
	divider: string;
}

interface BorderPalette {
	borderFill: string;
	borderStroke: string;
}

export async function composeExifFrame({
	file,
	fields,
	orientation,
	style,
	borderSize,
	jpegQuality = 0.92,
}: ComposeExifFrameParams): Promise<Blob> {
	const image = await loadImage(file);

	const orientedCanvas = createOrientedCanvas(image, orientation);
	const normalizedBorderSize = clampBorderSize(borderSize);
	const framedImageWidth = orientedCanvas.width + normalizedBorderSize * 2;
	const framedImageHeight = orientedCanvas.height + normalizedBorderSize;
	const frameHeight = calculateFrameHeight(orientedCanvas.height);

	const canvas = document.createElement("canvas");
	canvas.width = framedImageWidth;
	canvas.height = framedImageHeight + frameHeight;

	const context = canvas.getContext("2d");
	if (!context) {
		throw new Error("Canvas context is unavailable");
	}

	drawImageBorderFrame(
		context,
		orientedCanvas,
		normalizedBorderSize,
		style,
		framedImageWidth,
		framedImageHeight,
	);
	drawInfoFrame(
		context,
		framedImageWidth,
		framedImageHeight,
		frameHeight,
		fields,
		style,
	);

	const blob = await canvasToJpegBlob(canvas, jpegQuality);
	if (!blob) {
		throw new Error("Failed to export JPEG image");
	}

	return blob;
}

export function clampBorderSize(value: number): number {
	if (Number.isNaN(value)) return 0;
	return Math.max(0, Math.min(120, Math.round(value)));
}

export function calculateFrameHeight(imageHeight: number): number {
	const proportional = Math.round(imageHeight * 0.16);
	return Math.max(110, Math.min(360, proportional));
}

export function getOrientedDimensions(
	width: number,
	height: number,
	orientation: number,
): { width: number; height: number } {
	if ([5, 6, 7, 8].includes(orientation)) {
		return { width: height, height: width };
	}

	return { width, height };
}

export function getStylePalette(style: FrameStyle): StylePalette {
	if (style === "white") {
		return {
			frameBackground: "#ffffff",
			frameForeground: "#111111",
			divider: "#2f2f2f",
		};
	}

	return {
		frameBackground: "#0f0f10",
		frameForeground: "#f5f5f5",
		divider: "#777777",
	};
}

export function getBorderPalette(style: FrameStyle): BorderPalette {
	if (style === "white") {
		return {
			borderFill: "#ffffff",
			borderStroke: "#ffffff",
		};
	}

	return {
		borderFill: "#0b0b0d",
		borderStroke: "#0b0b0d",
	};
}

async function loadImage(file: File): Promise<HTMLImageElement> {
	const objectUrl = URL.createObjectURL(file);

	try {
		const image = new Image();
		image.decoding = "async";

		await new Promise<void>((resolve, reject) => {
			image.onload = () => resolve();
			image.onerror = () => reject(new Error("Image load failed"));
			image.src = objectUrl;
		});

		return image;
	} finally {
		URL.revokeObjectURL(objectUrl);
	}
}

function createOrientedCanvas(
	image: HTMLImageElement,
	orientation: number,
): HTMLCanvasElement {
	const sourceWidth = image.naturalWidth;
	const sourceHeight = image.naturalHeight;
	const { width, height } = getOrientedDimensions(
		sourceWidth,
		sourceHeight,
		orientation,
	);

	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;

	const context = canvas.getContext("2d");
	if (!context) {
		throw new Error("Canvas context is unavailable");
	}

	switch (orientation) {
		case 2:
			context.transform(-1, 0, 0, 1, sourceWidth, 0);
			break;
		case 3:
			context.transform(-1, 0, 0, -1, sourceWidth, sourceHeight);
			break;
		case 4:
			context.transform(1, 0, 0, -1, 0, sourceHeight);
			break;
		case 5:
			context.transform(0, 1, 1, 0, 0, 0);
			break;
		case 6:
			context.transform(0, 1, -1, 0, sourceHeight, 0);
			break;
		case 7:
			context.transform(0, -1, -1, 0, sourceHeight, sourceWidth);
			break;
		case 8:
			context.transform(0, -1, 1, 0, 0, sourceWidth);
			break;
		default:
			break;
	}

	context.drawImage(image, 0, 0, sourceWidth, sourceHeight);
	return canvas;
}

function drawInfoFrame(
	context: CanvasRenderingContext2D,
	imageWidth: number,
	imageHeight: number,
	frameHeight: number,
	fields: ExifFields,
	style: FrameStyle,
): void {
	const palette = getStylePalette(style);
	const frameTop = imageHeight;
	const paddingX = Math.round(frameHeight * 0.34);
	const titleSize = Math.max(13, Math.round(frameHeight * 0.18));
	const textSize = Math.max(10, Math.round(frameHeight * 0.15));

	context.fillStyle = palette.frameBackground;
	context.fillRect(0, frameTop, imageWidth, frameHeight);

	context.textBaseline = "middle";
	context.textAlign = "left";
	context.fillStyle = palette.frameForeground;
	context.font = `${titleSize}px "Noto Sans JP", sans-serif`;
	context.fillText(
		"",
		paddingX,
		frameTop + Math.round(frameHeight * 0.14),
	);

	const exifLine = [
		// `${fields.shotAt}`,
		`${fields.camera}`,
		`${fields.lens}`,
		`${fields.focalLength}`,
		`${fields.aperture}`,
		`${fields.shutterSpeed}`,
		`${fields.iso}`,
	].join("  |  ");

	const lineY = frameTop + Math.round(frameHeight * 0.62);
	const maxWidth = imageWidth - paddingX * 2;
	const fittedTextSize = getFittedTextSize(
		context,
		exifLine,
		textSize,
		maxWidth,
	);

	context.font = `${fittedTextSize}px "Noto Sans JP", sans-serif`;
	context.textAlign = "center";
	context.fillText(exifLine, imageWidth / 2, lineY);
	context.textAlign = "left";
}

function getFittedTextSize(
	context: CanvasRenderingContext2D,
	text: string,
	initialSize: number,
	maxWidth: number,
): number {
	let size = initialSize;

	while (size > 8) {
		context.font = `${size}px "Noto Sans JP", sans-serif`;
		if (context.measureText(text).width <= maxWidth) {
			break;
		}
		size -= 1;
	}

	return size;
}

function drawImageBorderFrame(
	context: CanvasRenderingContext2D,
	orientedCanvas: HTMLCanvasElement,
	borderSize: number,
	style: FrameStyle,
	framedImageWidth: number,
	framedImageHeight: number,
): void {
	if (borderSize <= 0) {
		context.drawImage(orientedCanvas, 0, 0);
		return;
	}

	const borderPalette = getBorderPalette(style);
	context.fillStyle = borderPalette.borderFill;
	context.fillRect(0, 0, framedImageWidth, framedImageHeight);

	context.strokeStyle = borderPalette.borderStroke;
	context.lineWidth = 1;
	context.beginPath();
	context.moveTo(0.5, framedImageHeight - 0.5);
	context.lineTo(0.5, 0.5);
	context.lineTo(framedImageWidth - 0.5, 0.5);
	context.lineTo(framedImageWidth - 0.5, framedImageHeight - 0.5);
	context.stroke();

	context.drawImage(orientedCanvas, borderSize, borderSize);
}

function canvasToJpegBlob(
	canvas: HTMLCanvasElement,
	quality: number,
): Promise<Blob | null> {
	return new Promise((resolve) => {
		canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
	});
}
