// 인물 봇이 없는 통화의 자체 음성 지시문 등록부 — 키 = `변형 id#레그 번호`(단일 통화 = `#0`). 봇이 있는 통화는 봇의 `native`가 먼저다. 되돌리기 = 그 줄만 지운다.
import type { NativeBotCall } from "../characters/types";
import { TAX_REFUND_INTERMEDIATE_NATIVE } from "./taxRefundScam.native";

export const NATIVE_CALLS: Readonly<Record<string, NativeBotCall>> = {
  "fv-aqx2#0": TAX_REFUND_INTERMEDIATE_NATIVE,
};
