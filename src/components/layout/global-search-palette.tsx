"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  RiBarChartBoxLine,
  RiFileLine,
  RiFolderLine,
  RiHistoryLine,
  RiHome5Line,
  RiSettings3Line,
  RiStarLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import {
  CommandPalette,
  CommandPaletteItem,
  CommandPaletteSection,
} from "@/components/base/command-palette/command-palette";
import { formatBytes } from "@/utils/format";

interface SearchFolderHit {
  id: string;
  name: string;
  departmentName: string | null;
  fileCount: number;
}

interface SearchFileHit {
  id: string;
  name: string;
  extension: string;
  sizeBytes: number;
  folderName: string;
}

const RECENT_SEARCHES_KEY = "asset-dam:recent-searches";

function HighlightedText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-xs bg-accent-500/25 px-0.5 text-text-primary">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function GlobalSearchPalette({
  isOpen,
  onOpenChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [folders, setFolders] = useState<SearchFolderHit[]>([]);
  const [files, setFiles] = useState<SearchFileHit[]>([]);
  const [recentQueries, setRecentQueries] = useState<string[]>([]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!isOpen);
        return;
      }
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        onOpenChange(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (!isOpen) return;
    try {
      const saved = JSON.parse(
        window.localStorage.getItem(RECENT_SEARCHES_KEY) || "[]",
      );
      if (Array.isArray(saved)) {
        setRecentQueries(saved.slice(0, 4).map(String));
      }
    } catch {
      setRecentQueries([]);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setFolders([]);
      setFiles([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&limit=8`,
          { signal: controller.signal },
        );
        if (!res.ok) return;
        const data = await res.json();
        setFolders(data.folders ?? []);
        setFiles(data.files ?? []);
      } catch {
        // Ignore aborted fetch
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, query]);

  const persistRecentSearch = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    try {
      const next = [clean, ...recentQueries.filter((r) => r !== clean)].slice(0, 5);
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  const navigate = (href: string) => {
    if (query.trim()) persistRecentSearch(query);
    onOpenChange(false);
    router.push(href);
  };

  const hasQuery = query.trim().length > 0;

  return (
    <CommandPalette
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      inputValue={query}
      onInputChange={setQuery}
      filter={null}
      placeholder="Search files, folders, tags, or jump to a section..."
      emptyState={
        loading ? "Searching authorized assets..." : "No matching assets or commands"
      }
      onAction={(key) => {
        const id = String(key);
        if (id.startsWith("folder:")) {
          navigate(`/dashboard/folders/${id.slice("folder:".length)}`);
        } else if (id.startsWith("file:")) {
          navigate(`/dashboard/files/${id.slice("file:".length)}`);
        } else if (id.startsWith("recent:")) {
          setQuery(id.slice("recent:".length));
        } else if (id.startsWith("route:")) {
          navigate(id.slice("route:".length));
        }
      }}
    >
      {hasQuery && folders.length > 0 && (
        <CommandPaletteSection title="Folders">
          {folders.map((folder) => (
            <CommandPaletteItem
              key={folder.id}
              id={`folder:${folder.id}`}
              textValue={folder.name}
              icon={RiFolderLine}
              description={`${folder.fileCount} files`}
            >
              <HighlightedText text={folder.name} query={query} />
            </CommandPaletteItem>
          ))}
        </CommandPaletteSection>
      )}

      {hasQuery && files.length > 0 && (
        <CommandPaletteSection title="Files">
          {files.map((file) => (
            <CommandPaletteItem
              key={file.id}
              id={`file:${file.id}`}
              textValue={file.name}
              icon={RiFileLine}
              description={`${file.folderName} · ${formatBytes(file.sizeBytes)}`}
            >
              <HighlightedText text={file.name} query={query} />
            </CommandPaletteItem>
          ))}
        </CommandPaletteSection>
      )}

      {!hasQuery && recentQueries.length > 0 && (
        <CommandPaletteSection title="Recent searches">
          {recentQueries.map((term) => (
            <CommandPaletteItem
              key={term}
              id={`recent:${term}`}
              textValue={term}
              icon={RiHistoryLine}
              description="Search again"
            >
              {term}
            </CommandPaletteItem>
          ))}
        </CommandPaletteSection>
      )}

      {!hasQuery && (
        <CommandPaletteSection title="Quick navigation">
          <CommandPaletteItem
            id="route:/dashboard"
            icon={RiHome5Line}
            description="Go to"
          >
            Overview
          </CommandPaletteItem>
          <CommandPaletteItem
            id="route:/dashboard/assets"
            icon={RiUploadCloud2Line}
            description="Go to"
          >
            All Assets
          </CommandPaletteItem>
          <CommandPaletteItem
            id="route:/dashboard/folders"
            icon={RiFolderLine}
            description="Go to"
          >
            Folders
          </CommandPaletteItem>
          <CommandPaletteItem
            id="route:/dashboard/favorites"
            icon={RiStarLine}
            description="Go to"
          >
            Favorites
          </CommandPaletteItem>
          <CommandPaletteItem
            id="route:/dashboard/reports"
            icon={RiBarChartBoxLine}
            description="Go to"
          >
            Reports
          </CommandPaletteItem>
          <CommandPaletteItem
            id="route:/dashboard/settings"
            icon={RiSettings3Line}
            description="Go to"
          >
            Settings
          </CommandPaletteItem>
        </CommandPaletteSection>
      )}
    </CommandPalette>
  );
}
