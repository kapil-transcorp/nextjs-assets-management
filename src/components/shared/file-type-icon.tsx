import {
  RiFileExcel2Line,
  RiFileLine,
  RiFilePdf2Line,
  RiFilePpt2Line,
  RiFileTextLine,
  RiFileWord2Line,
  RiFileZipLine,
  RiImageLine,
  RiMusic2Line,
  RiVideoLine,
} from "@remixicon/react";
import { getFileCategory } from "@/utils/format";
import { cx } from "@/utils/cx";

const CATEGORY_STYLES = {
  pdf: {
    Icon: RiFilePdf2Line,
    bgClass: "bg-status-rose-background text-status-rose-text",
  },
  image: {
    Icon: RiImageLine,
    bgClass: "bg-status-purple-background text-status-purple-text",
  },
  video: {
    Icon: RiVideoLine,
    bgClass: "bg-status-orange-background text-status-orange-text",
  },
  audio: {
    Icon: RiMusic2Line,
    bgClass: "bg-status-cyan-background text-status-cyan-text",
  },
  spreadsheet: {
    Icon: RiFileExcel2Line,
    bgClass: "bg-status-lime-background text-status-lime-text",
  },
  document: {
    Icon: RiFileWord2Line,
    bgClass: "bg-status-blue-background text-status-blue-text",
  },
  presentation: {
    Icon: RiFilePpt2Line,
    bgClass: "bg-status-yellow-background text-status-yellow-text",
  },
  archive: {
    Icon: RiFileZipLine,
    bgClass: "bg-background-tertiary-default text-text-secondary",
  },
  text: {
    Icon: RiFileTextLine,
    bgClass: "bg-background-secondary-default text-text-primary",
  },
  other: {
    Icon: RiFileLine,
    bgClass: "bg-background-secondary-default text-foreground-icon-secondary",
  },
} as const;

export function FileTypeIcon({
  extension,
  mimeType,
  size = "md",
  className,
}: {
  extension: string;
  mimeType?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const category = getFileCategory(extension, mimeType);
  const { Icon, bgClass } = CATEGORY_STYLES[category];

  return (
    <span
      aria-hidden="true"
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-lg",
        size === "sm" && "size-7",
        size === "md" && "size-9 rounded-2lg",
        size === "lg" && "size-11 rounded-xl",
        bgClass,
        className,
      )}
    >
      <Icon
        className={cx(
          size === "sm" && "size-4",
          size === "md" && "size-4.5",
          size === "lg" && "size-5.5",
        )}
      />
    </span>
  );
}
