import { cva } from "class-variance-authority";

export { default as Button } from "./Button.vue";

export const buttonVariants = cva(
  "state-layer press-scale relative inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-normal transition-[box-shadow,transform,opacity,background] duration-[280ms] ease-[cubic-bezier(0.4,0,0.2,1)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 [&_.lucide-plus]:-mx-0.5 [&_.lucide-plus]:size-5 [&_.lucide-plus]:stroke-[2.4] outline-none focus-visible:ring-ring/50 focus-visible:ring-3 aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [&_svg]:stroke-[2.5]",
        brand: "bg-brand text-brand-foreground [&_svg]:stroke-[2.5]",
        success: "bg-success text-success-foreground focus-visible:ring-success/20",
        warning: "bg-warning text-warning-foreground focus-visible:ring-warning/20",
        destructive: "bg-destructive text-destructive-foreground focus-visible:ring-destructive/20",
        outline: "border border-current/80 bg-card text-foreground [&_svg]:stroke-[2.5]",
        secondary: "bg-secondary text-secondary-foreground",
        ghost: "text-foreground",
        subtle: "border border-border bg-card text-muted-foreground",
        link: "text-primary underline-offset-4 hover:underline after:hidden",
      },
      size: {
        xs: "h-control-xs rounded-md gap-1 px-2.5 text-xs has-[>svg]:px-2",
        sm: "h-control-sm min-w-17 rounded-md gap-1.5 px-3 text-[14px] has-[>svg]:px-2.5",
        default: "h-control px-4 has-[>svg]:px-3",
        md: "h-control px-4 has-[>svg]:px-3",
        lg: "h-11 rounded-md px-6 text-base has-[>svg]:px-4",
        icon: "size-9",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
      shape: {
        default: "",
        pill: "rounded-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      shape: "default",
    },
  },
);
