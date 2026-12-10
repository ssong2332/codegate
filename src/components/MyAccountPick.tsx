"use client";

// ⭐ 2026-12-10 판정표 PK(`withdrawAccounts.ts`) — 내 출금 계좌의 값 출처가 하나도 없을 때 기본값 대신 은행(표 R) · 잔액을 직접 고르는 단계.
// 값은 `recordPickedAccount`(탭 메모리)에만 적는다 — 서버 · 콜백 0(G138). 은행 이름 글자는 표 R(`REAL_BANK_NAMES`)에서만 온다.
// ⚠️ 상대 경로로만 import한다(렌더 게이트 하네스가 `@/` 별칭을 풀지 못한다).
import { useState } from "react";
import { amountHint } from "../lib/landing/amountInput";
import { MY_ACCOUNT_BALANCE_MAX, MY_ACCOUNT_BALANCE_MIN, REAL_BANK_NAMES, recordPickedAccount } from "../lib/bankapp/withdrawAccounts";
import Button from "./ui/Button";
import ChoiceChip from "./ui/ChoiceChip";
import TextField from "./ui/TextField";

export const MY_ACCOUNT_PICK_TITLE = "내 출금 계좌를 알려 주세요";

export default function MyAccountPick({ ledgerKey, onDone }: { ledgerKey: string; onDone: () => void }) {
  const [bank, setBank] = useState<string | undefined>(undefined);
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const balance = Number(raw.replace(/[\s,]/g, ""));

  const confirm = () => {
    if (bank === undefined) return setError("주로 쓰시는 은행을 골라 주세요.");
    if (!recordPickedAccount(ledgerKey, bank, balance)) {
      return setError(`잔액은 ${MY_ACCOUNT_BALANCE_MIN.toLocaleString("ko-KR")}원 이상 ${MY_ACCOUNT_BALANCE_MAX.toLocaleString("ko-KR")}원 이하 숫자로 적어 주세요.`);
    }
    onDone();
  };

  return (
    <section aria-labelledby="my-account-pick-title" className="flex flex-col gap-4 px-4 py-5">
      <h2 id="my-account-pick-title" className="text-[20px] font-bold text-ink">
        {MY_ACCOUNT_PICK_TITLE}
      </h2>
      <p className="text-[15px] leading-[1.5] text-ink-sub">주로 쓰시는 은행과 지금 잔액을 골라 적으면, 다음 화면에서도 같은 계좌로 보입니다.</p>
      <div role="radiogroup" aria-label="주로 쓰시는 은행" className="flex flex-wrap gap-2">
        {REAL_BANK_NAMES.map((name) => (
          <ChoiceChip
            key={name}
            selected={bank === name}
            onClick={() => {
              setBank(name);
              setError(undefined);
            }}
          >
            {name}
          </ChoiceChip>
        ))}
      </div>
      <TextField
        label="잔액(원)"
        inputMode="numeric"
        autoComplete="off"
        value={raw}
        onChange={(event) => {
          setRaw(event.target.value);
          setError(undefined);
        }}
        placeholder="예: 3,000,000"
        hint={amountHint(raw)}
        error={error}
      />
      <Button type="button" onClick={confirm}>
        이 계좌로 계속하기
      </Button>
    </section>
  );
}
