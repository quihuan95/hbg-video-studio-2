export function planIssue(input:string):string {
  if(!input.trim())return "Hãy nhập yêu cầu.";
  if(/https:\/\/(?:drive|docs)\.google\.com\//i.test(input))return "Hãy đọc link Google và thêm phần cần dùng trước khi gửi. Chưa gọi AI.";
  return "";
}

function normalized(input:string){
  return input.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d");
}

export function wantsProjectFootage(input:string){
  return projectRequest(normalized(input));
}

function projectRequest(text:string){
  return /\b(?:dung|su dung|lay|chon|tan dung|dua vao|theo) (?:cac |nhung |toan bo |tat ca |lai )?(?:footage|tu lieu|clip|video|hinh anh|canh) (?:(?:da |dang |san |hien )?co (?:san )?|da nhap )?(?:trong|cua) du an\b/.test(text)
    || /\bchi (?:su dung|dung|lay|chon) (?:footage|tu lieu|clip|video|hinh anh) (?:da nhap|da co|san co|hien co)\b/.test(text);
}

export function wantsFootage(input:string){
  const text=normalized(input);
  if(projectRequest(text))return true;
  return /\b(footage|tu lieu|canh (?:da co|hien co|san co|dang co)|(?:clip|video|hinh anh) (?:da nhap|hien co|dang co|san co))\b/.test(text)
    && /\b(sua|viet|dung|su dung|lay|chon|tan dung|toi uu|dieu chinh|rut gon|thay|lam lai|chia lai|sap xep|theo|dua vao|bo bot|chi dung)\b/.test(text);
}
