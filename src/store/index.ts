import { configureStore } from "@reduxjs/toolkit";
import { uiReducer } from "@/store/slices/ui-slice";
import { workspaceReducer } from "@/store/slices/workspace-slice";

export function makeStore() {
  return configureStore({
    reducer: {
      ui: uiReducer,
      workspace: workspaceReducer,
    },
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
