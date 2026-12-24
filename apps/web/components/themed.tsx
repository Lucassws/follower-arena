import type { Theme } from "@follower-arena/shared";

/** Envolve a página com as cores do tema e o enfeite caindo (neve no Natal, papel picado no Ano Novo). */
export function Themed({
  theme,
  children,
}: {
  theme: Theme;
  children: React.ReactNode;
}) {
  if (theme === "default") return <>{children}</>;
  return (
    <div className={`theme-${theme}`}>
      <div className="snow" aria-hidden />
      {children}
    </div>
  );
}
