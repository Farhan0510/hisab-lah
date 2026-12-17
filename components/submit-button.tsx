"use client";

import type {
  ButtonHTMLAttributes,
  ReactNode,
} from "react";
import { useFormStatus } from "react-dom";

/*
 * Submit button for forms that run a server action.
 * Must be rendered inside the <form>. It disables itself the moment
 * the form is submitted (useFormStatus), so a double tap can't
 * submit twice, and swaps its label for `pendingText` if given.
 * Works in server-rendered pages: only this button is a client
 * component.
 */
export default function SubmitButton({
  children,
  pendingText,
  className = "",
  disabled,
  ...rest
}: Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "children"
> & {
  children: ReactNode;
  pendingText?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      {...rest}
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className={`${className} disabled:cursor-not-allowed disabled:opacity-60`}
    >
      {pending && pendingText
        ? pendingText
        : children}
    </button>
  );
}
