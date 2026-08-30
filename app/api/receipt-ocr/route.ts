import { NextResponse } from "next/server";

import vision from "@google-cloud/vision";

import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_FILE_SIZE =
  8 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES =
  new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
  ]);

type OcrWord = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type OcrLine = {
  text: string;
  y: number;
  words: OcrWord[];
};

/* =========================================================
   GOOGLE VISION CLIENT
========================================================= */

function getVisionClient() {
  const projectId =
    process.env
      .GOOGLE_CLOUD_PROJECT_ID;

  const clientEmail =
    process.env
      .GOOGLE_CLOUD_CLIENT_EMAIL;

  const privateKey =
    process.env
      .GOOGLE_CLOUD_PRIVATE_KEY?.replace(
        /\\n/g,
        "\n"
      );

  if (
    !projectId ||
    !clientEmail ||
    !privateKey
  ) {
    throw new Error(
      "Google Vision configuration is missing."
    );
  }

  return new vision.ImageAnnotatorClient({
    projectId,

    credentials: {
      client_email:
        clientEmail,

      private_key:
        privateKey,
    },
  });
}

/* =========================================================
   SPATIAL OCR HELPERS
========================================================= */

function verticesToBox(
  vertices:
    | {
        x?: number | null;
        y?: number | null;
      }[]
    | null
    | undefined
) {
  if (
    !vertices ||
    vertices.length === 0
  ) {
    return {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    };
  }

  const xs =
    vertices.map(
      (vertex) =>
        vertex.x ?? 0
    );

  const ys =
    vertices.map(
      (vertex) =>
        vertex.y ?? 0
    );

  const minX =
    Math.min(...xs);

  const maxX =
    Math.max(...xs);

  const minY =
    Math.min(...ys);

  const maxY =
    Math.max(...ys);

  return {
    x: minX,
    y: minY,
    width:
      maxX - minX,
    height:
      maxY - minY,
  };
}

function buildSpatialLines(
  result: any
): OcrLine[] {
  const words: OcrWord[] =
    [];

  const pages =
    result
      .fullTextAnnotation
      ?.pages ?? [];

  for (
    const page of pages
  ) {
    for (
      const block
      of page.blocks ?? []
    ) {
      for (
        const paragraph
        of block.paragraphs ??
        []
      ) {
        for (
          const word
          of paragraph.words ??
          []
        ) {
          const text =
            (
              word.symbols ??
              []
            )
              .map(
                (
                  symbol: any
                ) =>
                  symbol.text ??
                  ""
              )
              .join("")
              .trim();

          if (!text) {
            continue;
          }

          const box =
            verticesToBox(
              word.boundingBox
                ?.vertices
            );

          words.push({
            text,
            ...box,
          });
        }
      }
    }
  }

  if (
    words.length === 0
  ) {
    return [];
  }

  words.sort(
    (a, b) =>
      a.y - b.y ||
      a.x - b.x
  );

  const lines: OcrLine[] =
    [];

  for (
    const word of words
  ) {
    const centerY =
      word.y +
      word.height / 2;

    let bestLine:
      | OcrLine
      | undefined;

    let bestDistance =
      Infinity;

    for (
      const line
      of lines
    ) {
      const distance =
        Math.abs(
          line.y -
            centerY
        );

      const threshold =
        Math.max(
          8,
          word.height *
            0.6
        );

      if (
        distance <=
          threshold &&
        distance <
          bestDistance
      ) {
        bestLine =
          line;

        bestDistance =
          distance;
      }
    }

    if (!bestLine) {
      lines.push({
        text:
          word.text,

        y:
          centerY,

        words: [
          word,
        ],
      });

      continue;
    }

    bestLine.words.push(
      word
    );

    bestLine.y =
      bestLine.words.reduce(
        (
          total,
          current
        ) =>
          total +
          current.y +
          current.height /
            2,
        0
      ) /
      bestLine.words
        .length;
  }

  for (
    const line of lines
  ) {
    line.words.sort(
      (a, b) =>
        a.x - b.x
    );

    line.text =
      line.words
        .map(
          (word) =>
            word.text
        )
        .join(" ");
  }

  lines.sort(
    (a, b) =>
      a.y - b.y
  );

  return lines;
}

/* =========================================================
   API
========================================================= */

export async function POST(
  request: Request
) {
  try {
    /* =========================================
       AUTHENTICATION
    ========================================= */

    const supabase =
      await createClient();

    const {
      data: { user },
      error:
        authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "You must be signed in to scan receipts.",
        },
        {
          status: 401,

          headers: {
            "Cache-Control":
              "no-store",
          },
        }
      );
    }


    /* =========================================
   RATE LIMIT
========================================= */

const RATE_LIMIT =
  20;

const oneHourAgo =
  new Date(
    Date.now() -
      60 * 60 * 1000
  ).toISOString();

const {
  count: recentScanCount,
  error: usageCountError,
} = await supabase
  .from("receipt_ocr_usage")
  .select("*", {
    count: "exact",
    head: true,
  })
  .eq("user_id", user.id)
  .gte(
    "created_at",
    oneHourAgo
  );

if (usageCountError) {
  console.error(
    "OCR usage check failed:",
    usageCountError
  );

  return NextResponse.json(
    {
      ok: false,
      error:
        "Receipt scanning is temporarily unavailable. Please try again.",
    },
    {
      status: 503,
      headers: {
        "Cache-Control":
          "no-store",
      },
    }
  );
}

if (
  (recentScanCount ?? 0) >=
  RATE_LIMIT
) {
  return NextResponse.json(
    {
      ok: false,
      error:
        "Too many receipt scans. Please try again later.",
    },
    {
      status: 429,
      headers: {
        "Cache-Control":
          "no-store",
        "Retry-After":
          "3600",
      },
    }
  );
}

    /* =========================================
       CONTENT TYPE
    ========================================= */

    const contentType =
      request.headers.get(
        "content-type"
      ) ?? "";

    if (
      !contentType
        .toLowerCase()
        .includes(
          "multipart/form-data"
        )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Invalid receipt upload.",
        },
        {
          status: 400,

          headers: {
            "Cache-Control":
              "no-store",
          },
        }
      );
    }

    /* =========================================
       FILE
    ========================================= */

    const formData =
      await request.formData();

    const file =
      formData.get(
        "file"
      );

    if (
      !(
        file instanceof
        File
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No image file was provided.",
        },
        {
          status: 400,

          headers: {
            "Cache-Control":
              "no-store",
          },
        }
      );
    }

    if (
      file.size <= 0
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "The receipt image is empty.",
        },
        {
          status: 400,

          headers: {
            "Cache-Control":
              "no-store",
          },
        }
      );
    }

    if (
      !ALLOWED_IMAGE_TYPES.has(
        file.type
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Receipt must be a JPG, PNG or WebP image.",
        },
        {
          status: 415,

          headers: {
            "Cache-Control":
              "no-store",
          },
        }
      );
    }

    if (
      file.size >
      MAX_FILE_SIZE
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Receipt image is too large.",
        },
        {
          status: 413,

          headers: {
            "Cache-Control":
              "no-store",
          },
        }
      );
    }

    /* =========================================
       READ IMAGE
    ========================================= */

    const bytes =
      await file.arrayBuffer();

    if (
      bytes.byteLength === 0
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "The receipt image could not be read.",
        },
        {
          status: 400,

          headers: {
            "Cache-Control":
              "no-store",
          },
        }
      );
    }

    const buffer =
      Buffer.from(
        bytes
      );

    /* =========================================
       GOOGLE VISION
    ========================================= */

    const client =
      getVisionClient();

    const [result] =
      await client
        .documentTextDetection(
          {
            image: {
              content:
                buffer,
            },
          }
        );

    const fullText =
      result
        .fullTextAnnotation
        ?.text?.trim() ||
      result
        .textAnnotations?.[0]
        ?.description?.trim() ||
      "";

    const lines =
  buildSpatialLines(
    result
  );

/* =========================================
   RECORD SUCCESSFUL OCR USE
========================================= */

const {
  error: usageInsertError,
} = await supabase
  .from(
    "receipt_ocr_usage"
  )
  .insert({
    user_id:
      user.id,
  });

if (usageInsertError) {
  console.error(
    "Could not record OCR usage:",
    usageInsertError
  );
}

/* =========================================
   SUCCESS
========================================= */

return NextResponse.json(
      {
        ok: true,

        text:
          fullText,

        lines,

        characters:
          fullText.length,

        provider:
          "google-cloud-vision",
      },
      {
        status: 200,

        headers: {
          "Cache-Control":
            "no-store",
        },
      }
    );
  } catch (error) {
    /*
     * Log the real error server-side,
     * but don't expose Google/service-account
     * implementation details to the browser.
     */
    console.error(
      "Receipt OCR error:",
      error
    );


    return NextResponse.json(
      {
        ok: false,
        error:
          "Receipt scan could not be completed. Please try again.",
      },
      {
        status: 500,

        headers: {
          "Cache-Control":
            "no-store",
        },
      }
    );
  }
}