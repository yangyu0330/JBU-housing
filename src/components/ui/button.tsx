import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/format";
import type { ComponentProps } from "react";

const variants = cva("btn", {
  variants: {
    variant: {
      primary: "btn-primary",
      secondary: "btn-secondary",
      outline: "btn-outline",
      ghost: "btn-ghost",
      danger: "btn-danger",
      toggle: "btn-toggle",
    },
    size: { normal: "", lg: "btn-lg", icon: "btn-icon", sm: "btn-sm" },
  },
  defaultVariants: { variant: "primary", size: "normal" },
});

type Props = ComponentProps<"button"> & VariantProps<typeof variants>;
export function Button({ type = "button", className, variant, size, ...props }: Props) {
  return <button type={type} className={cn(variants({ variant, size }), className)} {...props} />;
}
export function Toggle({ pressed, ...props }: Omit<Props, "variant"> & { pressed: boolean }) {
  return <Button variant="toggle" aria-pressed={pressed} {...props} />;
}
