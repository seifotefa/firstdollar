import Image from "next/image";
import logo from "@/public/logo.png";

/** The "1$t" mark. `height` in px; width follows the artwork (457×357). */
export function Logo({ height = 28, className }: { height?: number; className?: string }) {
  return (
    <Image
      src={logo}
      alt="First Dollar"
      height={height}
      style={{ width: "auto", height }}
      priority
      className={className}
    />
  );
}
