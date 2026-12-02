// Firebase 웹 앱 설정 (PRD 7.3). 콘솔 → 프로젝트 설정 → 내 앱 → SDK 설정의 값을 그대로 붙여 넣는다.
// 이 값들은 공개돼도 괜찮다. 누가 무엇을 쓸 수 있는지는 firestore.rules가 정한다.
// 비어 있으면 공개 페이지는 저장소 초기값만으로 보이고, 관리자 페이지는 설정 안내를 보여 준다.
export const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: "",
};
