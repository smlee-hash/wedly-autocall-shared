// 앱에는 공용 Button 부품이 없어, ERP 시간 안내·경고 창 단추(Button primary/secondary · sm/lg)와 같은 모양의 클래스를 한 곳에 둔다.
const BASE =
  "inline-flex items-center justify-center rounded-wedly-btn transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none";

const VARIANT = {
  primary: "bg-wedly-accent text-white hover:bg-wedly-accent-hover active:bg-wedly-accent-active",
  secondary: "bg-white text-wedly-t1 border border-wedly-bd hover:bg-wedly-bg-gray active:bg-wedly-bg-sidebar",
} as const;

const SIZE = {
  sm: "h-8 px-3 text-sm font-bold gap-1.5",
  lg: "h-10 px-5 text-base font-bold gap-2",
} as const;

export function noticeButtonClass(variant: keyof typeof VARIANT, size: keyof typeof SIZE, extra = ""): string {
  return [BASE, VARIANT[variant], SIZE[size], extra].filter(Boolean).join(" ");
}
