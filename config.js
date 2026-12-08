// 대시보드가 데이터를 읽는 주소 (Supabase Edge Function "dashboard").
// 키가 필요 없고, 사냥 기록만 읽을 수 있음 (회수·보정·미회수 금액은 나오지 않음).
// 이 파일에 키(secret / publishable)를 넣지 마세요.
window.DASHBOARD_CONFIG = {
  dataUrl: "https://ibcxhqinilpftkxxkils.supabase.co/functions/v1/dashboard",
};
