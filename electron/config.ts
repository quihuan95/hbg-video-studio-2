import { z } from "zod";
import { settingsSchema, reuseSchema } from "./validation";
import {defaultReuse} from "../shared/types";
import type { Settings } from "../shared/types";

const portableSettings = settingsSchema.extend({
  openaiKey: z.string().max(500).default(""),
  elevenKey: z.string().max(500).default(""),
}).strict();
const configSchema = z.object({
  app: z.literal("hbg-shorts-studio"),
  version: z.literal(1),
  settings: portableSettings,
}).strict();

export function mergeSettings(current: Settings, next: Settings): Settings {
  const openaiKey = next.openaiKey.trim().replace(/^Bearer\s+/i, "").trim() || current.openaiKey;
  return { ...current, ...next, geminiKey: next.geminiKey || current.geminiKey,
    openaiKey, elevenKey: next.elevenKey || current.elevenKey };
}

export function exportConfig(settings: Settings, includeKeys: boolean) {
  const { openaiKey, elevenKey, geminiKey, ...publicSettings } = settingsSchema.parse(settings);
  return { app: "hbg-shorts-studio", version: 1,
    settings: { ...publicSettings, ...(includeKeys ? { openaiKey, elevenKey, geminiKey } : {}) } };
}

export function importConfig(text: string, current: Settings): Settings {
  try {
    const config = configSchema.parse(JSON.parse(text.replace(/^\uFEFF/, "")));
    return mergeSettings(current, config.settings);
  } catch {
    throw new Error("File config không hợp lệ hoặc phiên bản chưa được hỗ trợ. Hãy chọn file JSON xuất từ HBG Shorts Studio.");
  }
}

const cloudFields=settingsSchema.pick({model:true,voiceId:true,voiceModel:true})
  .extend({geminiModel:z.string().trim().min(1).max(100),reuse:reuseSchema.partial().strict()}).partial().strict();
export function readCloudSettings(raw:string,current:Settings):Settings{
  const text=raw.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i,"$1");
  if(!text)throw new Error("Tài liệu đang trống. Dán JSON mẫu vào Google Docs rồi bấm Đồng bộ lại.");
  if(Buffer.byteLength(text)>1024*1024)throw new Error("Cấu hình vượt 1 MB.");
  let data;
  try{data=JSON.parse(text.replace(/[“”]/g,'"'));}
  catch{throw new Error("JSON chưa đúng cú pháp. Kiểm tra dấu ngoặc, dấu phẩy và dấu nháy kép.");}
  if(data && typeof data==="object" && "settings" in data){
    const envelope=z.object({app:z.literal("hbg-shorts-studio"),version:z.literal(1),settings:z.unknown()}).strict().safeParse(data);
    if(!envelope.success)throw new Error("Sai định dạng hoặc phiên bản cấu hình.");
    data=envelope.data.settings;
  }
  if(data && typeof data==="object" && Object.keys(data).some(k=>/key|token|secret/i.test(k)))
    throw new Error("Không đồng bộ khóa API qua cloud. Xóa các trường khóa và chỉ nhập khóa trên máy.");
  const parsed=cloudFields.safeParse(data);
  if(!parsed.success || !Object.keys(data||{}).length)throw new Error("Cấu hình không hợp lệ. Hãy đối chiếu các trường với JSON mẫu.");
  const changes=parsed.data;
  const merged={...current,...changes,reuse:changes.reuse?{...(current.reuse??defaultReuse),...changes.reuse}:current.reuse};
  if(!settingsSchema.safeParse(merged).success)throw new Error("Thiết lập không hợp lệ.");
  return merged;
}
