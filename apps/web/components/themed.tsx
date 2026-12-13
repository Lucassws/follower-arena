import type { Theme } from "@follower-arena/shared";

/** Envolve a página com as cores do tema e, no Natal, a neve caindo. */
export function Themed({
  theme,
  children,
}: {
  theme: Theme;
  children: React.ReactNode;
}) {
  if (theme !== "christmas") return <>{children}</>;
  return (
    <div className="theme-christmas">
      <div className="snow" aria-hidden />
      {children}
    </div>
  );
}
