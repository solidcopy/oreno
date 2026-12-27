import type { ReactNode } from "react";

/**
 * ヘッダーのボタンを、幅が狭いときにラベルなしで表すアイコン
 * 幅が広いときは、呼び出し側が DocumentPage.module.css の .buttonIcon で包んで隠す
 */

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function NewPageIcon() {
  return (
    <Icon>
      <path d="M11.5 2.5H6A1.5 1.5 0 0 0 4.5 4v12A1.5 1.5 0 0 0 6 17.5h8a1.5 1.5 0 0 0 1.5-1.5V6.5z" />
      <path d="M11.5 2.5v4h4M10 9.5v5M7.5 12h5" />
    </Icon>
  );
}

export function EditIcon() {
  return (
    <Icon>
      <path d="M4 16l.8-3.6L13.6 3.6a1.6 1.6 0 0 1 2.3 0l.5.5a1.6 1.6 0 0 1 0 2.3L7.6 15.2z" />
      <path d="M12.2 5l2.8 2.8" />
    </Icon>
  );
}

export function ViewIcon() {
  return (
    <Icon>
      <path d="M1.8 10S5 4.5 10 4.5 18.2 10 18.2 10 15 15.5 10 15.5 1.8 10 1.8 10z" />
      <circle cx="10" cy="10" r="2.4" />
    </Icon>
  );
}

export function MoveIcon() {
  return (
    <Icon>
      <path d="M2.5 10h11M10 6l4 4-4 4" />
      <path d="M17.5 4v12" />
    </Icon>
  );
}

export function TrashIcon() {
  return (
    <Icon>
      <path d="M3.5 5.5h13M8 5.5V3.5h4v2M5.5 5.5l.7 11h7.6l.7-11M8.5 8.5v5M11.5 8.5v5" />
    </Icon>
  );
}
