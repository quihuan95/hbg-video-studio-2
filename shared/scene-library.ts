import {tourScenes} from "./tour-scenes";
﻿import { z } from "zod";

const footageSchema = z.object({
  path: z.string().min(1).max(32768), name: z.string().min(1).max(20000),
  kind: z.enum(["video", "image"]), durationMs: z.number().finite().nonnegative(),
});
export type SceneFootage = z.infer<typeof footageSchema>;
export interface SceneDefinition { code: string; group: string; include: string; exclude: string; footage?: SceneFootage[] }
export const librarySchema = z.array(z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_-]{0,23}$/, "Mã cảnh phải bắt đầu bằng chữ cái và không có khoảng trắng."),
  group: z.string().trim().min(1, "Thiếu tên nhóm.").max(160),
  include: z.string().trim().min(1, "Thiếu dấu hiệu nhận diện.").max(1200),
  footage: z.array(footageSchema).max(5000).optional(),
  exclude: z.string().trim().max(1200),
})).max(200).refine(rows => new Set(rows.map(r => r.code)).size === rows.length, "Mã cảnh bị trùng.");

export const eventLibrary: SceneDefinition[] = [
  ["SC01","Setup","Nhân sự thi công, lắp đặt LED, dựng sân khấu, kéo dây, bố trí bàn ghế, chuẩn bị không gian.","Sân khấu đã hoàn thiện; tháo dỡ sau sự kiện."],
  ["SC02","Hậu trường","Nhân sự chuẩn bị kịch bản, đạo cụ, tổng duyệt, chờ tín hiệu, hoạt động phía sau sân khấu.","Hoạt động chính đang diễn ra trên sân khấu."],
  ["SC03","Nhân sự – Điều phối","Họp, trao đổi công việc, phân công nhiệm vụ, sử dụng bộ đàm, hướng dẫn và điều phối chương trình.","Khách trò chuyện xã giao; người đứng cạnh nhau không rõ hoạt động."],
  ["SC04","Kỹ thuật – Thiết bị","Kỹ thuật viên trao đổi, kiểm tra tín hiệu, vận hành thiết bị; cận cảnh âm thanh, ánh sáng, LED, cabin phiên dịch.","Nếu yêu cầu trao đổi kỹ thuật, không lấy cảnh thiết bị tĩnh hoặc người thao tác một mình."],
  ["SC05","Không gian sự kiện","Toàn cảnh sân khấu, hội trường, sảnh, gian hàng, khu vực tổ chức, các chi tiết đã hoàn thiện.","Cảnh thi công chưa hoàn thiện hoặc cận cảnh người không thể hiện không gian."],
  ["SC06","Đón tiếp khách hàng","Đón khách, check-in, phát tài liệu, hướng dẫn, hỗ trợ khách tham dự.","Khách giao lưu không có hoạt động đón tiếp."],
  ["SC07","Chương trình sự kiện","MC, phát biểu, thảo luận, ký kết, khai mạc, trao giải, thực hiện nghi thức.","Sân khấu trống, tổng duyệt hoặc setup."],
  ["SC08","Chương trình nghệ thuật","Ca hát, múa, biểu diễn nhạc cụ, DJ, trình diễn nghệ thuật và hiệu ứng sân khấu.","MC phát biểu; nếu yêu cầu nghệ sĩ biểu diễn, không lấy hiệu ứng LED đơn thuần."],
  ["SC09","Khách hàng – Cảm xúc","Bắt tay, giao lưu, trò chuyện, mỉm cười, vỗ tay, cổ vũ, chụp ảnh tập thể.","Không suy diễn khách hài lòng với dịch vụ chỉ vì đang cười."],
  ["SC10","Tiệc – Ẩm thực","Setup tiệc, toàn cảnh quầy tiệc, cận cảnh món ăn, phục vụ tiệc, khách thưởng thức.","Nếu yêu cầu phục vụ tiệc, không lấy quầy tiệc tĩnh."],
  ["SC11","Du lịch – Trải nghiệm","Cảnh quan, điểm đến, di chuyển, lưu trú, tham quan, hướng dẫn viên, Team Building.","Sai điểm đến, sai thị trường tour hoặc hoạt động không phù hợp yêu cầu."],
  ["SC12","Tư liệu thương hiệu","Logo, đồng phục, văn phòng, đội ngũ nhân sự, kho thiết bị, hoạt động nội bộ.","Logo đối tác hoặc nhân sự chưa xác định không được mặc định thuộc The HBG."],
].map(([code, group, include, exclude]) => ({code, group, include, exclude}));

export const defaultLibrary:SceneDefinition[] = [...eventLibrary,...tourScenes];
export const isTourCode=(code:string)=>/^TR(?:0[1-9]|1\d|20)$/i.test(code);
export function usesTour(p: Pick<import("./types").Project,"category"|"scenePlan"|"beats"|"genre">) {
  return p.category==="tour" || /\b(?:tour|inbound|outbound)\b|du lịch/i.test(p.genre??"") ||
    !!p.scenePlan?.some(r=>r.codes.split(/→|->|\/|\bhoặc\b/i).some(c=>isTourCode(c.trim()))) ||
    p.beats.some(b=>b.sceneCodes?.some(isTourCode));
}

export function analysisGuide(rows:SceneDefinition[],tour:boolean){
  return libraryGuide(tour ? rows : rows.filter(r=>!isTourCode(r.code)));
}

export function groupsFrom(rows: SceneDefinition[]) {
  return [...new Set(rows.map(r => r.group))];
}
export const catalogSchema = z.object({
  rows: librarySchema,
  groups: z.array(z.string().trim().min(1).max(160)).max(1000),
}).refine(c => new Set(c.groups).size === c.groups.length && c.rows.every(r => c.groups.includes(r.group)), "Nhóm bị trùng hoặc chưa có trong danh sách.");
export type SceneCatalog = z.infer<typeof catalogSchema>;

// Previously saved libraries may contain custom labels and linked media.
export function loadCatalog(raw:unknown):SceneCatalog {
  const catalog=Array.isArray(raw) ? catalogSchema.parse({rows:raw,groups:groupsFrom(librarySchema.parse(raw))}) : catalogSchema.parse(raw);
  if ((raw as {tourVersion?:number}).tourVersion) return catalog;
  const rows=[...catalog.rows,...tourScenes.filter(t=>!catalog.rows.some(r=>r.code===t.code))];
  if(rows.length>200) return catalog;
  return catalogSchema.parse({rows,groups:[...new Set([...catalog.groups,...groupsFrom(rows)])]});
}

// Each line starts with the exact classification tag used by the analyzer.
export function libraryGuide(rows: SceneDefinition[]) {
  return rows.map(r => r.code + ": " + JSON.stringify({nhóm:r.group, tìm:r.include, loại_trừ:r.exclude})).join("\n");
}

// Some older AI plans appended the sheet's subtitle column to the title.
export function titleOnly(value:string){
  const marker=/(?:^|[\s|•])(?:\*\*)?(?:(?:en|eng|english)[ _-]*sub(?:titles?|s)?|sub(?:titles?|s)?[ _-]*(?:en|eng|english)|phụ đề tiếng anh)(?:\*\*)?[ \t]*(?:[:：]|\r?\n|$)/iu;
  const start=value.search(marker);
  return (start<0?value:value.slice(0,start).replace(/[\s|•–—-]+$/u,"")).trim();
}

export const planRowSchema = z.object({
  caption:z.string().max(4000).optional(), byDescription:z.boolean().optional(),
  onScreen:z.string().max(2000).transform(titleOnly).optional(), name:z.string().max(200), visuals:z.string().max(2000), voice:z.string().max(4000),
  codes:z.string().max(500), seconds:z.number().finite().min(0).max(600),
});
export type PlanRow = z.infer<typeof planRowSchema>;

// Arrows are successive shots. Slashes and “hoặc” denote alternatives for one shot.
export function planSlots(rows: PlanRow[], library: SceneDefinition[]) {
  const known = new Set(library.map(r => r.code));
  return rows.flatMap((row, index) => row.byDescription && !row.codes.trim() ? [{row:index,codes:[] as string[]}] : row.codes.trim().toUpperCase().split(/\s*(?:→|->)\s*/).map(step => {
    const codes = step.split(/\s*(?:\/|\bHOẶC\b)\s*/u).map(x => x.trim());
    for (const code of codes) if (!known.has(code)) throw new Error("Phân đoạn " + (index + 1) + ": " + (code ? "mã chưa có trong thư viện: " + code : "thiếu mã cảnh."));
    return {row:index, codes};
  }));
}


function normalizeSearch(text:string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d").replace(/[^a-z0-9]+/g," ").trim();
}

export function searchScenes(rows:SceneDefinition[],query:string) {
  const q=normalizeSearch(query);
  const words=q.split(" ");
  return rows.map((r,i)=>{
    if(!q)return {i,score:1};
    const [code,group,include,exclude]=[r.code,r.group,r.include,r.exclude].map(normalizeSearch);
    const all=[code,group,include,exclude].join(" ");
    const score=code===q?100:code.startsWith(q)?80:group.includes(q)?60:include.includes(q)?40:
      words.every(word=>all.includes(word))?10:0;
    return {i,score};
  }).filter(r=>r.score).sort((a,b)=>b.score-a.score).map(r=>r.i);
}
