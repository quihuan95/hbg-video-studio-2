import { planRowSchema } from "../shared/scene-library";
import { z } from "zod";
const text = z.string().max(20000);
const path = z.string().max(32768);
export const beatSchema = z.object({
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
export const projectSchema = z.object({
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
  category: z.enum(["event", "tour"]).optional(),
  objective: text.optional(),
  audience: text.optional(),
  duration: z.number().min(5).max(600),
  ratio: z.enum(["9:16", "1:1", "16:9"]),
  cta: text.optional(),
  hotline: text,
  assets: z
    .array(
      z.object({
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
      }),
    )
    .max(5000),
  beats: z.array(beatSchema).max(500),
  flags: z.array(text).max(1000),
  logo: path.optional(),
  outro: path.optional(),
  outroDurationMs: z.number().int().positive().optional(),
  musicPath: path.optional(),
  musicVolume: z.number().min(0).max(0.5).optional(),
  musicEnabled: z.boolean().optional(),
  output: path.optional(),
  outputNotice: text.optional(),
  voicePath: path.optional(),
  voiceSignature: text.optional(),
  voiceDurationMs: z.number().min(0).optional(),
  captionCues: z
    .array(
      z.object({ startMs: z.number().min(0), endMs: z.number().min(0), text }),
    )
    .max(10000)
    .optional(),
  updatedAt: text,
});
export const settingsSchema = z.object({
  geminiKey: z.string().max(500).default(""),
  geminiModel: z.string().min(1).max(100).default("gemini-3.8-flash"),
  openaiKey: z.string().max(500),
  elevenKey: z.string().max(500),
  model: z.string().min(1).max(100),
  voiceId: z.string().trim().max(100),
  voiceModel: z.string().trim().min(1).max(100),
});
