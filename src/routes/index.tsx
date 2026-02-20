import { createFileRoute } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { readExifFromFile } from "#/lib/exif";
import { composeExifFrame } from "#/lib/image-compose";
import type {
	ExifFields,
	FrameStyle,
	ProcessedImage,
	ProcessingStatus,
} from "#/types/exif-frame";

export const Route = createFileRoute("/")({ component: App });
const DEFAULT_BORDER_SIZE = 24;
const STORAGE_KEYS = {
	style: "exif-frame.style",
	borderSize: "exif-frame.border-size",
} as const;

const EMPTY_FIELDS: ExifFields = {
	shotAt: "N/A",
	camera: "N/A",
	lens: "N/A",
	focalLength: "N/A",
	aperture: "N/A",
	shutterSpeed: "N/A",
	iso: "N/A",
};

function App() {
	const [style, setStyle] = useState<FrameStyle>(() => loadSavedStyle());
	const [borderSize, setBorderSize] = useState<number>(() =>
		loadSavedBorderSize(),
	);
	const [items, setItems] = useState<ProcessedImage[]>([]);
	const [isProcessing, setIsProcessing] = useState(false);
	const [isDragOver, setIsDragOver] = useState(false);

	const itemsRef = useRef<ProcessedImage[]>([]);
	const urlsRef = useRef<Set<string>>(new Set());
	const styleRef = useRef(style);
	const borderSizeRef = useRef(borderSize);
	const generationVersionRef = useRef(0);
	const isRunLoopActiveRef = useRef(false);
	const restartRequestedRef = useRef(false);
	const pendingUploadQueueRef = useRef<ProcessedImage[]>([]);

	useEffect(() => {
		itemsRef.current = items;
	}, [items]);

	useEffect(() => {
		styleRef.current = style;
		saveStyle(style);
	}, [style]);

	useEffect(() => {
		saveBorderSize(borderSize);
	}, [borderSize]);

	const setStatus = useCallback((id: string, status: ProcessingStatus) => {
		setItems((previous) =>
			previous.map((item) =>
				item.id === id
					? {
							...item,
							status,
							error: status === "processing" ? undefined : item.error,
						}
					: item,
			),
		);
	}, []);

	const processImage = useCallback(
		async (
			id: string,
			file: File,
			targetStyle: FrameStyle,
			targetBorderSize: number,
			runVersion: number,
		): Promise<"done" | "cancelled"> => {
			if (runVersion !== generationVersionRef.current) return "cancelled";
			setStatus(id, "processing");

			try {
				const extracted = await readExifFromFile(file);
				if (runVersion !== generationVersionRef.current) return "cancelled";

				const framedBlob = await composeExifFrame({
					file,
					fields: extracted.fields,
					orientation: extracted.orientation,
					style: targetStyle,
					borderSize: targetBorderSize,
				});
				if (runVersion !== generationVersionRef.current) return "cancelled";

				const framedUrl = URL.createObjectURL(framedBlob);
				urlsRef.current.add(framedUrl);

				const previousUrl = itemsRef.current.find(
					(item) => item.id === id,
				)?.framedUrl;
				if (previousUrl) {
					URL.revokeObjectURL(previousUrl);
					urlsRef.current.delete(previousUrl);
				}

				setItems((previous) =>
					previous.map((item) =>
						item.id === id
							? {
									...item,
									fields: extracted.fields,
									framedUrl,
									style: targetStyle,
									borderSize: targetBorderSize,
									status: "done",
									error: undefined,
								}
							: item,
					),
				);
				return "done";
			} catch (error) {
				if (runVersion !== generationVersionRef.current) return "cancelled";

				setItems((previous) =>
					previous.map((item) =>
						item.id === id
							? {
									...item,
									status: "error",
									error:
										error instanceof Error
											? error.message
											: "画像処理に失敗しました",
								}
							: item,
					),
				);
				return "done";
			}
		},
		[setStatus],
	);

	const regenerateAllForCurrentSettings = useCallback(async () => {
		if (isRunLoopActiveRef.current) return;
		if (itemsRef.current.length === 0) return;

		isRunLoopActiveRef.current = true;
		setIsProcessing(true);
		try {
			while (restartRequestedRef.current) {
				restartRequestedRef.current = false;
				const runVersion = generationVersionRef.current;
				const targets = [...itemsRef.current];
				const targetStyle = styleRef.current;
				const targetBorderSize = borderSizeRef.current;

				for (const item of targets) {
					const result = await processImage(
						item.id,
						item.file,
						targetStyle,
						targetBorderSize,
						runVersion,
					);
					if (result === "cancelled") {
						break;
					}
				}
			}
		} finally {
			isRunLoopActiveRef.current = false;
			setIsProcessing(false);
		}
	}, [processImage]);

	const requestRestartRegeneration = useCallback(() => {
		if (itemsRef.current.length === 0) return;

		generationVersionRef.current += 1;
		restartRequestedRef.current = true;
		if (!isRunLoopActiveRef.current) {
			void regenerateAllForCurrentSettings();
		}
	}, [regenerateAllForCurrentSettings]);

	const processUploadQueue = useCallback(
		async (queuedItems: ProcessedImage[]) => {
			if (queuedItems.length === 0) return;

			const runVersion = generationVersionRef.current + 1;
			generationVersionRef.current = runVersion;
			restartRequestedRef.current = false;
			isRunLoopActiveRef.current = true;
			setIsProcessing(true);
			try {
				for (const queuedItem of queuedItems) {
					const result = await processImage(
						queuedItem.id,
						queuedItem.file,
						queuedItem.style,
						queuedItem.borderSize,
						runVersion,
					);
					if (result === "cancelled") {
						break;
					}
				}
			} finally {
				isRunLoopActiveRef.current = false;
				setIsProcessing(false);
			}

			if (restartRequestedRef.current) {
				requestRestartRegeneration();
			}
		},
		[processImage, requestRestartRegeneration],
	);

	const enqueueFiles = useCallback(
		async (incomingFiles: File[]) => {
			const files = incomingFiles.filter((file) =>
				file.type.startsWith("image/"),
			);
			if (files.length === 0) {
				return;
			}

			const queuedItems = files.map((file) => {
				const originalUrl = URL.createObjectURL(file);
				urlsRef.current.add(originalUrl);

				return {
					id: `${crypto.randomUUID()}-${file.name}`,
					file,
					fileName: file.name,
					originalUrl,
					framedUrl: null,
					fields: EMPTY_FIELDS,
					style: styleRef.current,
					borderSize: borderSizeRef.current,
					status: "pending" as ProcessingStatus,
				};
			});

			setItems((previous) => [...queuedItems, ...previous]);

			if (isRunLoopActiveRef.current) {
				pendingUploadQueueRef.current.push(...queuedItems);
				return;
			}

			await processUploadQueue(queuedItems);
		},
		[processUploadQueue],
	);

	useEffect(() => {
		if (isProcessing) return;
		if (isRunLoopActiveRef.current) return;
		if (pendingUploadQueueRef.current.length === 0) return;

		const queuedItems = [...pendingUploadQueueRef.current];
		pendingUploadQueueRef.current = [];
		void processUploadQueue(queuedItems);
	}, [isProcessing, processUploadQueue]);

	useEffect(() => {
		return () => {
			for (const url of urlsRef.current) {
				URL.revokeObjectURL(url);
			}
			urlsRef.current.clear();
		};
	}, []);

	async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
		const files = Array.from(event.target.files ?? []);
		event.target.value = "";
		await enqueueFiles(files);
	}

	async function handleDrop(event: React.DragEvent<HTMLElement>) {
		event.preventDefault();
		setIsDragOver(false);
		const files = Array.from(event.dataTransfer.files ?? []);
		await enqueueFiles(files);
	}

	function handleDragOver(event: React.DragEvent<HTMLElement>) {
		event.preventDefault();
		if (event.dataTransfer.types.includes("Files")) {
			setIsDragOver(true);
		}
	}

	function handleDragLeave() {
		setIsDragOver(false);
	}

	async function handlePasteOnUploadCard(
		event: React.ClipboardEvent<HTMLElement>,
	) {
		const files: File[] = [];
		for (const item of Array.from(event.clipboardData.items ?? [])) {
			if (item.kind !== "file") continue;
			const file = item.getAsFile();
			if (!file || !file.type.startsWith("image/")) continue;
			files.push(file);
		}

		if (files.length === 0) return;
		event.preventDefault();
		await enqueueFiles(files);
	}

	const regenerate = useCallback(
		async (item: ProcessedImage) => {
			if (isRunLoopActiveRef.current) return;

			const runVersion = generationVersionRef.current + 1;
			generationVersionRef.current = runVersion;
			isRunLoopActiveRef.current = true;
			setIsProcessing(true);
			try {
				await processImage(item.id, item.file, style, borderSize, runVersion);
			} finally {
				isRunLoopActiveRef.current = false;
				setIsProcessing(false);
			}
		},
		[borderSize, processImage, style],
	);

	const regenerateAll = useCallback(() => {
		if (items.length === 0) return;
		requestRestartRegeneration();
	}, [items.length, requestRestartRegeneration]);

	const downloadImage = useCallback((item: ProcessedImage) => {
		if (!item.framedUrl) return;

		const anchor = document.createElement("a");
		anchor.href = item.framedUrl;
		anchor.download = toOutputFileName(item.fileName);
		anchor.click();
	}, []);

	const downloadAllImages = useCallback(() => {
		const downloadableItems = itemsRef.current.filter((item) => item.framedUrl);
		if (downloadableItems.length === 0) return;

		for (const [index, item] of downloadableItems.entries()) {
			const framedUrl = item.framedUrl;
			if (!framedUrl) continue;

			window.setTimeout(() => {
				const anchor = document.createElement("a");
				anchor.href = framedUrl;
				anchor.download = toOutputFileName(item.fileName);
				anchor.click();
			}, index * 150);
		}
	}, []);

	const hasDownloadableItem = items.some((item) => Boolean(item.framedUrl));

	return (
		<main
			onDrop={handleDrop}
			onDragOver={handleDragOver}
			onDragLeave={handleDragLeave}
			onPaste={handlePasteOnUploadCard}
			className={`flex min-h-screen flex-col bg-[linear-gradient(120deg,#f4f1e9_0%,#e6eaef_44%,#dae0d6_100%)] px-6 py-10 text-zinc-900 ${
				isDragOver ? "ring-4 ring-zinc-500/40 ring-inset" : ""
			}`}
		>
			<section className="mx-auto max-w-6xl rounded-3xl border border-zinc-900/10 bg-white/75 p-6 shadow-2xl shadow-zinc-700/10 backdrop-blur">
				<div className="flex flex-wrap items-end justify-between gap-4">
					<div>
						<p className="text-sm font-semibold uppercase tracking-[0.25em] text-zinc-500">
							Exif Frame Builder
						</p>
						<h1 className="mt-2 text-3xl font-black tracking-tight">
							EXIFフレーム生成
						</h1>
						<p className="mt-2 text-sm text-zinc-600">
							画像をアップロードするとEXIF情報を読み取り、下部にフレームを合成します。
						</p>
					</div>

					<div className="rounded-2xl border border-zinc-900/10 bg-white px-4 py-3">
						<p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
							Frame Style
						</p>
						<div className="mt-2 flex gap-2">
							<StyleButton
								label="黒帯"
								selected={style === "black"}
								onClick={() => setStyle("black")}
								disabled={isProcessing}
							/>
							<StyleButton
								label="白余白"
								selected={style === "white"}
								onClick={() => setStyle("white")}
								disabled={isProcessing}
							/>
						</div>
					</div>

					<div className="rounded-2xl border border-zinc-900/10 bg-white px-4 py-3">
						<div className="flex items-center justify-between gap-4">
							<p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
								Image Border
							</p>
							<p className="text-sm font-semibold text-zinc-700">
								{borderSize}px
							</p>
						</div>
						<input
							type="range"
							min={0}
							max={120}
							step={1}
							value={borderSize}
							onChange={(event) => {
								const nextValue = Number.parseInt(event.target.value, 10);
								setBorderSize(nextValue);
								borderSizeRef.current = nextValue;
								requestRestartRegeneration();
							}}
							className="mt-3 h-2 w-52 cursor-pointer accent-zinc-900"
						/>
					</div>
				</div>

				<div className="mt-6 flex flex-wrap items-center gap-3">
					<label className="inline-flex cursor-pointer items-center rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700">
						画像を選択（複数可）
						<input
							type="file"
							accept="image/*"
							multiple
							onChange={handleUpload}
							className="sr-only"
						/>
					</label>
					<button
						type="button"
						onClick={regenerateAll}
						disabled={isProcessing || items.length === 0}
						className="rounded-xl border border-zinc-900/20 bg-white px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
					>
						現在スタイルで全件再生成
					</button>
					<button
						type="button"
						onClick={downloadAllImages}
						disabled={!hasDownloadableItem}
						className="rounded-xl border border-zinc-900/20 bg-white px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
					>
						全件JPEG保存
					</button>
					<p className="text-sm text-zinc-600">
						ドラッグ&ドロップでアップロード
					</p>

					{isProcessing ? (
						<p className="text-sm font-semibold text-amber-700">
							画像を順次処理中です...
						</p>
					) : null}
				</div>
			</section>

			<section className="mx-auto mt-8 grid max-w-6xl gap-6 md:grid-cols-2">
				{items.map((item) => (
					<ItemCard
						key={item.id}
						item={item}
						isProcessing={isProcessing}
						onRegenerate={regenerate}
						onDownload={downloadImage}
					/>
				))}
			</section>

			<footer className="mx-auto mt-auto w-full max-w-6xl border-t border-zinc-900/10 pt-5 text-center text-sm text-zinc-600">
				<a
					href="https://github.com/mochi-sann/exif-fream-app"
					target="_blank"
					rel="noopener noreferrer"
					className="font-semibold text-zinc-700 underline decoration-zinc-400 underline-offset-4 hover:text-zinc-900"
				>
					GitHub: mochi-sann/exif-fream-app
				</a>
			</footer>
		</main>
	);
}

type ItemCardProps = {
	item: ProcessedImage;
	isProcessing: boolean;
	onRegenerate: (item: ProcessedImage) => void;
	onDownload: (item: ProcessedImage) => void;
};

const ItemCard = memo(function ItemCard({
	item,
	isProcessing,
	onRegenerate,
	onDownload,
}: ItemCardProps) {
	return (
		<article className="overflow-hidden rounded-2xl border border-zinc-900/10 bg-white shadow-lg">
			<div className="border-b border-zinc-900/10 px-4 py-3">
				<p className="truncate text-sm font-semibold text-zinc-700">
					{item.fileName}
				</p>
				<p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
					{statusLabel(item.status)}
				</p>
				{item.error ? (
					<p className="mt-1 text-xs text-red-700">{item.error}</p>
				) : null}
			</div>

			<div className="bg-zinc-100 p-3">
				{item.framedUrl ? (
					<img
						src={item.framedUrl}
						alt={item.fileName}
						className="h-auto w-full rounded-lg"
					/>
				) : (
					<img
						src={item.originalUrl}
						alt={item.fileName}
						className="h-auto w-full rounded-lg opacity-75"
					/>
				)}
			</div>

			<div className="grid gap-1 px-4 py-3 text-xs text-zinc-700">
				<ExifLine label="撮影日時" value={item.fields.shotAt} />
				<ExifLine label="機種" value={item.fields.camera} />
				<ExifLine label="レンズ" value={item.fields.lens} />
				<ExifLine label="焦点距離" value={item.fields.focalLength} />
				<ExifLine label="F値" value={item.fields.aperture} />
				<ExifLine label="シャッター" value={item.fields.shutterSpeed} />
				<ExifLine label="ISO" value={item.fields.iso} />
			</div>

			<div className="flex gap-2 border-t border-zinc-900/10 px-4 py-3">
				<button
					type="button"
					onClick={() => onRegenerate(item)}
					disabled={isProcessing}
					className="rounded-lg border border-zinc-900/20 px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
				>
					再生成
				</button>
				<button
					type="button"
					onClick={() => onDownload(item)}
					disabled={!item.framedUrl}
					className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
				>
					JPEG保存
				</button>
			</div>
		</article>
	);
});

function ExifLine({ label, value }: { label: string; value: string }) {
	return (
		<p>
			<span className="inline-block w-20 font-semibold text-zinc-900">
				{label}
			</span>
			<span>{value}</span>
		</p>
	);
}

function StyleButton({
	label,
	selected,
	onClick,
	disabled,
}: {
	label: string;
	selected: boolean;
	onClick: () => void;
	disabled: boolean;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
				selected
					? "bg-zinc-900 text-white shadow"
					: "border border-zinc-900/20 bg-white text-zinc-700 hover:bg-zinc-100"
			}`}
		>
			{label}
		</button>
	);
}

function statusLabel(status: ProcessingStatus): string {
	switch (status) {
		case "pending":
			return "pending";
		case "processing":
			return "processing";
		case "done":
			return "done";
		case "error":
			return "error";
		default:
			return status;
	}
}

function toOutputFileName(name: string): string {
	const dotIndex = name.lastIndexOf(".");
	const baseName = dotIndex > 0 ? name.slice(0, dotIndex) : name;
	return `${baseName}-exif-frame.jpg`;
}

function loadSavedStyle(): FrameStyle {
	if (typeof window === "undefined") return "black";
	const rawValue = window.localStorage.getItem(STORAGE_KEYS.style);
	return rawValue === "white" ? "white" : "black";
}

function loadSavedBorderSize(): number {
	if (typeof window === "undefined") return DEFAULT_BORDER_SIZE;
	const rawValue = window.localStorage.getItem(STORAGE_KEYS.borderSize);
	const parsedValue = Number.parseInt(rawValue ?? "", 10);
	if (Number.isNaN(parsedValue)) return DEFAULT_BORDER_SIZE;
	return Math.max(0, Math.min(120, parsedValue));
}

function saveStyle(style: FrameStyle): void {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(STORAGE_KEYS.style, style);
}

function saveBorderSize(borderSize: number): void {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(STORAGE_KEYS.borderSize, `${borderSize}`);
}
