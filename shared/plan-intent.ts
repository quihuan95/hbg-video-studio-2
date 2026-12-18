export function planIssue(input:string):string {
  if(!input.trim())return "Hãy nhập yêu cầu.";
  if(/https:\/\/(?:drive|docs)\.google\.com\//i.test(input))return "Hãy đọc link Google và thêm phần cần dùng trước khi gửi. Chưa gọi AI.";
  return "";
}

export function wantsFootage(input:string){
  const text=input.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d");
  return /\b(footage|tu lieu|canh (?:da co|hien co|san co|dang co)|(?:clip|video|hinh anh) (?:da nhap|hien co|dang co|san co))\b/.test(text)
    && /\b(sua|viet|dung|tan dung|toi uu|dieu chinh|rut gon|thay|lam lai|chia lai|sap xep|theo|dua vao|bo bot|chi dung)\b/.test(text);
}
