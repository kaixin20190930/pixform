import { decode } from "fast-png";

// Check dimensions before decoding; Gemini 1K portrait outputs can exceed one megapixel.
export function clothesImage(bytes: Uint8Array, output = false) {
  const b = Buffer.from(bytes);
  if (b.length < 33 || b.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" || b.toString("ascii", 12, 16) !== "IHDR") throw new Error("Use a standard PNG image.");
  const width = b.readUInt32BE(16), height = b.readUInt32BE(20);
  const maxSide = output ? 2048 : 1024, maxPixels = output ? 2097152 : 1048576;
  if (width < 128 || height < 128 || width > maxSide || height > maxSide || width * height > maxPixels) throw new Error("Use a clear photo with suitable dimensions.");
  const image = decode(bytes, { checkCrc: true });
  if (image.depth !== 8 || image.palette || ![1, 2, 3, 4].includes(image.channels)) throw new Error("Use an 8-bit PNG image.");
  return image;
}
