export function planIssue(input:string):string {
  if(!input.trim())return "Hãy nhập yêu cầu.";
  if(/https:\/\/(?:drive|docs)\.google\.com\//i.test(input))return "Hãy đọc link Google và thêm phần cần dùng trước khi gửi. Chưa gọi AI.";
  return "";
}
