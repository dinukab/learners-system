import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * The school's round logo (public/logo.jpg, 960×960). The artwork has its own
 * white circle and blue ring, so it sits on any background.
 */
export function SchoolLogo({
  size = 32,
  className,
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/logo.jpg"
      alt="Sonega Learners"
      width={size}
      height={size}
      priority={priority}
      className={cn("shrink-0 rounded-full bg-white object-contain", className)}
    />
  );
}
