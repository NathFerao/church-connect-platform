import type { AnchorHTMLAttributes, ReactNode } from 'react';

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string | { pathname?: string };
  children?: ReactNode;
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
};

export default function Link({ href, children, prefetch, replace, scroll, ...rest }: LinkProps) {
  void prefetch;
  void replace;
  void scroll;
  const url = typeof href === 'string' ? href : href.pathname ?? '';
  return (
    <a href={url} {...rest}>
      {children}
    </a>
  );
}
