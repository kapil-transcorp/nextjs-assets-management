import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface UiState {
  sidebarCollapsedOverride: boolean | null;
  searchOpen: boolean;
  assetsViewMode: "list" | "grid";
  foldersViewMode: "grid" | "list";
}

const initialState: UiState = {
  sidebarCollapsedOverride: null,
  searchOpen: false,
  assetsViewMode: "list",
  foldersViewMode: "grid",
};

const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    setSidebarCollapsedOverride(state, action: PayloadAction<boolean | null>) {
      state.sidebarCollapsedOverride = action.payload;
    },
    setSearchOpen(state, action: PayloadAction<boolean>) {
      state.searchOpen = action.payload;
    },
    setAssetsViewMode(state, action: PayloadAction<"list" | "grid">) {
      state.assetsViewMode = action.payload;
    },
    setFoldersViewMode(state, action: PayloadAction<"grid" | "list">) {
      state.foldersViewMode = action.payload;
    },
  },
});

export const {
  setSidebarCollapsedOverride,
  setSearchOpen,
  setAssetsViewMode,
  setFoldersViewMode,
} = uiSlice.actions;

export const uiReducer = uiSlice.reducer;
