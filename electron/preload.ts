import { contextBridge, ipcRenderer } from "electron";
import type { StudioApi } from "../shared/types";
const api: StudioApi = {
  sceneLibrary: () => ipcRenderer.invoke("scenes:library"),
  saveSceneLibrary: rows => ipcRenderer.invoke("scenes:save", rows),
  analyzerSnapshot: guide => ipcRenderer.invoke("analyzer:snapshot", guide),
  scenePreview: request => ipcRenderer.invoke("scene:preview", request),
  shotPreview: id => ipcRenderer.invoke("analyzer:preview", id),
  fillMissingScenes: p => ipcRenderer.invoke("analyzer:fill-scenes",p),
  reviewSceneShot: (p, beatId, shotId) => ipcRenderer.invoke("analyzer:review-scene-shot",p,beatId,shotId),
  analyzeSceneFile: (p, assetId) => ipcRenderer.invoke("analyzer:scene-file", p, assetId),
  analyzerRun: (p, o, id) => ipcRenderer.invoke("analyzer:run", p, o, id),
  analyzerControl: action => ipcRenderer.invoke("analyzer:control", action),
  analyzerEdit: (id, patch) => ipcRenderer.invoke("analyzer:edit", id, patch),
  analyzerExport: p => ipcRenderer.invoke("analyzer:export", p),
  load: () => ipcRenderer.invoke("projects:load"),
  deleteProject: id => ipcRenderer.invoke("projects:delete", id),
  save: (p) => ipcRenderer.invoke("projects:save", p),
  importFootage: (singleFile) => ipcRenderer.invoke("assets:import", singleFile),
  selectFile: (k) => ipcRenderer.invoke("assets:select", k),
  outroInfo: (file) => ipcRenderer.invoke("assets:outro-info", file),
  settings: () => ipcRenderer.invoke("settings:get"),
  savedOpenAIKey: () => ipcRenderer.invoke("settings:openai-key"),
  savedElevenLabsKey: () => ipcRenderer.invoke("settings:elevenlabs-key"),
  saveSettings: (s) => ipcRenderer.invoke("settings:save", s),
  exportSettings: (s, includeKeys) => ipcRenderer.invoke("settings:export", s, includeKeys),
  importSettings: () => ipcRenderer.invoke("settings:import"),
  analyze: (p) => ipcRenderer.invoke("job:analyze", p),
  applyPlan: (p) => ipcRenderer.invoke("job:apply-plan", p),
  translateCaptions: p => ipcRenderer.invoke("job:captions", p),
  preparePlaceholders: p => ipcRenderer.invoke("job:placeholders", p),
  voice: (p) => ipcRenderer.invoke("job:voice", p),
  render: (p) => ipcRenderer.invoke("job:render", p),
  saveVideoCopy: (p) => ipcRenderer.invoke("job:save-video-copy", p),
  exportPlan: (p) => ipcRenderer.invoke("project:export", p),
  chooseCapCutDraft: existing => ipcRenderer.invoke("capcut:choose", existing),
  exportCapCut: (p, destination) => ipcRenderer.invoke("project:capcut", p, destination),
  jobActive: () => ipcRenderer.invoke("job:active"),
  cancel: () => ipcRenderer.invoke("job:cancel"),
  reveal: (p) => ipcRenderer.invoke("file:reveal", p),
  onProgress: (callback) => {
    const listener = (_: unknown, p: Parameters<typeof callback>[0]) =>
      callback(p);
    ipcRenderer.on("job:progress", listener);
    return () => ipcRenderer.removeListener("job:progress", listener);
  },
};
contextBridge.exposeInMainWorld("studio", api);
