import { z } from "zod";

export interface SceneDefinition { code: string; group: string; include: string; exclude: string }
export const librarySchema = z.array(z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_-]{0,23}$/, "Mã cảnh phải bắt đầu bằng chữ cái và không có khoảng trắng."),
  group: z.string().trim().min(1, "Thiếu tên nhóm.").max(160),
  include: z.string().trim().min(1, "Thiếu dấu hiệu nhận diện.").max(1200),
  exclude: z.string().trim().max(1200),
})).max(200).refine(rows => new Set(rows.map(r => r.code)).size === rows.length, "Mã cảnh bị trùng.");

export const defaultLibrary: SceneDefinition[] = [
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

// Each line starts with the exact classification tag used by the analyzer.
export function libraryGuide(rows: SceneDefinition[]) {
  return rows.map(r => r.code + ": " + JSON.stringify({nhóm:r.group, tìm:r.include, loại_trừ:r.exclude})).join("\n");
}

export const planRowSchema = z.object({
  onScreen:z.string().max(2000).optional(), name:z.string().max(200), visuals:z.string().max(2000), voice:z.string().max(4000),
  codes:z.string().max(500), seconds:z.number().finite().min(0).max(600),
});
export type PlanRow = z.infer<typeof planRowSchema>;

// Arrows are successive shots. Slashes and “hoặc” denote alternatives for one shot.
export function planSlots(rows: PlanRow[], library: SceneDefinition[]) {
  const known = new Set(library.map(r => r.code));
  return rows.flatMap((row, index) => row.codes.trim().toUpperCase().split(/\s*(?:→|->)\s*/).map(step => {
    const codes = step.split(/\s*(?:\/|\bHOẶC\b)\s*/u).map(x => x.trim());
    for (const code of codes) if (!known.has(code)) throw new Error("Phân đoạn " + (index + 1) + ": " + (code ? "mã chưa có trong thư viện: " + code : "thiếu mã cảnh."));
    return {row:index, codes};
  }));
}
