import { planRowSchema } from "../shared/scene-library";
import {thumbnailSchema} from "../shared/thumbnail";
import { z } from "zod";
export const audioItem=z.object({
  file:z.string().regex(/^(?:[a-f0-9-]{36}|Event-120bpm|07-Da-Lat-96bpm|01-Air|02-Soft-slide|03-Low-pulse|04-Soft-tick|05-Glass|06-Logo|Wind)\.wav$/),
  name:z.string().max(255),kind:z.enum(["music","sfx"]),duration:z.number().int().positive().max(600000),
  bpm:z.number().min(40).max(240).optional(),phase:z.number().min(0).max(1500).optional()
});
const text = z.string().max(20000);
const path = z.string().max(32768);
export const beatSchema = z.object({
  review: z.object({
    angles:z.array(z.object({assetId:z.string().max(100),sourceInMs:z.number().int().nonnegative(),durationMs:z.number().int().min(800)})).min(1).max(12).optional(),
    transition:z.enum(["cut","fade","dissolve","zoom"]).optional(),
    titleSize:z.enum(["auto","small","normal"]).optional(),
    subtitleSize:z.enum(["auto","small","normal"]).optional(),
  }).optional(),
  planSegment: z.string().max(200).optional(),
  sceneCodes: z.array(z.string().max(24)).optional(),
  sectionStart: z.boolean().optional(),
  usePlaceholder: z.boolean().optional(),
  placeholderSource: z.object({ assetId: z.string().max(100), sourceInMs: z.number().int().min(0).max(86400000) }).optional(),
  sceneDescription: text.optional(),
  placeholderFor: z.object({ suggestedFootage: text, reason: text, reanalyzeSuggestion: text }).optional(),
  missingFootage: z.object({ suggestedFootage: text, reason: text, reanalyzeSuggestion: text }).optional(),
  id: z.string().max(100),
  voice: text,
  caption: text,
  overlay: text.default(""),
  assetId: z.string().max(100),
  durationMs: z.number().int().min(100).max(600000),
  sourceInMs: z.number().int().min(0).max(86400000),
});
export const chatSchema=z.object({
  footageMode:z.boolean().optional(),
  memoryKey:z.string().max(64).optional(),
  turns:z.array(z.object({request:text,reply:z.string().max(4000)})).max(30),
  proposal:z.object({
    picks:z.array(z.object({assetId:z.string().max(100),shotId:z.string().max(500),startMs:z.number().int().nonnegative()}).nullable()).min(1).max(100).optional(),
    duration:z.number().min(5).max(600),ratio:z.enum(["9:16","1:1","16:9"]),rows:z.array(planRowSchema).min(1).max(100)}).optional()
});
const assetSchema=z.object({
  placeholder: z.boolean().optional(),
  id: z.string().max(100),
  name: text,
  path,
  kind: z.enum(["video", "image"]),
  durationMs: z.number().min(0),
  width: z.number().min(0),
  height: z.number().min(0),
  thumbnail: path.optional(),
  error: text.optional(),
  description: text.optional(),
});
export const projectSchema = z.object({
  thumbnail:thumbnailSchema.optional(),
  pendingStock:text.optional(),
  importedLinks: z.array(z.string().max(8192)).max(500).optional(),
  exportMode: z.enum(["capcut","mp4"]).optional(),
  planChat:chatSchema.optional(),
  projectNotes:z.string().max(2000).optional(),
  briefDocuments:z.array(z.object({name:z.string().max(512),text:text.min(1),enabled:z.boolean(),source:z.string().max(4096).optional()})).max(15).optional(),
  briefDraft:text.optional(),
  genre:z.string().trim().max(100).optional(),
  keywordOpacity: z.number().min(0).max(1).optional(),
  keywordSoundEnabled: z.boolean().optional(),
  keywordSoundPath: path.optional(),
  backgroundFill: z.enum(["crop", "blur"]).default("crop"),
  useFootagePlaceholders: z.boolean().default(false),
  scenePlan: z.array(planRowSchema).max(100).optional(),
  sceneGuide: z.string().max(4000).optional(),
  scriptInput: z.string().max(20000).optional(),
  allowIllustrativeFootage: z.boolean().optional(),
  requireMatchingFootage: z.boolean().optional(),
  avoidRepeatedShots: z.boolean().default(true),
  version: z.literal(1),
  id: z.string().uuid(),
  title: text.default(""),
  postTitle:z.string().max(160).optional(),postDescription:z.string().max(5000).optional(),
  category: z.enum(["event", "tour"]).optional(),
  objective: text.optional(),
  audience: text.optional(),
  duration: z.number().min(0.1).max(600),
  ratio: z.enum(["9:16", "1:1", "16:9"]),
  cta: text.optional(),
  hotline: text,
  assets:z.array(assetSchema).max(5000),
  inactiveAssets:z.array(assetSchema).max(5000).optional(),
  allowStockFallback:z.boolean().optional(),
  projectSourcesOnly:z.boolean().optional(),
  beats: z.array(beatSchema).max(500),
  flags: z.array(text).max(1000),
  brandApplied: z.boolean().optional(),
  logo: path.optional(),
  outro: path.optional(),
  outroDurationMs: z.number().int().positive().optional(),
  musicPath: path.optional(),
  musicVolume: z.number().min(0).max(0.5).optional(),
  musicChoice: audioItem.refine(x=>x.kind==="music").optional(),
  sfxChoice: audioItem.refine(x=>x.kind==="sfx").optional(),
  transition:z.enum(["auto","fade","dissolve","zoom","cut"]).optional(),
  beatSync:z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
  musicEnabled: z.boolean().optional(),
  output: path.optional(),
  outputNotice: text.optional(),
  voicePath: path.optional(),
  voiceSignature: text.optional(),
  voiceDurationMs: z.number().min(0).optional(),
  independentCaptions:z.boolean().optional(),
  englishSubtitles: z.object({
    voicePath: path,
    groups: z.array(z.object({
      index: z.number().int().nonnegative(),
      voice: text,
      cues: z.array(z.object({startMs:z.number().min(0),endMs:z.number().min(0),text})).max(10000),
    })).max(500),
  }).optional(),
  captionCues: z
    .array(
      z.object({ startMs: z.number().min(0), endMs: z.number().min(0), text }),
    )
    .max(10000)
    .optional(),
  updatedAt: text,
});
export const reuseSchema = z.object({
  genre:z.string().trim().max(100),
  reuseDays:z.number().int().min(0).max(36500),
  reuseVideos:z.number().int().min(0).max(10000),
  reuseWholeFile:z.boolean(),
});
export const settingsSchema = z.object({
  reuse:reuseSchema.optional(),
  geminiKey: z.string().max(500).default(""),
  geminiModel: z.string().min(1).max(100).default("gemini-3.8-flash"),
  openaiKey: z.string().max(500),
  elevenKey: z.string().max(500),
  model: z.string().min(1).max(100),
  voiceId: z.string().trim().max(100),
  voiceModel: z.string().trim().min(1).max(100),
});
