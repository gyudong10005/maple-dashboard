// 대시보드가 데이터를 읽는 주소 (Supabase Edge Function "dashboard", 읽기 전용).
// 이 파일에 키(secret / publishable)를 넣지 마세요.
window.DASHBOARD_CONFIG = {
  dataUrl: "https://ibcxhqinilpftkxxkils.supabase.co/functions/v1/dashboard",
  // 나만 보는 가계부 (ledger.html, Edge Function "ledger". 열쇠는 여기에 적지 않음)
  ledgerUrl: "https://ibcxhqinilpftkxxkils.supabase.co/functions/v1/ledger",
  // 출근·퇴근 때 인식한 화면 사진 (Supabase Storage 공개 저장소 'captures')
  imageBase: "https://ibcxhqinilpftkxxkils.supabase.co/storage/v1/object/public/captures/",
};
