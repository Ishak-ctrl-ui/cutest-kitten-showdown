import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_BYTES = 1_048_576;
const MAX_DIMENSION = 1024;

interface ImageInfo {
  format: "png" | "jpeg";
  width: number;
  height: number;
}

function parseImageInfo(bytes: Buffer): ImageInfo {
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return {
      format: "png",
      width: bytes.readUInt32BE(16),
      height: bytes.readUInt32BE(20),
    };
  }

  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      if (offset + 4 > bytes.length) break;
      const segLen = bytes.readUInt16BE(offset + 2);
      if (segLen < 2 || offset + 2 + segLen > bytes.length) break;
      // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (offset + 9 <= bytes.length) {
          return {
            format: "jpeg",
            height: bytes.readUInt16BE(offset + 5),
            width: bytes.readUInt16BE(offset + 7),
          };
        }
      }
      offset += 2 + segLen;
    }
    throw new Error("Could not parse JPEG dimensions");
  }

  throw new Error("Image header is neither PNG nor JPEG");
}

function main(): void {
  const repoDir = dirname(fileURLToPath(import.meta.url));
  const sourcePath = join(repoDir, "kitten.jpg");
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  const outputPath = join(outputDir, "entry.png");

  const data = readFileSync(sourcePath);
  if (data.byteLength === 0 || data.byteLength > MAX_BYTES) {
    throw new Error(`Image size ${data.byteLength} exceeds gate limit (${MAX_BYTES})`);
  }

  const info = parseImageInfo(data);
  if (info.width <= 0 || info.height <= 0 || info.width > MAX_DIMENSION || info.height > MAX_DIMENSION) {
    throw new Error(`Image dimensions ${info.width}x${info.height} exceed ${MAX_DIMENSION}x${MAX_DIMENSION}`);
  }

  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true, mode: 0o755 });
  }
  writeFileSync(outputPath, data, { mode: 0o644 });
  chmodSync(outputPath, 0o644);
  console.log(`Wrote ${outputPath} (${info.format} ${info.width}x${info.height}, ${data.byteLength} bytes)`);
}

main();
