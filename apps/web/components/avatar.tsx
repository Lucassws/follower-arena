import { publicAvatarUrl } from "@follower-arena/database";
import { avatarGradient, avatarInitial } from "@follower-arena/shared";
import { cn } from "./ui";

/**
 * Foto do participante (miniatura do Storage) ou avatar gerado.
 * O avatar gerado usa as mesmas cores que o jogo vai usar para quem não tem foto.
 */
export function Avatar({
  username,
  avatarPath,
  size = 40,
  className,
}: {
  username: string;
  avatarPath?: string | null;
  size?: number;
  className?: string;
}) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const style = { width: size, height: size };

  if (avatarPath && supabaseUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- miniaturas já otimizadas no Storage
      <img
        src={publicAvatarUrl(supabaseUrl, avatarPath)}
        alt={`@${username}`}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        style={style}
        className={cn(
          "shrink-0 rounded-full object-cover ring-2 ring-white/10",
          className,
        )}
      />
    );
  }

  const { from, to } = avatarGradient(username);
  return (
    <span
      role="img"
      aria-label={`@${username}`}
      style={{
        ...style,
        backgroundImage: `linear-gradient(135deg, ${from}, ${to})`,
        fontSize: size * 0.42,
      }}
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-semibold text-white ring-2 ring-white/10",
        className,
      )}
    >
      {avatarInitial(username)}
    </span>
  );
}
