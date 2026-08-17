"use client";

import {
  useActionState,
  useState,
} from "react";

import {
  removeAvatar,
  updateAvatar,
} from "./actions";

const initialState = {
  error: null as string | null,
  success: null as string | null,
};

export default function AvatarForm({
  currentAvatarUrl,
}: {
  currentAvatarUrl: string | null;
}) {
  const [
    previewUrl,
    setPreviewUrl,
  ] = useState<string | null>(
    currentAvatarUrl
  );

  const [
    avatarInfo,
    setAvatarInfo,
  ] = useState<string | null>(
    null
  );

  const [
    compressing,
    setCompressing,
  ] = useState(false);

  const [
    uploadState,
    uploadAction,
    uploading,
  ] = useActionState(
    updateAvatar,
    initialState
  );

  const [
    removeState,
    removeAction,
    removing,
  ] = useActionState(
    async () => {
      return await removeAvatar();
    },
    initialState
  );

  async function compressAvatar(
    file: File
  ): Promise<File> {
    const supportedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (
      !supportedTypes.includes(
        file.type
      )
    ) {
      return file;
    }

    const imageUrl =
      URL.createObjectURL(file);

    try {
      const image =
        new Image();

      await new Promise<void>(
        (
          resolve,
          reject
        ) => {
          image.onload = () =>
            resolve();

          image.onerror =
            () =>
              reject(
                new Error(
                  "Could not read image"
                )
              );

          image.src =
            imageUrl;
        }
      );

      const maxDimension =
        800;

      let width =
        image.width;

      let height =
        image.height;

      if (
        width >
          maxDimension ||
        height >
          maxDimension
      ) {
        const scale =
          Math.min(
            maxDimension /
              width,
            maxDimension /
              height
          );

        width = Math.round(
          width * scale
        );

        height = Math.round(
          height * scale
        );
      }

      const canvas =
        document.createElement(
          "canvas"
        );

      canvas.width =
        width;

      canvas.height =
        height;

      const context =
        canvas.getContext(
          "2d"
        );

      if (!context) {
        return file;
      }

      context.fillStyle =
        "#ffffff";

      context.fillRect(
        0,
        0,
        width,
        height
      );

      context.drawImage(
        image,
        0,
        0,
        width,
        height
      );

      const blob =
        await new Promise<
          Blob | null
        >((resolve) => {
          canvas.toBlob(
            resolve,
            "image/jpeg",
            0.82
          );
        });

      if (!blob) {
        return file;
      }

      if (
        blob.size >=
        file.size
      ) {
        return file;
      }

      const baseName =
        file.name.replace(
          /\.[^.]+$/,
          ""
        ) || "avatar";

      return new File(
        [blob],
        `${baseName}.jpg`,
        {
          type:
            "image/jpeg",
          lastModified:
            Date.now(),
        }
      );
    } finally {
      URL.revokeObjectURL(
        imageUrl
      );
    }
  }

  async function handleAvatarChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const input =
      event.currentTarget;

    const file =
      input.files?.[0];

    if (!file) {
      return;
    }

    if (
      file.size >
      25 * 1024 * 1024
    ) {
      setAvatarInfo(
        "Image is over 25 MB."
      );

      input.value = "";
      return;
    }

    setCompressing(true);

    setAvatarInfo(
      "Preparing photo..."
    );

    try {
      const compressedFile =
        await compressAvatar(
          file
        );

      if (
        compressedFile.size >
        10 * 1024 * 1024
      ) {
        setAvatarInfo(
          "Photo is still over 10 MB."
        );

        input.value = "";
        return;
      }

      const dataTransfer =
        new DataTransfer();

      dataTransfer.items.add(
        compressedFile
      );

      input.files =
        dataTransfer.files;

      if (previewUrl &&
          previewUrl !==
            currentAvatarUrl) {
        URL.revokeObjectURL(
          previewUrl
        );
      }

      const newPreviewUrl =
        URL.createObjectURL(
          compressedFile
        );

      setPreviewUrl(
        newPreviewUrl
      );

      const finalMB = (
        compressedFile.size /
        1024 /
        1024
      ).toFixed(2);

      setAvatarInfo(
        `${compressedFile.name} • ${finalMB} MB`
      );
    } catch {
      setAvatarInfo(
        `${file.name} • Using original image`
      );

      const newPreviewUrl =
        URL.createObjectURL(
          file
        );

      setPreviewUrl(
        newPreviewUrl
      );
    } finally {
      setCompressing(false);
    }
  }

  const state =
    uploadState.error ||
    uploadState.success
      ? uploadState
      : removeState;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-raised)]">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Profile photo preview"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-2xl">
              👤
            </div>
          )}
        </div>

        <div className="min-w-0">
          <p className="text-sm font-medium">
            Profile photo
          </p>

          <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
            This photo can be shown to roommates in your houses.
          </p>
        </div>
      </div>

      <form
        action={uploadAction}
        className="space-y-3"
      >
        <label className="flex cursor-pointer items-center justify-center rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--background)] px-4 py-4 text-center transition hover:border-[var(--accent)]">
          <span className="text-sm font-medium">
            {previewUrl
              ? "Choose another photo"
              : "Choose profile photo"}
          </span>

          <input
            name="avatar"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            onChange={
              handleAvatarChange
            }
            disabled={
              compressing ||
              uploading ||
              removing
            }
            className="hidden"
          />
        </label>

        {avatarInfo && (
          <p
            className={`text-xs ${
              avatarInfo.includes(
                "over"
              )
                ? "text-[var(--danger)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            {avatarInfo}
          </p>
        )}

        <button
          type="submit"
          disabled={
            compressing ||
            uploading ||
            removing
          }
          className="w-full rounded-[14px] bg-[var(--accent)] py-3 text-sm font-semibold text-[#0b0d10] transition disabled:cursor-not-allowed disabled:bg-[var(--surface-raised)] disabled:text-[var(--text-muted)]"
        >
          {compressing
            ? "Preparing..."
            : uploading
            ? "Uploading..."
            : "Save photo"}
        </button>
      </form>

      {currentAvatarUrl && (
        <form
          action={removeAction}
        >
          <button
            type="submit"
            disabled={
              uploading ||
              removing
            }
            className="w-full rounded-[14px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] py-3 text-sm font-medium text-[var(--danger)] transition disabled:opacity-50"
          >
            {removing
              ? "Removing..."
              : "Remove photo"}
          </button>
        </form>
      )}

      {state.error && (
        <div className="rounded-[12px] bg-[var(--danger-soft)] px-3 py-2.5">
          <p className="text-xs text-[var(--danger)]">
            {state.error}
          </p>
        </div>
      )}

      {state.success && (
        <div className="rounded-[12px] bg-[var(--accent-soft)] px-3 py-2.5">
          <p className="text-xs text-[var(--accent)]">
            {state.success}
          </p>
        </div>
      )}
    </div>
  );
}