export type PreparedReceiptImage = {
  file: File;
  originalBytes: number;
  finalBytes: number;
  width: number;
  height: number;
  compressionRatio: number;
};

const MAX_LONGEST_SIDE = 1800;
const JPEG_QUALITY = 0.78;

function isHeicFile(file: File) {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  return (
    name.endsWith(".heic") ||
    name.endsWith(".heif") ||
    type === "image/heic" ||
    type === "image/heif"
  );
}

function baseName(filename: string) {
  return filename.replace(/\.[^/.]+$/, "");
}

async function convertHeicToBlob(file: File) {
  const module = await import("heic2any");
  const result = await module.default({
    blob: file,
    toType: "image/jpeg",
    quality: 0.9,
  });

  if (Array.isArray(result)) {
    if (!result[0]) {
      throw new Error("Could not convert HEIC image.");
    }
    return result[0];
  }

  return result;
}

function getTargetSize(width: number, height: number) {
  const longestSide = Math.max(width, height);

  if (longestSide <= MAX_LONGEST_SIDE) {
    return { width, height };
  }

  const scale = MAX_LONGEST_SIDE / longestSide;

  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}

async function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not compress the receipt image."));
          return;
        }

        resolve(blob);
      },
      "image/jpeg",
      JPEG_QUALITY
    );
  });
}

export async function prepareReceiptImage(
  originalFile: File
): Promise<PreparedReceiptImage> {
  if (!originalFile) {
    throw new Error("Choose a receipt image first.");
  }

  const originalBytes = originalFile.size;
  let sourceBlob: Blob = originalFile;

  if (isHeicFile(originalFile)) {
    sourceBlob = await convertHeicToBlob(originalFile);
  } else if (
    originalFile.type &&
    !originalFile.type.startsWith("image/")
  ) {
    throw new Error("The selected file is not a supported image.");
  }

  const objectUrl = URL.createObjectURL(sourceBlob);

  try {
    const image = new Image();
    image.decoding = "async";

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new Error("Could not read the receipt image."));
      image.src = objectUrl;
    });

    const { width, height } = getTargetSize(
      image.naturalWidth,
      image.naturalHeight
    );

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error(
        "Image processing is not supported in this browser."
      );
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    context.drawImage(image, 0, 0, width, height);

    const compressedBlob = await canvasToBlob(canvas);

    const preparedFile = new File(
      [compressedBlob],
      `${baseName(originalFile.name)}-receipt.jpg`,
      {
        type: "image/jpeg",
        lastModified: Date.now(),
      }
    );

    return {
      file: preparedFile,
      originalBytes,
      finalBytes: preparedFile.size,
      width,
      height,
      compressionRatio:
        originalBytes > 0
          ? preparedFile.size / originalBytes
          : 1,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}