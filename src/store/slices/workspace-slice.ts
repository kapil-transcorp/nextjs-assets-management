import {
  createAsyncThunk,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import type {
  DashboardOverviewData,
  OverviewRangePreset,
} from "@/features/dashboard/overview-service";
import type { FolderSummary } from "@/lib/services/folder-service";
import type { FileListResult } from "@/lib/services/file-list-service";

export interface FolderFileItem {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  currentVersionNumber: number;
  ownerName: string;
  isFavorite: boolean;
  updatedAt: string;
}

export interface FolderDetailPayload {
  folder: {
    id: string;
    name: string;
    description: string | null;
    color: string;
    departmentId: string | null;
    departmentName: string | null;
    allowedActions: string[];
    isFavorite: boolean;
  };
  breadcrumbs: { id: string; name: string }[];
  subfolders: FolderSummary[];
  files: FolderFileItem[];
}

export interface WorkspaceState {
  overviewByKey: Record<
    string,
    { data: DashboardOverviewData; cachedAt: number }
  >;
  treeFolders: FolderSummary[] | null;
  treeCachedAt: number | null;
  folderDetailsById: Record<
    string,
    { data: FolderDetailPayload; cachedAt: number }
  >;
  assetPagesByKey: Record<
    string,
    { data: FileListResult; cachedAt: number }
  >;
}

const initialState: WorkspaceState = {
  overviewByKey: {},
  treeFolders: null,
  treeCachedAt: null,
  folderDetailsById: {},
  assetPagesByKey: {},
};

export const WORKSPACE_CACHE_TTL_MS = 30_000;

export const fetchOverviewRange = createAsyncThunk<
  { key: string; data: DashboardOverviewData },
  { preset: OverviewRangePreset; from?: string; to?: string }
>("workspace/fetchOverviewRange", async ({ preset, from, to }) => {
  const params = new URLSearchParams({ preset });
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const res = await fetch(`/api/dashboard/overview?${params.toString()}`);
  if (!res.ok) {
    throw new Error("Failed to load overview metrics.");
  }
  const data = (await res.json()) as DashboardOverviewData;
  const key =
    preset === "custom" ? `custom:${from ?? ""}:${to ?? ""}` : preset;
  return { key, data };
});

export const fetchFolderTree = createAsyncThunk<FolderSummary[], void>(
  "workspace/fetchFolderTree",
  async () => {
    const res = await fetch("/api/folders?tree=1");
    if (!res.ok) {
      throw new Error("Failed to load folder tree.");
    }
    const json = (await res.json()) as { folders?: FolderSummary[] };
    return json.folders ?? [];
  },
);

export const fetchFolderDetail = createAsyncThunk<
  { folderId: string; data: FolderDetailPayload },
  string
>("workspace/fetchFolderDetail", async (folderId) => {
  const res = await fetch(`/api/folders/${folderId}`);
  if (!res.ok) {
    throw new Error("Unable to open folder");
  }
  const data = (await res.json()) as FolderDetailPayload;
  return { folderId, data };
});

export const fetchAssetsPage = createAsyncThunk<
  { key: string; data: FileListResult },
  { key: string; queryString: string }
>("workspace/fetchAssetsPage", async ({ key, queryString }) => {
  const res = await fetch(`/api/files?${queryString}`);
  if (!res.ok) {
    throw new Error("Failed to load files.");
  }
  const data = (await res.json()) as FileListResult;
  return { key, data };
});

const workspaceSlice = createSlice({
  name: "workspace",
  initialState,
  reducers: {
    hydrateOverview(
      state,
      action: PayloadAction<{ key: string; data: DashboardOverviewData }>,
    ) {
      state.overviewByKey[action.payload.key] = {
        data: action.payload.data,
        cachedAt: Date.now(),
      };
    },
    hydrateTreeFolders(state, action: PayloadAction<FolderSummary[]>) {
      state.treeFolders = action.payload;
      state.treeCachedAt = Date.now();
    },
    hydrateAssetPage(
      state,
      action: PayloadAction<{ key: string; data: FileListResult }>,
    ) {
      state.assetPagesByKey[action.payload.key] = {
        data: action.payload.data,
        cachedAt: Date.now(),
      };
    },
    toggleAssetFavoriteInCache(state, action: PayloadAction<string>) {
      const fileId = action.payload;
      for (const entry of Object.values(state.assetPagesByKey)) {
        entry.data.files = entry.data.files.map((f) =>
          f.id === fileId ? { ...f, isFavorite: !f.isFavorite } : f,
        );
      }
      for (const entry of Object.values(state.folderDetailsById)) {
        entry.data.files = entry.data.files.map((f) =>
          f.id === fileId ? { ...f, isFavorite: !f.isFavorite } : f,
        );
      }
    },
    invalidateFolders(state) {
      state.treeFolders = null;
      state.treeCachedAt = null;
      state.folderDetailsById = {};
      state.overviewByKey = {};
    },
    invalidateAssets(state) {
      state.assetPagesByKey = {};
      state.folderDetailsById = {};
      state.overviewByKey = {};
    },
    invalidateAllWorkspace(state) {
      state.overviewByKey = {};
      state.treeFolders = null;
      state.treeCachedAt = null;
      state.folderDetailsById = {};
      state.assetPagesByKey = {};
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchOverviewRange.fulfilled, (state, action) => {
        state.overviewByKey[action.payload.key] = {
          data: action.payload.data,
          cachedAt: Date.now(),
        };
      })
      .addCase(fetchFolderTree.fulfilled, (state, action) => {
        state.treeFolders = action.payload;
        state.treeCachedAt = Date.now();
      })
      .addCase(fetchFolderDetail.fulfilled, (state, action) => {
        state.folderDetailsById[action.payload.folderId] = {
          data: action.payload.data,
          cachedAt: Date.now(),
        };
      })
      .addCase(fetchAssetsPage.fulfilled, (state, action) => {
        state.assetPagesByKey[action.payload.key] = {
          data: action.payload.data,
          cachedAt: Date.now(),
        };
      });
  },
});

export const {
  hydrateOverview,
  hydrateTreeFolders,
  hydrateAssetPage,
  toggleAssetFavoriteInCache,
  invalidateFolders,
  invalidateAssets,
  invalidateAllWorkspace,
} = workspaceSlice.actions;

export const workspaceReducer = workspaceSlice.reducer;
