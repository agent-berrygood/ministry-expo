// 공용 관리자 비밀번호 설정 (PRD 4.11). 실행: npm run admin:setup
// 1. .env.local의 ADMIN_PASSWORD를 읽는다. 없으면 새로 만들어 .env.local에 적는다.
// 2. Firebase Authentication에 공용 관리자 계정(ADMIN_ACCOUNT)을 만들거나 비밀번호를 바꾼다.
//    비밀번호 원문은 보내지 않고 PBKDF2 해시만 `firebase auth:import`로 올린다.
// 3. 그 비밀번호로 실제 로그인되는지 확인한다.
// 비밀번호는 화면에 출력하지 않는다. 확인은 .env.local을 직접 열어서 한다.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ADMIN_ACCOUNT, FIREBASE_CONFIG } from "../src/firebase/config";

const ENV = path.resolve(import.meta.dirname, "../.env.local");
const KEY = "ADMIN_PASSWORD";
const ROUNDS = 100_000;
/** 헷갈리는 글자(0/o, 1/l/i)를 뺀 소문자·숫자 */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function readPassword(): string | null {
  if (!fs.existsSync(ENV)) return null;
  const line = fs.readFileSync(ENV, "utf8").split(/\r?\n/).find((l) => l.startsWith(`${KEY}=`));
  const v = line?.slice(KEY.length + 1).trim().replace(/^["']|["']$/g, "");
  return v || null;
}

/** 예: k7mq-x2tf-9wrb (약 60비트) */
function generatePassword(): string {
  const groups: string[] = [];
  for (let g = 0; g < 3; g++) {
    let s = "";
    for (let i = 0; i < 4; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
    groups.push(s);
  }
  return groups.join("-");
}

function savePassword(pw: string): void {
  const prev = fs.existsSync(ENV) ? fs.readFileSync(ENV, "utf8") : "";
  const sep = prev && !prev.endsWith("\n") ? "\n" : "";
  fs.writeFileSync(ENV, `${prev}${sep}# 관리자 페이지 공용 비밀번호 (PRD 4.11). 바꾼 뒤 npm run admin:setup\n${KEY}=${pw}\n`);
}

function firebase(args: string[]): void {
  // Windows에서는 firebase가 .cmd라 셸을 거쳐야 한다. 인자는 모두 이 스크립트가 만든 값이다.
  execFileSync("firebase", args, { stdio: ["ignore", "inherit", "inherit"], shell: process.platform === "win32" });
}

async function main(): Promise<void> {
  let pw = readPassword();
  if (pw) console.log("🔑 .env.local의 ADMIN_PASSWORD를 씁니다.");
  else {
    pw = generatePassword();
    savePassword(pw);
    console.log("🔑 새 비밀번호를 만들어 .env.local의 ADMIN_PASSWORD에 적었습니다.");
  }
  if (pw.length < 10) throw new Error("ADMIN_PASSWORD는 10자 이상으로 정해 주세요.");

  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(pw, salt, ROUNDS, 32, "sha256");
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "expo-admin-")), "users.json");
  fs.writeFileSync(
    file,
    JSON.stringify({
      users: [
        {
          localId: ADMIN_ACCOUNT.uid,
          email: ADMIN_ACCOUNT.email,
          emailVerified: true,
          displayName: "사역박람회 관리자",
          passwordHash: hash.toString("base64"),
          salt: salt.toString("base64"),
        },
      ],
    }),
  );
  try {
    console.log("⬆️  Firebase에 관리자 계정을 올리는 중…");
    firebase(["auth:import", file, "--hash-algo=PBKDF2_SHA256", `--rounds=${ROUNDS}`, "--project", FIREBASE_CONFIG.projectId]);
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  }

  // 실제 로그인 확인 (공개 API 키로 Firebase 로그인 API를 부른다)
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_CONFIG.apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_ACCOUNT.email, password: pw, returnSecureToken: false }),
  });
  const body = (await res.json()) as { localId?: string; error?: { message?: string } };
  if (body.localId === ADMIN_ACCOUNT.uid) {
    console.log("✅ 관리자 비밀번호로 로그인되는 것을 확인했습니다. 비밀번호는 .env.local을 열어 확인하세요.");
    return;
  }
  const reason = body.error?.message ?? `HTTP ${res.status}`;
  if (reason.includes("OPERATION_NOT_ALLOWED") || reason.includes("PASSWORD_LOGIN_DISABLED")) {
    throw new Error("Firebase 콘솔 → Authentication → 로그인 방법에서 '이메일/비밀번호'를 사용 설정한 뒤 다시 실행하세요.");
  }
  throw new Error(`로그인 확인 실패: ${reason}`);
}

main().catch((err: unknown) => {
  console.error(`❌ ${(err as Error).message}`);
  process.exit(1);
});
