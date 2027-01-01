// Reads the barcode in a camera frame or a photo. The decoder (ZXing, compiled to
// WebAssembly) runs in the browser: no image leaves the device. Loaded on demand, because
// it is about 1 MB and only the Shelf's "Add record" needs it.
import { prepareZXingModule, readBarcodes, type ReaderOptions } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import { barcodeDigits, isBarcode } from "./shelfModel";

// Serve the decoder's file from this app. The library's default is a public CDN.
prepareZXingModule({
  overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) },
});

// The barcodes printed on records: EAN-13 (most of the world), UPC-A (North America)
// and the rare EAN-8.
const OPTIONS: ReaderOptions = {
  formats: ["EAN13", "UPCA", "EAN8"],
  tryHarder: true,
  tryRotate: true,
  tryDownscale: true,
  maxNumberOfSymbols: 4,
};

/** The first valid barcode in the image, as digits; null when there is none. */
export async function readBarcode(image: ImageData | Blob): Promise<string | null> {
  const results = await readBarcodes(image, OPTIONS);
  for (const result of results) {
    if (result.isValid && isBarcode(result.text)) return barcodeDigits(result.text);
  }
  return null;
}

async function pixelsOf(file: Blob, maxSide: number): Promise<ImageData | null> {
  let source: ImageBitmap | HTMLImageElement;
  let width: number;
  let height: number;
  let release = () => {};
  try {
    const bitmap = await createImageBitmap(file);
    [source, width, height, release] = [bitmap, bitmap.width, bitmap.height, () => bitmap.close()];
  } catch {
    // Older Safari: decode through an <img>.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      [source, width, height] = [img, img.naturalWidth, img.naturalHeight];
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  try {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    release();
  }
}

/** Reads a barcode from a photo. A phone photo is far larger than the decoder needs, so
 *  it is tried at two sizes: small (a barcode that fills the picture), then large (a
 *  barcode that is a small part of it). */
export async function readBarcodeFromFile(file: Blob): Promise<string | null> {
  for (const maxSide of [1280, 2600]) {
    const pixels = await pixelsOf(file, maxSide);
    if (!pixels) break;
    const code = await readBarcode(pixels);
    if (code) return code;
    if (Math.max(pixels.width, pixels.height) < maxSide) break; // already at full size
  }
  return null;
}
