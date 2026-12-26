// 읽는 화면의 머리 — 표식과 이름, 누르면 처음 화면(UX D-178). 모양은 `reading.css`.
import Link from "next/link";
import { Sign } from "@/components/ui/drill/art";
import { SERVICE_NAME } from "@/lib/design/designCopy";

export default function SiteLogo() {
  return (
    <Link href="/" className="logo" aria-label="처음 화면으로">
      <Sign />
      <span>{SERVICE_NAME}</span>
    </Link>
  );
}
