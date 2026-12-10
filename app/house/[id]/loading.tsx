import { HomeSkeleton } from "@/app/house/[id]/loading-skeletons";
import SkeletonBottomNav from "@/app/house/[id]/skeleton-bottom-nav";

export default function Loading() {
  return (
    <HomeSkeleton
      nav={<SkeletonBottomNav />}
    />
  );
}
