"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  RiArrowLeftLine,
  RiArrowRightLine,
  RiDownload2Line,
  RiFullscreenExitLine,
  RiFullscreenLine,
  RiRotateLockLine,
  RiZoomInLine,
  RiZoomOutLine,
} from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Select, SelectItem } from "@/components/base/select/select";
import { Spinner } from "@/components/base/spinner/spinner";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { formatBytes, getFileCategory } from "@/utils/format";

interface ParsedPayload {
  kind: "text" | "table" | "unsupported";
  content?: string;
  sheets?: { name: string; rows: string[][] }[];
}

export interface FilePreviewViewerProps {
  fileId: string;
  fileName: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  currentVersionNumber: number;
  versions: { versionNumber: number; createdAt: string }[];
  canPreview: boolean;
  canDownload: boolean;
  prevFileId: string | null;
  nextFileId: string | null;
}

export function FilePreviewViewer({
  fileId,
  fileName,
  extension,
  mimeType,
  sizeBytes,
  currentVersionNumber,
  versions,
  canPreview,
  canDownload,
  prevFileId,
  nextFileId,
}: FilePreviewViewerProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedVersion, setSelectedVersion] = useState(
    String(currentVersionNumber),
  );
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [parsed, setParsed] = useState<ParsedPayload | null>(null);
  const [loadingParsed, setLoadingParsed] = useState(false);
  const [activeSheet, setActiveSheet] = useState(0);

  const category = getFileCategory(extension, mimeType);
  const contentUrl = `/api/files/${fileId}/content?inline=1&version=${selectedVersion}`;
  const downloadUrl = `/api/files/${fileId}/content?version=${selectedVersion}`;

  useEffect(() => {
    if (!canPreview) return;
    if (
      category === "text" ||
      extension.toLowerCase() === "csv" ||
      extension.toLowerCase() === "xlsx" ||
      extension.toLowerCase() === "docx"
    ) {
      setLoadingParsed(true);
      fetch(`${contentUrl}&parsed=1`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data) setParsed(data);
        })
        .finally(() => setLoadingParsed(false));
    } else {
      setParsed(null);
    }
  }, [canPreview, category, contentUrl, extension]);

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="flex flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default"
    >
      {/* Preview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator-border bg-background-secondary-default px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="xs"
            iconOnly
            leadingIcon={RiArrowLeftLine}
            aria-label="Previous file"
            disabled={!prevFileId}
            onClick={() => prevFileId && router.push(`/dashboard/files/${prevFileId}`)}
          />
          <Button
            variant="secondary"
            size="xs"
            iconOnly
            leadingIcon={RiArrowRightLine}
            aria-label="Next file"
            disabled={!nextFileId}
            onClick={() => nextFileId && router.push(`/dashboard/files/${nextFileId}`)}
          />
          <span className="ms-1 text-caption-1-medium text-text-secondary">
            {extension.toUpperCase()} · {formatBytes(sizeBytes)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Select file version"
            size="sm"
            selectedKey={selectedVersion}
            onSelectionChange={(k) => k && setSelectedVersion(String(k))}
          >
            {versions.map((v) => (
              <SelectItem
                key={String(v.versionNumber)}
                id={String(v.versionNumber)}
                textValue={`Version ${v.versionNumber}`}
              >
                v{v.versionNumber}
                {v.versionNumber === currentVersionNumber ? " (Current)" : ""}
              </SelectItem>
            ))}
          </Select>

          {(category === "image" || category === "pdf") && (
            <>
              <Button
                variant="secondary"
                size="xs"
                iconOnly
                leadingIcon={RiZoomOutLine}
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(40, z - 20))}
              />
              <span className="min-w-10 text-center text-caption-1-medium text-text-secondary tabular-nums">
                {zoom}%
              </span>
              <Button
                variant="secondary"
                size="xs"
                iconOnly
                leadingIcon={RiZoomInLine}
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(240, z + 20))}
              />
            </>
          )}

          {category === "image" && (
            <Button
              variant="secondary"
              size="xs"
              iconOnly
              leadingIcon={RiRotateLockLine}
              aria-label="Rotate image 90 degrees"
              onClick={() => setRotation((r) => (r + 90) % 360)}
            />
          )}

          <Button
            variant="secondary"
            size="xs"
            iconOnly
            leadingIcon={isFullscreen ? RiFullscreenExitLine : RiFullscreenLine}
            aria-label="Toggle fullscreen"
            onClick={toggleFullscreen}
          />

          {canDownload && (
            <a
              href={downloadUrl}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border-button-default bg-background-primary-default px-2.5 text-caption-1-semibold text-text-primary hover:bg-background-primary-hover"
            >
              <RiDownload2Line className="size-3.5" aria-hidden />
              Download
            </a>
          )}
        </div>
      </div>

      {/* Preview Body */}
      <div className="flex min-h-[460px] flex-1 items-center justify-center overflow-auto bg-background-secondary-default/40 p-4">
        {!canPreview ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <FileTypeIcon extension={extension} mimeType={mimeType} size="lg" />
            <p className="text-body-medium text-text-primary">
              Preview permission is restricted for your account.
            </p>
          </div>
        ) : category === "pdf" ? (
          <div className="h-[600px] w-full overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default">
            <iframe
              title={`Preview of ${fileName}`}
              src={`${contentUrl}#zoom=${zoom}`}
              className="size-full border-0"
            />
          </div>
        ) : category === "image" ? (
          <div className="flex max-h-[600px] w-full items-center justify-center overflow-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={contentUrl}
              alt={fileName}
              style={{
                transform: `scale(${zoom / 100}) rotate(${rotation}deg)`,
                transformOrigin: "center",
              }}
              className="max-h-[540px] rounded-xl object-contain transition-transform duration-150"
            />
          </div>
        ) : category === "video" ? (
          <video
            controls
            src={contentUrl}
            className="max-h-[540px] w-full max-w-4xl rounded-2xl bg-black"
          />
        ) : category === "audio" ? (
          <div className="flex w-full max-w-lg flex-col items-center gap-4 rounded-2xl border border-border-button-default bg-background-primary-default p-6">
            <FileTypeIcon extension={extension} mimeType={mimeType} size="lg" />
            <p className="text-body-medium text-text-primary">{fileName}</p>
            <audio controls src={contentUrl} className="w-full" />
          </div>
        ) : loadingParsed ? (
          <div className="flex items-center gap-2 text-body-regular text-text-secondary">
            <Spinner size="sm" />
            <span>Rendering secure local preview...</span>
          </div>
        ) : parsed?.kind === "text" ? (
          <pre className="max-h-[560px] w-full overflow-auto rounded-2xl border border-border-button-default bg-background-primary-default p-5 font-mono text-body-2-regular whitespace-pre-wrap text-text-primary">
            {parsed.content}
          </pre>
        ) : parsed?.kind === "table" && parsed.sheets ? (
          <div className="flex max-h-[560px] w-full flex-col gap-3">
            {parsed.sheets.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {parsed.sheets.map((s, idx) => (
                  <Button
                    key={s.name}
                    size="xs"
                    variant={activeSheet === idx ? "primary" : "secondary"}
                    onClick={() => setActiveSheet(idx)}
                  >
                    {s.name}
                  </Button>
                ))}
              </div>
            )}
            <div className="overflow-auto rounded-2xl border border-border-button-default bg-background-primary-default">
              <table className="bui-table bui-table-sm">
                <tbody>
                  {(parsed.sheets[activeSheet]?.rows ?? []).map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="whitespace-nowrap">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 text-center">
            <FileTypeIcon extension={extension} mimeType={mimeType} size="lg" />
            <div className="flex flex-col gap-1">
              <p className="text-body-medium text-text-primary">
                In-browser preview is not available for .{extension.toUpperCase()} files
              </p>
              <p className="text-body-2-regular text-text-secondary">
                Confidential files are never sent to external preview services.
              </p>
            </div>
            {canDownload && (
              <a
                href={downloadUrl}
                className="inline-flex h-9 items-center gap-2 rounded-2lg border border-border-button-default bg-background-primary-default px-3.5 text-body-medium text-text-primary hover:bg-background-primary-hover"
              >
                <RiDownload2Line className="size-4" aria-hidden />
                Download file
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
