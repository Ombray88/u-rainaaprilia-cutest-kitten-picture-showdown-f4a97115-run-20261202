import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import * as path from 'node:path';

function validateImage(imageBuffer: Buffer) {
  // Validate file size
  const maxBytes = 1048576;
  if (imageBuffer.length > maxBytes) {
    console.error(`Error: File size ${imageBuffer.length} bytes exceeds maximum allowed ${maxBytes} bytes.`);
    process.exit(1);
  }

  // Validate PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    imageBuffer.length >= 8 &&
    imageBuffer[0] === 0x89 &&
    imageBuffer[1] === 0x50 &&
    imageBuffer[2] === 0x4e &&
    imageBuffer[3] === 0x47 &&
    imageBuffer[4] === 0x0d &&
    imageBuffer[5] === 0x0a &&
    imageBuffer[6] === 0x1a &&
    imageBuffer[7] === 0x0a;

  // Validate JPEG magic bytes: FF D8
  const isJpeg =
    imageBuffer.length >= 2 &&
    imageBuffer[0] === 0xff &&
    imageBuffer[1] === 0xd8;

  if (!isPng && !isJpeg) {
    console.error('Error: File is neither a valid PNG nor JPEG image.');
    process.exit(1);
  }

  let width: number | null = null;
  let height: number | null = null;
  const maxDim = 1024;

  if (isPng) {
    // Check PNG dimensions from IHDR chunk
    // IHDR chunk starts at offset 8. Width is 4 bytes at offset 16, height is 4 bytes at offset 20.
    if (imageBuffer.length >= 24) {
      width = imageBuffer.readUInt32BE(16);
      height = imageBuffer.readUInt32BE(20);
      console.log(`Detected PNG dimensions: ${width}x${height} px`);

      if (width > maxDim || height > maxDim) {
        console.error(`Error: Image dimensions ${width}x${height} exceed maximum allowed ${maxDim}x${maxDim} px.`);
        process.exit(1);
      }
    } else {
      console.error('Error: Invalid PNG file structure (too short for IHDR).');
      process.exit(1);
    }
  } else if (isJpeg) {
    // Scan JPEG markers for SOF0/SOF2 segment
    let offset = 2;
    while (offset < imageBuffer.length) {
      while (offset < imageBuffer.length && imageBuffer[offset] === 0xff) {
        offset++;
      }
      if (offset >= imageBuffer.length) break;
      const marker = imageBuffer[offset];
      offset++;

      // Markers without payload
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        continue;
      }

      if (offset + 2 > imageBuffer.length) break;
      const segmentLength = imageBuffer.readUInt16BE(offset);

      // SOF0 (0xC0) through SOF3 (0xC3), SOF5 (0xC5) through SOF7 (0xC7), etc.
      if ((marker >= 0xc0 && marker <= 0xcf) && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        if (offset + 7 <= imageBuffer.length) {
          height = imageBuffer.readUInt16BE(offset + 3);
          width = imageBuffer.readUInt16BE(offset + 5);
          console.log(`Detected JPEG dimensions: ${width}x${height} px`);
          if (width > maxDim || height > maxDim) {
            console.error(`Error: Image dimensions ${width}x${height} exceed maximum allowed ${maxDim}x${maxDim} px.`);
            process.exit(1);
          }
        }
        break;
      }

      offset += segmentLength;
    }
  }

  return {
    format: isPng ? ('png' as const) : ('jpeg' as const),
    width,
    height,
  };
}

async function main() {
  const sourcePath = path.join(import.meta.dirname, 'kitten.png');
  
  if (!existsSync(sourcePath)) {
    console.error(`Error: Source image ${sourcePath} not found.`);
    process.exit(1);
  }

  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const outputPath = path.join(outputDir, 'entry.png');

  console.log(`Reading source image from ${sourcePath}...`);
  const imageBuffer = await readFile(sourcePath);

  validateImage(imageBuffer);

  // Ensure output directory exists
  await mkdir(outputDir, { recursive: true });

  // Write file
  await writeFile(outputPath, imageBuffer);
  console.log(`Successfully wrote entry to ${outputPath} (${imageBuffer.length} bytes)`);
}

main().catch((err) => {
  console.error('Unhandled error:', err);
  process.exit(1);
});
