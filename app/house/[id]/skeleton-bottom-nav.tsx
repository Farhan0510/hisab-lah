"use client";

import { useParams } from "next/navigation";

import BottomNav from "./bottom-nav";

// loading.tsx receives no params, so read the house id on the client
// to keep the real BottomNav visible while a page streams in.
export default function SkeletonBottomNav() {
  const params =
    useParams<{ id: string }>();

  if (!params?.id) {
    return null;
  }

  return (
    <BottomNav
      houseId={params.id}
    />
  );
}
