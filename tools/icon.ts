// Draws the audio-hud icon (the same as data/icon.svg) into PNG and ICO files.
// Run: node tools/icon.ts. Writes data/icon-256.png, data/icon-48.png and
// win/audio-hud.ico. Only node: built-ins; no image library.
import { crc32, deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

type t_rgba = [number, number, number, number];
type t_bar = { x: number; top: number; color: t_rgba };
type t_image = { size: number; png: Buffer };

const GRID = 64;
const CORNER = 12;
const SUPER = 4;
const BAR_W = 6;
const BOTTOM = 52;
const BG: t_rgba = [0x0b, 0x0a, 0x0c, 255];
const AMBER: t_rgba = [0xff, 0xb2, 0x3c, 255];
const HOT: t_rgba = [0xff, 0x5a, 0x4a, 255];
const BARS: t_bar[] = [
	{ x: 9, top: 36, color: AMBER },
	{ x: 19, top: 24, color: AMBER },
	{ x: 29, top: 12, color: HOT },
	{ x: 39, top: 22, color: AMBER },
	{ x: 49, top: 34, color: AMBER },
];
const ICO_SIZES = [16, 32, 48, 256];
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/* is grid point (px, py) inside the rounded square */
function in_square(px: number, py: number): boolean
{
	const cx = Math.min(Math.max(px, CORNER), GRID - CORNER);
	const cy = Math.min(Math.max(py, CORNER), GRID - CORNER);

	return (px - cx) ** 2 + (py - cy) ** 2 <= CORNER ** 2;
}

/* is grid point (px, py) inside a bar */
function in_bar(px: number, py: number, bar: t_bar): boolean
{
	return px >= bar.x && px < bar.x + BAR_W
		&& py >= bar.top && py < BOTTOM;
}

/* the colour of a grid point, or null outside the square */
function point_color(px: number, py: number): t_rgba | null
{
	if (!in_square(px, py))
		return null;
	return BARS.find((bar) => in_bar(px, py, bar))?.color ?? BG;
}

/* the mean colour of the covered samples; alpha is the covered share */
function mean(hits: t_rgba[], total: number): t_rgba
{
	/* 1. nothing covered: fully transparent */
	if (hits.length === 0)
		return [0, 0, 0, 0];

	/* 2. the colour sum, then the averages */
	const n = hits.length;
	const sum = [0, 0, 0];
	for (const c of hits)
		for (let k = 0; k < 3; k++)
			sum[k] += c[k];
	return [
		Math.round(sum[0] / n),
		Math.round(sum[1] / n),
		Math.round(sum[2] / n),
		Math.round((255 * n) / total),
	];
}

/* the colour of output pixel (x, y) of a size: SUPER x SUPER samples */
function pixel_color(x: number, y: number, size: number): t_rgba
{
	/* 1. the grid point under each sample, and the ones inside the icon */
	const scale = GRID / size;
	const hits: t_rgba[] = [];
	for (let sy = 0; sy < SUPER; sy++)
		for (let sx = 0; sx < SUPER; sx++)
		{
			const px = (x + (sx + 0.5) / SUPER) * scale;
			const py = (y + (sy + 0.5) / SUPER) * scale;
			const c = point_color(px, py);
			if (c !== null)
				hits.push(c);
		}

	/* 2. the mean of those samples */
	return mean(hits, SUPER * SUPER);
}

/* the RGBA bytes of a size x size icon, row by row */
function raster(size: number): Buffer
{
	/* 1. every output pixel, four bytes each */
	const out = Buffer.alloc(size * size * 4);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++)
		{
			const c = pixel_color(x, y, size);
			const at = (y * size + x) * 4;
			for (let k = 0; k < 4; k++)
				out[at + k] = c[k];
		}
	return out;
}

/* one PNG chunk: length, type, data, CRC32 of type and data */
function png_chunk(type: string, data: Buffer): Buffer
{
	const out = Buffer.alloc(12 + data.length);
	out.writeUInt32BE(data.length, 0);
	out.write(type, 4, "latin1");
	data.copy(out, 8);
	out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
	return out;
}

/* the scanlines: each row starts with filter byte 0 (none) */
function png_rows(size: number, pixels: Buffer): Buffer
{
	const stride = size * 4;
	const rows = Buffer.alloc((stride + 1) * size);
	for (let y = 0; y < size; y++)
	{
		rows[y * (stride + 1)] = 0;
		pixels.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
	}
	return rows;
}

/* a PNG file: signature, IHDR, IDAT (zlib), IEND */
function png_encode(size: number, pixels: Buffer): Buffer
{
	/* 1. IHDR: width, height, 8 bits, colour type 6 (RGBA), no interlace */
	const head = Buffer.alloc(13);
	head.writeUInt32BE(size, 0);
	head.writeUInt32BE(size, 4);
	head[8] = 8;
	head[9] = 6;

	/* 2. the chunks in order */
	return Buffer.concat([
		PNG_SIG,
		png_chunk("IHDR", head),
		png_chunk("IDAT", deflateSync(png_rows(size, pixels))),
		png_chunk("IEND", Buffer.alloc(0)),
	]);
}

/* the PNG of the icon at one size */
function icon_png(size: number): Buffer
{
	return png_encode(size, raster(size));
}

/* an ICO file: ICONDIR, one 16-byte entry per image, then the images */
function ico_build(images: t_image[]): Buffer
{
	/* 1. ICONDIR: reserved 0, type 1 (icon), image count */
	const head = Buffer.alloc(6 + 16 * images.length);
	head.writeUInt16LE(1, 2);
	head.writeUInt16LE(images.length, 4);

	/* 2. one entry per image; a width or height of 0 means 256 */
	let offset = head.length;
	for (let i = 0; i < images.length; i++)
	{
		const at = 6 + 16 * i;
		const side = images[i].size === 256 ? 0 : images[i].size;
		head[at] = side;
		head[at + 1] = side;
		head.writeUInt16LE(1, at + 4);
		head.writeUInt16LE(32, at + 6);
		head.writeUInt32LE(images[i].png.length, at + 8);
		head.writeUInt32LE(offset, at + 12);
		offset += images[i].png.length;
	}

	/* 3. the header, then the PNG data of each image */
	return Buffer.concat([head, ...images.map((image) => image.png)]);
}

/* write one generated file and say so */
function file_write(path: string, data: Buffer): void
{
	writeFileSync(path, data);
	console.log(`wrote ${path} (${data.length} bytes)`);
}

/* draw the icon into the three files of the repo */
function main(): void
{
	/* 1. the repo root, found from this script's own place */
	const repo = join(dirname(fileURLToPath(import.meta.url)), "..");

	/* 2. the PNG files the desktop and the docs use */
	file_write(join(repo, "data", "icon-256.png"), icon_png(256));
	file_write(join(repo, "data", "icon-48.png"), icon_png(48));

	/* 3. the Windows icon: every size in one file */
	const images = ICO_SIZES.map((size) => ({ size, png: icon_png(size) }));
	file_write(join(repo, "win", "audio-hud.ico"), ico_build(images));
}

if (import.meta.main)
	main();
