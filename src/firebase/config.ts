// Firebase 웹 앱 설정 (PRD 4.11). 프로젝트 expo-deokso의 웹 앱 "ministry-expo".
// 이 값들은 공개돼도 괜찮다. 누가 무엇을 쓸 수 있는지는 firestore.rules가 정한다.
// 비우면 박람회장은 저장소 데이터만으로 보이고, 관리자 페이지는 설정 안내를 보여 준다.
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDxsqF-p9f2zMM_IbK8z10oFUsBRoxTnmA",
  authDomain: "expo-deokso.firebaseapp.com",
  projectId: "expo-deokso",
  storageBucket: "expo-deokso.firebasestorage.app",
  messagingSenderId: "615651900362",
  appId: "1:615651900362:web:2ec4ac773d65820abb2d33",
};

/**
 * 공용 관리자 계정 (PRD 4.11). 사람 계정이 아니라 교회 안에서 비밀번호를 나눠 쓰는 계정 하나다.
 * 비밀번호는 저장소에 두지 않는다: .env.local의 ADMIN_PASSWORD → `npm run admin:setup`이 Firebase에만 올린다.
 * uid는 firestore.rules의 쓰기 권한과 짝이다.
 */
export const ADMIN_ACCOUNT = {
  uid: "expo-admin",
  email: "admin@expo.deokso.org",
};
