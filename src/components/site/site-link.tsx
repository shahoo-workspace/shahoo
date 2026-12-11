import { useRouter } from "@tanstack/react-router";
import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { isPlainClick, spaHref } from "@/lib/site-link";

/**
 * Link for hrefs that come from editable content (menu, footer, banners).
 * Same-site page paths navigate with the client router instead of a full
 * reload (T18); external, file and API links behave like a normal <a>.
 */
export function SiteLink({
  href,
  onClick,
  target,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const router = useRouter();
  const internal = spaHref(href);
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (!internal || !isPlainClick(event, target)) return;
    event.preventDefault();
    void router.navigate({ href: internal });
  };
  return <a {...props} href={href} target={target} onClick={handleClick} />;
}
